
const BOOKING_CONFIG = require('./bookingConfig');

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

  if (Number.isFinite(maximumDistance) && distanceKm > maximumDistance) {
    const error = new Error(
      'Maaf, lokasi Anda berada di luar jangkauan layanan CleanService. Jarak maksimal layanan adalah 15 km.'
    );
    error.code = 'OUT_OF_SERVICE_RANGE';
    throw error;
  }

  const travelRule = BOOKING_CONFIG.TRAVEL_FEE_RULES.find(
    (rule) => distanceKm <= rule.maxDistance
  );

  if (!travelRule) {
    throw new Error('Aturan biaya perjalanan tidak ditemukan untuk jarak ini.');
  }

  return {
    distanceKm,
    travelFee: travelRule.fee,
    requiresStaffConfirmation: false,
  };
}

module.exports = {
  calculateTravelFee,
};
