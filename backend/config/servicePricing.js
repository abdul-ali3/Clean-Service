const { calculateHousePricing } = require('./housePricing');

function getRequiredCount(value, label) {
  const count =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;

  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`Jumlah ${label} wajib berupa bilangan bulat minimal 1.`);
  }

  return count;
}

function calculateServicePricing(service, quantities = {}) {
  const serviceId = Number(service.id);
  const unitPrice = Number(service.price);
  const unitDuration = Number(service.duration_minutes);

  if (
    !Number.isFinite(unitPrice) ||
    unitPrice < 0 ||
    !Number.isInteger(unitDuration) ||
    unitDuration <= 0
  ) {
    throw new Error('Harga atau durasi layanan tidak valid.');
  }

  const result = {
    servicePrice: unitPrice,
    durationMinutes: unitDuration,
    bedroomCount: null,
    houseSize: null,
    roomCount: null,
    bathroomCount: null,
    kitchenCount: null,
  };

  if (serviceId === 1) {
    result.roomCount = getRequiredCount(
      quantities.room_count,
      'kamar'
    );
    result.servicePrice *= result.roomCount;
    result.durationMinutes *= result.roomCount;
  } else if (serviceId === 2) {
    result.bathroomCount = getRequiredCount(
      quantities.bathroom_count,
      'kamar mandi'
    );
    result.servicePrice *= result.bathroomCount;
    result.durationMinutes *= result.bathroomCount;
  } else if (serviceId === 3) {
    result.kitchenCount = getRequiredCount(
      quantities.kitchen_count,
      'dapur'
    );
    result.servicePrice *= result.kitchenCount;
    result.durationMinutes *= result.kitchenCount;
  } else if (serviceId === 4) {
    const bedroomCount = getRequiredCount(
      quantities.bedroom_count,
      'kamar tidur'
    );

    const housePricing = calculateHousePricing(bedroomCount);

    result.bedroomCount = housePricing.bedroomCount;
    result.houseSize = housePricing.houseSize;
    result.servicePrice = housePricing.servicePrice;
    result.durationMinutes = housePricing.durationMinutes;
  } else if (serviceId !== 5) {
    throw new Error('Layanan tidak memiliki aturan harga dan durasi.');
  }

  return result;
}

function calculateEditedServicePricing(serviceIdValue, snapshot, quantities = {}) {
  const serviceId = Number(serviceIdValue);
  const servicePrice = Number(snapshot?.service_price);
  const durationMinutes = Number(snapshot?.duration_minutes);

  if (
    !Number.isFinite(servicePrice) ||
    servicePrice < 0 ||
    !Number.isInteger(durationMinutes) ||
    durationMinutes <= 0
  ) {
    const error = new Error('Snapshot harga atau durasi booking tidak valid.');
    error.code = 'INVALID_BOOKING_SNAPSHOT';
    throw error;
  }

  const pricingSnapshot = {
    servicePrice,
    durationMinutes,
    bedroomCount: snapshot.bedroom_count ?? null,
    houseSize: snapshot.house_size ?? null,
    roomCount: snapshot.room_count ?? null,
    bathroomCount: snapshot.bathroom_count ?? null,
    kitchenCount: snapshot.kitchen_count ?? null,
  };

  if (serviceId === 4) {
    if (quantities.bedroom_count === undefined) {
      return pricingSnapshot;
    }

    const requestedBedrooms = getRequiredCount(
      quantities.bedroom_count,
      'kamar tidur'
    );

    if (
      snapshot.bedroom_count !== null &&
      snapshot.bedroom_count !== undefined &&
      requestedBedrooms === Number(snapshot.bedroom_count)
    ) {
      return pricingSnapshot;
    }

    return {
      ...pricingSnapshot,
      ...calculateHousePricing(requestedBedrooms),
    };
  }

  const quantityRules = {
    1: { field: 'room_count', result: 'roomCount', label: 'kamar' },
    2: { field: 'bathroom_count', result: 'bathroomCount', label: 'kamar mandi' },
    3: { field: 'kitchen_count', result: 'kitchenCount', label: 'dapur' },
  };
  const quantityRule = quantityRules[serviceId];

  if (!quantityRule) {
    if (serviceId === 5) return pricingSnapshot;
    throw new Error('Layanan tidak memiliki aturan harga dan durasi.');
  }

  const oldQuantityValue = snapshot[quantityRule.field];
  const requestedQuantityValue = quantities[quantityRule.field];

  if (oldQuantityValue === null || oldQuantityValue === undefined) {
    if (requestedQuantityValue === undefined) return pricingSnapshot;

    const error = new Error(
      'Snapshot jumlah unit booking tidak tersedia untuk menghitung ulang harga.'
    );
    error.code = 'INVALID_BOOKING_SNAPSHOT';
    throw error;
  }

  const oldQuantity = getRequiredCount(oldQuantityValue, quantityRule.label);
  const requestedQuantity =
    requestedQuantityValue === undefined
      ? oldQuantity
      : getRequiredCount(requestedQuantityValue, quantityRule.label);

  if (requestedQuantity === oldQuantity) {
    // Keep exact saved totals when only non-quantity booking fields changed.
    return {
      ...pricingSnapshot,
      [quantityRule.result]: oldQuantity,
    };
  }

  // Booking rows store aggregate totals, so recover the original unit basis
  // from the saved total and saved quantity instead of reading current master prices.
  const unitDuration = durationMinutes / oldQuantity;
  const unitPrice = servicePrice / oldQuantity;

  if (
    !Number.isInteger(unitDuration) ||
    unitDuration <= 0 ||
    !Number.isInteger(unitPrice) ||
    !Number.isFinite(unitPrice) ||
    unitPrice < 0
  ) {
    const error = new Error(
      'Snapshot booking tidak konsisten untuk menghitung ulang jumlah unit.'
    );
    error.code = 'INVALID_BOOKING_SNAPSHOT';
    throw error;
  }

  return calculateServicePricing(
    {
      id: serviceId,
      price: unitPrice,
      duration_minutes: unitDuration,
    },
    { [quantityRule.field]: requestedQuantity }
  );
}

module.exports = {
  calculateServicePricing,
  calculateEditedServicePricing,
};
