const HOUSE_CLEANING_SERVICE_ID = 4;
const MAX_HOUSE_BEDROOMS = 10;
export const MAX_SERVICE_UNIT_COUNT = 10;
const MAX_SERVICE_DISTANCE_KM = 15;
// Match backend: 1e-9 km absorbs only floating point noise at the 15 km edge.
const DISTANCE_BOUNDARY_TOLERANCE_KM = 1e-9;
const EARTH_RADIUS_KM = 6371;
const SERVICE_CENTER = { latitude: -10.1666, longitude: 123.5833 };

const BEDROOM_LIMIT_MESSAGE =
  'Booking ditolak. Jumlah kamar tidur maksimal 10 kamar.';
export const SERVICE_UNIT_LIMIT_MESSAGE =
  'Booking ditolak. Jumlah maksimal 10 unit.';
export const SERVICE_DISTANCE_LIMIT_MESSAGE =
  'Booking ditolak. Jarak lokasi layanan maksimal 15 km dari pusat layanan.';
const INVALID_COORDINATES_MESSAGE =
  'Booking ditolak. Koordinat lokasi tidak valid dan jarak tidak dapat diverifikasi.';

type RawNumber = number | string | null | undefined;

type HouseBookingInput = {
  serviceId: RawNumber;
  bedroomCount: RawNumber;
  roomCount?: RawNumber;
  bathroomCount?: RawNumber;
  kitchenCount?: RawNumber;
  latitude: RawNumber;
  longitude: RawNumber;
};

type HouseBookingValidation = {
  isHouseService: boolean;
  bedroomCountValid: boolean;
  bedroomOverLimit: boolean;
  serviceUnitCountValid: boolean;
  serviceUnitOverLimit: boolean;
  serviceUnitMessage: string | null;
  coordinatesValid: boolean;
  distanceKm: number | null;
  distanceOverLimit: boolean;
  canProcess: boolean;
  bedroomMessage: string | null;
  locationMessage: string | null;
  messages: string[];
};

function parseNumber(value: RawNumber): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value !== 'string' || value.trim() === '') {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function getServiceUnitValidationError(
  serviceIdValue: RawNumber,
  value: RawNumber,
): string | null {
  const serviceId = Number(serviceIdValue);
  const labels: Record<number, string> = {
    1: 'kamar',
    2: 'kamar mandi',
    3: 'dapur',
  };
  const label = labels[serviceId];
  if (!label) return null;

  if (typeof value === 'string' && value.trim() === '') {
    return `Jumlah ${label} wajib diisi.`;
  }

  const count = parseNumber(value);
  if (count !== null && count > MAX_SERVICE_UNIT_COUNT) {
    return SERVICE_UNIT_LIMIT_MESSAGE;
  }
  if (count === null || !Number.isInteger(count) || count < 1) {
    return `Jumlah ${label} harus bilangan bulat minimal 1.`;
  }
  return null;
}

export function getGenericUnitValidationError(value: unknown): string | null {
  if (typeof value !== 'string') {
    return 'Jumlah unit harus bilangan bulat antara 1 sampai 10.';
  }

  if (value.trim() === '') {
    return 'Jumlah unit wajib diisi.';
  }

  if (!/^\d+$/.test(value)) {
    return 'Jumlah unit harus bilangan bulat antara 1 sampai 10.';
  }

  const count = Number(value);
  if (!Number.isSafeInteger(count)) {
    return 'Jumlah unit harus bilangan bulat antara 1 sampai 10.';
  }
  if (count > MAX_SERVICE_UNIT_COUNT) {
    return SERVICE_UNIT_LIMIT_MESSAGE;
  }
  if (count < 1) {
    return 'Jumlah unit harus bilangan bulat antara 1 sampai 10.';
  }

  return null;
}

export function getGenericUnitLabelValidationError(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return 'Konfigurasi layanan tidak valid. Label jumlah unit belum diisi.';
  }
  if (value.trim().length > 50) {
    return 'Konfigurasi layanan tidak valid. Label jumlah unit maksimal 50 karakter.';
  }
  return null;
}

