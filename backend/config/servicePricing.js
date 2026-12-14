const { calculateHousePricing } = require('./housePricing');

const MAX_SERVICE_UNIT_COUNT = 10;
const SERVICE_UNIT_LIMIT_MESSAGE = 'Booking ditolak. Jumlah maksimal 10 unit.';

function getRequiredCount(value, label, maximum = null) {
  const count =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;

  if (maximum !== null && count > maximum) {
    throw new Error(SERVICE_UNIT_LIMIT_MESSAGE);
  }
  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`Jumlah ${label} wajib berupa bilangan bulat minimal 1.`);
  }

  return count;
}

function getGenericUnitCount(value) {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error('Jumlah unit harus berupa bilangan bulat antara 1 dan 10.');
  }
  if (value > MAX_SERVICE_UNIT_COUNT) {
    throw new Error(SERVICE_UNIT_LIMIT_MESSAGE);
  }
  if (value < 1) {
    throw new Error('Jumlah unit harus berupa bilangan bulat antara 1 dan 10.');
  }
  return value;
}

function getServiceUnitValidationError(serviceIdValue, booking) {
  const serviceId = Number(serviceIdValue);
  const rules = {
    1: { field: 'room_count', label: 'kamar' },
    2: { field: 'bathroom_count', label: 'kamar mandi' },
    3: { field: 'kitchen_count', label: 'dapur' },
  };
  const rule = rules[serviceId];
  if (!rule) return null;

  try {
    getRequiredCount(booking?.[rule.field], rule.label, MAX_SERVICE_UNIT_COUNT);
    return null;
  } catch (error) {
    return error.message;
  }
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
    unitCount: null,
    unitPriceSnapshot: null,
    unitDurationSnapshot: null,
    unitLabelSnapshot: null,
  };

  if (serviceId === 1) {
    result.roomCount = getRequiredCount(
      quantities.room_count,
      'kamar',
      MAX_SERVICE_UNIT_COUNT
    );
    result.servicePrice *= result.roomCount;
    result.durationMinutes *= result.roomCount;
  } else if (serviceId === 2) {
    result.bathroomCount = getRequiredCount(
      quantities.bathroom_count,
      'kamar mandi',
      MAX_SERVICE_UNIT_COUNT
    );
    result.servicePrice *= result.bathroomCount;
    result.durationMinutes *= result.bathroomCount;
  } else if (serviceId === 3) {
    result.kitchenCount = getRequiredCount(
      quantities.kitchen_count,
      'dapur',
      MAX_SERVICE_UNIT_COUNT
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
  } else if (serviceId >= 5 && service.uses_unit_count === true) {
    const unitCount = getGenericUnitCount(quantities.unit_count);
    const unitLabel =
      typeof service.unit_label === 'string' ? service.unit_label.trim() : '';

    if (!unitLabel) {
      throw new Error('Konfigurasi label unit layanan tidak valid.');
    }

    result.unitCount = unitCount;
    result.unitPriceSnapshot = unitPrice;
    result.unitDurationSnapshot = unitDuration;
    result.unitLabelSnapshot = unitLabel;
    result.servicePrice = unitPrice * unitCount;
    result.durationMinutes = unitDuration * unitCount;

    if (
      !Number.isFinite(result.servicePrice) ||
      !Number.isSafeInteger(result.durationMinutes)
    ) {
      throw new Error('Harga atau durasi total layanan tidak valid.');
    }
  } else if (serviceId < 5) {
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
    unitCount: snapshot.unit_count ?? null,
    unitPriceSnapshot: snapshot.unit_price_snapshot ?? null,
    unitDurationSnapshot: snapshot.unit_duration_snapshot ?? null,
    unitLabelSnapshot: snapshot.unit_label_snapshot ?? null,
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
    if (serviceId >= 5) {
      const oldUnitCountValue = snapshot.unit_count;
      const requestedUnitCountValue = quantities.unit_count;

      if (oldUnitCountValue === null || oldUnitCountValue === undefined) {
        if (requestedUnitCountValue === undefined) return pricingSnapshot;

        const error = new Error(
          'Snapshot jumlah unit booking tidak tersedia untuk menghitung ulang harga.'
        );
        error.code = 'INVALID_BOOKING_SNAPSHOT';
        throw error;
      }

      let oldUnitCount;
      try {
        oldUnitCount = getGenericUnitCount(Number(oldUnitCountValue));
      } catch (cause) {
        const error = new Error('Snapshot jumlah unit booking tidak valid.');
        error.code = 'INVALID_BOOKING_SNAPSHOT';
        error.cause = cause;
        throw error;
      }

      const unitPrice = Number(snapshot.unit_price_snapshot);
      const unitDuration = Number(snapshot.unit_duration_snapshot);
      const unitLabel = snapshot.unit_label_snapshot;
      if (
        !Number.isFinite(unitPrice) ||
        unitPrice < 0 ||
        !Number.isInteger(unitDuration) ||
        unitDuration <= 0 ||
        typeof unitLabel !== 'string' ||
        !unitLabel.trim()
      ) {
        const error = new Error('Snapshot harga, durasi, atau label unit tidak valid.');
        error.code = 'INVALID_BOOKING_SNAPSHOT';
        throw error;
      }

      const requestedUnitCount = requestedUnitCountValue === undefined
        ? oldUnitCount
        : getGenericUnitCount(requestedUnitCountValue);

      if (requestedUnitCount === oldUnitCount) {
        return {
          ...pricingSnapshot,
          unitCount: oldUnitCount,
          unitPriceSnapshot: unitPrice,
          unitDurationSnapshot: unitDuration,
          unitLabelSnapshot: unitLabel,
        };
      }

      const updatedPrice = unitPrice * requestedUnitCount;
      const updatedDuration = unitDuration * requestedUnitCount;
      if (!Number.isFinite(updatedPrice) || !Number.isSafeInteger(updatedDuration)) {
        throw new Error('Harga atau durasi total layanan tidak valid.');
      }

      return {
        ...pricingSnapshot,
        servicePrice: updatedPrice,
        durationMinutes: updatedDuration,
        unitCount: requestedUnitCount,
        unitPriceSnapshot: unitPrice,
        unitDurationSnapshot: unitDuration,
        unitLabelSnapshot: unitLabel.trim(),
      };
    }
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

  const oldQuantity = getRequiredCount(
    oldQuantityValue,
    quantityRule.label,
    MAX_SERVICE_UNIT_COUNT,
  );
  const requestedQuantity =
    requestedQuantityValue === undefined
      ? oldQuantity
      : getRequiredCount(
          requestedQuantityValue,
          quantityRule.label,
          MAX_SERVICE_UNIT_COUNT,
        );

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
  getServiceUnitValidationError,
  getGenericUnitCount,
};
