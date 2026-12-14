const express = require('express');
const pool = require('../db');
const authenticateToken = require('../middleware/authMiddleware');
const authorizeRole = require('../middleware/authorizeRole');
const BOOKING_CONFIG = require('../config/bookingConfig');
const { calculateManualHouseQuoteEstimate } = require('../config/housePricing');
const { calculateTravelCost } = require('../config/calculateTravelCost');
const { generateTimeSlots, filterAvailableSlots, getExistingBookings } = require('../utils/scheduleHelper');
const { createNotification, notifyAllStaff } = require('../utils/notificationHelper');

const router = express.Router();

function getTravelLimitError(booking) {
  if (
    booking.latitude === null || booking.latitude === undefined || booking.latitude === '' ||
    booking.longitude === null || booking.longitude === undefined || booking.longitude === '' ||
    (typeof booking.latitude === 'string' && booking.latitude.trim() === '') ||
    (typeof booking.longitude === 'string' && booking.longitude.trim() === '')
  ) {
    return 'Booking ditolak. Koordinat lokasi tidak valid dan jarak tidak dapat diverifikasi.';
  }

  try {
    calculateTravelCost(Number(booking.latitude), Number(booking.longitude));
    return null;
  } catch (error) {
    return error.code === 'OUT_OF_SERVICE_RANGE'
      ? 'Booking ditolak. Jarak lokasi layanan maksimal 15 km dari pusat layanan.'
      : 'Booking ditolak. Koordinat lokasi tidak valid dan jarak tidak dapat diverifikasi.';
  }
}

function todayMakassar() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Makassar', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

router.get('/:id/manual-quote-estimate', authenticateToken, authorizeRole('staff'), async (req, res) => {
  const bookingId = Number(req.params.id);
  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return res.status(400).json({ status: 'error', message: 'ID pemesanan tidak valid.' });
  }

  try {
    const result = await pool.query(
      `SELECT b.id, b.service_id, b.bedroom_count, b.latitude, b.longitude, b.status,
              b.manual_quote_status, p.payment_status
       FROM bookings b LEFT JOIN payments p ON p.booking_id = b.id
       WHERE b.id = $1`,
      [bookingId]
    );
    if (!result.rows.length) {
      return res.status(404).json({ status: 'error', message: 'Pemesanan tidak ditemukan.' });
    }

    const booking = result.rows[0];
    const bedroomCount = Number(booking.bedroom_count);
    if (
      Number(booking.service_id) === BOOKING_CONFIG.HOUSE_CLEANING_SERVICE_ID &&
      (!Number.isSafeInteger(bedroomCount) || bedroomCount < 1 || bedroomCount > 10)
    ) {
      return res.status(400).json({
        status: 'error',
        message: bedroomCount > 10
          ? 'Booking ditolak. Jumlah kamar tidur maksimal 10 kamar.'
          : 'Jumlah kamar tidur pada pesanan tidak valid.',
      });
    }
    const travelError = getTravelLimitError(booking);
    if (travelError) {
      return res.status(400).json({ status: 'error', message: travelError });
    }
    if (
      booking.status !== 'pending' || booking.payment_status !== 'unpaid' ||
      Number(booking.service_id) !== BOOKING_CONFIG.HOUSE_CLEANING_SERVICE_ID ||
      !Number.isSafeInteger(bedroomCount) || bedroomCount <= 10 ||
      booking.manual_quote_status !== 'pending'
    ) {
      return res.status(409).json({ status: 'error', message: 'Estimasi otomatis hanya tersedia untuk permintaan rumah yang menunggu penawaran.' });
    }

    const estimate = calculateManualHouseQuoteEstimate(bedroomCount);
    const quotedServicePrice = estimate.servicePrice;
    const quotedDurationMinutes = estimate.durationMinutes;
    const [startHour, startMinute] = BOOKING_CONFIG.OPERATING_HOURS.START.split(':').map(Number);
    const [endHour, endMinute] = BOOKING_CONFIG.OPERATING_HOURS.END.split(':').map(Number);
    const maximumDuration = endHour * 60 + endMinute - (startHour * 60 + startMinute);

    if (!Number.isSafeInteger(quotedServicePrice) || quotedDurationMinutes > maximumDuration) {
      return res.status(409).json({
        status: 'error',
        message: `Estimasi durasi untuk ${bedroomCount} kamar melebihi jam operasional satu hari. Permintaan perlu penanganan khusus Staff.`,
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Estimasi harga dan durasi dihitung dari pola tarif layanan rumah yang berlaku.',
      data: { bedroom_count: bedroomCount, quoted_service_price: quotedServicePrice, quoted_duration_minutes: quotedDurationMinutes },
    });
  } catch (error) {
    console.error('Estimate manual quote error:', error.message);
    return res.status(500).json({ status: 'error', message: 'Gagal menghitung estimasi penawaran.' });
  }
});

