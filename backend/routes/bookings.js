
const express = require('express');
const pool = require('../db');
const authenticateToken = require('../middleware/authMiddleware');
const authorizeRole = require('../middleware/authorizeRole');

const router = express.Router();

const BOOKING_CONFIG = require('../config/bookingConfig');
const {
  calculateServicePricing,
  calculateEditedServicePricing,
  getServiceUnitValidationError,
} = require('../config/servicePricing');
const { calculateTravelCost } = require('../config/calculateTravelCost');
const { createNotification, notifyAllStaff } = require('../utils/notificationHelper');

const {
  generateTimeSlots,
  filterAvailableSlots,
  getExistingBookings,
} = require('../utils/scheduleHelper');

const BEDROOM_LIMIT_MESSAGE = 'Booking ditolak. Jumlah kamar tidur maksimal 10 kamar.';
const DISTANCE_LIMIT_MESSAGE = 'Booking ditolak. Jarak lokasi layanan maksimal 15 km dari pusat layanan.';

function parseAvailabilityUnitCount(value) {
  if (value === undefined) return undefined;
  if (typeof value === 'string' && /^(?:[1-9]|10)$/.test(value)) {
    return Number(value);
  }
  return value;
}

function getBookingTravelLimitError(booking) {
  const isHouseService =
    Number(booking.service_id) === BOOKING_CONFIG.HOUSE_CLEANING_SERVICE_ID;

  if (isHouseService) {
    const bedroomCount = Number(booking.bedroom_count);
    if (bedroomCount > 10) return BEDROOM_LIMIT_MESSAGE;
    if (!Number.isInteger(bedroomCount) || bedroomCount < 1) {
      return 'Jumlah kamar tidur pada pesanan tidak valid.';
    }
  }

  const unitError = getServiceUnitValidationError(booking.service_id, booking);
  if (unitError) return unitError;

  if (
    booking.latitude === null || booking.latitude === undefined || booking.latitude === '' ||
    booking.longitude === null || booking.longitude === undefined || booking.longitude === '' ||
    (typeof booking.latitude === 'string' && booking.latitude.trim() === '') ||
    (typeof booking.longitude === 'string' && booking.longitude.trim() === '')
  ) {
    return 'Booking ditolak. Koordinat lokasi tidak valid dan jarak tidak dapat diverifikasi.';
  }

  try {
    const latitude = Number(booking.latitude);
    const longitude = Number(booking.longitude);
    const travel = calculateTravelCost(latitude, longitude);
    return travel.distanceKm > 15 ? DISTANCE_LIMIT_MESSAGE : null;
  } catch (error) {
    return error.code === 'OUT_OF_SERVICE_RANGE'
      ? DISTANCE_LIMIT_MESSAGE
      : 'Booking ditolak. Koordinat lokasi tidak valid dan jarak tidak dapat diverifikasi.';
  }
}


// GET AVAILABLE BOOKING SCHEDULE (CUSTOMER ONLY)
router.get(
  '/availability',
  authenticateToken,
  authorizeRole('customer'),
  async (req, res) => {
    try {
      const {
        date,
        service_id,
        bedroom_count,
        room_count,
        bathroom_count,
        kitchen_count,
        unit_count,
        latitude,
        longitude,
        exclude_booking_id,
      } = req.query;

      let excludeBookingId = null;
      let excludedBooking = null;

      if (exclude_booking_id !== undefined) {
        if (
          typeof exclude_booking_id !== 'string' ||
          !/^[1-9]\d*$/.test(exclude_booking_id)
        ) {
          return res.status(400).json({
            status: 'error',
            message: 'ID pesanan untuk pengecualian tidak valid.',
          });
        }

        const excludedBookingResult = await pool.query(
          `SELECT
             b.id,
             b.service_id,
             b.service_price,
             b.duration_minutes,
             b.unit_count,
             b.unit_price_snapshot,
             b.unit_duration_snapshot,
             b.unit_label_snapshot,
             b.status,
             p.payment_status
           FROM bookings b
           LEFT JOIN payments p ON p.booking_id = b.id
           WHERE b.id = $1 AND b.customer_id = $2`,
          [exclude_booking_id, req.user.id]
        );

        if (excludedBookingResult.rows.length === 0) {
          return res.status(404).json({
            status: 'error',
            message: 'Pesanan untuk pengecualian tidak ditemukan.',
          });
        }

        excludedBooking = excludedBookingResult.rows[0];

        if (
          excludedBooking.status !== 'pending' ||
          excludedBooking.payment_status !== 'unpaid'
        ) {
          return res.status(409).json({
            status: 'error',
            message: 'Pesanan tersebut tidak dapat dikecualikan dari jadwal.',
          });
        }

        excludeBookingId = excludedBooking.id;
      }

      if (
        typeof date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date)
      ) {
        return res.status(400).json({
          status: 'error',
          message: 'Tanggal harus menggunakan format YYYY-MM-DD.',
        });
      }

      const parsedDate = new Date(`${date}T00:00:00Z`);

      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== date
      ) {
        return res.status(400).json({
          status: 'error',
          message: 'Tanggal tidak valid.',
        });
      }

      const localParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Makassar',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(new Date());

      const localValues = Object.fromEntries(
        localParts.map((part) => [part.type, part.value])
      );

      const today =
        `${localValues.year}-${localValues.month}-${localValues.day}`;

      if (date < today) {
        return res.status(400).json({
          status: 'error',
          message: 'Tidak dapat memilih tanggal yang sudah lewat.',
        });
      }

      const dayOfWeek = parsedDate.getUTCDay();

      const serviceId = Number(service_id);

      if (!Number.isInteger(serviceId) || serviceId <= 0) {
        return res.status(400).json({
          status: 'error',
          message: 'ID layanan tidak valid.',
        });
      }

      const serviceResult = await pool.query(
        `SELECT id, name, price, duration_minutes,
                uses_unit_count, unit_label
         FROM services
         WHERE id = $1 AND is_active = TRUE`,
        [serviceId]
      );

      if (serviceResult.rows.length === 0) {
        return res.status(404).json({
          status: 'error',
          message: 'Layanan tidak ditemukan atau tidak aktif.',
        });
      }

      const service = serviceResult.rows[0];

      if (
        excludedBooking &&
        Number(excludedBooking.service_id) !== serviceId
      ) {
        return res.status(400).json({
          status: 'error',
          message: 'Layanan tidak sesuai dengan pesanan yang sedang diedit.',
        });
      }

      if (
        Number(service.id) === BOOKING_CONFIG.HOUSE_CLEANING_SERVICE_ID &&
        Number(bedroom_count) > 10
      ) {
        return res.status(400).json({
          status: 'error',
          message: BEDROOM_LIMIT_MESSAGE,
        });
      }

      try {
        const quantities = {
          bedroom_count,
          room_count,
          bathroom_count,
          kitchen_count,
          unit_count: parseAvailabilityUnitCount(unit_count),
        };
        var pricing = excludedBooking && serviceId >= 5
          ? calculateEditedServicePricing(serviceId, excludedBooking, quantities)
          : calculateServicePricing(service, quantities);
      } catch (error) {
        return res.status(400).json({
          status: 'error',
          message: error.message,
        });
      }

      const {
        servicePrice,
        durationMinutes,
        bedroomCount,
        houseSize,
        roomCount,
        bathroomCount,
        kitchenCount,
        unitCount,
        unitPriceSnapshot,
        unitDurationSnapshot,
        unitLabelSnapshot,
      } = pricing;

      // Hitung estimasi perjalanan jika koordinat tersedia.
      let travelEstimate = null;

      const hasLatitude = latitude !== undefined;
      const hasLongitude = longitude !== undefined;

      if (hasLatitude !== hasLongitude) {
        return res.status(400).json({
          status: 'error',
          message: 'Koordinat lokasi harus lengkap.',
        });
      }

      if (hasLatitude && hasLongitude) {
        const parsedLatitude = Number(latitude);
        const parsedLongitude = Number(longitude);

        if (
          typeof latitude !== 'string' ||
          typeof longitude !== 'string' ||
          latitude.trim() === '' ||
          longitude.trim() === '' ||
          !Number.isFinite(parsedLatitude) ||
          !Number.isFinite(parsedLongitude) ||
          parsedLatitude < -90 ||
          parsedLatitude > 90 ||
          parsedLongitude < -180 ||
          parsedLongitude > 180
        ) {
          return res.status(400).json({
            status: 'error',
            message: 'Koordinat lokasi tidak valid.',
          });
        }

        try {
          travelEstimate = calculateTravelCost(parsedLatitude, parsedLongitude);
        } catch (error) {
          if (error.code === 'OUT_OF_SERVICE_RANGE') {
            return res.status(400).json({ status: 'error', message: error.message });
          }
          throw error;
        }
      }

      if (!BOOKING_CONFIG.WORKING_DAYS.includes(dayOfWeek)) {
        return res.status(200).json({
          status: 'success',
          message: 'Tidak ada jadwal karena hari tersebut bukan hari operasional.',
          data: { date, available_slots: [] },
        });
      }

      const slots = generateTimeSlots(durationMinutes);
      const [startHour, startMinute] = BOOKING_CONFIG.OPERATING_HOURS.START.split(':').map(Number);
      const [endHour, endMinute] = BOOKING_CONFIG.OPERATING_HOURS.END.split(':').map(Number);
      const operatingStart = startHour * 60 + startMinute;
      const operatingEnd = endHour * 60 + endMinute;
      const existingBookings = await getExistingBookings(
        pool,
        date,
        excludeBookingId
      );

      let availableSlots = filterAvailableSlots(
        slots,
        durationMinutes,
        existingBookings
      );

      if (date === today) {
        const currentMinutes =
          Number(localValues.hour) * 60 +
          Number(localValues.minute);

        availableSlots = availableSlots.filter((slot) => {
          const [hour, minute] = slot.split(':').map(Number);
          return hour * 60 + minute > currentMinutes;
        });
      }

      const availabilityMessage = availableSlots.length > 0
          ? 'Jadwal berhasil diperiksa.'
          : 'Tidak ada jadwal tersedia pada tanggal tersebut.';

      return res.status(200).json({
        status: 'success',
        message: availabilityMessage,
        data: {
          date,
          service_name: service.name,
          bedroom_count: bedroomCount,
          room_count: roomCount,
          bathroom_count: bathroomCount,
          kitchen_count: kitchenCount,
          unit_count: unitCount,
          unit_price_snapshot: unitPriceSnapshot,
          unit_duration_snapshot: unitDurationSnapshot,
          unit_label_snapshot: unitLabelSnapshot,
          house_size: houseSize,
          service_price: servicePrice,
          duration_minutes: durationMinutes,
          travel_distance_km: travelEstimate?.distanceKm ?? null,
          travel_fee: travelEstimate?.travelFee ?? null,
          requires_staff_confirmation:
            travelEstimate?.requiresStaffConfirmation ?? null,
          available_slots: availableSlots,
        },
      });
    } catch (error) {
      console.error('Get availability error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan saat mengambil jadwal.',
      });
    }
  }
);



