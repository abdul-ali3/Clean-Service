const HOUSE_CLEANING_SERVICE_ID = 4;
const MAX_HOUSE_BEDROOMS = 10;
const MAX_SERVICE_DISTANCE_KM = 15;
// Match backend: 1e-9 km absorbs only floating point noise at the 15 km edge.
const DISTANCE_BOUNDARY_TOLERANCE_KM = 1e-9;
const EARTH_RADIUS_KM = 6371;
const SERVICE_CENTER = { latitude: -10.1666, longitude: 123.5833 };

const BEDROOM_LIMIT_MESSAGE =
  'Booking ditolak. Jumlah kamar tidur maksimal 10 kamar.';
const DISTANCE_LIMIT_MESSAGE =
  'Booking ditolak. Jarak lokasi layanan maksimal 15 km dari pusat layanan.';
const INVALID_COORDINATES_MESSAGE =
  'Booking ditolak. Koordinat lokasi tidak valid dan jarak tidak dapat diverifikasi.';

type RawNumber = number | string | null | undefined;

type HouseBookingInput = {
  serviceId: RawNumber;
  bedroomCount: RawNumber;
  latitude: RawNumber;
  longitude: RawNumber;
};

type HouseBookingValidation = {
  isHouseService: boolean;
  bedroomCountValid: boolean;
  bedroomOverLimit: boolean;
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

export function validateHouseBooking(
  input: HouseBookingInput,
): HouseBookingValidation {
  const isHouseService = Number(input.serviceId) === HOUSE_CLEANING_SERVICE_ID;
  if (!isHouseService) {
    return {
      isHouseService: false,
      bedroomCountValid: true,
      bedroomOverLimit: false,
      coordinatesValid: true,
      distanceKm: null,
      distanceOverLimit: false,
      canProcess: true,
      bedroomMessage: null,
      locationMessage: null,
      messages: [],
    };
  }

  const bedroomCount = parseNumber(input.bedroomCount);
  const bedroomOverLimit =
    bedroomCount !== null && bedroomCount > MAX_HOUSE_BEDROOMS;
  const bedroomCountValid =
    bedroomCount !== null &&
    Number.isInteger(bedroomCount) &&
    bedroomCount >= 1 &&
    bedroomCount <= MAX_HOUSE_BEDROOMS;

  const latitude = parseNumber(input.latitude);
  const longitude = parseNumber(input.longitude);
  const coordinatesValid =
    latitude !== null &&
    longitude !== null &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;
  const calculatedDistanceKm =
    coordinatesValid && latitude !== null && longitude !== null
      ? calculateDistanceKm(latitude, longitude)
      : null;
  const distanceKm =
    calculatedDistanceKm !== null &&
    calculatedDistanceKm > MAX_SERVICE_DISTANCE_KM &&
    calculatedDistanceKm <= MAX_SERVICE_DISTANCE_KM + DISTANCE_BOUNDARY_TOLERANCE_KM
      ? MAX_SERVICE_DISTANCE_KM
      : calculatedDistanceKm;
  const distanceOverLimit =
    distanceKm !== null && distanceKm > MAX_SERVICE_DISTANCE_KM;

  let bedroomMessage: string | null = null;
  if (bedroomOverLimit) {
    bedroomMessage = BEDROOM_LIMIT_MESSAGE;
  } else if (!bedroomCountValid) {
    bedroomMessage = 'Jumlah kamar tidur pada pesanan tidak valid.';
  }

  const locationMessage = !coordinatesValid
    ? INVALID_COORDINATES_MESSAGE
    : distanceOverLimit
      ? DISTANCE_LIMIT_MESSAGE
      : null;
  const messages = [bedroomMessage, locationMessage].filter(
    (message): message is string => message !== null,
  );

  return {
    isHouseService: true,
    bedroomCountValid,
    bedroomOverLimit,
    coordinatesValid,
    distanceKm,
    distanceOverLimit,
    canProcess: bedroomCountValid && coordinatesValid && !distanceOverLimit,
    bedroomMessage,
    locationMessage,
    messages,
  };
}
