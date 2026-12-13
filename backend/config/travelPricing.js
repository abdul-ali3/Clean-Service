
const BOOKING_CONFIG = require('./bookingConfig');

// 1e-9 km (one micrometre) only absorbs Haversine floating point noise at 15 km.
const DISTANCE_BOUNDARY_TOLERANCE_KM = 1e-9;

function calculateTravelFee(distanceKm) {
  if (
    typeof distanceKm !== 'number' ||
    !Number.isFinite(distanceKm) ||
    distanceKm < 0
  ) {
    throw new Error('Jarak perjalanan tidak valid.');
  }

  const maximumDistance =
    BOOKING_CONFIG.TRAVEL_FEE_RULES[
      BOOKING_CONFIG.TRAVEL_FEE_RULES.length - 1
    ]?.maxDistance;

  const normalizedDistanceKm =
    Number.isFinite(maximumDistance) &&
    distanceKm > maximumDistance &&
    distanceKm <= maximumDistance + DISTANCE_BOUNDARY_TOLERANCE_KM
      ? maximumDistance
      : distanceKm;

  if (Number.isFinite(maximumDistance) && normalizedDistanceKm > maximumDistance) {
    const error = new Error(
      'Booking ditolak. Jarak lokasi layanan maksimal 15 km dari pusat layanan.'
    );
    error.code = 'OUT_OF_SERVICE_RANGE';
    throw error;
  }

  const travelRule = BOOKING_CONFIG.TRAVEL_FEE_RULES.find(
    (rule) => normalizedDistanceKm <= rule.maxDistance
  );

  if (!travelRule) {
    throw new Error('Aturan biaya perjalanan tidak ditemukan untuk jarak ini.');
  }

  return {
    distanceKm: normalizedDistanceKm,
    travelFee: travelRule.fee,
    requiresStaffConfirmation: false,
  };
}

module.exports = {
  calculateTravelFee,
};
