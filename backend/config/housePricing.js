const BOOKING_CONFIG = require('./bookingConfig');

function calculateHousePricing(bedroomCount) {
  if (!Number.isInteger(bedroomCount) || bedroomCount < 1) {
    throw new Error('Jumlah kamar tidur tidak valid.');
  }

  if (bedroomCount > 10) {
    throw new Error(
      'Rumah dengan lebih dari 10 kamar tidur harus menghubungi Staff.'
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
  if (!Number.isSafeInteger(bedroomCount) || bedroomCount <= 10) {
    throw new Error('Estimasi khusus hanya berlaku untuk rumah di atas 10 kamar tidur.');
  }

  const rules = BOOKING_CONFIG.HOUSE_SIZE_RULES;
  const lastRule = rules[rules.length - 1];
  const previousRule = rules[rules.length - 2];
  if (!lastRule || !previousRule || lastRule.maxBedrooms <= previousRule.maxBedrooms) {
    throw new Error('Aturan estimasi rumah belum lengkap.');
  }

  const bedroomsPerStep = lastRule.maxBedrooms - previousRule.maxBedrooms;
  const pricePerBedroom = (lastRule.price - previousRule.price) / bedroomsPerStep;
  const minutesPerBedroom = (lastRule.duration - previousRule.duration) / bedroomsPerStep;
  const extraBedrooms = bedroomCount - lastRule.maxBedrooms;

  return {
    bedroomCount,
    houseSize: null,
    servicePrice: lastRule.price + extraBedrooms * pricePerBedroom,
    durationMinutes: lastRule.duration + extraBedrooms * minutesPerBedroom,
  };
}

module.exports = {
  calculateHousePricing,
  calculateManualHouseQuoteEstimate,
};
