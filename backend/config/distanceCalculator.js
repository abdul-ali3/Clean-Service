
const EARTH_RADIUS_KM = 6371;

function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const coordinates = [lat1, lon1, lat2, lon2];

  if (
    !coordinates.every(
      (value) => typeof value === 'number' && Number.isFinite(value)
    ) ||
    lat1 < -90 ||
    lat1 > 90 ||
    lat2 < -90 ||
    lat2 > 90 ||
    lon1 < -180 ||
    lon1 > 180 ||
    lon2 < -180 ||
    lon2 > 180
  ) {
    throw new Error('Koordinat GPS tidak valid.');
  }

  const toRadians = (degrees) => (degrees * Math.PI) / 180;

  const latitudeDifference = toRadians(lat2 - lat1);
  const longitudeDifference = toRadians(lon2 - lon1);

  const a =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(longitudeDifference / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  // Keep full precision for range validation and tariff selection.
  // Round only in the presentation layer.
  return EARTH_RADIUS_KM * c;
}

module.exports = {
  calculateDistanceKm,
};
