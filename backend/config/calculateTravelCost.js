
const BOOKING_CONFIG = require('./bookingConfig');
const { calculateDistanceKm } = require('./distanceCalculator');
const { calculateTravelFee } = require('./travelPricing');

function calculateTravelCost(latitude, longitude) {
  const center = BOOKING_CONFIG.CENTER_COORDINATES;

  const distanceKm = calculateDistanceKm(
    center.LATITUDE,
    center.LONGITUDE,
    latitude,
    longitude
  );

  const travelResult = calculateTravelFee(distanceKm);

  return {
    latitude,
    longitude,
    distanceKm: travelResult.distanceKm,
    travelFee: travelResult.travelFee,
    requiresStaffConfirmation:
      travelResult.requiresStaffConfirmation,
  };
}

module.exports = {
  calculateTravelCost,
};