router.post('/:id/manual-quote', authenticateToken, authorizeRole('staff'), async (req, res) => {
  const bookingId = Number(req.params.id);
  const rawPrice = req.body?.quoted_service_price;
  const price = Number(rawPrice);
  const duration = Number(req.body?.quoted_duration_minutes);
  const [startHour, startMinute] = BOOKING_CONFIG.OPERATING_HOURS.START.split(':').map(Number);
  const [endHour, endMinute] = BOOKING_CONFIG.OPERATING_HOURS.END.split(':').map(Number);
  const maxDuration = endHour * 60 + endMinute - (startHour * 60 + startMinute);

  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return res.status(400).json({ status: 'error', message: 'ID pemesanan tidak valid.' });
  }
  if (rawPrice === undefined || rawPrice === null || rawPrice === '' || !Number.isSafeInteger(price) || price <= 0 || price > 9999999999) {
    return res.status(400).json({ status: 'error', message: 'Harga penawaran harus bilangan bulat lebih dari nol.' });
  }
  if (!Number.isSafeInteger(duration) || duration <= 0 || duration > maxDuration) {
    return res.status(400).json({ status: 'error', message: `Durasi penawaran harus bilangan bulat antara 1 dan ${maxDuration} menit.` });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query(
      `SELECT b.id, b.customer_id, b.service_id, b.bedroom_count, b.latitude, b.longitude, b.status,
              b.manual_quote_status, p.payment_status
       FROM bookings b LEFT JOIN payments p ON p.booking_id = b.id
       WHERE b.id = $1 FOR UPDATE OF b`,
      [bookingId]
    );
    if (!current.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ status: 'error', message: 'Pemesanan tidak ditemukan.' });
    }
    const booking = current.rows[0];
    const bedroomCount = Number(booking.bedroom_count);
    if (
      Number(booking.service_id) === BOOKING_CONFIG.HOUSE_CLEANING_SERVICE_ID &&
      (!Number.isSafeInteger(bedroomCount) || bedroomCount < 1 || bedroomCount > 10)
    ) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: bedroomCount > 10
          ? 'Booking ditolak. Jumlah kamar tidur maksimal 10 kamar.'
          : 'Jumlah kamar tidur pada pesanan tidak valid.',
      });
    }
    const travelError = getTravelLimitError(booking);
    if (travelError) {
      await client.query('ROLLBACK');
      return res.status(400).json({ status: 'error', message: travelError });
    }
    if (
      booking.status !== 'pending' || booking.payment_status !== 'unpaid' ||
      Number(booking.service_id) !== 4 || bedroomCount <= 10 ||
      booking.manual_quote_status !== 'pending'
    ) {
      await client.query('ROLLBACK');
      return res.status(409).json({ status: 'error', message: 'Pemesanan tidak sedang menunggu penawaran Staff.' });
    }

    const updated = await client.query(
      `UPDATE bookings
       SET quoted_service_price = $1, quoted_duration_minutes = $2,
           manual_quote_status = 'offered', updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING id, quoted_service_price, quoted_duration_minutes, manual_quote_status`,
      [price, duration, bookingId]
    );
    await client.query('COMMIT');
    await createNotification({
      userId: booking.customer_id, bookingId, type: 'manual_quote_offered',
      title: 'Penawaran Rumah Tersedia',
      message: `Staff menawarkan harga Rp${price.toLocaleString('id-ID')} dengan durasi ${duration} menit. Buka detail pesanan untuk menerima atau menolak.`,
      data: { bookingId, screen: 'customer-orders' },
    });
    return res.status(200).json({
      status: 'success', message: 'Penawaran harga dan durasi dikirim kepada Customer.', data: updated.rows[0],
    });
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch {}
    console.error('Create manual quote error:', error.message);
    return res.status(500).json({ status: 'error', message: 'Gagal menyimpan penawaran Staff.' });
  } finally {
    client.release();
  }
});