function calculateDistanceKm(latitude: number, longitude: number): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDifference = toRadians(latitude - SERVICE_CENTER.latitude);
  const longitudeDifference = toRadians(longitude - SERVICE_CENTER.longitude);
  const a =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(toRadians(SERVICE_CENTER.latitude)) *
      Math.cos(toRadians(latitude)) *
      Math.sin(longitudeDifference / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_KM * c;
}

export function getValidatedServiceDistanceKm(
  latitudeValue: RawNumber,
  longitudeValue: RawNumber,
): number | null {
  const latitude = parseNumber(latitudeValue);
  const longitude = parseNumber(longitudeValue);
  if (
    latitude === null ||
    longitude === null ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  const distanceKm = calculateDistanceKm(latitude, longitude);
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return null;

  return distanceKm > MAX_SERVICE_DISTANCE_KM &&
    distanceKm <= MAX_SERVICE_DISTANCE_KM + DISTANCE_BOUNDARY_TOLERANCE_KM
    ? MAX_SERVICE_DISTANCE_KM
    : distanceKm;
}

export function isServiceDistanceOverLimit(distanceKm: number | null): boolean {
  return distanceKm !== null && distanceKm > MAX_SERVICE_DISTANCE_KM;
}

export function validateHouseBooking(
  input: HouseBookingInput,
): HouseBookingValidation {
  const isHouseService = Number(input.serviceId) === HOUSE_CLEANING_SERVICE_ID;
  const bedroomCount = isHouseService ? parseNumber(input.bedroomCount) : null;
  const bedroomOverLimit =
    isHouseService && bedroomCount !== null && bedroomCount > MAX_HOUSE_BEDROOMS;
  const bedroomCountValid = !isHouseService || (
    bedroomCount !== null &&
    Number.isInteger(bedroomCount) &&
    bedroomCount >= 1 &&
    bedroomCount <= MAX_HOUSE_BEDROOMS
  );
  const serviceId = Number(input.serviceId);
  const serviceUnitValue = serviceId === 1
    ? input.roomCount
    : serviceId === 2
      ? input.bathroomCount
      : serviceId === 3
        ? input.kitchenCount
        : undefined;
  const serviceUnitMessage = getServiceUnitValidationError(
    serviceId,
    serviceUnitValue,
  );
  const serviceUnitCountValid = serviceUnitMessage === null;
  const serviceUnitOverLimit = serviceUnitMessage === SERVICE_UNIT_LIMIT_MESSAGE;

  const latitude = parseNumber(input.latitude);
  const longitude = parseNumber(input.longitude);
  const coordinatesValid =
    latitude !== null &&
    longitude !== null &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;
  const distanceKm = coordinatesValid
    ? getValidatedServiceDistanceKm(latitude, longitude)
    : null;
  const distanceOverLimit = isServiceDistanceOverLimit(distanceKm);

  let bedroomMessage: string | null = null;
  if (isHouseService && bedroomOverLimit) {
    bedroomMessage = BEDROOM_LIMIT_MESSAGE;
  } else if (isHouseService && !bedroomCountValid) {
    bedroomMessage = 'Jumlah kamar tidur pada pesanan tidak valid.';
  }

  const locationMessage = !coordinatesValid || distanceKm === null
    ? INVALID_COORDINATES_MESSAGE
    : distanceOverLimit
      ? SERVICE_DISTANCE_LIMIT_MESSAGE
      : null;
  const messages = [bedroomMessage, serviceUnitMessage, locationMessage].filter(
    (message): message is string => message !== null,
  );

  return {
    isHouseService,
    bedroomCountValid,
    bedroomOverLimit,
    serviceUnitCountValid,
    serviceUnitOverLimit,
    serviceUnitMessage,
    coordinatesValid,
    distanceKm,
    distanceOverLimit,
    canProcess:
      bedroomCountValid && serviceUnitCountValid && coordinatesValid && distanceKm !== null && !distanceOverLimit,
    bedroomMessage,
    locationMessage,
    messages,
  };
}