// CREATE BOOKING (CUSTOMER ONLY)
router.post(
  '/',
  authenticateToken,
  authorizeRole('customer'),
  async (req, res) => {
    const {
      service_id,
      address,
      booking_date,
      booking_time,
      notes,
      bedroom_count,
      room_count,
      bathroom_count,
      kitchen_count,
      unit_count,
      latitude,
      longitude,
    } = req.body;

    if (!service_id || !address || !booking_date || !booking_time) {
      return res.status(400).json({
        status: 'error',
        message: 'Layanan, alamat, tanggal, dan waktu wajib diisi.',
      });
    }

    const serviceId = Number(service_id);

    if (!Number.isInteger(serviceId) || serviceId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'ID layanan tidak valid.',
      });
    }

    if (typeof address !== 'string' || !address.trim()) {
      return res.status(400).json({
        status: 'error',
        message: 'Alamat tidak boleh kosong.',
      });
    }

    if (
      typeof booking_date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(booking_date)
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Format tanggal harus YYYY-MM-DD.',
      });
    }

    const date = new Date(`${booking_date}T00:00:00Z`);

    if (
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== booking_date
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Tanggal tidak valid.',
      });
    }

    if (
      typeof booking_time !== 'string' ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(booking_time)
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Format waktu harus HH:MM.',
      });
    }

    if (
      notes !== undefined &&
      notes !== null &&
      typeof notes !== 'string'
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Catatan harus berupa teks.',
      });
    }

    if (
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Lokasi pelanggan tidak valid.',
      });
    }

    const parsedDate = new Date(`${booking_date}T00:00:00Z`);
    const dayOfWeek = parsedDate.getUTCDay();

    if (!BOOKING_CONFIG.WORKING_DAYS.includes(dayOfWeek)) {
      return res.status(400).json({
        status: 'error',
        message: 'Pemesanan hanya dapat dilakukan Senin sampai Jumat.',
      });
    }

    const localParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Makassar',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());

    const localValues = Object.fromEntries(
      localParts.map((part) => [part.type, part.value])
    );

    const today =
      `${localValues.year}-${localValues.month}-${localValues.day}`;

    if (booking_date < today) {
      return res.status(400).json({
        status: 'error',
        message: 'Tidak dapat memesan tanggal yang sudah lewat.',
      });
    }

    const selectedMinutes =
      Number(booking_time.slice(0, 2)) * 60 +
      Number(booking_time.slice(3, 5));

    const [startHour, startMinute] =
      BOOKING_CONFIG.OPERATING_HOURS.START.split(':').map(Number);

    const [endHour, endMinute] =
      BOOKING_CONFIG.OPERATING_HOURS.END.split(':').map(Number);

    const operatingStart = startHour * 60 + startMinute;
    const operatingEnd = endHour * 60 + endMinute;

    if (
      selectedMinutes < operatingStart ||
      selectedMinutes >= operatingEnd
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Waktu pemesanan berada di luar jam operasional.',
      });
    }

    if (booking_date === today) {
      const currentMinutes =
        Number(localValues.hour) * 60 +
        Number(localValues.minute);

      if (selectedMinutes <= currentMinutes) {
        return res.status(400).json({
          status: 'error',
          message: 'Waktu pemesanan harus lebih dari waktu sekarang.',
        });
      }
    }

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // Mengunci proses pemesanan untuk tanggal yang sama.
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        [booking_date]
      );

      const serviceResult = await client.query(
        `SELECT id, name, price, duration_minutes,
                uses_unit_count, unit_label
         FROM services
         WHERE id = $1 AND is_active = TRUE`,
        [serviceId]
      );

      if (serviceResult.rows.length === 0) {
        await client.query('ROLLBACK');

        return res.status(404).json({
          status: 'error',
          message: 'Layanan tidak ditemukan atau tidak aktif.',
        });
      }

      const service = serviceResult.rows[0];
      let pricing;
      try {
        pricing = calculateServicePricing(service, {
          bedroom_count,
          room_count,
          bathroom_count,
          kitchen_count,
          unit_count,
        });
      } catch (error) {
        await client.query('ROLLBACK');

        return res.status(400).json({
          status: 'error',
          message: error.message,
        });
      }

      const {
        servicePrice,
        durationMinutes,
        bedroomCount,
        houseSize,
        roomCount,
        bathroomCount,
        kitchenCount,
        unitCount,
        unitPriceSnapshot,
        unitDurationSnapshot,
        unitLabelSnapshot,
      } = pricing;

      if (selectedMinutes + durationMinutes > operatingEnd) {
        await client.query('ROLLBACK');

        return res.status(400).json({
          status: 'error',
          message: 'Durasi layanan melewati jam operasional.',
        });
      }

      {
        const slots = generateTimeSlots(durationMinutes);

        if (!slots.includes(booking_time)) {
          await client.query('ROLLBACK');

          return res.status(400).json({
            status: 'error',
            message: 'Waktu tersebut bukan pilihan jadwal yang valid.',
          });
        }

        const existingBookings = await getExistingBookings(
          client,
          booking_date
        );

        const availableSlots = filterAvailableSlots(
          slots,
          durationMinutes,
          existingBookings
        );

        if (!availableSlots.includes(booking_time)) {
          await client.query('ROLLBACK');

          return res.status(409).json({
            status: 'error',
            message: 'Jadwal sudah terisi atau bertabrakan dengan pemesanan lain.',
          });
        }
      }

      let travelResult;
      try {
        travelResult = calculateTravelCost(latitude, longitude);
      } catch (error) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          status: 'error',
          message: error.code === 'OUT_OF_SERVICE_RANGE'
            ? error.message
            : 'Koordinat lokasi tidak valid.',
        });
      }

      const travelFee = travelResult.travelFee ?? 0;
      const totalPrice = servicePrice + travelFee;

      const bookingResult = await client.query(
        `INSERT INTO bookings (
          customer_id,
          service_id,
          service_name,
          service_price,
          address,
          booking_date,
          booking_time,
          notes,
          room_count,
          bathroom_count,
          kitchen_count,
          bedroom_count,
          house_size,
          duration_minutes,
          latitude,
          longitude,
          travel_distance_km,
          travel_fee,
          requires_staff_confirmation,
          staff_confirmation_status,
          manual_quote_status,
          quoted_service_price,
          quoted_duration_minutes,
          unit_count,
          unit_price_snapshot,
          unit_duration_snapshot,
          unit_label_snapshot
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8,
          $9, $10, $11, $12, $13, $14,
          $15, $16, $17, $18, $19, $20, $21, $22, $23,
          $24, $25, $26, $27
        )
        RETURNING
        id,
        customer_id,
        staff_id,
        service_id,
        service_name,
        service_price,
        address,
        booking_date::TEXT AS booking_date,
        booking_time::TEXT AS booking_time,
        notes,
        status,
        rejection_reason,
        created_at,
        updated_at,
        room_count,
        bathroom_count,
        kitchen_count,
        bedroom_count,
        house_size,
        duration_minutes,
        latitude,
        longitude,
        travel_distance_km,
        travel_fee,
        requires_staff_confirmation,
        staff_confirmation_status,
        manual_quote_status,
        quoted_service_price,
        quoted_duration_minutes,
        unit_count,
        unit_price_snapshot,
        unit_duration_snapshot,
        unit_label_snapshot`,
        [
          req.user.id,
          service.id,
          service.name,
          servicePrice,
          address.trim(),
          booking_date,
          booking_time,
          notes?.trim() || null,
          roomCount,
          bathroomCount,
          kitchenCount,
          bedroomCount,
          houseSize,
          durationMinutes,
          latitude,
          longitude,
          travelResult.distanceKm,
          travelFee,
          travelResult.requiresStaffConfirmation,
          travelResult.requiresStaffConfirmation
            ? 'pending'
            : 'not_required',
          'not_required',
          null,
          null,
          unitCount,
          unitPriceSnapshot,
          unitDurationSnapshot,
          unitLabelSnapshot,
        ]
      );

      const booking = bookingResult.rows[0];

      await client.query(
        `INSERT INTO payments (booking_id, amount)
         VALUES ($1, $2)`,
        [booking.id, totalPrice]
      );

      await client.query('COMMIT');

      // Beri tahu semua Staff setelah pesanan berhasil disimpan.
      await notifyAllStaff({
        bookingId: booking.id,
        type: 'new_booking',
        title: 'Pesanan Baru',
        message: 'Ada pesanan baru dari Customer: ' + booking.service_name,
        data: {
          bookingId: booking.id,
          screen: 'staff-bookings',
        },
      });

      return res.status(201).json({
        status: 'success',
        message: 'Pemesanan berhasil dibuat.',
        data: {
          ...booking,
          total_price: totalPrice,
        },
      });
    } catch (error) {
      await client.query('ROLLBACK');

      console.error('Create booking error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan pada server.',
      });
    } finally {
      client.release();
    }
  }
);

