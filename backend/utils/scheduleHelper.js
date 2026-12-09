
const BOOKING_CONFIG = require('../config/bookingConfig');
const BUFFER_MINUTES = 30;

function generateTimeSlots(durationMinutes) {
  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes <= 0
  ) {
    throw new Error('Durasi layanan tidak valid.');
  }

  const [startHour, startMinute] =
    BOOKING_CONFIG.OPERATING_HOURS.START.split(':').map(Number);

  const [endHour, endMinute] =
    BOOKING_CONFIG.OPERATING_HOURS.END.split(':').map(Number);

  const startMinutes = startHour * 60 + startMinute;
  const endMinutes = endHour * 60 + endMinute;

  const slots = [];

  for (
    let time = startMinutes;
    time + durationMinutes <= endMinutes;
    time += BOOKING_CONFIG.SLOT_INTERVAL_MINUTES
  ) {
    const hour = Math.floor(time / 60);
    const minute = time % 60;

    slots.push(
      `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
    );
  }

  return slots;
}

function filterAvailableSlots(slots, durationMinutes, existingBookings) {
  return slots.filter((slot) => {
    const [hour, minute] = slot.split(':').map(Number);
    const slotStart = hour * 60 + minute;
    const slotEnd = slotStart + durationMinutes;

    const hasConflict = existingBookings.some((booking) => {
      const [bookingHour, bookingMinute] =
        booking.booking_time.slice(0, 5).split(':').map(Number);

      const bookingStart = bookingHour * 60 + bookingMinute;
      const bookingEnd =
        bookingStart + Number(booking.duration_minutes);

      const candidateEndWithBuffer =
        slotEnd + BUFFER_MINUTES;

      const existingEndWithBuffer =
        bookingEnd + BUFFER_MINUTES;

      return (
        slotStart < existingEndWithBuffer &&
        candidateEndWithBuffer > bookingStart
      );
    });

    return !hasConflict;
  });
}


async function getExistingBookings(client, bookingDate, excludeBookingId = null) {
  const result = await client.query(
    `SELECT
       booking_time::TEXT AS booking_time,
       duration_minutes
     FROM bookings
     WHERE booking_date = $1
       AND status NOT IN ('rejected', 'cancelled')
       AND COALESCE(manual_quote_status, 'not_required') NOT IN ('pending', 'offered')
       AND ($2::BIGINT IS NULL OR id <> $2)
     ORDER BY booking_time ASC`,
    [bookingDate, excludeBookingId]
  );

  return result.rows;
}


module.exports = {
  generateTimeSlots,
  filterAvailableSlots,
  getExistingBookings,
};
