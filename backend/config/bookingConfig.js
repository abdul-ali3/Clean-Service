
const BOOKING_CONFIG = {
  OPERATING_HOURS: {
    START: '08:00',
    END: '17:00',
  },


  CENTER_COORDINATES: {
    LATITUDE: -10.1666,
    LONGITUDE: 123.5833,
  },


  WORKING_DAYS: [1, 2, 3, 4, 5],

  SLOT_INTERVAL_MINUTES: 30,

  HOUSE_CLEANING_SERVICE_ID: 4,

  HOUSE_SIZE_RULES: [
    {
      size: 'small',
      minBedrooms: 1,
      maxBedrooms: 2,
      price: 150000,
      duration: 120,
    },
    {
      size: 'medium',
      minBedrooms: 3,
      maxBedrooms: 4,
      price: 225000,
      duration: 180,
    },
    {
      size: 'large',
      minBedrooms: 5,
      maxBedrooms: 6,
      price: 300000,
      duration: 240,
    },
    {
      size: 'extra_large',
      minBedrooms: 7,
      maxBedrooms: 8,
      price: 375000,
      duration: 300,
    },
    {
      size: 'very_large',
      minBedrooms: 9,
      maxBedrooms: 10,
      price: 450000,
      duration: 360,
    },
  ],

  TRAVEL_FEE_RULES: [
    {
      maxDistance: 3,
      fee: 0,
    },
    {
      maxDistance: 5,
      fee: 5000,
    },
    {
      maxDistance: 10,
      fee: 10000,
    },
    {
      maxDistance: 15,
      fee: 15000,
    },
  ],
};

module.exports = BOOKING_CONFIG;
