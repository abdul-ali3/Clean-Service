
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import * as SecureStore from 'expo-secure-store';
import API_URL from '../../services/api';
import {
  getGenericUnitLabelValidationError,
  getGenericUnitValidationError,
  getServiceUnitValidationError,
  getValidatedServiceDistanceKm,
  isServiceDistanceOverLimit,
  SERVICE_DISTANCE_LIMIT_MESSAGE,
} from '../../services/houseBookingValidation';
import NEO from '../../components/neo-theme';
import PageHeader from '../../components/page-header';
import LocationMap from '../../components/LocationMap';
import { router, useLocalSearchParams } from 'expo-router';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

export default function BookingScreen() {
  const insets = useSafeAreaInsets();
  const {
    serviceId,
    serviceName,
    servicePrice,
    serviceDuration,
    usesUnitCount: usesUnitCountParam,
    unitLabel: unitLabelParam,
  } = useLocalSearchParams<{
    serviceId: string;
    serviceName: string;
    servicePrice: string;
    serviceDuration: string;
    usesUnitCount?: string;
    unitLabel?: string;
  }>();

  const [address, setAddress] = useState('');
  const [bookingDate, setBookingDate] = useState('');
  const [bookingTime, setBookingTime] = useState('');
  const [notes, setNotes] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [bedroomCount, setBedroomCount] = useState('');
  const [roomCount, setRoomCount] = useState('');
  const [bathroomCount, setBathroomCount] = useState('');
  const [kitchenCount, setKitchenCount] = useState('');
  const [genericUnitCount, setGenericUnitCount] = useState('');
  const [hasTouchedGenericUnitCount, setHasTouchedGenericUnitCount] = useState(false);
  const [availableSlots, setAvailableSlots] = useState<string[]>([]);
  const [estimatedServicePrice, setEstimatedServicePrice] = useState<number | null>(null);
  const [estimatedDurationMinutes, setEstimatedDurationMinutes] = useState<number | null>(null);
  const [estimatedHouseSize, setEstimatedHouseSize] = useState<string | null>(null);
  const [estimatedTravelDistanceKm, setEstimatedTravelDistanceKm] = useState<number | null>(null);
  const [estimatedTravelFee, setEstimatedTravelFee] = useState<number | null>(null);
  const [requiresStaffConfirmation, setRequiresStaffConfirmation] = useState<boolean | null>(null);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [availabilityMessage, setAvailabilityMessage] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const addressInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const bedroomInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const roomInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const bathroomInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const kitchenInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const genericUnitInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  const isHouseCleaning = Number(serviceId) === 4;
  const isRoomCleaning = Number(serviceId) === 1;
  const isBathroomCleaning = Number(serviceId) === 2;
  const isKitchenCleaning = Number(serviceId) === 3;
  const usesGenericUnitCount =
    Number(serviceId) >= 5 && usesUnitCountParam === 'true';
  const genericUnitLabel = unitLabelParam ?? '';
  const genericUnitConfigError = usesGenericUnitCount
    ? getGenericUnitLabelValidationError(genericUnitLabel)
    : null;
  const genericUnitValidationError = usesGenericUnitCount
    ? getGenericUnitValidationError(genericUnitCount)
    : null;
  const genericUnitCountValidationMessage =
    genericUnitConfigError ||
    errors.genericUnitCount ||
    (hasTouchedGenericUnitCount ? genericUnitValidationError : null);
  const isHouseBedroomCountOverLimit =
    isHouseCleaning && Number(bedroomCount) > 10;
  const isHouseBedroomCountInvalid = isHouseCleaning && (
    !/^[1-9]\d*$/.test(bedroomCount.trim()) || Number(bedroomCount) > 10
  );
  const isServiceQuantityInvalid =
    (isRoomCleaning && Boolean(getServiceUnitValidationError(serviceId, roomCount))) ||
    (isBathroomCleaning && Boolean(getServiceUnitValidationError(serviceId, bathroomCount))) ||
    (isKitchenCleaning && Boolean(getServiceUnitValidationError(serviceId, kitchenCount)));
  const serviceQuantityValidationMessage = isRoomCleaning
    ? getServiceUnitValidationError(serviceId, roomCount)
    : isBathroomCleaning
      ? getServiceUnitValidationError(serviceId, bathroomCount)
      : isKitchenCleaning
        ? getServiceUnitValidationError(serviceId, kitchenCount)
        : null;
  const serviceQuantityInputError = isRoomCleaning
    ? errors.roomCount
    : isBathroomCleaning
      ? errors.bathroomCount
      : isKitchenCleaning
        ? errors.kitchenCount
        : '';
  const selectedServiceDistanceKm = getValidatedServiceDistanceKm(latitude, longitude);
  const isServiceDistanceRejected =
    isServiceDistanceOverLimit(selectedServiceDistanceKm);
  const isBookingLocationInvalid =
    selectedServiceDistanceKm === null || isServiceDistanceRejected;
  const areBookingSlotsAllowed =
    !isBookingLocationInvalid &&
    !isHouseBedroomCountInvalid &&
    !isServiceQuantityInvalid &&
    !genericUnitConfigError &&
    !genericUnitValidationError;

  useEffect(() => {
    let isActive = true;

    const loadAvailableSlots = async () => {
      if (isServiceDistanceRejected) {
        setIsLoadingSlots(false);
        setAvailableSlots([]);
        setEstimatedServicePrice(null);
        setEstimatedDurationMinutes(null);
        setEstimatedHouseSize(null);
        setEstimatedTravelDistanceKm(null);
        setEstimatedTravelFee(null);
        setRequiresStaffConfirmation(null);
        setBookingTime('');
        setAvailabilityMessage(SERVICE_DISTANCE_LIMIT_MESSAGE);
        return;
      }

      if (selectedServiceDistanceKm === null) {
        setIsLoadingSlots(false);
        setAvailableSlots([]);
        setEstimatedServicePrice(null);
        setEstimatedDurationMinutes(null);
        setEstimatedHouseSize(null);
        setEstimatedTravelDistanceKm(null);
        setEstimatedTravelFee(null);
        setRequiresStaffConfirmation(null);
        setBookingTime('');
        setAvailabilityMessage('Pilih koordinat lokasi yang valid untuk memeriksa jadwal.');
        return;
      }

      if (!bookingDate) {
        setIsLoadingSlots(false);
        setAvailableSlots([]);
        setEstimatedServicePrice(null);
        setEstimatedDurationMinutes(null);
        setEstimatedHouseSize(null);
        setEstimatedTravelDistanceKm(null);
        setEstimatedTravelFee(null);
        setRequiresStaffConfirmation(null);
        setBookingTime('');
        setAvailabilityMessage('Silakan pilih tanggal pemesanan.');
        return;
      }

      const quantityRequirements = [
        { required: isRoomCleaning, value: roomCount, message: 'Isi jumlah kamar untuk melihat jadwal.' },
        { required: isBathroomCleaning, value: bathroomCount, message: 'Isi jumlah kamar mandi untuk melihat jadwal.' },
        { required: isKitchenCleaning, value: kitchenCount, message: 'Isi jumlah dapur untuk melihat jadwal.' },
        { required: isHouseCleaning, value: bedroomCount, message: 'Isi jumlah kamar tidur untuk melihat jadwal.' },
      ];

      const missingQuantity = quantityRequirements.find(
        (item) => item.required && (!item.value || !Number.isInteger(Number(item.value)) || Number(item.value) < 1),
      );

      if (isHouseBedroomCountOverLimit) {
        setIsLoadingSlots(false);
        setAvailableSlots([]);
        setEstimatedServicePrice(null);
        setEstimatedDurationMinutes(null);
        setEstimatedHouseSize(null);
        setEstimatedTravelDistanceKm(null);
        setEstimatedTravelFee(null);
        setRequiresStaffConfirmation(null);
        setBookingTime('');
        setAvailabilityMessage('Booking ditolak. Jumlah kamar tidur maksimal 10 kamar.');
        return;
      }

      if (isServiceQuantityInvalid) {
        setIsLoadingSlots(false);
        setAvailableSlots([]);
        setEstimatedServicePrice(null);
        setEstimatedDurationMinutes(null);
        setEstimatedHouseSize(null);
        setEstimatedTravelDistanceKm(null);
        setEstimatedTravelFee(null);
        setRequiresStaffConfirmation(null);
        setBookingTime('');
        setAvailabilityMessage(
          serviceQuantityValidationMessage ||
          'Jumlah unit layanan tidak valid.',
        );
        return;
      }

      if (missingQuantity) {
        setIsLoadingSlots(false);
        setAvailableSlots([]);
        setEstimatedServicePrice(null);
        setEstimatedDurationMinutes(null);
        setEstimatedHouseSize(null);
        setEstimatedTravelDistanceKm(null);
        setEstimatedTravelFee(null);
        setRequiresStaffConfirmation(null);
        setBookingTime('');
        setAvailabilityMessage(missingQuantity.message);
        return;
      }

      if (genericUnitConfigError || genericUnitValidationError) {
        setIsLoadingSlots(false);
        setAvailableSlots([]);
        setEstimatedServicePrice(null);
        setEstimatedDurationMinutes(null);
        setEstimatedHouseSize(null);
        setEstimatedTravelDistanceKm(null);
        setEstimatedTravelFee(null);
        setRequiresStaffConfirmation(null);
        setBookingTime('');
        setAvailabilityMessage(
          genericUnitCountValidationMessage || '',
        );
        return;
      }

      try {
        setIsLoadingSlots(true);
        setAvailabilityMessage('');
        setEstimatedServicePrice(null);
        setEstimatedDurationMinutes(null);
        setEstimatedHouseSize(null);
        setEstimatedTravelDistanceKm(null);
        setEstimatedTravelFee(null);
        setRequiresStaffConfirmation(null);

        const token = await SecureStore.getItemAsync('authToken');

        if (!token) {
          router.replace('/');
          return;
        }

        const query = [
          `date=${encodeURIComponent(bookingDate)}`,
          `service_id=${encodeURIComponent(String(serviceId))}`,
        ];

        if (isRoomCleaning) {
          query.push(`room_count=${encodeURIComponent(roomCount)}`);
        }

        if (isBathroomCleaning) {
          query.push(`bathroom_count=${encodeURIComponent(bathroomCount)}`);
        }

        if (isKitchenCleaning) {
          query.push(`kitchen_count=${encodeURIComponent(kitchenCount)}`);
        }

        if (isHouseCleaning) {
          query.push(`bedroom_count=${encodeURIComponent(bedroomCount)}`);
        }

        if (usesGenericUnitCount) {
          query.push(`unit_count=${encodeURIComponent(String(Number(genericUnitCount)))}`);
        }

        if (latitude !== null && longitude !== null) {
          query.push(`latitude=${encodeURIComponent(String(latitude))}`);
          query.push(`longitude=${encodeURIComponent(String(longitude))}`);
        }
        const response = await fetch(
          `${API_URL}/api/bookings/availability?${query.join('&')}`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        );

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || 'Gagal memeriksa jadwal.');
        }

        const actualSlots: string[] = result.data?.available_slots ?? [];
        const slots = actualSlots;

        if (!isActive) return;

        const servicePriceEstimate = result.data?.service_price;
        const durationEstimate = Number(result.data?.duration_minutes);

        setEstimatedServicePrice(
          servicePriceEstimate !== null &&
          servicePriceEstimate !== undefined &&
          Number.isFinite(Number(servicePriceEstimate))
            ? Number(servicePriceEstimate)
            : null,
        );

        setEstimatedDurationMinutes(
          Number.isInteger(durationEstimate) && durationEstimate > 0
            ? durationEstimate
            : null,
        );

        setEstimatedHouseSize(result.data?.house_size ?? null);
        const distanceEstimate = result.data?.travel_distance_km;
        const travelFeeEstimate = result.data?.travel_fee;
        const staffConfirmation = result.data?.requires_staff_confirmation;

        setEstimatedTravelDistanceKm(
          distanceEstimate !== null &&
          distanceEstimate !== undefined &&
          Number.isFinite(Number(distanceEstimate))
            ? Number(distanceEstimate)
            : null,
        );

        setEstimatedTravelFee(
          travelFeeEstimate !== null &&
          travelFeeEstimate !== undefined &&
          Number.isFinite(Number(travelFeeEstimate))
            ? Number(travelFeeEstimate)
            : null,
        );

        setRequiresStaffConfirmation(
          typeof staffConfirmation === 'boolean'
            ? staffConfirmation
            : null,
        );

        setAvailableSlots(slots);
        setBookingTime((current) =>
          slots.includes(current) ? current : '',
        );

        setAvailabilityMessage(result.message || (
          slots.length > 0
            ? 'Silakan pilih salah satu jam yang tersedia.'
            : 'Tidak ada jadwal tersedia pada tanggal tersebut.'
        ));
      } catch (error) {
        if (!isActive) return;

        setAvailableSlots([]);
        setEstimatedServicePrice(null);
        setEstimatedDurationMinutes(null);
        setEstimatedHouseSize(null);
        setEstimatedTravelDistanceKm(null);
        setEstimatedTravelFee(null);
        setRequiresStaffConfirmation(null);
        setBookingTime('');
        setAvailabilityMessage(
          error instanceof Error
            ? error.message
            : 'Terjadi kesalahan saat mengambil jadwal.',
        );
      } finally {
        if (isActive) {
          setIsLoadingSlots(false);
        }
      }
    };

    loadAvailableSlots();

    return () => {
      isActive = false;
    };
  }, [bookingDate, serviceId, bedroomCount, roomCount, bathroomCount, kitchenCount, genericUnitCount, latitude, longitude, isHouseCleaning, isRoomCleaning, isBathroomCleaning, isKitchenCleaning, usesGenericUnitCount, genericUnitConfigError, genericUnitValidationError, genericUnitCountValidationMessage, isServiceDistanceRejected, selectedServiceDistanceKm]);

  const formatRupiah = (price: string) => {
    return `Rp${Number(price).toLocaleString('id-ID')}`;
  };

  const formatDateDisplay = (date: string) => {
    if (!date) return 'Pilih tanggal pemesanan';

    const [year, month, day] = date.split('-');
    return `${day}/${month}/${year}`;
  };
  const handleSubmitBooking = async () => {
    if (isSubmitting) return;

    if (!serviceId || !Number.isInteger(Number(serviceId)) || Number(serviceId) <= 0) {
      Alert.alert('Data Tidak Valid', 'Silakan pilih layanan kembali.');
      return;
    }

    const nextErrors: Record<string, string> = {};

    if (!address.trim()) {
      nextErrors.address = 'Alamat lengkap wajib diisi.';
    } else if (address.trim().length > 300) {
      nextErrors.address = 'Alamat maksimal 300 karakter.';
    }

    if (isRoomCleaning && getServiceUnitValidationError(serviceId, roomCount)) {
      nextErrors.roomCount = getServiceUnitValidationError(serviceId, roomCount) ?? '';
    }

    if (isBathroomCleaning && getServiceUnitValidationError(serviceId, bathroomCount)) {
      nextErrors.bathroomCount = getServiceUnitValidationError(serviceId, bathroomCount) ?? '';
    }

    if (isKitchenCleaning && getServiceUnitValidationError(serviceId, kitchenCount)) {
      nextErrors.kitchenCount = getServiceUnitValidationError(serviceId, kitchenCount) ?? '';
    }

    if (isHouseCleaning &&
        (!Number.isInteger(Number(bedroomCount)) ||
        Number(bedroomCount) < 1 ||
        Number(bedroomCount) > 10)) {
      nextErrors.bedroomCount =
        Number(bedroomCount) > 10
          ? 'Booking ditolak. Jumlah kamar tidur maksimal 10 kamar.'
          : 'Jumlah kamar tidur harus bilangan bulat antara 1 sampai 10.';
    }

    if (usesGenericUnitCount) {
      if (genericUnitConfigError) {
        nextErrors.genericUnitCount = genericUnitConfigError;
      } else if (genericUnitValidationError) {
        nextErrors.genericUnitCount = genericUnitValidationError;
      }
    }

    if (!bookingDate) {
      nextErrors.bookingDate = 'Tanggal pemesanan wajib dipilih.';
    }

    if (!bookingTime || !availableSlots.includes(bookingTime)) {
      nextErrors.bookingTime = 'Silakan pilih salah satu jam yang tersedia.';
    }

    if (latitude === null || longitude === null) {
      nextErrors.location = 'Silakan pilih lokasi di peta atau ambil lokasi GPS.';
    } else {
      if (selectedServiceDistanceKm === null) {
        nextErrors.location = 'Koordinat lokasi tidak valid dan jarak tidak dapat diverifikasi.';
      } else if (isServiceDistanceRejected) {
        nextErrors.location = SERVICE_DISTANCE_LIMIT_MESSAGE;
      }
    }

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.address) {
        addressInputRef.current?.focus();
      } else if (nextErrors.roomCount) {
        roomInputRef.current?.focus();
      } else if (nextErrors.bathroomCount) {
        bathroomInputRef.current?.focus();
      } else if (nextErrors.kitchenCount) {
        kitchenInputRef.current?.focus();
      } else if (nextErrors.bedroomCount) {
        bedroomInputRef.current?.focus();
      } else if (nextErrors.genericUnitCount) {
        genericUnitInputRef.current?.focus();
      }
      return;
    }

    try {
      setIsSubmitting(true);

      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        Alert.alert('Sesi Berakhir', 'Silakan login kembali.');
        router.replace('/');
        return;
      }

      const bookingData = {
        service_id: Number(serviceId),
        address: address.trim(),
        booking_date: bookingDate,
        booking_time: bookingTime,
        notes: notes.trim(),
        latitude,
        longitude,
        ...(isRoomCleaning
          ? { room_count: Number(roomCount) }
          : {}),
        ...(isBathroomCleaning
          ? { bathroom_count: Number(bathroomCount) }
          : {}),
        ...(isKitchenCleaning
          ? { kitchen_count: Number(kitchenCount) }
          : {}),
        ...(isHouseCleaning
          ? { bedroom_count: Number(bedroomCount) }
          : {}),
        ...(usesGenericUnitCount
          ? { unit_count: Number(genericUnitCount) }
          : {}),
      };

      const response = await fetch(`${API_URL}/api/bookings`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bookingData),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'Pemesanan gagal dibuat.');
      }

      if (result.status !== 'success' || !result.data?.id) {
        throw new Error('Respons server tidak sesuai. Periksa Pesanan Saya.');
      }

      const bookingId = result.data.id;
      const totalPrice = Number(result.data.total_price);

      if (!Number.isFinite(totalPrice) || totalPrice < 0) {
        throw new Error('Total pembayaran dari server tidak valid.');
      }

      Alert.alert(
        'Pemesanan Berhasil',
        `Pemesanan #${bookingId} berhasil dibuat.\nTotal pembayaran: Rp${totalPrice.toLocaleString('id-ID')}\n\nPembayaran dilakukan secara tunai setelah layanan selesai.`,
        [
          {
            text: 'Lihat Pesanan Saya',
            onPress: () => router.replace('/customer/orders'),
          },
        ],
        { cancelable: false },
      );
    } catch (error) {
      Alert.alert(
        'Pemesanan Gagal',
        error instanceof Error
          ? error.message
          : 'Terjadi kesalahan. Silakan coba kembali.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };
return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}
      showsVerticalScrollIndicator={false}
    >
      <PageHeader
        title="Pemesanan Layanan"
        description="Lengkapi detail layanan, alamat, dan jadwal yang diinginkan."
        onBack={() => router.back()}
      />

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Detail Layanan</Text>

        <Text style={styles.serviceIcon}>🧹</Text>
        <Text style={styles.serviceName}>{serviceName}</Text>

      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Alamat Pelanggan</Text>

        <Text style={styles.inputLabel}>Alamat Lengkap *</Text>
        <TextInput
          ref={addressInputRef}
          style={[styles.input, styles.multilineInput, errors.address && styles.inputError]}
          placeholder="Nama jalan, nomor rumah, RT/RW, kelurahan, kecamatan, kota"
          placeholderTextColor="#999999"
          value={address}
          onChangeText={(value) => {
            setAddress(value);
            if (errors.address) setErrors((current) => ({ ...current, address: '' }));
          }}
          maxLength={300}
          multiline
          textAlignVertical="top"
        />
        {errors.address ? <Text style={styles.errorText}>{errors.address}</Text> : null}

        <Text style={styles.helperText}>
          Pilih titik pada peta, gunakan tombol GPS di peta, lalu tekan Gunakan Lokasi Ini.
        </Text>
        <LocationMap
          latitude={latitude}
          longitude={longitude}
          onLocationChange={(nextLatitude, nextLongitude) => {
            setLatitude(nextLatitude);
            setLongitude(nextLongitude);
            setErrors((current) => ({ ...current, location: '' }));
          }}
        />
        {errors.location ? <Text style={styles.errorText}>{errors.location}</Text> : null}
        <Text style={styles.helperText}>
          Anda tetap harus mengisi alamat lengkap meskipun menggunakan GPS.
        </Text>
      </View>
      <View style={styles.card}>
        <View
          style={{
            backgroundColor: '#EAF7F0',
            padding: 12,
            borderRadius: 6,
            marginTop: 8,
          }}
        >
          <Text style={{ fontWeight: 'bold', color: '#166534', marginBottom: 8 }}>
            Estimasi Pembersihan
          </Text>

          {isServiceDistanceRejected ? (
            <Text style={styles.errorText}>{SERVICE_DISTANCE_LIMIT_MESSAGE}</Text>
          ) : isServiceQuantityInvalid || genericUnitConfigError || genericUnitValidationError ? (
            <Text style={serviceQuantityInputError || genericUnitCountValidationMessage ? styles.errorText : styles.helperText}>
              {serviceQuantityInputError || genericUnitCountValidationMessage || availabilityMessage || 'Masukkan jumlah unit yang valid untuk melihat estimasi.'}
            </Text>
          ) : estimatedServicePrice !== null &&
            estimatedDurationMinutes !== null ? (
            <>
              {isHouseCleaning && !isHouseBedroomCountOverLimit ? (
                <Text style={styles.helperText}>
                  Ukuran Rumah: {{
                    small: 'Kecil',
                    medium: 'Sedang',
                    large: 'Besar',
                    extra_large: 'Ekstra Besar',
                    very_large: 'Sangat Besar',
                  }[estimatedHouseSize ?? ''] ?? '-'}
                </Text>
              ) : null}

              <Text style={styles.helperText}>
                Harga Layanan: {formatRupiah(String(estimatedServicePrice))}
              </Text>

              <Text style={styles.helperText}>
                Durasi Pembersihan: {estimatedDurationMinutes} menit
              </Text>

              {estimatedTravelDistanceKm !== null ? (
                <>
                  <Text style={styles.helperText}>
                    Jarak Perjalanan: {estimatedTravelDistanceKm} km
                  </Text>

                  {requiresStaffConfirmation === true ? (
                    <Text style={styles.errorText}>
                      Booking ditolak. Jarak lokasi layanan maksimal 15 km dari pusat layanan.
                    </Text>
                  ) : estimatedTravelFee !== null &&
                    requiresStaffConfirmation === false ? (
                    <>
                      <Text style={styles.helperText}>
                        Biaya Perjalanan: {formatRupiah(String(estimatedTravelFee))}
                      </Text>
                      <Text style={styles.helperText}>
                        Total Estimasi: {formatRupiah(String(estimatedServicePrice + estimatedTravelFee))}
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.helperText}>
                      Biaya perjalanan belum tersedia.
                    </Text>
                  )}
                </>
              ) : (
                <Text style={styles.helperText}>
                  Pilih lokasi pada peta untuk menghitung biaya perjalanan.
                </Text>
              )}
            </>
          ) : (
            <Text style={styles.helperText}>
              {availabilityMessage ||
                'Pilih tanggal dan lengkapi jumlah objek pembersihan untuk melihat estimasi harga dan durasi.'}
            </Text>
          )}
        </View>
      </View>


            {isHouseCleaning && (
            <View
              style={{
                backgroundColor: '#EAF7F0',
                padding: 12,
                borderRadius: 6,
                marginTop: 8,
                marginBottom: 12,
              }}
            >
              <Text style={{ fontWeight: 'bold', color: '#166534', marginBottom: 4 }}>
                Informasi Layanan Rumah
              </Text>

              <Text style={styles.helperText}>
                Booking rumah hanya menerima 1–10 kamar tidur.
              </Text>

              <Text style={styles.helperText}>
                Harga dan durasi pembersihan disesuaikan dengan jumlah kamar tidur.
              </Text>
            </View>
            )}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Jadwal Pemesanan</Text>

                {isHouseCleaning && (
          <>
            <Text style={styles.inputLabel}>Jumlah Kamar Tidur *</Text>
            <TextInput
              ref={bedroomInputRef}
              style={[styles.input, errors.bedroomCount && styles.inputError]}
              placeholder="Masukkan jumlah kamar tidur"
              placeholderTextColor="#999999"
              value={bedroomCount}
              onChangeText={(value) => {
                setBedroomCount(value.replace(/[^0-9]/g, '').slice(0, 2));
                setBookingTime('');
                if (errors.bedroomCount) {
                  setErrors((current) => ({ ...current, bedroomCount: '' }));
                }
              }}
              maxLength={2}
              keyboardType="number-pad"
            />
            {errors.bedroomCount ? <Text style={styles.errorText}>{errors.bedroomCount}</Text> : null}
            {isHouseBedroomCountOverLimit ? (
              <Text style={styles.errorText}>
                Booking ditolak. Jumlah kamar tidur maksimal 10 kamar.
              </Text>
            ) : isHouseCleaning && bedroomCount.trim() !== '' && isHouseBedroomCountInvalid ? (
              <Text style={styles.errorText}>
                Jumlah kamar tidur harus bilangan bulat antara 1 sampai 10.
              </Text>
            ) : null}
            <Text style={styles.helperText}>
              Jumlah kamar tidur digunakan untuk menentukan harga dan durasi layanan rumah.
            </Text>


          </>
        )}

        {isRoomCleaning && (
          <>
            <Text style={styles.inputLabel}>Jumlah Kamar *</Text>
            <TextInput
              ref={roomInputRef}
              style={[styles.input, errors.roomCount && styles.inputError]}
              placeholder="Masukkan jumlah kamar"
              placeholderTextColor="#999999"
              value={roomCount}
              onChangeText={(value) => {
                setRoomCount(value);
                setBookingTime('');
                setErrors((current) => ({
                  ...current,
                  roomCount: getServiceUnitValidationError(serviceId, value) ?? '',
                }));
              }}
              keyboardType="number-pad"
            />
            {errors.roomCount ? <Text style={styles.errorText}>{errors.roomCount}</Text> : null}
          </>
        )}

        {isBathroomCleaning && (
          <>
            <Text style={styles.inputLabel}>Jumlah Kamar Mandi *</Text>
            <TextInput
              ref={bathroomInputRef}
              style={[styles.input, errors.bathroomCount && styles.inputError]}
              placeholder="Masukkan jumlah kamar mandi"
              placeholderTextColor="#999999"
              value={bathroomCount}
              onChangeText={(value) => {
                setBathroomCount(value);
                setBookingTime('');
                setErrors((current) => ({
                  ...current,
                  bathroomCount: getServiceUnitValidationError(serviceId, value) ?? '',
                }));
              }}
              keyboardType="number-pad"
            />
            {errors.bathroomCount ? <Text style={styles.errorText}>{errors.bathroomCount}</Text> : null}
          </>
        )}

        {isKitchenCleaning && (
          <>
            <Text style={styles.inputLabel}>Jumlah Dapur *</Text>
            <TextInput
              ref={kitchenInputRef}
              style={[styles.input, errors.kitchenCount && styles.inputError]}
              placeholder="Masukkan jumlah dapur"
              placeholderTextColor="#999999"
              value={kitchenCount}
              onChangeText={(value) => {
                setKitchenCount(value);
                setBookingTime('');
                setErrors((current) => ({
                  ...current,
                  kitchenCount: getServiceUnitValidationError(serviceId, value) ?? '',
                }));
              }}
              keyboardType="number-pad"
            />
            {errors.kitchenCount ? <Text style={styles.errorText}>{errors.kitchenCount}</Text> : null}
          </>
        )}

        {usesGenericUnitCount ? (
          <>
            <Text style={styles.inputLabel}>
              {genericUnitLabel.trim()
                ? `Jumlah ${genericUnitLabel.trim()}`
                : 'Jumlah unit'} *
            </Text>
            <TextInput
              ref={genericUnitInputRef}
              style={[
                styles.input,
                genericUnitCountValidationMessage && styles.inputError,
              ]}
              placeholder={genericUnitLabel.trim()
                ? `Masukkan jumlah ${genericUnitLabel.trim()}`
                : 'Masukkan jumlah unit'}
              placeholderTextColor="#999999"
              value={genericUnitCount}
              onChangeText={(value) => {
                setHasTouchedGenericUnitCount(true);
                setGenericUnitCount(value);
                setBookingTime('');
                setErrors((current) => ({
                  ...current,
                  genericUnitCount: getGenericUnitValidationError(value) ?? '',
                }));
              }}
              maxLength={20}
              keyboardType="number-pad"
            />
            {genericUnitCountValidationMessage ? (
              <Text style={styles.errorText}>
                {genericUnitCountValidationMessage}
              </Text>
            ) : null}
          </>
        ) : null}

        <Text style={styles.inputLabel}>Tanggal Pemesanan *</Text>
        <TouchableOpacity
          style={[styles.dateButton, errors.bookingDate && styles.inputError]}
          onPress={() => setShowDatePicker(true)}
        >
          <Text style={[
            styles.dateButtonText,
            !bookingDate && styles.datePlaceholder,
          ]}>
            {formatDateDisplay(bookingDate)}
          </Text>
          <Text style={styles.calendarIcon}>📅</Text>
        </TouchableOpacity>
        {errors.bookingDate ? <Text style={styles.errorText}>{errors.bookingDate}</Text> : null}

        {showDatePicker && (
          <DateTimePicker
            value={
              bookingDate
                ? new Date(`${bookingDate}T00:00:00`)
                : new Date()
            }
            mode="date"
            display="calendar"
            minimumDate={new Date()}
            onChange={(event, selectedDate) => {
              setShowDatePicker(false);

              if (event.type === 'set' && selectedDate) {
                const year = selectedDate.getFullYear();
                const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
                const day = String(selectedDate.getDate()).padStart(2, '0');

                setBookingDate(`${year}-${month}-${day}`);
                setBookingTime('');
                if (errors.bookingDate || errors.bookingTime) {
                  setErrors((current) => ({
                    ...current,
                    bookingDate: '',
                    bookingTime: '',
                  }));
                }
              }
            }}
          />
        )}

        <Text style={styles.inputLabel}>Jam Pemesanan *</Text>

        {isLoadingSlots && areBookingSlotsAllowed ? (
          <View style={styles.slotLoading}>
            <ActivityIndicator color="#16865C" />
            <Text style={styles.helperText}>Memeriksa jadwal tersedia...</Text>
          </View>
        ) : (
          <>
            <View style={styles.timeSlots}>
              {(areBookingSlotsAllowed ? availableSlots : []).map((slot) => (
                <TouchableOpacity
                  key={slot}
                  style={[
                    styles.timeSlot,
                    bookingTime === slot && styles.selectedTimeSlot,
                  ]}
                  onPress={() => {
                    setBookingTime(slot);
                    if (errors.bookingTime) {
                      setErrors((current) => ({ ...current, bookingTime: '' }));
                    }
                  }}
                >
                  <Text style={[
                    styles.timeSlotText,
                    bookingTime === slot && styles.selectedTimeSlotText,
                  ]}>
                    {slot}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {errors.bookingTime ? <Text style={styles.errorText}>{errors.bookingTime}</Text> : null}

            {isServiceDistanceRejected ? (
              <Text style={styles.errorText}>{SERVICE_DISTANCE_LIMIT_MESSAGE}</Text>
            ) : availabilityMessage ? (
              <Text style={styles.helperText}>{availabilityMessage}</Text>
            ) : null}
          </>
        )}
<Text style={styles.inputLabel}>Catatan Tambahan (Opsional)</Text>
        <TextInput
          style={[styles.input, styles.multilineInput]}
          placeholder="Contoh: Rumah pagar berwarna hijau."
          placeholderTextColor="#999999"
          value={notes}
          onChangeText={setNotes}
          maxLength={500}
          multiline
          textAlignVertical="top"
        />
      </View>

      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>Informasi Pembayaran</Text>
        <Text style={styles.noticeDescription}>
          Pembayaran dilakukan secara tunai setelah layanan kebersihan selesai.
        </Text>
      </View>
      <TouchableOpacity
        style={[
          styles.submitButton,
          (isSubmitting || isLoadingSlots || !bookingTime || isBookingLocationInvalid || isHouseBedroomCountInvalid || isServiceQuantityInvalid || Boolean(genericUnitConfigError) || Boolean(genericUnitValidationError)) && styles.submitButtonDisabled,
        ]}
        onPress={handleSubmitBooking}
        disabled={isSubmitting || isLoadingSlots || !bookingTime || isBookingLocationInvalid || isHouseBedroomCountInvalid || isServiceQuantityInvalid || Boolean(genericUnitConfigError) || Boolean(genericUnitValidationError)}
      >
        {isSubmitting ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.submitButtonText}>Kirim Pemesanan</Text>
        )}
      </TouchableOpacity>
</ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: NEO.canvas,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 32,
  },
  header: {
    marginBottom: 22,
  },
  backButton: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    marginBottom: 18,
    backgroundColor: NEO.surface,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    overflow: 'hidden',
    ...NEO.cardShadow,
  },
  title: {
    fontSize: 21,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: NEO.muted,
    marginTop: 6,
    lineHeight: 18,
  },

  // ================= CARD =================
  card: {
    backgroundColor: NEO.surface,
    padding: 16,
    borderRadius: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingBottom: 10,
    marginBottom: 14,
    borderBottomWidth: 2,
    borderBottomColor: NEO.ink,
  },
  serviceIcon: {
    fontSize: 30,
    marginBottom: 8,
  },
  serviceName: {
    fontSize: 17,
    fontWeight: '900',
    color: NEO.ink,
    marginBottom: 6,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderTopWidth: 2,
    borderTopColor: NEO.ink,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: NEO.muted,
  },
  value: {
    fontSize: 12,
    fontWeight: '900',
    color: NEO.ink,
  },
  price: {
    fontSize: 15,
    fontWeight: '900',
    color: NEO.ink,
  },

  // ================= FORM INPUT =================
  inputLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 7,
    marginTop: 14,
  },
  input: {
    backgroundColor: NEO.canvas,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '700',
    color: NEO.ink,
  },
  multilineInput: {
    minHeight: 90,
    textAlignVertical: 'top',
  },
  inputError: {
    borderColor: '#E11D48',
    backgroundColor: '#FFF1F2',
  },
  errorText: {
    color: NEO.ink,
    backgroundColor: '#FB7185',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 11,
    fontWeight: '800',
    marginTop: 6,
    lineHeight: 15,
  },

  helperText: {
    color: NEO.muted,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 8,
    lineHeight: 16,
  },

  // ================= TANGGAL & JAM =================
  dateButton: {
    backgroundColor: NEO.canvas,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 46,
    ...NEO.cardShadow,
  },
  dateButtonText: {
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  datePlaceholder: {
    color: NEO.muted,
    fontWeight: '600',
  },
  calendarIcon: {
    color: NEO.ink,
    fontSize: 17,
  },
  timeSlots: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 6,
  },
  timeSlot: {
    minWidth: 74,
    paddingVertical: 10,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: NEO.surface,
    borderRadius: 4,
    alignItems: 'center',
    ...NEO.cardShadow,
  },
  selectedTimeSlot: {
    backgroundColor: '#69b0d6',
    borderColor: NEO.ink,
  },
  timeSlotText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '800',
  },
  selectedTimeSlotText: {
    color: NEO.ink,
    fontWeight: '900',
  },
  slotLoading: {
    alignItems: 'center',
    padding: 20,
  },

  // ================= TOMBOL SUBMIT & NOTICE =================
  submitButton: {
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    marginBottom: 20,
    minHeight: 50,
    ...NEO.cardShadow,
  },
  submitButtonDisabled: {
    opacity: 0.5,
  },
  submitButtonText: {
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  notice: {
    backgroundColor: NEO.orange,
    padding: 13,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    marginTop: 5,
    marginBottom: 16,
    ...NEO.cardShadow,
  },
  noticeTitle: {
    fontSize: 12,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  noticeDescription: {
    fontSize: 11,
    fontWeight: '700',
    color: NEO.ink,
    lineHeight: 17,
    marginTop: 5,
  },
});