router.patch('/my-bookings/:id/manual-quote-response', authenticateToken, authorizeRole('customer'), async (req, res) => {
  const bookingId = Number(req.params.id);
  const decision = req.body?.decision;
  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return res.status(400).json({ status: 'error', message: 'ID pemesanan tidak valid.' });
  }
  if (decision !== 'accept' && decision !== 'reject') {
    return res.status(400).json({ status: 'error', message: 'Pilihan harus accept atau reject.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query(
      `SELECT b.id, b.customer_id, b.staff_id, b.status, b.service_id,
              b.bedroom_count, b.booking_date::TEXT AS booking_date,
              b.booking_time::TEXT AS booking_time, b.travel_fee,
              b.quoted_service_price, b.quoted_duration_minutes,
              b.manual_quote_status, p.payment_status
       FROM bookings b LEFT JOIN payments p ON p.booking_id = b.id
       WHERE b.id = $1 AND b.customer_id = $2 FOR UPDATE OF b`,
      [bookingId, req.user.id]
    );
    if (!current.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ status: 'error', message: 'Pemesanan tidak ditemukan.' });
    }
    const booking = current.rows[0];
    if (
      booking.status !== 'pending' || booking.payment_status !== 'unpaid' ||
      booking.staff_id !== null || Number(booking.service_id) !== 4 ||
      booking.manual_quote_status !== 'offered'
    ) {
      await client.query('ROLLBACK');
      return res.status(409).json({ status: 'error', message: 'Penawaran tidak tersedia atau sudah diproses.' });
    }

    if (decision === 'reject') {
      const rejected = await client.query(
        `UPDATE bookings SET status = 'cancelled', manual_quote_status = 'rejected',
               updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 RETURNING id, status, manual_quote_status`,
        [bookingId]
      );
      await client.query('COMMIT');
      await notifyAllStaff({
        bookingId, type: 'manual_quote_rejected', title: 'Penawaran Rumah Ditolak',
        message: `Customer menolak penawaran untuk pesanan #${bookingId}.`,
        data: { bookingId, screen: 'staff-bookings' },
      });
      return res.status(200).json({ status: 'success', message: 'Penawaran ditolak dan permintaan rumah ditutup.', data: rejected.rows[0] });
    }

    const travelError = getTravelLimitError(booking);
    if (travelError) {
      await client.query('ROLLBACK');
      return res.status(400).json({ status: 'error', message: travelError });
    }

    const bedroomCount = Number(booking.bedroom_count);
    if (bedroomCount > 10) {
      await client.query('ROLLBACK');
      return res.status(400).json({ status: 'error', message: 'Booking ditolak. Jumlah kamar tidur maksimal 10 kamar.' });
    }
    if (!Number.isSafeInteger(bedroomCount) || bedroomCount < 1) {
      await client.query('ROLLBACK');
      return res.status(400).json({ status: 'error', message: 'Jumlah kamar tidur pada pesanan tidak valid.' });
    }
    if (bedroomCount <= 10) {
      await client.query('ROLLBACK');
      return res.status(409).json({ status: 'error', message: 'Penawaran manual tidak tersedia untuk jumlah kamar tidur 1 sampai 10.' });
    }

    const price = Number(booking.quoted_service_price);
    const duration = Number(booking.quoted_duration_minutes);
    if (!Number.isSafeInteger(price) || price < 0 || !Number.isSafeInteger(duration) || duration <= 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ status: 'error', message: 'Data harga atau durasi penawaran tidak valid.' });
    }

    const parsedDate = new Date(`${booking.booking_date}T00:00:00Z`);
    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== booking.booking_date ||
      !BOOKING_CONFIG.WORKING_DAYS.includes(parsedDate.getUTCDay())
    ) {
      await client.query('ROLLBACK');
      return res.status(400).json({ status: 'error', message: 'Tanggal pilihan bukan hari operasional.' });
    }
    if (booking.booking_date < todayMakassar()) {
      await client.query('ROLLBACK');
      return res.status(409).json({ status: 'error', message: 'Tanggal pilihan sudah lewat. Ubah jadwal sebelum menyetujui.' });
    }

    if (booking.booking_date === todayMakassar()) {
      const nowParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      }).formatToParts(new Date());
      const nowValues = Object.fromEntries(nowParts.map((part) => [part.type, part.value]));
      const currentMinutes = Number(nowValues.hour) * 60 + Number(nowValues.minute);
      const chosenMinutes = Number(booking.booking_time.slice(0, 2)) * 60 + Number(booking.booking_time.slice(3, 5));
      if (chosenMinutes <= currentMinutes) {
        await client.query('ROLLBACK');
        return res.status(409).json({ status: 'error', message: 'Waktu pilihan sudah lewat. Ubah jadwal sebelum menyetujui.' });
      }
    }

    const [startHour, startMinute] = BOOKING_CONFIG.OPERATING_HOURS.START.split(':').map(Number);
    const [endHour, endMinute] = BOOKING_CONFIG.OPERATING_HOURS.END.split(':').map(Number);
    const start = startHour * 60 + startMinute;
    const end = endHour * 60 + endMinute;
    const selectedTime = booking.booking_time.slice(0, 5);
    const selected = Number(selectedTime.slice(0, 2)) * 60 + Number(selectedTime.slice(3, 5));
    const slots = generateTimeSlots(duration);
    if (selected < start || selected + duration > end || !slots.includes(selectedTime)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ status: 'error', message: 'Waktu pilihan tidak cukup untuk durasi penawaran. Ubah jadwal lalu coba lagi.' });
    }

    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [booking.booking_date]);
    const existing = await getExistingBookings(client, booking.booking_date, bookingId);
    if (!filterAvailableSlots(slots, duration, existing).includes(selectedTime)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ status: 'error', message: 'Jadwal pilihan sudah bertabrakan. Ubah jadwal sebelum menyetujui.' });
    }

    const total = price + Number(booking.travel_fee ?? 0);
    const updated = await client.query(
      `UPDATE bookings SET service_price = $1, duration_minutes = $2,
             manual_quote_status = 'accepted', updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING id, service_price, duration_minutes, manual_quote_status`,
      [price, duration, bookingId]
    );
    const payment = await client.query(
      `UPDATE payments SET amount = $1, updated_at = CURRENT_TIMESTAMP
       WHERE booking_id = $2 AND payment_status = 'unpaid'
       RETURNING id, amount, payment_status`,
      [total, bookingId]
    );
    if (!payment.rows.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ status: 'error', message: 'Pembayaran tidak dapat diperbarui.' });
    }
    await client.query('COMMIT');
    await notifyAllStaff({
      bookingId, type: 'manual_quote_accepted', title: 'Penawaran Rumah Disetujui',
      message: `Customer menyetujui penawaran untuk pesanan #${bookingId}.`,
      data: { bookingId, screen: 'staff-bookings' },
    });
    await createNotification({
      userId: booking.customer_id, bookingId, type: 'manual_quote_accepted',
      title: 'Penawaran Disetujui',
      message: `Harga dan durasi ditetapkan. Total sementara Rp${total.toLocaleString('id-ID')}.`,
      data: { bookingId, screen: 'customer-orders' },
    });
    return res.status(200).json({
      status: 'success', message: 'Penawaran disetujui. Jadwal diperiksa dan harga transaksi diperbarui.',
      data: { ...updated.rows[0], total_price: total, payment: payment.rows[0] },
    });
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch {}
    console.error('Manual quote response error:', error.message);
    return res.status(500).json({ status: 'error', message: 'Gagal memproses keputusan penawaran.' });
  } finally {
    client.release();
  }
});

module.exports = router;
