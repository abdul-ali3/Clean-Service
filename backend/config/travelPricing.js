
const BOOKING_CONFIG = require('./bookingConfig');

function calculateTravelFee(distanceKm) {
  if (
    typeof distanceKm !== 'number' ||
    !Number.isFinite(distanceKm) ||
    distanceKm < 0
  ) {
    throw new Error('Jarak perjalanan tidak valid.');
  }

  const travelRule = BOOKING_CONFIG.TRAVEL_FEE_RULES.find(
    (rule) => distanceKm <= rule.maxDistance
  );

  if (!travelRule) {
    return {
      distanceKm,
      travelFee: null,
      requiresStaffConfirmation: true,
    };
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