// GET CUSTOMER BOOKINGS
router.get(
  '/my-bookings',
  authenticateToken,
  authorizeRole('customer'),
  async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT
          b.id,
          b.customer_id,
          u.name AS customer_name,
          u.email AS customer_email,
          b.service_id,
          b.service_name,
          b.service_price,
          b.address,
          b.booking_date::TEXT AS booking_date,
          b.booking_time::TEXT AS booking_time,
          b.notes,
          b.status,
          b.rejection_reason,
          b.created_at,
          b.bedroom_count,
          b.house_size,
          b.room_count,
          b.bathroom_count,
          b.kitchen_count,
          b.unit_count,
          b.unit_price_snapshot,
          b.unit_duration_snapshot,
          b.unit_label_snapshot,
          b.duration_minutes,
          b.latitude,
          b.longitude,
          b.travel_distance_km,
          b.travel_fee,
          b.requires_staff_confirmation,
          b.staff_confirmation_status,
          b.manual_quote_status,
          b.quoted_service_price,
          b.quoted_duration_minutes,
          p.payment_status,
          p.payment_method,
          p.amount AS total_price
          FROM bookings b
          JOIN users u ON u.id = b.customer_id
          LEFT JOIN payments p ON p.booking_id = b.id
          WHERE b.customer_id = $1
          ORDER BY b.created_at DESC`,
          [req.user.id]
      );

      return res.status(200).json({
        status: 'success',
        message: 'Riwayat pemesanan berhasil diambil.',
        data: result.rows,
      });
    } catch (error) {
      console.error('Get customer bookings error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan pada server.',
      });
    }
  }
);


// GET CUSTOMER BOOKING DETAIL
router.get(
  '/my-bookings/:id',
  authenticateToken,
  authorizeRole('customer'),
  async (req, res) => {
    try {
      const bookingId = Number(req.params.id);

      // Validasi ID pesanan
      if (!Number.isInteger(bookingId) || bookingId <= 0) {
        return res.status(400).json({
          status: 'error',
          message: 'ID pesanan tidak valid.',
        });
      }

      const result = await pool.query(
        `SELECT
          b.id,
          b.customer_id,
          b.staff_id,
          u.name AS customer_name,
          u.email AS customer_email,
          staff.name AS staff_name,
          staff.phone_number AS staff_phone,
          staff.profile_image AS staff_profile_image,
          b.service_id,
          b.service_name,
          b.service_price,
          b.address,
          b.booking_date::TEXT AS booking_date,
          b.booking_time::TEXT AS booking_time,
          b.notes,
          b.status,
          b.rejection_reason,
          b.created_at,
          b.bedroom_count,
          b.house_size,
          b.room_count,
          b.bathroom_count,
          b.kitchen_count,
          b.unit_count,
          b.unit_price_snapshot,
          b.unit_duration_snapshot,
          b.unit_label_snapshot,
          b.duration_minutes,
          b.latitude,
          b.longitude,
          b.travel_distance_km,
          b.travel_fee,
          b.requires_staff_confirmation,
          b.staff_confirmation_status,
          b.manual_quote_status,
          b.quoted_service_price,
          b.quoted_duration_minutes,
          p.payment_status,
          p.payment_method,
          p.amount AS total_price
        FROM bookings b
        JOIN users u ON u.id = b.customer_id
        LEFT JOIN users staff ON staff.id = b.staff_id
        LEFT JOIN payments p ON p.booking_id = b.id
        WHERE b.id = $1 AND b.customer_id = $2`,
        [bookingId, req.user.id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          status: 'error',
          message: 'Pesanan tidak ditemukan.',
        });
      }

      return res.status(200).json({
        status: 'success',
        message: 'Detail pesanan berhasil diambil.',
        data: result.rows[0],
      });
    } catch (error) {
      console.error('Get booking detail error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan pada server.',
      });
    }
  }
);



// CANCEL CUSTOMER BOOKING (PENDING AND UNPAID ONLY)
router.patch(
  '/my-bookings/:id/cancel',
  authenticateToken,
  authorizeRole('customer'),
  async (req, res) => {
    const bookingId = req.params.id;

    if (!/^[1-9]\d*$/.test(bookingId)) {
      return res.status(400).json({
        status: 'error',
        message: 'ID pesanan tidak valid.',
      });
    }

    const client = await pool.connect();
    let transactionStarted = false;

    try {
      await client.query('BEGIN');
      transactionStarted = true;

      const currentResult = await client.query(
        `SELECT
           b.id,
           b.status,
           b.staff_id,
           p.payment_status
         FROM bookings b
         LEFT JOIN payments p ON p.booking_id = b.id
         WHERE b.id = $1 AND b.customer_id = $2
         FOR UPDATE OF b`,
        [bookingId, req.user.id]
      );

      if (currentResult.rows.length === 0) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(404).json({
          status: 'error',
          message: 'Pesanan tidak ditemukan.',
        });
      }

      const current = currentResult.rows[0];

      if (current.status !== 'pending') {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(409).json({
          status: 'error',
          message: 'Pesanan hanya dapat dibatalkan saat menunggu konfirmasi.',
        });
      }

      if (current.payment_status !== 'unpaid') {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(409).json({
          status: 'error',
          message: 'Pesanan yang sudah dibayar tidak dapat dibatalkan.',
        });
      }

      if (current.staff_id !== null) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(409).json({
          status: 'error',
          message: 'Pesanan yang sudah ditugaskan kepada staf tidak dapat dibatalkan.',
        });
      }

      const updated = await client.query(
        `UPDATE bookings
         SET status = 'cancelled',
             manual_quote_status = CASE
               WHEN manual_quote_status IN ('pending', 'offered') THEN 'rejected'
               ELSE manual_quote_status
             END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
           AND customer_id = $2
           AND status = 'pending'
           AND staff_id IS NULL
         RETURNING id, status`,
        [bookingId, req.user.id]
      );

      if (updated.rows.length === 0) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(409).json({
          status: 'error',
          message: 'Pesanan sudah berubah dan tidak dapat dibatalkan.',
        });
      }

      await client.query('COMMIT');
      transactionStarted = false;

      // Beri tahu semua Staff bahwa Customer membatalkan pesanan.
      await notifyAllStaff({
        bookingId: updated.rows[0].id,
        type: 'booking_cancelled',
        title: 'Pesanan Dibatalkan',
        message: 'Customer membatalkan pesanan nomor #' + updated.rows[0].id,
        data: {
          bookingId: updated.rows[0].id,
          screen: 'staff-bookings',
        },
      });

      return res.status(200).json({
        status: 'success',
        message: 'Pesanan berhasil dibatalkan.',
        data: updated.rows[0],
      });
    } catch (error) {
      if (transactionStarted) {
        await client.query('ROLLBACK');
      }

      console.error('Cancel customer booking error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan saat membatalkan pesanan.',
      });
    } finally {
      client.release();
    }
  }
);

// UPDATE CUSTOMER BOOKING (PENDING ONLY)
router.patch(
  '/my-bookings/:id',
  authenticateToken,
  authorizeRole('customer'),
  async (req, res) => {
    const bookingId = req.params.id;
    const {
      address,
      booking_date,
      booking_time,
      notes,
      latitude,
      longitude,
      bedroom_count,
      room_count,
      bathroom_count,
      kitchen_count,
      unit_count,
    } = req.body;

    if (!/^[1-9]\d*$/.test(bookingId)) {
      return res.status(400).json({
        status: 'error',
        message: 'ID pesanan tidak valid.',
      });
    }

    if (
      typeof address !== 'string' ||
      !address.trim() ||
      address.trim().length > 2000
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Alamat wajib diisi dan maksimal 2000 karakter.',
      });
    }

    if (
      typeof booking_date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(booking_date)
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Format tanggal harus YYYY-MM-DD.',
      });
    }

    const parsedDate = new Date(`${booking_date}T00:00:00Z`);

    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== booking_date
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Tanggal tidak valid.',
      });
    }

    if (
      typeof booking_time !== 'string' ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(booking_time)
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Format waktu harus HH:MM.',
      });
    }

    if (
      notes !== undefined &&
      notes !== null &&
      typeof notes !== 'string'
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Catatan harus berupa teks.',
      });
    }

    if (
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Koordinat GPS tidak valid.',
      });
    }

    const dayOfWeek = parsedDate.getUTCDay();

    if (!BOOKING_CONFIG.WORKING_DAYS.includes(dayOfWeek)) {
      return res.status(400).json({
        status: 'error',
        message: 'Pemesanan hanya dapat dilakukan Senin sampai Jumat.',
      });
    }

    const localParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Makassar',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());

    const localValues = Object.fromEntries(
      localParts.map((part) => [part.type, part.value])
    );

    const today =
      `${localValues.year}-${localValues.month}-${localValues.day}`;

    if (booking_date < today) {
      return res.status(400).json({
        status: 'error',
        message: 'Tidak dapat memilih tanggal yang sudah lewat.',
      });
    }

    const selectedMinutes =
      Number(booking_time.slice(0, 2)) * 60 +
      Number(booking_time.slice(3, 5));

    const [startHour, startMinute] =
      BOOKING_CONFIG.OPERATING_HOURS.START.split(':').map(Number);

    const [endHour, endMinute] =
      BOOKING_CONFIG.OPERATING_HOURS.END.split(':').map(Number);

    const operatingStart = startHour * 60 + startMinute;
    const operatingEnd = endHour * 60 + endMinute;

    if (
      selectedMinutes < operatingStart ||
      selectedMinutes >= operatingEnd
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Waktu pemesanan berada di luar jam operasional.',
      });
    }

    if (booking_date === today) {
      const currentMinutes =
        Number(localValues.hour) * 60 +
        Number(localValues.minute);

      if (selectedMinutes <= currentMinutes) {
        return res.status(400).json({
          status: 'error',
          message: 'Waktu pemesanan harus lebih dari waktu sekarang.',
        });
      }
    }

    const client = await pool.connect();
    let transactionStarted = false;

    try {
      await client.query('BEGIN');
      transactionStarted = true;

      const currentResult = await client.query(
        `SELECT
           b.id,
           b.customer_id,
           b.booking_date::TEXT AS booking_date,
           b.status,
           b.service_id,
           b.bedroom_count,
           b.room_count,
           b.bathroom_count,
           b.kitchen_count,
           b.unit_count,
           b.unit_price_snapshot,
           b.unit_duration_snapshot,
           b.unit_label_snapshot,
           b.house_size,
           b.duration_minutes,
           b.service_price,
           b.manual_quote_status,
           b.quoted_service_price,
           b.quoted_duration_minutes,
           p.payment_status
         FROM bookings b
         LEFT JOIN payments p ON p.booking_id = b.id
         WHERE b.id = $1 AND b.customer_id = $2
         FOR UPDATE OF b`,
        [bookingId, req.user.id]
      );

      if (currentResult.rows.length === 0) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(404).json({
          status: 'error',
          message: 'Pesanan tidak ditemukan.',
        });
      }

      const current = currentResult.rows[0];

      if (current.status !== 'pending') {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(409).json({
          status: 'error',
          message: 'Pesanan hanya dapat diedit saat menunggu konfirmasi.',
        });
      }

      if (current.payment_status !== 'unpaid') {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(409).json({
          status: 'error',
          message: 'Pesanan yang sudah dibayar tidak dapat diedit.',
        });
      }

      const isManualQuoteUnresolved =
        current.manual_quote_status === 'pending' ||
        current.manual_quote_status === 'offered';

      if (current.manual_quote_status === 'accepted') {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(409).json({
          status: 'error',
          message: 'Penawaran yang sudah disetujui tidak dapat diedit. Batalkan lalu buat permintaan baru jika perlu.',
        });
      }

      const requestedBedroomCount =
        bedroom_count === undefined
          ? current.bedroom_count
          : bedroom_count;

      const limitError = getBookingTravelLimitError({
        service_id: current.service_id,
        bedroom_count: requestedBedroomCount,
        room_count: room_count === undefined ? current.room_count : room_count,
        bathroom_count: bathroom_count === undefined ? current.bathroom_count : bathroom_count,
        kitchen_count: kitchen_count === undefined ? current.kitchen_count : kitchen_count,
        unit_count: unit_count === undefined ? current.unit_count : unit_count,
        latitude,
        longitude,
      });
      if (limitError) {
        await client.query('ROLLBACK');
        transactionStarted = false;
        return res.status(400).json({ status: 'error', message: limitError });
      }

      if (
        isManualQuoteUnresolved &&
        Number(current.service_id) === 4 &&
        bedroom_count !== undefined &&
        Number(requestedBedroomCount) !== Number(current.bedroom_count)
      ) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(409).json({
          status: 'error',
          message: 'Jumlah kamar tidur tidak dapat diubah saat menunggu penawaran. Batalkan lalu buat permintaan baru.',
        });
      }

      let pricing;

      try {
        pricing = calculateEditedServicePricing(
          current.service_id,
          current,
          {
            bedroom_count,
            room_count,
            bathroom_count,
            kitchen_count,
            unit_count,
          }
        );
      } catch (error) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(
          error.code === 'INVALID_BOOKING_SNAPSHOT' ? 409 : 400
        ).json({
          status: 'error',
          message: error.message,
        });
      }

      const bedroomCount = pricing.bedroomCount;
      const houseSize = pricing.houseSize;
      const roomCount = pricing.roomCount;
      const bathroomCount = pricing.bathroomCount;
      const kitchenCount = pricing.kitchenCount;
      const unitCount = pricing.unitCount;
      const unitPriceSnapshot = pricing.unitPriceSnapshot;
      const unitDurationSnapshot = pricing.unitDurationSnapshot;
      const unitLabelSnapshot = pricing.unitLabelSnapshot;
      const servicePrice = pricing.servicePrice;
      const durationMinutes = pricing.durationMinutes;

      if (
        !isManualQuoteUnresolved &&
        !Number.isInteger(durationMinutes) ||
        (!isManualQuoteUnresolved && durationMinutes <= 0) ||
        (!isManualQuoteUnresolved && !Number.isFinite(servicePrice)) ||
        (!isManualQuoteUnresolved && servicePrice < 0)
      ) {
        throw new Error('Harga atau durasi pesanan tidak valid.');
      }

      if (!isManualQuoteUnresolved && selectedMinutes + durationMinutes > operatingEnd) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(400).json({
          status: 'error',
          message: 'Durasi layanan melewati jam operasional.',
        });
      }

      if (!isManualQuoteUnresolved) {
        const slots = generateTimeSlots(durationMinutes);

        if (!slots.includes(booking_time)) {
          await client.query('ROLLBACK');
          transactionStarted = false;

          return res.status(400).json({
            status: 'error',
            message: 'Waktu tersebut bukan pilihan jadwal yang valid.',
          });
        }
      }

      // Kunci tanggal lama dan baru agar pemeriksaan jadwal aman.
      const datesToLock = [
        ...new Set([current.booking_date, booking_date]),
      ].sort();

      for (const dateToLock of datesToLock) {
        await client.query(
          'SELECT pg_advisory_xact_lock(hashtext($1))',
          [dateToLock]
        );
      }

      if (!isManualQuoteUnresolved) {
        const existingBookings = await getExistingBookings(
          client,
          booking_date,
          bookingId
        );

        const availableSlots = filterAvailableSlots(
          generateTimeSlots(durationMinutes),
          durationMinutes,
          existingBookings
        );

        if (!availableSlots.includes(booking_time)) {
          await client.query('ROLLBACK');
          transactionStarted = false;

          return res.status(409).json({
            status: 'error',
            message: 'Jadwal sudah terisi atau bertabrakan dengan pesanan lain.',
          });
        }
      }

      let travelResult;
      try {
        travelResult = calculateTravelCost(latitude, longitude);
      } catch (error) {
        await client.query('ROLLBACK');
        transactionStarted = false;
        return res.status(400).json({
          status: 'error',
          message: error.code === 'OUT_OF_SERVICE_RANGE'
            ? error.message
            : 'Koordinat lokasi tidak valid.',
        });
      }
      const travelFee = travelResult.travelFee ?? 0;
      const totalPrice = isManualQuoteUnresolved ? 0 : servicePrice + travelFee;

      const confirmationStatus =
        travelResult.requiresStaffConfirmation
          ? 'pending'
          : 'not_required';

      const updatedBooking = await client.query(
        `UPDATE bookings
         SET
           address = $1,
           booking_date = $2,
           booking_time = $3,
           notes = $4,
           latitude = $5,
           longitude = $6,
           travel_distance_km = $7,
           travel_fee = $8,
           requires_staff_confirmation = $9,
           staff_confirmation_status = $10,
           bedroom_count = $11,
           house_size = $12,
           duration_minutes = $13,
           service_price = $14,
           room_count = $15,
           bathroom_count = $16,
           kitchen_count = $17,
            unit_count = $18,
            unit_price_snapshot = $19,
            unit_duration_snapshot = $20,
            unit_label_snapshot = $21,
           updated_at = CURRENT_TIMESTAMP
           WHERE id = $22 AND customer_id = $23
          RETURNING
            id,
            address,
            booking_date::TEXT AS booking_date,
            booking_time::TEXT AS booking_time,
            notes,
            bedroom_count,
            house_size,
            room_count,
            bathroom_count,
            kitchen_count,
            unit_count,
            unit_price_snapshot,
            unit_duration_snapshot,
            unit_label_snapshot,
            duration_minutes,
            service_price,
            travel_distance_km,
            travel_fee,
            requires_staff_confirmation,
            staff_confirmation_status`,
        [
          address.trim(),
          booking_date,
          booking_time,
          notes?.trim() || null,
          latitude,
          longitude,
          travelResult.distanceKm,
          travelFee,
          travelResult.requiresStaffConfirmation,
          confirmationStatus,
          bedroomCount,
          houseSize,
          durationMinutes,
          servicePrice,
          roomCount,
          bathroomCount,
          kitchenCount,
          unitCount,
          unitPriceSnapshot,
          unitDurationSnapshot,
          unitLabelSnapshot,
          bookingId,
          req.user.id,
        ]
      );

      const updatedPayment = await client.query(
        `UPDATE payments
         SET amount = $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE booking_id = $2
           AND payment_status = 'unpaid'
         RETURNING id`,
        [totalPrice, bookingId]
      );

      if (updatedPayment.rows.length === 0) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(409).json({
          status: 'error',
          message: 'Data pembayaran tidak dapat diperbarui.',
        });
      }

      await client.query('COMMIT');
      transactionStarted = false;

      // Beri tahu seluruh Staff bahwa Customer mengedit pesanan.
      const staffNotificationMessage = travelResult.requiresStaffConfirmation
        ? 'Customer mengubah pesanan #' + bookingId + '. Biaya perjalanan memerlukan konfirmasi Staff.'
        : 'Customer telah mengubah detail pesanan #' + bookingId + '.';

      await notifyAllStaff({
        bookingId: Number(bookingId),
        type: travelResult.requiresStaffConfirmation
          ? 'booking_edited_travel_confirmation'
          : 'booking_edited',
        title: travelResult.requiresStaffConfirmation
          ? 'Pesanan Diedit - Perlu Konfirmasi Biaya'
          : 'Pesanan Diperbarui Customer',
        message: staffNotificationMessage,
        data: {
          bookingId: Number(bookingId),
          screen: 'staff-bookings',
          requiresStaffConfirmation: travelResult.requiresStaffConfirmation,
        },
      });
      return res.status(200).json({
        status: 'success',
        message: 'Pesanan berhasil diperbarui.',
        data: {
          ...updatedBooking.rows[0],
          total_price: totalPrice,
        },
      });
    } catch (error) {
      if (transactionStarted) {
        await client.query('ROLLBACK');
      }

      console.error('Update customer booking error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan saat memperbarui pesanan.',
      });
    } finally {
      client.release();
    }
  }
);


// GET ALL BOOKINGS (STAFF ONLY)
router.get(
  '/',
  authenticateToken,
  authorizeRole('staff'),
  async (req, res) => {
    try {
      const result = await pool.query(

        `SELECT
          b.id,
          b.customer_id,
          u.name AS customer_name,
          u.email AS customer_email,
          u.phone_number AS customer_phone,
          u.profile_image AS customer_profile_image,
          b.service_id,
          b.service_name,
          b.service_price,
          b.address,
          b.booking_date::TEXT AS booking_date,
          b.booking_time::TEXT AS booking_time,
          b.notes,
          b.status,
          b.rejection_reason,
          b.created_at,
          b.bedroom_count,
          b.house_size,
          b.room_count,
          b.bathroom_count,
          b.kitchen_count,
          b.unit_count,
          b.unit_price_snapshot,
          b.unit_duration_snapshot,
          b.unit_label_snapshot,
          b.duration_minutes,
          b.latitude,
          b.longitude,
          b.travel_distance_km,
          b.travel_fee,
          b.requires_staff_confirmation,
          staff_confirmation_status,
          b.manual_quote_status,
          b.quoted_service_price,
          b.quoted_duration_minutes,
          p.payment_status,
          p.payment_method,
          p.amount AS total_price
         FROM bookings b
         JOIN users u ON u.id = b.customer_id
         LEFT JOIN payments p ON p.booking_id = b.id
         ORDER BY b.created_at DESC`

      );

      return res.status(200).json({
        status: 'success',
        message: 'Daftar pemesanan berhasil diambil.',
        data: result.rows,
      });
    } catch (error) {
      console.error('Get all bookings error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan pada server.',
      });
    }
  }
);


 // ACCEPT BOOKING (STAFF ONLY)
router.patch(
  '/:id/accept',
  authenticateToken,
  authorizeRole('staff'),
  async (req, res) => {
    const bookingId = Number(req.params.id);

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'ID pemesanan tidak valid.',
      });
    }

    try {
      const currentResult = await pool.query(
        `SELECT id, customer_id, service_id, bedroom_count,
                room_count, bathroom_count, kitchen_count,
                latitude, longitude
         FROM bookings
         WHERE id = $1`,
        [bookingId]
      );

      if (currentResult.rows.length === 0) {
        return res.status(404).json({
          status: 'error',
          message: 'Pemesanan tidak ditemukan atau sudah diproses.',
        });
      }

      const currentBooking = currentResult.rows[0];
      const limitError = getBookingTravelLimitError(currentBooking);
      if (limitError) {
        return res.status(400).json({ status: 'error', message: limitError });
      }

      const result = await pool.query(
        `UPDATE bookings
         SET status = 'accepted',
             staff_id = $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
           AND status = 'pending'
           AND (
             service_id = $3
             OR
             requires_staff_confirmation = false
             OR staff_confirmation_status = 'approved'
           )
           AND COALESCE(manual_quote_status, 'not_required') NOT IN ('pending', 'offered')
           AND service_id IS NOT DISTINCT FROM $6
           AND latitude IS NOT DISTINCT FROM $4
           AND longitude IS NOT DISTINCT FROM $5
           AND room_count IS NOT DISTINCT FROM $8
           AND bathroom_count IS NOT DISTINCT FROM $9
           AND kitchen_count IS NOT DISTINCT FROM $10
           AND (service_id <> 1 OR room_count BETWEEN 1 AND 10)
           AND (service_id <> 2 OR bathroom_count BETWEEN 1 AND 10)
           AND (service_id <> 3 OR kitchen_count BETWEEN 1 AND 10)
           AND (
             service_id <> $3
             OR (
               bedroom_count BETWEEN 1 AND 10
               AND bedroom_count IS NOT DISTINCT FROM $7
             )
           )
          RETURNING
            id,
            customer_id,
            staff_id,
            service_id,
            service_name,
            service_price,
            address,
            booking_date::TEXT AS booking_date,
            booking_time::TEXT AS booking_time,
            notes,
            status,
            rejection_reason,
            created_at,
            updated_at,
            bedroom_count,
            house_size,
            room_count,
            bathroom_count,
            kitchen_count,
             unit_count,
             unit_price_snapshot,
             unit_duration_snapshot,
             unit_label_snapshot,
            duration_minutes,
            latitude,
            longitude,
            travel_distance_km,
            travel_fee,
            requires_staff_confirmation,
            staff_confirmation_status`,
        [
          req.user.id,
          bookingId,
          BOOKING_CONFIG.HOUSE_CLEANING_SERVICE_ID,
          currentBooking.latitude,
          currentBooking.longitude,
          currentBooking.service_id,
          currentBooking.bedroom_count,
          currentBooking.room_count,
          currentBooking.bathroom_count,
          currentBooking.kitchen_count,
        ]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          status: 'error',
          message: 'Pemesanan tidak ditemukan atau sudah diproses.',
        });
      }

      // Beri tahu Customer bahwa pesanan telah diterima Staff.
      await createNotification({
        userId: result.rows[0].customer_id,
        bookingId: result.rows[0].id,
        type: 'booking_accepted',
        title: 'Pesanan Diterima',
        message: 'Pesanan Anda untuk layanan ' + result.rows[0].service_name + ' telah diterima Staff.',
        data: {
          bookingId: result.rows[0].id,
          screen: 'customer-orders',
        },
      });

      return res.status(200).json({
        status: 'success',
        message: 'Pemesanan berhasil diterima.',
        data: result.rows[0],
      });
    } catch (error) {
      console.error('Accept booking error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan pada server.',
      });
    }
  }
);


 // REJECT BOOKING (STAFF ONLY)
router.patch(
  '/:id/reject',
  authenticateToken,
  authorizeRole('staff'),
  async (req, res) => {
    const bookingId = Number(req.params.id);
    const { rejection_reason } = req.body;

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'ID pemesanan tidak valid.',
      });
    }

    if (
      typeof rejection_reason !== 'string' ||
      rejection_reason.trim() === ''
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Alasan penolakan wajib diisi.',
      });
    }

    try {
      const result = await pool.query(
        `UPDATE bookings
         SET status = 'rejected',
             rejection_reason = $1,
             manual_quote_status = CASE
               WHEN manual_quote_status IN ('pending', 'offered') THEN 'rejected'
               ELSE manual_quote_status
             END,
             staff_confirmation_status = CASE
               WHEN requires_staff_confirmation = true
               THEN 'rejected'
               ELSE staff_confirmation_status
             END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
           AND status = 'pending'
         RETURNING
           id,
           customer_id,
           staff_id,
           service_id,
           service_name,
           service_price,
           address,
           booking_date::TEXT AS booking_date,
           booking_time::TEXT AS booking_time,
           notes,
           status,
           rejection_reason,
           created_at,
           updated_at,
            bedroom_count,
            house_size,
            room_count,
            bathroom_count,
            kitchen_count,
             unit_count,
             unit_price_snapshot,
             unit_duration_snapshot,
             unit_label_snapshot,
            duration_minutes,
           latitude,
           longitude,
           travel_distance_km,
           travel_fee,
           requires_staff_confirmation,
           staff_confirmation_status`,
        [rejection_reason.trim(), bookingId]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          status: 'error',
          message: 'Pemesanan tidak ditemukan atau sudah diproses.',
        });
      }

      // Beri tahu Customer bahwa pesanan ditolak beserta alasannya.
      await createNotification({
        userId: result.rows[0].customer_id,
        bookingId: result.rows[0].id,
        type: 'booking_rejected',
        title: 'Pesanan Ditolak',
        message: 'Pesanan Anda ditolak. Alasan: ' + result.rows[0].rejection_reason,
        data: {
          bookingId: result.rows[0].id,
          screen: 'customer-orders',
        },
      });

      return res.status(200).json({
        status: 'success',
        message: 'Pemesanan berhasil ditolak.',
        data: result.rows[0],
      });
    } catch (error) {
      console.error('Reject booking error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan pada server.',
      });
    }
  }
);


 // START BOOKING (STAFF ONLY)
router.patch(
  '/:id/start',
  authenticateToken,
  authorizeRole('staff'),
  async (req, res) => {
    const bookingId = Number(req.params.id);

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'ID pemesanan tidak valid.',
      });
    }

    try {
      const currentResult = await pool.query(
        `SELECT service_id, bedroom_count, room_count, bathroom_count,
                kitchen_count, latitude, longitude
         FROM bookings
         WHERE id = $1 AND staff_id = $2 AND status = 'accepted'`,
        [bookingId, req.user.id]
      );

      if (currentResult.rows.length === 0) {
        return res.status(404).json({
          status: 'error',
          message: 'Pemesanan tidak ditemukan, bukan tugas Anda, atau belum dapat dimulai.',
        });
      }

      const currentBooking = currentResult.rows[0];
      const limitError = getBookingTravelLimitError(currentBooking);
      if (limitError) {
        return res.status(400).json({ status: 'error', message: limitError });
      }

      const result = await pool.query(
        `UPDATE bookings
         SET status = 'in_progress',
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
           AND staff_id = $2
           AND status = 'accepted'
           AND service_id IS NOT DISTINCT FROM $6
           AND latitude IS NOT DISTINCT FROM $4
           AND longitude IS NOT DISTINCT FROM $5
           AND room_count IS NOT DISTINCT FROM $8
           AND bathroom_count IS NOT DISTINCT FROM $9
           AND kitchen_count IS NOT DISTINCT FROM $10
           AND (service_id <> 1 OR room_count BETWEEN 1 AND 10)
           AND (service_id <> 2 OR bathroom_count BETWEEN 1 AND 10)
           AND (service_id <> 3 OR kitchen_count BETWEEN 1 AND 10)
           AND (
             service_id <> $3
             OR (
               bedroom_count BETWEEN 1 AND 10
               AND bedroom_count IS NOT DISTINCT FROM $7
             )
           )
         RETURNING
           id,
           customer_id,
           staff_id,
           service_id,
           service_name,
           service_price,
           address,
           booking_date::TEXT AS booking_date,
           booking_time::TEXT AS booking_time,
           notes,
           status,
           rejection_reason,
           created_at,
           updated_at,
            bedroom_count,
            house_size,
            room_count,
            bathroom_count,
            kitchen_count,
             unit_count,
             unit_price_snapshot,
             unit_duration_snapshot,
             unit_label_snapshot,
            duration_minutes,
           latitude,
           longitude,
           travel_distance_km,
           travel_fee,
           requires_staff_confirmation,
           staff_confirmation_status`,
         [
           bookingId,
           req.user.id,
           BOOKING_CONFIG.HOUSE_CLEANING_SERVICE_ID,
           currentBooking.latitude,
           currentBooking.longitude,
           currentBooking.service_id,
           currentBooking.bedroom_count,
           currentBooking.room_count,
           currentBooking.bathroom_count,
           currentBooking.kitchen_count,
         ]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          status: 'error',
          message: 'Pemesanan tidak ditemukan, bukan tugas Anda, atau belum dapat dimulai.',
        });
      }

      // Beri tahu Customer bahwa Staff sudah memulai pekerjaan.
      await createNotification({
        userId: result.rows[0].customer_id,
        bookingId: result.rows[0].id,
        type: 'booking_started',
        title: 'Pekerjaan Dimulai',
        message: 'Staff telah memulai pekerjaan layanan ' + result.rows[0].service_name + '.',
        data: {
          bookingId: result.rows[0].id,
          screen: 'customer-orders',
        },
      });

      return res.status(200).json({
        status: 'success',
        message: 'Pekerjaan berhasil dimulai.',
        data: result.rows[0],
      });
    } catch (error) {
      console.error('Start booking error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan pada server.',
      });
    }
  }
);


 // COMPLETE BOOKING (STAFF ONLY)
router.patch(
  '/:id/complete',
  authenticateToken,
  authorizeRole('staff'),
  async (req, res) => {
    const bookingId = Number(req.params.id);

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'ID pemesanan tidak valid.',
      });
    }

    try {
      const currentResult = await pool.query(
        `SELECT service_id, bedroom_count, room_count, bathroom_count,
                kitchen_count, latitude, longitude
         FROM bookings
         WHERE id = $1 AND staff_id = $2 AND status = 'in_progress'`,
        [bookingId, req.user.id]
      );

      if (currentResult.rows.length === 0) {
        return res.status(404).json({
          status: 'error',
          message: 'Pemesanan tidak ditemukan, bukan tugas Anda, atau belum dapat diselesaikan.',
        });
      }

      const currentBooking = currentResult.rows[0];
      const limitError = getBookingTravelLimitError(currentBooking);
      if (limitError) {
        return res.status(400).json({ status: 'error', message: limitError });
      }

      const result = await pool.query(
        `UPDATE bookings
         SET status = 'completed',
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
           AND staff_id = $2
           AND status = 'in_progress'
           AND service_id IS NOT DISTINCT FROM $6
           AND latitude IS NOT DISTINCT FROM $4
           AND longitude IS NOT DISTINCT FROM $5
           AND room_count IS NOT DISTINCT FROM $8
           AND bathroom_count IS NOT DISTINCT FROM $9
           AND kitchen_count IS NOT DISTINCT FROM $10
           AND (service_id <> 1 OR room_count BETWEEN 1 AND 10)
           AND (service_id <> 2 OR bathroom_count BETWEEN 1 AND 10)
           AND (service_id <> 3 OR kitchen_count BETWEEN 1 AND 10)
           AND (
             service_id <> $3
             OR (
               bedroom_count BETWEEN 1 AND 10
               AND bedroom_count IS NOT DISTINCT FROM $7
             )
           )
         RETURNING
           id,
           customer_id,
           staff_id,
           service_id,
           service_name,
           service_price,
           address,
           booking_date::TEXT AS booking_date,
           booking_time::TEXT AS booking_time,
           notes,
           status,
           rejection_reason,
           created_at,
           updated_at,
            bedroom_count,
            house_size,
            room_count,
            bathroom_count,
            kitchen_count,
            duration_minutes,
           latitude,
           longitude,
           travel_distance_km,
           travel_fee,
           requires_staff_confirmation,
           staff_confirmation_status`,
         [
           bookingId,
           req.user.id,
           BOOKING_CONFIG.HOUSE_CLEANING_SERVICE_ID,
           currentBooking.latitude,
           currentBooking.longitude,
           currentBooking.service_id,
           currentBooking.bedroom_count,
           currentBooking.room_count,
           currentBooking.bathroom_count,
           currentBooking.kitchen_count,
         ]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          status: 'error',
          message: 'Pemesanan tidak ditemukan, bukan tugas Anda, atau belum dapat diselesaikan.',
        });
      }

      // Beri tahu Customer bahwa pekerjaan sudah selesai.
      await createNotification({
        userId: result.rows[0].customer_id,
        bookingId: result.rows[0].id,
        type: 'booking_completed',
        title: 'Pekerjaan Selesai',
        message: 'Pekerjaan layanan ' + result.rows[0].service_name + ' telah selesai. Silakan lakukan pembayaran tunai kepada Staff.',
        data: {
          bookingId: result.rows[0].id,
          screen: 'customer-orders',
        },
      });

      return res.status(200).json({
        status: 'success',
        message: 'Pekerjaan berhasil diselesaikan.',
        data: result.rows[0],
      });
    } catch (error) {
      console.error('Complete booking error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan pada server.',
      });
    }
  }
);


// CONFIRM CASH PAYMENT (STAFF ONLY)
router.patch(
  '/:id/confirm-payment',
  authenticateToken,
  authorizeRole('staff'),
  async (req, res) => {
    const bookingId = Number(req.params.id);

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'ID pemesanan tidak valid.',
      });
    }

    const client = await pool.connect();
    let transactionStarted = false;

    try {
      await client.query('BEGIN');
      transactionStarted = true;

      const currentResult = await client.query(
        `SELECT
           b.id,
           b.customer_id,
           b.staff_id,
           b.status,
           b.service_id,
           b.bedroom_count,
           b.room_count,
           b.bathroom_count,
           b.kitchen_count,
           b.latitude,
           b.longitude,
           p.id AS payment_id,
           p.amount,
           p.payment_method,
           p.payment_status
         FROM bookings b
         INNER JOIN payments p ON p.booking_id = b.id
         WHERE b.id = $1
           AND b.staff_id = $2
           AND b.status = 'completed'
           AND p.payment_status = 'unpaid'
         FOR UPDATE OF b, p`,
        [bookingId, req.user.id]
      );

      if (currentResult.rows.length === 0) {
        await client.query('ROLLBACK');
        transactionStarted = false;
        return res.status(404).json({
          status: 'error',
          message:
            'Pembayaran tidak ditemukan, bukan tugas Anda, pekerjaan belum selesai, atau pembayaran sudah dikonfirmasi.',
        });
      }

      const booking = currentResult.rows[0];
      const limitError = getBookingTravelLimitError(booking);
      if (limitError) {
        await client.query('ROLLBACK');
        transactionStarted = false;
        return res.status(400).json({ status: 'error', message: limitError });
      }

      const result = await client.query(
        `UPDATE payments p
         SET payment_status = 'paid',
             confirmed_by = $1,
             paid_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         FROM bookings b
         WHERE p.id = $3
           AND p.booking_id = b.id
           AND b.id = $2
           AND b.staff_id = $1
           AND b.status = 'completed'
           AND p.payment_status = 'unpaid'
           AND b.service_id IS NOT DISTINCT FROM $4
           AND b.bedroom_count IS NOT DISTINCT FROM $5
           AND b.latitude IS NOT DISTINCT FROM $6
           AND b.longitude IS NOT DISTINCT FROM $7
           AND b.room_count IS NOT DISTINCT FROM $8
           AND b.bathroom_count IS NOT DISTINCT FROM $9
           AND b.kitchen_count IS NOT DISTINCT FROM $10
           AND (b.service_id <> 1 OR b.room_count BETWEEN 1 AND 10)
           AND (b.service_id <> 2 OR b.bathroom_count BETWEEN 1 AND 10)
           AND (b.service_id <> 3 OR b.kitchen_count BETWEEN 1 AND 10)
         RETURNING
           p.id,
           p.booking_id,
           b.customer_id,
           p.amount,
           p.payment_method,
           p.payment_status,
           p.confirmed_by,
           p.paid_at,
           p.created_at,
           p.updated_at`,
        [
          req.user.id,
          bookingId,
          booking.payment_id,
          booking.service_id,
          booking.bedroom_count,
          booking.latitude,
          booking.longitude,
          booking.room_count,
          booking.bathroom_count,
          booking.kitchen_count,
        ]
      );

      if (result.rows.length === 0) {
        await client.query('ROLLBACK');
        transactionStarted = false;
        return res.status(409).json({
          status: 'error',
          message: 'Data pembayaran atau pemesanan berubah. Muat ulang pesanan.',
        });
      }

      await client.query('COMMIT');
      transactionStarted = false;

      // Beri tahu Customer bahwa pembayaran tunai sudah dikonfirmasi.
      await createNotification({
        userId: result.rows[0].customer_id,
        bookingId: result.rows[0].booking_id,
        type: 'payment_confirmed',
        title: 'Pembayaran Dikonfirmasi',
        message: 'Pembayaran tunai sebesar Rp' + Number(result.rows[0].amount).toLocaleString('id-ID') + ' telah dikonfirmasi oleh Staff.',
        data: {
          bookingId: result.rows[0].booking_id,
          screen: 'customer-orders',
        },
      });
      return res.status(200).json({
        status: 'success',
        message: 'Pembayaran tunai berhasil dikonfirmasi.',
        data: result.rows[0],
      });
    } catch (error) {
      if (transactionStarted) {
        try { await client.query('ROLLBACK'); } catch {}
      }
      console.error('Confirm payment error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan saat mengonfirmasi pembayaran.',
      });
    } finally {
      client.release();
    }
  }
);


// CONFIRM TRAVEL FEE (STAFF ONLY)
router.patch(
  '/:id/confirm-travel',
  authenticateToken,
  authorizeRole('staff'),
  async (req, res) => {
    const bookingId = Number(req.params.id);
    const { travel_fee } = req.body;

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'ID pemesanan tidak valid.',
      });
    }

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const bookingResult = await client.query(
        `SELECT
           id,
           customer_id,
           service_id,
           bedroom_count,
           room_count,
           bathroom_count,
           kitchen_count,
           service_price,
           status,
           manual_quote_status,
           latitude,
           longitude,
           requires_staff_confirmation,
           staff_confirmation_status
         FROM bookings
         WHERE id = $1
         FOR UPDATE`,
        [bookingId]
      );

      if (bookingResult.rows.length === 0) {
        await client.query('ROLLBACK');

        return res.status(404).json({
          status: 'error',
          message: 'Pemesanan tidak ditemukan.',
        });
      }

      const booking = bookingResult.rows[0];
      const isHouseService =
        Number(booking.service_id) === BOOKING_CONFIG.HOUSE_CLEANING_SERVICE_ID;

      const limitError = getBookingTravelLimitError(booking);
      if (limitError) {
        await client.query('ROLLBACK');
        return res.status(400).json({ status: 'error', message: limitError });
      }

      const requestedTravelFee = Number(travel_fee);
      if (
        !isHouseService &&
        (travel_fee === undefined ||
          travel_fee === null ||
          travel_fee === '' ||
          !Number.isSafeInteger(requestedTravelFee) ||
          requestedTravelFee < 0)
      ) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          status: 'error',
          message: 'Biaya perjalanan harus berupa bilangan bulat nol atau lebih.',
        });
      }

      let calculatedTravel;
      try {
        calculatedTravel = calculateTravelCost(
          Number(booking.latitude),
          Number(booking.longitude)
        );
      } catch (error) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          status: 'error',
          message: error.code === 'OUT_OF_SERVICE_RANGE'
            ? error.message
            : 'Koordinat lokasi pada pesanan tidak valid.',
        });
      }

      if (!isHouseService && !calculatedTravel.requiresStaffConfirmation) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          status: 'error',
          message: 'Konfirmasi Staff tidak tersedia. Jarak layanan maksimal 15 km dari pusat layanan.',
        });
      }

      const confirmationAlreadyProcessed =
        booking.staff_confirmation_status === 'approved' ||
        booking.staff_confirmation_status === 'rejected';
      if (
        booking.status !== 'pending' ||
        (isHouseService
          ? confirmationAlreadyProcessed
          : booking.requires_staff_confirmation !== true ||
            booking.staff_confirmation_status !== 'pending')
      ) {
        await client.query('ROLLBACK');

        return res.status(400).json({
          status: 'error',
          message: 'Pemesanan tidak memerlukan konfirmasi atau sudah diproses.',
        });
      }

      const manualQuoteUnresolved =
        booking.manual_quote_status === 'pending' ||
        booking.manual_quote_status === 'offered';
      const travelFee = isHouseService
        ? calculatedTravel.travelFee
        : requestedTravelFee;
      const totalPrice = Number(booking.service_price) + travelFee;
      const paymentAmount = manualQuoteUnresolved ? 0 : totalPrice;

      const updateBooking = await client.query(
        `UPDATE bookings
         SET travel_fee = $1,
             staff_confirmation_status = 'approved',
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
           AND service_id IS NOT DISTINCT FROM $3
           AND bedroom_count IS NOT DISTINCT FROM $4
           AND latitude IS NOT DISTINCT FROM $5
           AND longitude IS NOT DISTINCT FROM $6
           AND room_count IS NOT DISTINCT FROM $9
           AND bathroom_count IS NOT DISTINCT FROM $10
           AND kitchen_count IS NOT DISTINCT FROM $11
           AND (service_id <> 1 OR room_count BETWEEN 1 AND 10)
           AND (service_id <> 2 OR bathroom_count BETWEEN 1 AND 10)
           AND (service_id <> 3 OR kitchen_count BETWEEN 1 AND 10)
           AND status = 'pending'
           AND requires_staff_confirmation IS NOT DISTINCT FROM $7
           AND staff_confirmation_status IS NOT DISTINCT FROM $8
         RETURNING id, travel_fee, staff_confirmation_status`,
        [
          travelFee,
          bookingId,
          booking.service_id,
          booking.bedroom_count,
          booking.latitude,
          booking.longitude,
          booking.requires_staff_confirmation,
          booking.staff_confirmation_status,
          booking.room_count,
          booking.bathroom_count,
          booking.kitchen_count,
        ]
      );

      if (updateBooking.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          status: 'error',
          message: 'Data pemesanan berubah atau konfirmasi sudah diproses. Muat ulang pesanan.',
        });
      }

      const updatePayment = await client.query(
        `UPDATE payments
         SET amount = $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE booking_id = $2
           AND payment_status = 'unpaid'
         RETURNING id, amount, payment_status`,
        [paymentAmount, bookingId]
      );

      if (updatePayment.rows.length === 0) {
        throw new Error('Pembayaran tidak ditemukan atau sudah diproses.');
      }

      await client.query('COMMIT');

      // Beri tahu Customer bahwa biaya perjalanan sudah disetujui.
      await createNotification({
        userId: booking.customer_id,
        bookingId: bookingId,
        type: 'travel_fee_approved',
        title: 'Biaya Perjalanan Dikonfirmasi',
        message: manualQuoteUnresolved
          ? 'Biaya perjalanan sebesar Rp' + travelFee.toLocaleString('id-ID') + ' disetujui. Harga layanan masih menunggu penawaran Staff, jadi total belum final.'
          : 'Biaya perjalanan sebesar Rp' + travelFee.toLocaleString('id-ID') + ' disetujui. Total pembayaran Anda sekarang Rp' + totalPrice.toLocaleString('id-ID') + '.',
        data: {
          bookingId: bookingId,
          screen: 'customer-orders',
        },
      });
      return res.status(200).json({
        status: 'success',
        message: 'Biaya perjalanan berhasil disetujui.',
        data: {
          booking_id: bookingId,
          travel_fee: updateBooking.rows[0].travel_fee,
          staff_confirmation_status:
            updateBooking.rows[0].staff_confirmation_status,
          total_price: manualQuoteUnresolved ? null : totalPrice,
          payment: updatePayment.rows[0],
        },
      });
    } catch (error) {
      await client.query('ROLLBACK');

      console.error('Confirm travel error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan saat menyetujui biaya perjalanan.',
      });
    } finally {
      client.release();
    }
  }
);



module.exports = router;
