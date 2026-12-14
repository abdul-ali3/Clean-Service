
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';

import { useFocusEffect, useLocalSearchParams, router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import LocationMap from '../../components/LocationMap';
import DateTimePicker from '@react-native-community/datetimepicker';
import API_URL, { ApiError, apiRequest, getProfileImageUrl } from '../../services/api';
import {
  getGenericUnitValidationError,
  getServiceUnitValidationError,
  getValidatedServiceDistanceKm,
  isServiceDistanceOverLimit,
  SERVICE_DISTANCE_LIMIT_MESSAGE,
  validateHouseBooking,
} from '../../services/houseBookingValidation';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NEO from '../../components/neo-theme';
import PageHeader from '../../components/page-header';

type BookingDetail = {
  id: string;
  customer_name: string;
  customer_email: string;
  staff_name: string | null;
  staff_phone: string | null;
  staff_profile_image: string | null;
  staff_id: number | null;
  service_name: string;
  service_price: string | number;
  address: string;
  booking_date: string;
  booking_time: string;
  notes: string | null;
  status: string;
  rejection_reason: string | null;
  room_count: number | null;
  bathroom_count: number | null;
  kitchen_count: number | null;
  unit_count: number | null;
  unit_price_snapshot: string | number | null;
  unit_duration_snapshot: number | null;
  unit_label_snapshot: string | null;
  bedroom_count: number | null;
  house_size: string | null;
  duration_minutes: number | null;
  travel_distance_km: string | number | null;
  travel_fee: string | number | null;
  manual_quote_status: string | null;
  quoted_service_price: string | number | null;
  quoted_duration_minutes: number | null;
  requires_staff_confirmation: boolean;
  staff_confirmation_status: string | null;
  payment_status: string | null;
  payment_method: string | null;
  total_price: string | number | null;
  service_id: number;
  latitude: number | string | null;
  longitude: number | string | null;
};

type BookingResponse = {
  status: string;
  message: string;
  data: BookingDetail;
};

function formatRupiah(value: string | number | null) {
  return `Rp${Number(value ?? 0).toLocaleString('id-ID')}`;
}

function hasValidNumericSnapshot(value: string | number | null | undefined) {
  return value !== null &&
    value !== undefined &&
    !(typeof value === 'string' && value.trim() === '') &&
    Number.isFinite(Number(value));
}

function formatDate(value: string) {
  if (!value) return '-';

  const [year, month, day] = value.split('-');
  const date = new Date(Number(year), Number(month) - 1, Number(day));

  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function getStatusLabel(status: string) {
  const labels: Record<string, string> = {
    pending: 'Menunggu konfirmasi',
    accepted: 'Diterima',
    rejected: 'Ditolak',
    in_progress: 'Sedang dikerjakan',
    completed: 'Selesai',
    cancelled: 'Dibatalkan',
  };

  return labels[status] ?? status;
}

const STATUS_INFO: Record<string, { label: string; color: string; background: string }> = {
  pending:     { label: 'Menunggu konfirmasi', color: '#B7791F', background: '#FFF4D9' }, // kuning
  accepted:    { label: 'Diterima',            color: '#2878C8', background: '#EAF3FF' }, // biru
  in_progress: { label: 'Sedang dikerjakan',   color: '#8A62C7', background: '#F1EAFE' }, // ungu
  completed:   { label: 'Selesai',             color: '#16865C', background: '#E5F6ED' }, // hijau
  rejected:    { label: 'Ditolak',             color: '#D04444', background: '#FDECEC' }, // merah
  cancelled:   { label: 'Dibatalkan',          color: '#777777', background: '#EEEEEE' }, // abu
};

function StatusProgress({ status }: { status: string }) {
  const steps = [
    { key: 'pending', label: 'Menunggu Konfirmasi' },
    { key: 'accepted', label: 'Diterima' },
    { key: 'in_progress', label: 'Sedang Dikerjakan' },
    { key: 'completed', label: 'Selesai' },
  ];

  const currentIndex = steps.findIndex((step) => step.key === status);

  if (status === 'rejected' || status === 'cancelled' || currentIndex === -1) {
    return (
      <View style={styles.progressNotice}>
        <Text style={styles.progressNoticeText}>
          {status === 'rejected'
            ? 'Pesanan ini telah ditolak.'
            : status === 'cancelled'
              ? 'Pesanan ini telah dibatalkan.'
              : 'Status pesanan belum tersedia.'}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.progressContainer}>
      <Text style={styles.sectionTitle}>Progres Pesanan</Text>

      {steps.map((step, index) => {
        const isCompleted = index < currentIndex;
        const isCurrent = index === currentIndex;
        const isActive = index <= currentIndex;

        return (
          <View key={step.key} style={styles.progressStep}>
            <View style={styles.progressIndicator}>
              <View
                style={[
                  styles.progressDot,
                  isActive && styles.progressDotActive,
                ]}
              >
                <Text
                  style={[
                    styles.progressDotText,
                    isActive && styles.progressDotTextActive,
                  ]}
                >
                  {isCompleted ? String.fromCharCode(0x2713) : String(index + 1)}
                </Text>
              </View>

              {index < steps.length - 1 ? (
                <View
                  style={[
                    styles.progressLine,
                    isCompleted && styles.progressLineActive,
                  ]}
                />
              ) : null}
            </View>

            <View style={styles.progressStepContent}>
              <Text
                style={[
                  styles.progressStepLabel,
                  isActive && styles.progressStepLabelActive,
                ]}
              >
                {step.label}
              </Text>

              {isCurrent ? (
                <Text style={styles.progressCurrentLabel}>
                  Status saat ini
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

export default function DetailOrderScreen() {
  const insets = useSafeAreaInsets();
  const scrollViewRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const editSlotsRequestId = useRef(0);
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const bookingId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [booking, setBooking] = useState<BookingDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [editAddress, setEditAddress] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editRoomCount, setEditRoomCount] = useState('');
  const [editBathroomCount, setEditBathroomCount] = useState('');
  const [editKitchenCount, setEditKitchenCount] = useState('');
  const [editUnitCount, setEditUnitCount] = useState('');
  const [editBedroomCount, setEditBedroomCount] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editLatitude, setEditLatitude] = useState<number | null>(null);
  const [editLongitude, setEditLongitude] = useState<number | null>(null);
  const [availableEditSlots, setAvailableEditSlots] = useState<string[]>([]);
  const [editServicePrice, setEditServicePrice] = useState<number | null>(null);
  const [editDurationMinutes, setEditDurationMinutes] = useState<number | null>(null);
  const [editHouseSize, setEditHouseSize] = useState<string | null>(null);
  const [isLoadingEditSlots, setIsLoadingEditSlots] = useState(false);
  const [editAvailabilityMessage, setEditAvailabilityMessage] = useState('');
  const [showEditDatePicker, setShowEditDatePicker] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const isHouseService = Number(booking?.service_id) === 4;
  const bookingCanProgress =
    ['pending', 'accepted', 'in_progress'].includes(booking?.status ?? '');
  const houseRestrictionApplies = isHouseService && bookingCanProgress;
  const houseValidation = validateHouseBooking({
    serviceId: booking?.service_id,
    bedroomCount: booking?.bedroom_count,
    roomCount: booking?.room_count,
    bathroomCount: booking?.bathroom_count,
    kitchenCount: booking?.kitchen_count,
    latitude: booking?.latitude,
    longitude: booking?.longitude,
  });
  const isManualQuoteUnresolved =
    booking?.manual_quote_status === 'pending' || booking?.manual_quote_status === 'offered';
  const travelRestrictionApplies = bookingCanProgress && houseValidation.locationMessage !== null;
  const isTravelApprovalUnresolved = travelRestrictionApplies;
  const houseValidationMessage = houseRestrictionApplies
    ? houseValidation.messages.join(' ')
    : '';
  const legacyQuoteBlockMessage = houseValidationMessage
    ? houseValidationMessage
    : 'Penawaran lama tidak dapat dilanjutkan. Pesanan ini hanya dapat ditolak atau dibatalkan.';
  const storedTravelDistance = booking?.travel_distance_km;
  const parsedStoredTravelDistance =
    storedTravelDistance === null ||
    storedTravelDistance === undefined ||
    (typeof storedTravelDistance === 'string' && storedTravelDistance.trim() === '')
      ? null
      : Number(storedTravelDistance);
  const displayedTravelDistance = houseValidation.distanceKm;
  const editDistanceKm = getValidatedServiceDistanceKm(editLatitude, editLongitude);
  const isEditDistanceRejected = isServiceDistanceOverLimit(editDistanceKm);
  const isEditLocationInvalid = editDistanceKm === null || isEditDistanceRejected;

  const isEditBedroomCountInvalid =
    Number(booking?.service_id) === 4 &&
    (!editBedroomCount ||
      !Number.isInteger(Number(editBedroomCount)) ||
      Number(editBedroomCount) < 1 ||
      Number(editBedroomCount) > 10);
  const editServiceId = Number(booking?.service_id);
  const editServiceUnitValue = editServiceId === 1
    ? editRoomCount
    : editServiceId === 2
      ? editBathroomCount
      : editServiceId === 3
        ? editKitchenCount
        : null;
  const editServiceUnitValidationMessage = getServiceUnitValidationError(
    editServiceId,
    editServiceUnitValue,
  );
  const isEditServiceUnitInvalid = editServiceUnitValidationMessage !== null;
  const isGenericUnitBooking =
    editServiceId >= 5 &&
    booking?.unit_count !== null &&
    booking?.unit_count !== undefined;
  const editGenericUnitValidationMessage = isGenericUnitBooking
    ? getGenericUnitValidationError(editUnitCount)
    : null;

  const isEditQuantityInvalid =
    Number(booking?.service_id) === 1
      ? isEditServiceUnitInvalid
      : Number(booking?.service_id) === 2
        ? isEditServiceUnitInvalid
        : Number(booking?.service_id) === 3
          ? isEditServiceUnitInvalid
          : isEditBedroomCountInvalid ||
            (isGenericUnitBooking && editGenericUnitValidationMessage !== null);

  useEffect(() => {
    if (isEditing) {
      requestAnimationFrame(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      });
    }
  }, [isEditing]);

  const staffPhoneForContact = (booking?.staff_phone ?? '').replace(/\D/g, '');

  const staffContactNumber = staffPhoneForContact.startsWith('0')
    ? `62${staffPhoneForContact.slice(1)}`
    : staffPhoneForContact.startsWith('8')
      ? `62${staffPhoneForContact}`
      : staffPhoneForContact;

  const openStaffContact = async (type: 'call' | 'whatsapp') => {
    if (!staffContactNumber) {
      Alert.alert(
        'Nomor tidak tersedia',
        'Nomor telepon petugas belum tersedia.'
      );
      return;
    }

    const url = type === 'call'
      ? `tel:+${staffContactNumber}`
      : `https://wa.me/${staffContactNumber}`;

    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(
        'Tidak dapat membuka aplikasi',
        type === 'call'
          ? 'Aplikasi telepon tidak dapat dibuka.'
          : 'WhatsApp tidak dapat dibuka.'
      );
    }
  };

  const loadBooking = useCallback(async (silent = false) => {
    if (!bookingId) {
      if (!silent) {
        setErrorMessage('ID pesanan tidak ditemukan.');
        setIsLoading(false);
      }
      return;
    }

    try {
      if (!silent) {
        setIsLoading(true);
        setErrorMessage('');
      }

      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        router.replace('/');
        return;
      }

      const result = await apiRequest<BookingResponse>(
        `/api/bookings/my-bookings/${encodeURIComponent(bookingId)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (result?.status !== 'success') {
        throw new Error(
          result?.message || 'Gagal mengambil detail pesanan.',
        );
      }

      if (!result.data || typeof result.data !== 'object' || !result.data.id) {
        throw new Error('Data detail pesanan tidak valid.');
      }

      setBooking(result.data);
    } catch (error) {
      if (!silent) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Terjadi kesalahan saat mengambil data.'
        );
      }
    } finally {
      if (!silent) {
        setIsLoading(false);
      }
    }
  }, [bookingId]);

  useFocusEffect(
    useCallback(() => {
      void loadBooking();

      const refreshInterval = setInterval(() => {
        void loadBooking(true);
      }, 15000);

      return () => {
        clearInterval(refreshInterval);
      };
    }, [loadBooking])
  );
  const cancelBooking = () => {
    if (!booking || isCancelling) return;

    Alert.alert(
      'Batalkan Pesanan?',
      'Apakah Anda yakin ingin membatalkan pesanan ini?',
      [
        { text: 'Tidak', style: 'cancel' },
        {
          text: 'Ya, Batalkan',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                setIsCancelling(true);
                const token = await SecureStore.getItemAsync('authToken');

                if (!token) {
                  router.replace('/');
                  return;
                }

                const result = await apiRequest<{
                  status: string;
                  message?: string;
                }>(
                  `/api/bookings/my-bookings/${encodeURIComponent(booking.id)}/cancel`,
                  {
                    method: 'PATCH',
                    headers: {
                      Authorization: `Bearer ${token}`,
                    },
                  },
                );

                if (result?.status !== 'success') {
                  throw new Error(
                    result?.message || 'Gagal membatalkan pesanan.',
                  );
                }

                await loadBooking();
                Alert.alert('Berhasil', result.message || 'Pesanan berhasil dibatalkan.');
              } catch (error) {
                Alert.alert(
                  'Gagal',
                  error instanceof Error
                    ? error.message
                    : 'Terjadi kesalahan saat membatalkan pesanan.'
                );
              } finally {
                setIsCancelling(false);
              }
            })();
          },
        },
      ]
    );
  };
  const loadEditSlots = async (
    date: string,
    preserveSelectedTime = true,
    bedroomCountOverride?: string,
    roomCountOverride?: string,
    bathroomCountOverride?: string,
    kitchenCountOverride?: string,
    latitudeOverride?: number | null,
    longitudeOverride?: number | null,
    unitCountOverride?: string
  ) => {
    if (!booking) return;

    const requestId = ++editSlotsRequestId.current;
    const serviceId = Number(booking.service_id);

    const selectedBedroomCount = bedroomCountOverride ?? editBedroomCount;
    const selectedRoomCount = roomCountOverride ?? editRoomCount;
    const selectedBathroomCount = bathroomCountOverride ?? editBathroomCount;
    const selectedKitchenCount = kitchenCountOverride ?? editKitchenCount;
    const selectedUnitCount = unitCountOverride ?? editUnitCount;
    const selectedLatitude = latitudeOverride === undefined ? editLatitude : latitudeOverride;
    const selectedLongitude = longitudeOverride === undefined ? editLongitude : longitudeOverride;

    const clearEditAvailability = (message: string) => {
      setAvailableEditSlots([]);
      setEditTime('');
      setEditServicePrice(null);
      setEditDurationMinutes(null);
      setEditHouseSize(null);
      setIsLoadingEditSlots(false);
      setEditAvailabilityMessage(message);
    };

    const selectedDistanceKm = getValidatedServiceDistanceKm(selectedLatitude, selectedLongitude);
    if (isServiceDistanceOverLimit(selectedDistanceKm)) {
      clearEditAvailability(SERVICE_DISTANCE_LIMIT_MESSAGE);
      return;
    }
    if (selectedLatitude === null || selectedLongitude === null || selectedDistanceKm === null) {
      clearEditAvailability('Koordinat lokasi tidak valid dan jarak tidak dapat diverifikasi.');
      return;
    }

    if (!date) {
      clearEditAvailability('Silakan pilih tanggal pemesanan.');
      return;
    }

    if (serviceId === 4 && Number(selectedBedroomCount) > 10) {
      clearEditAvailability('Booking ditolak. Jumlah kamar tidur maksimal 10 kamar.');
      return;
    }

    if (isManualQuoteUnresolved && serviceId === 4) {
      clearEditAvailability('Penawaran lama tidak dapat dilanjutkan. Tolak atau batalkan pesanan ini.');
      return;
    }

    const isPositiveInteger = (value: string) =>
      value.trim() !== '' &&
      Number.isInteger(Number(value)) &&
      Number(value) >= 1;

    if (serviceId === 1 && getServiceUnitValidationError(serviceId, selectedRoomCount)) {
      clearEditAvailability(getServiceUnitValidationError(serviceId, selectedRoomCount) || 'Jumlah kamar tidak valid.');
      return;
    }

    if (serviceId === 2 && getServiceUnitValidationError(serviceId, selectedBathroomCount)) {
      clearEditAvailability(getServiceUnitValidationError(serviceId, selectedBathroomCount) || 'Jumlah kamar mandi tidak valid.');
      return;
    }

    if (serviceId === 3 && getServiceUnitValidationError(serviceId, selectedKitchenCount)) {
      clearEditAvailability(getServiceUnitValidationError(serviceId, selectedKitchenCount) || 'Jumlah dapur tidak valid.');
      return;
    }

    if (
      serviceId === 4 &&
      (!isPositiveInteger(selectedBedroomCount) ||
        Number(selectedBedroomCount) > 10)
    ) {
      clearEditAvailability(Number(selectedBedroomCount) > 10
        ? 'Booking ditolak. Jumlah kamar tidur maksimal 10 kamar.'
        : 'Jumlah kamar tidur harus bilangan bulat antara 1 sampai 10.');
      return;
    }

    if (
      isGenericUnitBooking &&
      getGenericUnitValidationError(selectedUnitCount)
    ) {
      clearEditAvailability(
        getGenericUnitValidationError(selectedUnitCount) || 'Jumlah unit tidak valid.',
      );
      return;
    }

    try {
      setIsLoadingEditSlots(true);
      setEditAvailabilityMessage('');

      const token = await SecureStore.getItemAsync('authToken');

      if (requestId !== editSlotsRequestId.current) return;

      if (!token) {
        router.replace('/');
        return;
      }

      const query = [
        `date=${encodeURIComponent(date)}`,
        `service_id=${encodeURIComponent(String(serviceId))}`,
      ];

      if (serviceId === 1) {
        query.push(`room_count=${encodeURIComponent(selectedRoomCount)}`);
      }

      if (serviceId === 2) {
        query.push(`bathroom_count=${encodeURIComponent(selectedBathroomCount)}`);
      }

      if (serviceId === 3) {
        query.push(`kitchen_count=${encodeURIComponent(selectedKitchenCount)}`);
      }

      if (serviceId === 4) {
        query.push(`bedroom_count=${encodeURIComponent(selectedBedroomCount)}`);
      }

      if (isGenericUnitBooking) {
        query.push(`unit_count=${encodeURIComponent(String(Number(selectedUnitCount)))}`);
      }

      query.push(
        `latitude=${encodeURIComponent(String(selectedLatitude))}`,
        `longitude=${encodeURIComponent(String(selectedLongitude))}`,
      );

      const originalDate = booking.booking_date.slice(0, 10);
      if (serviceId >= 5 || date === originalDate) {
        query.push(
          `exclude_booking_id=${encodeURIComponent(String(booking.id))}`
        );
      }

      const result = await apiRequest<{
        status: string;
        message?: string;
        data?: {
          available_slots?: string[];
          service_price?: number;
          duration_minutes?: number;
          house_size?: string | null;
          bedroom_count?: number | null;
          room_count?: number | null;
          bathroom_count?: number | null;
          kitchen_count?: number | null;
          unit_count?: number | null;
          unit_price_snapshot?: number | string | null;
          unit_duration_snapshot?: number | null;
          unit_label_snapshot?: string | null;
        };
      }>(
        `/api/bookings/availability?${query.join('&')}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (requestId !== editSlotsRequestId.current) return;

      if (result?.status !== 'success') {
        throw new Error(
          result?.message || 'Gagal memeriksa jadwal.',
        );
      }

      const slots: string[] = result.data?.available_slots ?? [];

      setEditServicePrice(result.data?.service_price ?? null);
      setEditDurationMinutes(result.data?.duration_minutes ?? null);
      setEditHouseSize(result.data?.house_size ?? null);

      setAvailableEditSlots(slots);
      setEditTime((current) =>
        preserveSelectedTime && slots.includes(current) ? current : ''
      );

      setEditAvailabilityMessage(
        slots.length > 0
          ? 'Silakan pilih salah satu jam yang tersedia.'
          : 'Tidak ada jadwal tersedia pada tanggal tersebut.'
      );
    } catch (error) {
      if (requestId !== editSlotsRequestId.current) return;

      setAvailableEditSlots([]);
      setEditTime('');
      setEditServicePrice(null);
      setEditDurationMinutes(null);
      setEditHouseSize(null);
      setEditAvailabilityMessage(
        error instanceof Error
          ? error.message
          : 'Terjadi kesalahan saat mengambil jadwal.'
      );
    } finally {
      if (requestId === editSlotsRequestId.current) {
        setIsLoadingEditSlots(false);
      }
    }
  };
  const startEditing = () => {
    if (!booking || booking.status !== 'pending' || booking.manual_quote_status === 'accepted') return;

    if (booking.payment_status === 'paid') {
      Alert.alert(
        'Pesanan tidak dapat diedit',
        'Pesanan yang sudah dibayar tidak dapat diubah.'
      );
      return;
    }

    const originalDate = booking.booking_date.slice(0, 10);

    setEditAddress(booking.address);
    setEditDate(originalDate);
    setEditTime(booking.booking_time.slice(0, 5));
    setEditBedroomCount(
      booking.bedroom_count === null ? '' : String(booking.bedroom_count)
    );
    setEditRoomCount(booking.room_count === null ? '' : String(booking.room_count));
    setEditBathroomCount(booking.bathroom_count === null ? '' : String(booking.bathroom_count));
    setEditKitchenCount(booking.kitchen_count === null ? '' : String(booking.kitchen_count));
    setEditUnitCount(
      booking.unit_count === null ? '' : String(booking.unit_count),
    );
    setEditNotes(booking.notes ?? '');
    setEditLatitude(
      booking.latitude === null ? null : Number(booking.latitude)
    );
    setEditLongitude(
      booking.longitude === null ? null : Number(booking.longitude)
    );
    setAvailableEditSlots([]);
    setEditServicePrice(null);
    setEditDurationMinutes(null);
    setEditHouseSize(null);
    setEditAvailabilityMessage('');
    setIsEditing(true);

    void loadEditSlots(
      originalDate,
      true,
      booking.bedroom_count === null ? '' : String(booking.bedroom_count),
      booking.room_count === null ? '' : String(booking.room_count),
      booking.bathroom_count === null ? '' : String(booking.bathroom_count),
      booking.kitchen_count === null ? '' : String(booking.kitchen_count),
      booking.latitude === null ? null : Number(booking.latitude),
      booking.longitude === null ? null : Number(booking.longitude),
      booking.unit_count === null ? '' : String(booking.unit_count),
    );
  };
  const cancelEditing = () => {
    setIsEditing(false);
    setAvailableEditSlots([]);
    setEditAvailabilityMessage('');
  };

  const saveEditing = async () => {
    if (
      !booking ||
      !bookingId ||
      isSavingEdit ||
      isEditQuantityInvalid
    ) return;

    if (booking.status !== 'pending') {
      Alert.alert('Tidak dapat diedit', 'Status pesanan sudah berubah.');
      setIsEditing(false);
      return;
    }



    if (!editAddress.trim()) {
      Alert.alert('Alamat wajib diisi', 'Silakan masukkan alamat lengkap.');
      return;
    }

    if (!editDate || !editTime) {
      Alert.alert('Jadwal belum lengkap', 'Pilih tanggal dan jam pemesanan.');
      return;
    }

    if (!availableEditSlots.includes(editTime)) {
      Alert.alert(
        'Jadwal tidak tersedia',
        'Silakan pilih jam yang tersedia pada tanggal tersebut.'
      );
      return;
    }

    if (editLatitude === null || editLongitude === null) {
      Alert.alert(
        'Koordinat lokasi diperlukan',
        'Pilih lokasi di peta atau ambil ulang GPS sebelum menyimpan perubahan alamat.'
      );
      return;
    }

    const selectedEditDistanceKm = getValidatedServiceDistanceKm(editLatitude, editLongitude);
    if (selectedEditDistanceKm === null) {
      Alert.alert('Lokasi tidak valid', 'Koordinat lokasi tidak valid dan jarak tidak dapat diverifikasi.');
      return;
    }
    if (isServiceDistanceOverLimit(selectedEditDistanceKm)) {
      Alert.alert('Booking ditolak', SERVICE_DISTANCE_LIMIT_MESSAGE);
      return;
    }

    try {
      setIsSavingEdit(true);

      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        router.replace('/');
        return;
      }

      const result = await apiRequest<{
        status: string;
        message?: string;
      }>(
        `/api/bookings/my-bookings/${encodeURIComponent(bookingId)}`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            address: editAddress.trim(),
            booking_date: editDate,
            booking_time: editTime,
            notes: editNotes.trim(),
            latitude: editLatitude,
            longitude: editLongitude,
            ...(Number(booking.service_id) === 1
              ? { room_count: Number(editRoomCount) }
              : {}),
            ...(Number(booking.service_id) === 2
              ? { bathroom_count: Number(editBathroomCount) }
              : {}),
            ...(Number(booking.service_id) === 3
              ? { kitchen_count: Number(editKitchenCount) }
              : {}),
            ...(Number(booking.service_id) === 4
              ? { bedroom_count: Number(editBedroomCount) }
              : {}),
            ...(isGenericUnitBooking
              ? { unit_count: Number(editUnitCount) }
              : {}),
          }),
        },
      );

      if (result?.status !== 'success') {
        throw new Error(
          result?.message || 'Gagal memperbarui pesanan.',
        );
      }

      setIsEditing(false);
      Alert.alert(
        'Pesanan berhasil diperbarui',
        'Jadwal, alamat, dan perhitungan biaya perjalanan telah diperbarui.'
      );

      await loadBooking();
    } catch (error) {
      Alert.alert(
        'Gagal memperbarui pesanan',
        error instanceof Error
          ? error.message
          : 'Terjadi kesalahan saat menyimpan perubahan.'
      );
    } finally {
      setIsSavingEdit(false);
    }
  };

  const respondToManualQuote = () => {
    if (!booking || booking.manual_quote_status !== 'offered') return;
    Alert.alert(
      'Tolak penawaran?',
      'Permintaan rumah ini akan ditutup.',
      [
        { text: 'Kembali', style: 'cancel' },
        { text: 'Tolak', style: 'destructive', onPress: () => {
          void (async () => {
            try {
              const token = await SecureStore.getItemAsync('authToken');
              if (!token) {
                Alert.alert('Sesi berakhir', 'Silakan login kembali sebelum merespons penawaran.');
                router.replace('/');
                return;
              }
              await apiRequest(`/api/bookings/my-bookings/${encodeURIComponent(String(booking.id))}/manual-quote-response`, {
                method: 'PATCH',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({ decision: 'reject' }),
              });
              Alert.alert('Berhasil', 'Penawaran ditolak.');
              await loadBooking();
            } catch (error) {
              if (error instanceof ApiError && error.status === 401) {
                await SecureStore.deleteItemAsync('authToken');
                await SecureStore.deleteItemAsync('userData');
                router.replace('/');
              }
              Alert.alert('Tidak dapat memproses', error instanceof Error ? error.message : 'Terjadi kesalahan.');
            }
          })();
        } },
      ],
    );
  };
  return (
    <ScrollView ref={scrollViewRef} style={styles.container} contentContainerStyle={[styles.contentContainer, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 24) + 72 }]}>
      <PageHeader
        title="Detail Pesanan"
        description="Rincian layanan, jadwal, perjalanan, dan pembayaran."
        onBack={() => router.back()}
      />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#16865C" />
          <Text style={styles.infoText}>Memuat detail pesanan...</Text>
        </View>
      ) : errorMessage ? (
        <View style={styles.card}>
          <Text style={styles.errorText}>{errorMessage}</Text>

          <TouchableOpacity style={styles.retryButton} onPress={() => void loadBooking()}>
            <Text style={styles.retryText}>Coba Lagi</Text>
          </TouchableOpacity>
        </View>
      ) : booking ? (
        <>
          <View style={styles.card}>
            <Text style={styles.label}>Nomor Pesanan</Text>

            <Text style={styles.value}>Pesanan {booking.id}</Text>
            {booking.status === 'pending' &&
            booking.payment_status !== 'paid' &&
            booking.manual_quote_status !== 'accepted' &&
            !isEditing ? (
              <TouchableOpacity
                style={styles.editCardButton}
                onPress={startEditing}
                activeOpacity={0.8}
              >
                <Ionicons name="create-outline" size={18} color={NEO.ink} />
                <Text style={styles.editCardButtonText}>Edit Pesanan</Text>
              </TouchableOpacity>
            ) : null}

            {(() => {
              const info = STATUS_INFO[booking.status] ?? {
                label: getStatusLabel(booking.status),
                color: '#16865C',
                background: '#E5F6ED',
              };

              return (
                <View style={[styles.statusBox, { backgroundColor: info.background }]}>
                  <Text style={styles.label}>Status Pesanan</Text>
                  <Text style={[styles.statusText, { color: info.color }]}>
                    {info.label}
                  </Text>
                </View>
              );
            })()}

            <StatusProgress status={booking.status} />
            {booking.rejection_reason ? (
              <DetailRow
                label="Alasan penolakan"
                value={booking.rejection_reason}
              />
            ) : null}
          </View>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Informasi Petugas</Text>

            <View style={styles.staffHeader}>
              <View style={styles.staffAvatar}>
                {booking.staff_profile_image ? (
                  <Image
                    source={{
                      uri: getProfileImageUrl(booking.staff_profile_image) ?? undefined,
                    }}
                    style={styles.staffAvatarImage}
                    contentFit="cover"
                  />
                ) : (
                  <Text style={styles.staffAvatarFallback}>{String.fromCodePoint(0x1F464)}</Text>
                )}
              </View>

              <View style={styles.staffIdentity}>
                <Text style={styles.staffName}>
                  {booking.staff_name || 'Belum ditugaskan'}
                </Text>
                <Text style={styles.staffRole}>Petugas CleanService</Text>
              </View>
            </View>

            <DetailRow
              label="Nomor telepon petugas"
              value={booking.staff_phone || 'Belum tersedia'}
            />

            {booking.staff_phone ? (
              <View style={styles.staffActions}>
                <TouchableOpacity
                  style={styles.callButton}
                  onPress={() => void openStaffContact('call')}
                  disabled={!staffContactNumber}
                >
                  <Ionicons name="call-outline" size={17} color="#16865C" />
                  <Text style={styles.staffActionText}>Telepon</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.whatsappButton}
                  onPress={() => void openStaffContact('whatsapp')}
                  disabled={!staffContactNumber}
                >
                  <Ionicons name="logo-whatsapp" size={17} color="#16865C" />
                  <Text style={styles.staffActionText}>WhatsApp</Text>
                </TouchableOpacity>
              </View>
            ) : null}

          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Informasi Pelanggan</Text>
            <DetailRow label="Nama" value={booking.customer_name} />
            <DetailRow label="Email" value={booking.customer_email} />
            <DetailRow label="Alamat" value={booking.address} />

          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Informasi Layanan</Text>
            <DetailRow label="Layanan" value={booking.service_name} />
            {houseRestrictionApplies && houseValidation.messages.length > 0 ? (
              <View style={styles.statusBox}>
                <Text style={styles.statusText}>{houseValidation.messages.join('\n')}</Text>
                <Text style={styles.editHelperText}>Pesanan ini tidak dapat dilanjutkan. Gunakan tindakan Tolak atau Batalkan yang tersedia.</Text>
              </View>
            ) : null}
            <DetailRow
              label="Harga layanan"
              value={isManualQuoteUnresolved
                ? legacyQuoteBlockMessage
                : houseRestrictionApplies && houseValidation.bedroomMessage
                  ? houseValidation.bedroomMessage
                  : formatRupiah(booking.service_price)}
            />

            {booking.room_count !== null ? (
              <DetailRow
                label="Jumlah kamar"
                value={String(booking.room_count)}
              />
            ) : null}

            {booking.bathroom_count !== null ? (
              <DetailRow
                label="Jumlah kamar mandi"
                value={String(booking.bathroom_count)}
              />
            ) : null}

            {booking.kitchen_count !== null ? (
              <DetailRow
                label="Jumlah dapur"
                value={String(booking.kitchen_count)}
              />
            ) : null}

            {booking.bedroom_count !== null ? (
              <DetailRow
                label="Jumlah kamar tidur"
                value={String(booking.bedroom_count)}
              />
            ) : null}

            {isGenericUnitBooking && booking.unit_label_snapshot?.trim() ? (
              <DetailRow
                label="Label unit"
                value={booking.unit_label_snapshot.trim()}
              />
            ) : null}
            {isGenericUnitBooking ? (
              <DetailRow
                label={booking.unit_label_snapshot?.trim()
                  ? `Jumlah ${booking.unit_label_snapshot.trim()}`
                  : 'Jumlah unit'}
                value={String(booking.unit_count)}
              />
            ) : null}
            {isGenericUnitBooking && hasValidNumericSnapshot(booking.unit_price_snapshot) ? (
              <DetailRow
                label="Harga per unit"
                value={formatRupiah(booking.unit_price_snapshot)}
              />
            ) : null}
            {isGenericUnitBooking &&
            booking.unit_duration_snapshot !== null &&
            Number.isSafeInteger(Number(booking.unit_duration_snapshot)) &&
            Number(booking.unit_duration_snapshot) > 0 ? (
              <DetailRow
                label="Durasi per unit"
                value={`${booking.unit_duration_snapshot} menit`}
              />
            ) : null}

            {booking.house_size ? (
              <DetailRow
                label="Ukuran rumah"
                value={
                  {
                    small: 'Kecil',
                    medium: 'Sedang',
                    large: 'Besar',
                    extra_large: 'Ekstra Besar',
                    very_large: 'Sangat Besar',
                  }[booking.house_size] ?? booking.house_size
                }
              />
            ) : null}

            <DetailRow
              label="Durasi pengerjaan"
              value={`${booking.duration_minutes ?? 0} menit`}
            />

          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Jadwal Pemesanan</Text>
            <DetailRow
              label="Tanggal"
              value={formatDate(booking.booking_date)}
            />
            <DetailRow
              label="Waktu"
              value={booking.booking_time?.slice(0, 5) ?? '-'}
            />
            <DetailRow
              label="Catatan"
              value={booking.notes || '-'}
            />

          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Perjalanan & Pembayaran</Text>
            <Text style={styles.subSectionTitle}>Biaya Perjalanan</Text>
            <DetailRow
              label="Jarak"
              value={displayedTravelDistance === null
                ? 'Jarak tidak dapat diverifikasi'
                : `${displayedTravelDistance.toFixed(2)} km`}
            />
            <DetailRow
              label="Biaya perjalanan"
              value={travelRestrictionApplies
                ? houseValidation.locationMessage || SERVICE_DISTANCE_LIMIT_MESSAGE
                : isTravelApprovalUnresolved
                  ? 'Booking ditolak. Jarak lokasi layanan maksimal 15 km dari pusat layanan.'
                  : formatRupiah(booking.travel_fee)}
            />

            {!isHouseService && booking.requires_staff_confirmation ? (
              <DetailRow
                label="Konfirmasi petugas"
                value={
                  booking.staff_confirmation_status === 'approved'
                    ? 'Disetujui'
                    : booking.staff_confirmation_status === 'rejected'
                      ? 'Ditolak'
                      : 'Menunggu konfirmasi'
                }
              />
            ) : null}

            <View style={styles.sectionDivider} />

            <Text style={styles.subSectionTitle}>Informasi Pembayaran</Text>
            {isManualQuoteUnresolved ? (
              <View style={styles.statusBox}>
                <Text style={styles.statusText}>
                  {legacyQuoteBlockMessage}
                </Text>
                {booking.manual_quote_status === 'offered' ? (
                  <View style={styles.staffActions}>
                    <Text style={styles.editHelperText}>Penawaran lama hanya dapat ditolak dan ditutup.</Text>
                    <TouchableOpacity style={styles.whatsappButton} onPress={respondToManualQuote}>
                      <Text style={styles.staffActionText}>Tolak</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
                <Text style={styles.editHelperText}>Penawaran lama hanya dapat ditolak; harga atau jadwalnya tidak dapat disetujui lewat penawaran manual.</Text>
              </View>
            ) : null}
            <DetailRow
              label="Harga layanan"
              value={isManualQuoteUnresolved
                ? legacyQuoteBlockMessage
                : houseRestrictionApplies && houseValidation.bedroomMessage
                  ? houseValidation.bedroomMessage
                  : formatRupiah(booking.service_price)}
            />
            <DetailRow
              label="Biaya perjalanan"
              value={travelRestrictionApplies
                ? houseValidation.locationMessage || SERVICE_DISTANCE_LIMIT_MESSAGE
                : isTravelApprovalUnresolved
                  ? 'Booking ditolak. Jarak lokasi layanan maksimal 15 km dari pusat layanan.'
                  : formatRupiah(booking.travel_fee)}
            />

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total Pembayaran</Text>
              <Text style={styles.totalValue}>
                {travelRestrictionApplies
                  ? houseValidation.locationMessage || SERVICE_DISTANCE_LIMIT_MESSAGE
                  : houseRestrictionApplies && houseValidation.messages.length > 0
                    ? houseValidation.messages.join(' ')
                  : isManualQuoteUnresolved
                    ? legacyQuoteBlockMessage
                    : isTravelApprovalUnresolved
                      ? 'Booking ditolak. Jarak lokasi layanan maksimal 15 km dari pusat layanan.'
                      : formatRupiah(booking.total_price)}
              </Text>
            </View>

            <DetailRow
              label="Metode pembayaran"
              value={
                booking.payment_method === 'cash'
                  ? 'Tunai'
                  : booking.payment_method || 'Belum tersedia'
              }
            />
            <DetailRow
              label="Status pembayaran"
              value={
                booking.payment_status === 'paid'
                  ? 'Sudah dibayar'
                  : 'Belum dibayar'
              }
            />

            {booking.status === 'pending' &&
            booking.payment_status === 'unpaid' &&
            booking.staff_id === null &&
            !isEditing ? (
              <TouchableOpacity
                style={styles.cancelBottomButton}
                onPress={cancelBooking}
                disabled={isCancelling}
                activeOpacity={0.8}
              >
                {isCancelling ? (
                  <ActivityIndicator size="small" color="#DC2626" />
                ) : (
                  <Ionicons name="trash-outline" size={18} color="#D04444" />
                )}
                <Text style={styles.cancelBottomButtonText}>
                  {isCancelling ? 'Membatalkan...' : 'Batalkan Pesanan'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {isEditing ? (
            <View style={styles.editCard}>
              <Text style={styles.editTitle}>Edit Pesanan</Text>

              <Text style={styles.editLabel}>Alamat Pembersihan</Text>
              <TextInput
                value={editAddress}
                onChangeText={(value) => {
                  setEditAddress(value);
                  if (value.trim() !== booking.address.trim()) {
                    setEditLatitude(null);
                    setEditLongitude(null);
                  } else {
                    setEditLatitude(
                      booking.latitude === null ? null : Number(booking.latitude)
                    );
                    setEditLongitude(
                      booking.longitude === null ? null : Number(booking.longitude)
                    );
                  }
                }}
                placeholder="Masukkan alamat lengkap"
                editable={!isEditQuantityInvalid}
                multiline
                style={[styles.editInput, styles.editMultilineInput]}
              />

              <Text
                style={
                  editLatitude !== null && editLongitude !== null
                    ? styles.editLocationStatusOk
                    : styles.editLocationStatusMissing
                }
              >
                {editLatitude !== null && editLongitude !== null
                  ? 'Koordinat lokasi tersedia.'
                  : 'Lokasi belum ditentukan. Pilih di peta atau ambil lokasi GPS sebelum menyimpan.'}
              </Text>

              <Text style={styles.editLabel}>Pilih Titik Lokasi</Text>
              <Text style={styles.editHelperText}>
                Ketuk peta untuk memilih lokasi atau geser marker. Koordinat tersimpan ditampilkan saat formulir dibuka.
              </Text>
              <LocationMap
                latitude={editLatitude}
                longitude={editLongitude}
                disabled={isEditQuantityInvalid}
                onLocationChange={(nextLatitude, nextLongitude) => {
                  setEditLatitude(nextLatitude);
                  setEditLongitude(nextLongitude);
                  setAvailableEditSlots([]);
                  setEditTime('');
                  void loadEditSlots(editDate, false, undefined, undefined, undefined, undefined, nextLatitude, nextLongitude);
                }}
              />
              {isEditLocationInvalid ? (
                <Text style={styles.errorText}>
                  {isEditDistanceRejected
                    ? SERVICE_DISTANCE_LIMIT_MESSAGE
                    : 'Koordinat lokasi tidak valid dan jarak tidak dapat diverifikasi.'}
                </Text>
              ) : null}

              {Number(booking.service_id) === 1 ? (
                <>
                  <Text style={styles.editLabel}>Jumlah Kamar *</Text>
                  <TextInput
                    value={editRoomCount}
                    onChangeText={(value) => {
                      const nextValue = value;
                      setEditRoomCount(nextValue);
                      setShowEditDatePicker(false);
                      setEditTime('');
                      void loadEditSlots(editDate, false, undefined, nextValue);
                    }}
                    placeholder="Masukkan jumlah kamar"
                    keyboardType="number-pad"
                    editable={!isManualQuoteUnresolved}
                    style={[styles.editInput, { marginBottom: 8 }]}
                  />
                  {editServiceUnitValidationMessage ? (
                    <Text style={styles.errorText}>{editServiceUnitValidationMessage}</Text>
                  ) : null}
                  <Text style={styles.editHelperText}>
                    Jumlah kamar menentukan harga dan durasi pembersihan.
                  </Text>
                </>
              ) : null}

              {Number(booking.service_id) === 2 ? (
                <>
                  <Text style={styles.editLabel}>Jumlah Kamar Mandi *</Text>
                  <TextInput
                    value={editBathroomCount}
                    onChangeText={(value) => {
                      const nextValue = value;
                      setEditBathroomCount(nextValue);
                      setShowEditDatePicker(false);
                      setEditTime('');
                      void loadEditSlots(editDate, false, undefined, undefined, nextValue);
                    }}
                    placeholder="Masukkan jumlah kamar mandi"
                    keyboardType="number-pad"
                    style={[styles.editInput, { marginBottom: 8 }]}
                  />
                  {editServiceUnitValidationMessage ? (
                    <Text style={styles.errorText}>{editServiceUnitValidationMessage}</Text>
                  ) : null}
                  <Text style={styles.editHelperText}>
                    Jumlah kamar mandi menentukan harga dan durasi pembersihan.
                  </Text>
                </>
              ) : null}

              {Number(booking.service_id) === 3 ? (
                <>
                  <Text style={styles.editLabel}>Jumlah Dapur *</Text>
                  <TextInput
                    value={editKitchenCount}
                    onChangeText={(value) => {
                      const nextValue = value;
                      setEditKitchenCount(nextValue);
                      setShowEditDatePicker(false);
                      setEditTime('');
                      void loadEditSlots(editDate, false, undefined, undefined, undefined, nextValue);
                    }}
                    placeholder="Masukkan jumlah dapur"
                    keyboardType="number-pad"
                    style={[styles.editInput, { marginBottom: 8 }]}
                  />
                  {editServiceUnitValidationMessage ? (
                    <Text style={styles.errorText}>{editServiceUnitValidationMessage}</Text>
                  ) : null}
                  <Text style={styles.editHelperText}>
                    Jumlah dapur menentukan harga dan durasi pembersihan.
                  </Text>
                </>
              ) : null}
              {Number(booking.service_id) === 4 ? (
                <>
                  <Text style={styles.editLabel}>Jumlah Kamar Tidur *</Text>
                  <TextInput
                    value={editBedroomCount}
                    onChangeText={(value) => {
                      const nextValue = value.replace(/[^0-9]/g, '');
                      setEditBedroomCount(nextValue);
                      setShowEditDatePicker(false);
                      setEditTime('');
                      void loadEditSlots(editDate, false, nextValue);
                    }}
                    placeholder="Masukkan jumlah kamar tidur"
                    keyboardType="number-pad"
                    style={[styles.editInput, { marginBottom: 8 }]}
                  />
                  <Text style={styles.editHelperText}>
                    {isManualQuoteUnresolved
                    ? 'Booking rumah hanya menerima 1–10 kamar tidur.'
                      : 'Jumlah kamar menentukan ukuran rumah, harga, dan durasi pembersihan.'}
                  </Text>

                  {isEditBedroomCountInvalid ? (
  <Text style={{ color: '#DC2626', fontSize: 12, marginBottom: 10 }}>
    {!editBedroomCount.trim()
      ? 'Jumlah kamar tidur wajib diisi.'
      : Number(editBedroomCount) < 1
        ? 'Jumlah kamar tidur minimal 1.'
        : Number(editBedroomCount) > 10
          ? 'Booking ditolak. Jumlah kamar tidur maksimal 10 kamar.'
          : 'Jumlah kamar tidur tidak valid.'}
  </Text>
) : null}

                  {!isEditQuantityInvalid && editServicePrice !== null && editDurationMinutes !== null ? (
                <View
                  style={{
                    backgroundColor: '#EAF7F0',
                    padding: 12,
                    borderRadius: 6,
                    marginBottom: 16,
                  }}
                >
                  <Text style={{ fontWeight: 'bold', marginBottom: 8, color: '#166534' }}>
                    Estimasi Pembersihan
                  </Text>

                  <Text style={styles.editHelperText}>
                    Ukuran Rumah: {
                      {
                        small: 'Kecil',
                        medium: 'Sedang',
                        large: 'Besar',
                        extra_large: 'Ekstra Besar',
                        very_large: 'Sangat Besar',
                      }[editHouseSize ?? ''] ?? '-'
                    }
                  </Text>

                  <Text style={styles.editHelperText}>
                    Harga Layanan: {formatRupiah(editServicePrice)}
                  </Text>

                  <Text style={styles.editHelperText}>
                    Durasi: {editDurationMinutes} menit
                  </Text>
                </View>
              ) : null}
                </>
              ) : null}

              {isGenericUnitBooking ? (
                <>
                  <Text style={styles.editLabel}>
                    {booking.unit_label_snapshot?.trim()
                      ? `Jumlah ${booking.unit_label_snapshot.trim()}`
                      : 'Jumlah unit'}
                  </Text>
                  <TextInput
                    value={editUnitCount}
                    onChangeText={(value) => {
                      setEditUnitCount(value);
                      setShowEditDatePicker(false);
                      setEditTime('');
                      setAvailableEditSlots([]);
                      setEditServicePrice(null);
                      setEditDurationMinutes(null);
                      void loadEditSlots(
                        editDate,
                        false,
                        undefined,
                        undefined,
                        undefined,
                        undefined,
                        undefined,
                        undefined,
                        value,
                      );
                    }}
                    placeholder="Masukkan jumlah unit"
                    keyboardType="number-pad"
                    maxLength={20}
                    style={[styles.editInput, { marginBottom: 8 }]}
                  />
                  {editGenericUnitValidationMessage ? (
                    <Text style={styles.errorText}>
                      {editGenericUnitValidationMessage}
                    </Text>
                  ) : null}
                </>
              ) : null}

              {isGenericUnitBooking &&
              !isEditQuantityInvalid &&
              editServicePrice !== null &&
              editDurationMinutes !== null ? (
                <View style={styles.editEstimateCard}>
                  <Text style={styles.editEstimateTitle}>Estimasi Pembersihan</Text>
                  <Text style={styles.editHelperText}>
                    Harga Layanan: {formatRupiah(editServicePrice)}
                  </Text>
                  <Text style={styles.editHelperText}>
                    Durasi: {editDurationMinutes} menit
                  </Text>
                </View>
              ) : null}

              <Text style={styles.editLabel}>Tanggal Pembersihan</Text>
              <TouchableOpacity
                onPress={() => setShowEditDatePicker(true)}
                disabled={isEditQuantityInvalid}
                style={styles.editDateButton}
              >
                <Text style={styles.editDateText}>{editDate}</Text>
              </TouchableOpacity>

              {showEditDatePicker && !isEditQuantityInvalid ? (
                <DateTimePicker
                  value={new Date(`${editDate}T00:00:00`)}
                  mode="date"
                  display="default"
                  minimumDate={new Date()}
                  onChange={(_, selectedDate) => {
                    setShowEditDatePicker(false);
                    if (selectedDate) {
                      const year = selectedDate.getFullYear();
                      const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
                      const day = String(selectedDate.getDate()).padStart(2, '0');
                      const nextDate = `${year}-${month}-${day}`;
                      setEditDate(nextDate);
                      setEditTime('');
                      void loadEditSlots(nextDate, false);
                    }
                  }}
                />
              ) : null}

              <Text style={styles.editLabel}>Jam Pembersihan</Text>

              {isLoadingEditSlots ? (
                <ActivityIndicator size="small" color="#16865C" />
              ) : (
                <View style={styles.editSlotsContainer}>
                  {(isEditDistanceRejected || isEditQuantityInvalid ? [] : availableEditSlots).map((slot) => {
                    const slotLabel = slot.slice(0, 5);
                    const selected = editTime === slotLabel;

                    return (
                      <TouchableOpacity
                        key={slotLabel}
                        onPress={() => setEditTime(slotLabel)}
                        disabled={isEditQuantityInvalid}
                        style={[
                          styles.editSlot,
                          selected && styles.editSlotSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.editSlotText,
                            selected && styles.editSlotTextSelected,
                          ]}
                        >
                          {slotLabel}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {isEditDistanceRejected ? (
                <Text style={styles.editHelperText}>{SERVICE_DISTANCE_LIMIT_MESSAGE}</Text>
              ) : !isEditQuantityInvalid && editAvailabilityMessage ? (
                <Text style={styles.editMessage}>{editAvailabilityMessage}</Text>
              ) : null}

              <Text style={styles.editLabel}>Catatan Tambahan</Text>
              <TextInput
                value={editNotes}
                onChangeText={setEditNotes}
                placeholder="Catatan tambahan (opsional)"
                editable={!isEditQuantityInvalid}
                multiline
                style={[styles.editInput, styles.editMultilineInput]}
              />

              <TouchableOpacity
                onPress={saveEditing}
                disabled={isSavingEdit || isLoadingEditSlots || isEditQuantityInvalid || isEditLocationInvalid}
                style={[
                  styles.editSaveButton,
                  (isSavingEdit || isLoadingEditSlots || isEditQuantityInvalid || isEditLocationInvalid) &&
                    styles.editSaveButtonDisabled,
                ]}
              >
                <Text style={styles.editSaveButtonText}>
                  {isSavingEdit ? 'Menyimpan Perubahan...' : 'Simpan Perubahan'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={cancelEditing}
                disabled={isSavingEdit}
                style={styles.editCancelButton}
              >
                <Text style={styles.editCancelButtonText}>Batal</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: NEO.canvas,
  },
  contentContainer: {
    paddingHorizontal: 18,
    paddingTop: 55,
    paddingBottom: 60,
  },
  backButton: {
    marginBottom: 18,
    alignSelf: 'flex-start',
    backgroundColor: NEO.surface,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  backText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 21,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
  },
  editLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    ...NEO.cardShadow,
  },
  editLinkText: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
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
  cancelBottomButton: {
    minHeight: 46,
    marginTop: 18,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: '#FFE4E6',
    borderRadius: 4,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...NEO.cardShadow,
  },
  cancelBottomButtonText: {
    color: '#B91C1C',
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  actionButton: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    ...NEO.cardShadow,
  },
  editActionButton: {
    backgroundColor: '#69b0d6',
  },
  cancelActionButton: {
    backgroundColor: '#FB7185',
  },
  actionButtonDisabled: {
    backgroundColor: '#D1D5DB',
  },
  actionButtonText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },

  // ================= TEXT & LABELS =================
  label: {
    color: NEO.muted,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  value: {
    color: NEO.ink,
    fontSize: 18,
    fontWeight: '900',
    marginTop: 2,
  },
  sectionTitle: {
    color: NEO.ink,
    fontSize: 15,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingBottom: 10,
    marginBottom: 14,
    borderBottomWidth: 2,
    borderBottomColor: NEO.ink,
  },
  row: {
    marginBottom: 12,
  },
  rowLabel: {
    color: NEO.muted,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  rowValue: {
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 19,
  },

  // ================= STATUS & PROGRESS =================
  statusBox: {
    backgroundColor: NEO.canvas,
    borderWidth: 1,
    borderColor: NEO.ink,
    padding: 12,
    borderRadius: 4,
    marginTop: 14,
    marginBottom: 12,
  },
  statusText: {
    color: NEO.ink,
    fontWeight: '900',
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginTop: 3,
  },
  progressContainer: {
    backgroundColor: NEO.canvas,
    padding: 14,
    borderRadius: 4,
    marginTop: 4,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: NEO.ink,
  },
  progressStep: {
    flexDirection: 'row',
    minHeight: 54,
  },
  progressIndicator: {
    width: 30,
    alignItems: 'center',
  },
  progressDot: {
    width: 26,
    height: 26,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: NEO.surface,
  },
  progressDotActive: {
    borderColor: NEO.ink,
    backgroundColor: '#69b0d6',
  },
  progressDotText: {
    color: NEO.muted,
    fontSize: 11,
    fontWeight: '900',
  },
  progressDotTextActive: {
    color: NEO.ink,
  },
  progressLine: {
    width: 2,
    flex: 1,
    backgroundColor: '#CBD5E1',
  },
  progressLineActive: {
    backgroundColor: NEO.ink,
  },
  progressStepContent: {
    flex: 1,
    paddingLeft: 12,
    paddingBottom: 14,
  },
  progressStepLabel: {
    color: NEO.muted,
    fontSize: 13,
    fontWeight: '700',
    paddingTop: 4,
  },
  progressStepLabelActive: {
    color: NEO.ink,
    fontWeight: '900',
  },
  progressCurrentLabel: {
    color: NEO.ink,
    backgroundColor: NEO.green,
    borderWidth: 1.5,
    borderColor: NEO.ink,
    borderRadius: 3,
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontSize: 10,
    marginTop: 4,
    fontWeight: '900',
    textTransform: 'uppercase',
    overflow: 'hidden',
  },
  progressNotice: {
    backgroundColor: '#FB7185',
    borderWidth: 1,
    borderColor: NEO.ink,
    padding: 12,
    borderRadius: 4,
    marginTop: 6,
    marginBottom: 12,
  },
  progressNoticeText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },

  // ================= SECTION DIVIDER & SUBTITLE =================
  subSectionTitle: {
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 4,
    marginBottom: 12,
  },
  sectionDivider: {
    height: 2,
    backgroundColor: NEO.ink,
    marginVertical: 15,
  },

  // ================= STAFF INFO =================
  staffHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: NEO.canvas,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    padding: 11,
    marginBottom: 14,
  },
  staffAvatar: {
    width: 52,
    height: 52,
    borderRadius: 46,
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginRight: 12,
  },
  staffAvatarImage: {
    width: '100%',
    height: '100%',
  },
  staffAvatarFallback: {
    fontSize: 24,
  },
  staffIdentity: {
    flex: 1,
  },
  staffName: {
    color: NEO.ink,
    fontSize: 15,
    fontWeight: '900',
  },
  staffRole: {
    color: NEO.muted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 3,
  },
  staffActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
    marginBottom: 10,
  },
  callButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: '#69b0d6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 10,
    ...NEO.cardShadow,
  },
  whatsappButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: NEO.green,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 10,
    ...NEO.cardShadow,
  },
  staffActionText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },

  // ================= TOTAL PEMBAYARAN =================
  totalRow: {
    borderTopWidth: 2,
    borderTopColor: NEO.ink,
    borderBottomWidth: 2,
    borderBottomColor: NEO.ink,
    backgroundColor: '#69b0d6',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    marginTop: 8,
    marginBottom: 14,
  },
  totalLabel: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  totalValue: {
    color: NEO.ink,
    fontSize: 18,
    fontWeight: '900',
    marginTop: 4,
  },

  // ================= LOADING & ERROR =================
  infoText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 12,
  },
  center: {
    alignItems: 'center',
    padding: 30,
  },
  errorText: {
    color: NEO.ink,
    backgroundColor: '#FB7185',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 15,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 4,
    alignItems: 'center',
    ...NEO.cardShadow,
  },
  retryText: {
    color: NEO.ink,
    fontWeight: '900',
    fontSize: 12,
    textTransform: 'uppercase',
  },

  // ================= FORM EDIT =================
  editCard: {
    backgroundColor: NEO.surface,
    padding: 16,
    borderRadius: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  editTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingBottom: 10,
    marginBottom: 12,
    borderBottomWidth: 2,
    borderBottomColor: NEO.ink,
  },
  editEstimateCard: {
    backgroundColor: '#EAF7F0',
    padding: 12,
    borderRadius: 6,
    marginBottom: 16,
  },
  editEstimateTitle: {
    fontWeight: '900',
    marginBottom: 8,
    color: '#166534',
  },
  editLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 7,
    marginTop: 12,
  },
  editInput: {
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '700',
    color: NEO.ink,
    backgroundColor: NEO.canvas,
  },
  editMultilineInput: {
    minHeight: 80,
    textAlignVertical: 'top',
    marginBottom: 12,
  },
  editHelperText: {
    color: NEO.muted,
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 16,
    marginBottom: 10,
  },
  editLocationStatusOk: {
    color: NEO.ink,
    backgroundColor: '#BBF7D0',
    borderWidth: 1.5,
    borderColor: NEO.ink,
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 10,
    overflow: 'hidden',
  },
  editLocationStatusMissing: {
    color: NEO.ink,
    backgroundColor: '#FB7185',
    borderWidth: 1.5,
    borderColor: NEO.ink,
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 10,
    overflow: 'hidden',
  },
  editDateButton: {
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 12,
    backgroundColor: NEO.canvas,
    ...NEO.cardShadow,
  },
  editDateText: {
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  editSlotsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 10,
  },
  editSlot: {
    paddingVertical: 10,
    paddingHorizontal: 13,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: NEO.surface,
    ...NEO.cardShadow,
  },
  editSlotSelected: {
    backgroundColor: '#69b0d6',
    borderColor: NEO.ink,
  },
  editSlotText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '800',
  },
  editSlotTextSelected: {
    color: NEO.ink,
    fontWeight: '900',
  },
  editMessage: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 12,
  },
  editSaveButton: {
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingVertical: 13,
    borderRadius: 4,
    alignItems: 'center',
    marginBottom: 10,
    minHeight: 46,
    justifyContent: 'center',
    ...NEO.cardShadow,
  },
  editSaveButtonDisabled: {
    opacity: 0.5,
  },
  editSaveButtonText: {
    color: NEO.ink,
    fontWeight: '900',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  editCancelButton: {
    backgroundColor: NEO.surface,
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingVertical: 12,
    borderRadius: 4,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
    ...NEO.cardShadow,
  },
  editCancelButtonText: {
    color: NEO.ink,
    fontWeight: '900',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },

editCardButton: {
  position: 'absolute',
  top: 16,
  right: 16,
  flexDirection: 'row',
  alignItems: 'center',
  gap: 5,
  paddingVertical: 8,
  paddingHorizontal: 12,
  backgroundColor: '#69b0d6',
  borderWidth: 1,
  borderColor: NEO.ink,
  borderRadius: 4,
  zIndex: 2,
},
editCardButtonText: {
  color: NEO.ink,
  fontSize: 12,
  fontWeight: '900',
  textTransform: 'uppercase',
  letterSpacing: 0.4,
},
});
