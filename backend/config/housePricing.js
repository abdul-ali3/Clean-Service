const BOOKING_CONFIG = require('./bookingConfig');

function calculateHousePricing(bedroomCount) {
  if (!Number.isInteger(bedroomCount) || bedroomCount < 1) {
    throw new Error('Jumlah kamar tidur tidak valid.');
  }

  if (bedroomCount > 10) {
    throw new Error(
      'Maaf, layanan CleanService hanya menerima maksimal 10 kamar tidur. Silakan sesuaikan jumlah kamar Anda.'
    );
  }

  const houseRule = BOOKING_CONFIG.HOUSE_SIZE_RULES.find(
    (rule) =>
      bedroomCount >= rule.minBedrooms &&
      bedroomCount <= rule.maxBedrooms
  );

  if (!houseRule) {
    throw new Error('Aturan harga rumah tidak ditemukan.');
  }

  return {
    bedroomCount,
    houseSize: houseRule.size,
    servicePrice: houseRule.price,
    durationMinutes: houseRule.duration,
  };
}

function calculateManualHouseQuoteEstimate(bedroomCount) {
  return calculateHousePricing(bedroomCount);
}

module.exports = {
  calculateHousePricing,
  calculateManualHouseQuoteEstimate,
};
