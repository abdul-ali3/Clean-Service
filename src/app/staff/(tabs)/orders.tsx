import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import API_URL, { ApiError, apiRequest, getProfileImageUrl } from '../../../services/api';
import { validateHouseBooking } from '../../../services/houseBookingValidation';
import NEO from '../../../components/neo-theme';
import PageHeader from '../../../components/page-header';
import {
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

type Booking = {
  id: number | string;
  customer_id: number | string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  customer_profile_image: string | null;
  service_id: number | string;
  service_name: string;
  service_price: number | string;
  address: string;
  latitude: number | string | null;
  longitude: number | string | null;
  booking_date: string;
  booking_time: string;
  notes: string | null;
  status: string;
  rejection_reason: string | null;
  room_count: number | string | null;
  bathroom_count: number | string | null;
  kitchen_count: number | string | null;
  bedroom_count: number | string | null;
  house_size: string | null;
  duration_minutes: number | string | null;
  travel_distance_km: number | string | null;
  travel_fee: number | string | null;
  requires_staff_confirmation: boolean;
  staff_confirmation_status: string | null;
  payment_status: string | null;
  payment_method: string | null;
  total_price: number | string | null;
  manual_quote_status: string | null;
  quoted_service_price: number | string | null;
  quoted_duration_minutes: number | null;
};

type BookingsResponse = {
  status: string;
  message: string;
  data: Booking[];
};

type FilterItem = {
  label: string;
  value: string;
};

const FILTERS: FilterItem[] = [
  { label: 'Semua', value: 'all' },
  { label: 'Menunggu', value: 'pending' },
  { label: 'Diterima', value: 'accepted' },
  { label: 'Dikerjakan', value: 'in_progress' },
  { label: 'Selesai', value: 'completed' },
  { label: 'Ditolak', value: 'rejected' },
  { label: 'Dibatalkan', value: 'cancelled' },
];

const STATUS_INFO: Record<string, { label: string; color: string; background: string }> = {
  pending: {
    label: 'Menunggu konfirmasi',
    color: '#B7791F',
    background: '#FFF4D9',
  },
  accepted: {
    label: 'Diterima',
    color: '#2878C8',
    background: '#EAF3FF',
  },
  in_progress: {
    label: 'Sedang dikerjakan',
    color: '#8A62C7',
    background: '#F1EAFE',
  },
  completed: {
    label: 'Selesai',
    color: '#16865C',
    background: '#E5F6ED',
  },
  rejected: {
    label: 'Ditolak',
    color: '#D04444',
    background: '#FDECEC',
  },
  cancelled: {
    label: 'Dibatalkan',
    color: '#777777',
    background: '#EEEEEE',
  },
};

function formatRupiah(value: number | string | null | undefined): string {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return 'Rp0';
  }

  return `Rp${amount.toLocaleString('id-ID')}`;
}

function formatHouseSize(value: string | null | undefined): string {
  const sizes: Record<string, string> = {
    small: 'Kecil',
    medium: 'Sedang',
    large: 'Besar',
    extra_large: 'Sangat Besar',
    very_large: 'Ekstra Besar',
  };

  return value ? sizes[value] ?? value : '-';
}

function formatDate(value: string): string {
  if (!value) {
    return '-';
  }

  const datePart = value.slice(0, 10);
  const parts = datePart.split('-');

  if (parts.length !== 3) {
    return datePart;
  }

  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatTime(value: string): string {
  return value ? value.slice(0, 5) : '-';
}

function hasValidCoordinates(booking: Booking): boolean {
  if (booking.latitude == null || booking.longitude == null) {
    return false;
  }

  const latitude = Number(booking.latitude);
  const longitude = Number(booking.longitude);

  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

function getStoredTravelDistance(booking: Booking): number | null {
  if (booking.travel_distance_km == null || String(booking.travel_distance_km).trim() === '') {
    return null;
  }

  const distance = Number(booking.travel_distance_km);
  return Number.isFinite(distance) && distance >= 0 ? distance : null;
}

async function openCustomerMap(booking: Booking): Promise<void> {
  if (!hasValidCoordinates(booking)) {
    Alert.alert(
      'Lokasi tidak tersedia',
      'Koordinat lokasi pelanggan belum tersedia atau tidak valid.',
    );
    return;
  }

  const latitude = Number(booking.latitude);
  const longitude = Number(booking.longitude);
  const url = `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;

  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(
      'Gagal membuka peta',
      'Tidak dapat membuka Google Maps pada perangkat ini.',
    );
  }
}
async function openCustomerPhone(phone: string | null): Promise<void> {
  const cleanPhone = phone?.trim();

  if (!cleanPhone) {
    Alert.alert(
      'Nomor tidak tersedia',
      'Pelanggan belum mencantumkan nomor telepon.',
    );
    return;
  }

  try {
    await Linking.openURL(`tel:${cleanPhone}`);
  } catch {
    Alert.alert(
      'Gagal membuka telepon',
      'Tidak dapat membuka aplikasi telepon pada perangkat ini.',
    );
  }
}
async function openCustomerWhatsApp(phone: string | null): Promise<void> {
  const digits = phone?.replace(/\D/g, '');

  if (!digits) {
    Alert.alert(
      'Nomor tidak tersedia',
      'Pelanggan belum mencantumkan nomor telepon.',
    );
    return;
  }

  let internationalPhone = digits;

  if (digits.startsWith('0')) {
    internationalPhone = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    internationalPhone = '62' + digits;
  } else if (!digits.startsWith('62')) {
    Alert.alert(
      'Nomor tidak valid',
      'Format nomor telepon pelanggan tidak dikenali.',
    );
    return;
  }

  try {
    await Linking.openURL('https://wa.me/' + internationalPhone);
  } catch {
    Alert.alert(
      'Gagal membuka WhatsApp',
      'Tidak dapat membuka WhatsApp pada perangkat ini.',
    );
  }
}

export default function StaffOrders() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const params = useLocalSearchParams<{
    status?: string | string[];
    bookingId?: string | string[];
  }>();
  const requestedStatus = Array.isArray(params.status)
    ? params.status[0]
    : params.status;
  const requestedBookingId = Array.isArray(params.bookingId)
    ? params.bookingId[0]
    : params.bookingId;

  const requestedFilter =
    FILTERS.find((filter) => filter.value === requestedStatus)?.value ?? 'all';

  const [selectedFilter, setSelectedFilter] = useState(requestedFilter);
  const appliedBookingId = useRef<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [travelInputs, setTravelInputs] = useState<Record<string, string>>({});
  const [rejectionInputs, setRejectionInputs] = useState<Record<string, string>>({});
  const [quoteInputs, setQuoteInputs] = useState<Record<string, { price: string; duration: string }>>({});
  const [expandedTravelId, setExpandedTravelId] = useState<string | null>(null);
  const [expandedRejectId, setExpandedRejectId] = useState<string | null>(null);
  useEffect(() => {
    setSelectedFilter(requestedFilter);
  }, [requestedFilter]);

  useEffect(() => {
    if (
      !requestedBookingId ||
      bookings.length === 0 ||
      appliedBookingId.current === requestedBookingId
    ) {
      return;
    }

    const targetBooking = bookings.find(
      (booking) => String(booking.id) === requestedBookingId,
    );

    if (!targetBooking) {
      return;
    }

    const matchingFilter = FILTERS.find(
      (filter) => filter.value === targetBooking.status,
    );

    setSelectedFilter(matchingFilter?.value ?? 'all');
    appliedBookingId.current = requestedBookingId;
  }, [requestedBookingId, bookings]);

  const loadBookings = useCallback(async (showLoading = true) => {
    if (showLoading) {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
    }

    setErrorMessage('');

    try {
      const savedUser = await SecureStore.getItemAsync('userData');
      const token = await SecureStore.getItemAsync('authToken');

      if (!savedUser || !token) {
        Alert.alert('Sesi berakhir', 'Silakan login kembali.');
        router.replace('/');
        return;
      }

      let userData: { role?: string };

      try {
        userData = JSON.parse(savedUser);
      } catch {
        await SecureStore.deleteItemAsync('authToken');
        await SecureStore.deleteItemAsync('userData');
        Alert.alert('Sesi tidak valid', 'Silakan login kembali.');
        router.replace('/');
        return;
      }

      if (userData.role !== 'staff') {
        Alert.alert(
          'Akses ditolak',
          'Halaman ini hanya dapat diakses oleh Staff.',
        );
        router.replace('/');
        return;
      }

      const result = await apiRequest<BookingsResponse>('/api/bookings/', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (result.status !== 'success') {
        throw new Error(result.message || 'Gagal mengambil daftar pesanan.');
      }

      if (!Array.isArray(result.data)) {
        throw new Error('Data pesanan dari server tidak valid.');
      }

      setBookings(result.data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await SecureStore.deleteItemAsync('authToken');
        await SecureStore.deleteItemAsync('userData');
        router.replace('/');
        return;
      }

      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Tidak dapat terhubung ke server.',
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadBookings();
    }, [loadBookings]),
  );

  const filteredBookings = bookings
    .filter((booking) => {
      return selectedFilter === 'all' || booking.status === selectedFilter;
    })
    .sort((a, b) => {
      if (!requestedBookingId) return 0;
      if (String(a.id) === requestedBookingId) return -1;
      if (String(b.id) === requestedBookingId) return 1;
      return 0;
    });

  const performAction = async (
    booking: Booking,
    action: string,
    body?: Record<string, string | number>,
    method: 'PATCH' | 'POST' = 'PATCH',
  ) => {
    const bookingId = String(booking.id);
    setBusyBookingId(bookingId);

    try {
      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        Alert.alert('Sesi berakhir', 'Silakan login kembali.');
        router.replace('/');
        return;
      }

      const result = await apiRequest<{ status: string; message?: string }>(
        `/api/bookings/${bookingId}/${action}`,
        {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: body ? JSON.stringify(body) : undefined,
        },
      );

      if (result.status !== 'success') {
        throw new Error(result.message || 'Tindakan gagal diproses.');
      }

      setExpandedTravelId(null);
      setExpandedRejectId(null);
      setTravelInputs((previous) => {
        const next = { ...previous };
        delete next[bookingId];
        return next;
      });
      setRejectionInputs((previous) => {
        const next = { ...previous };
        delete next[bookingId];
        return next;
      });

      await loadBookings(false);
      Alert.alert('Berhasil', result.message || 'Pesanan berhasil diperbarui.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await SecureStore.deleteItemAsync('authToken');
        await SecureStore.deleteItemAsync('userData');
        router.replace('/');
        return;
      }

      Alert.alert(
        'Gagal',
        error instanceof Error
          ? error.message
          : 'Tidak dapat memproses tindakan.',
      );
    } finally {
      setBusyBookingId(null);
    }
  };

  const calculateManualQuote = async (booking: Booking) => {
    const bookingId = String(booking.id);
    setBusyBookingId(bookingId);
    try {
      const token = await SecureStore.getItemAsync('authToken');
      if (!token) {
        Alert.alert('Sesi berakhir', 'Silakan login kembali untuk menghitung penawaran.');
        router.replace('/');
        return;
      }

      const result = await apiRequest<{
        status: string;
        message?: string;
        data?: { bedroom_count: number; quoted_service_price: number; quoted_duration_minutes: number };
      }>(`/api/bookings/${encodeURIComponent(bookingId)}/manual-quote-estimate`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (result.status !== 'success' || !result.data) {
        throw new Error(result.message || 'Estimasi penawaran tidak tersedia.');
      }

      setQuoteInputs((previous) => ({
        ...previous,
        [bookingId]: {
          price: String(result.data!.quoted_service_price),
          duration: String(result.data!.quoted_duration_minutes),
        },
      }));
      Alert.alert(
        'Estimasi siap',
        `${result.data.bedroom_count} kamar: ${formatRupiah(result.data.quoted_service_price)} • ${result.data.quoted_duration_minutes} menit. Periksa lalu tekan Kirim Penawaran.`,
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await SecureStore.deleteItemAsync('authToken');
        await SecureStore.deleteItemAsync('userData');
        router.replace('/');
      }
      Alert.alert('Estimasi gagal', error instanceof Error ? error.message : 'Tidak dapat menghitung penawaran.');
    } finally {
      setBusyBookingId(null);
    }
  };

  const confirmAction = (
    booking: Booking,
    action: string,
    title: string,
    message: string,
  ) => {
    Alert.alert(title, message, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Ya, lanjutkan',
        onPress: () => {
          void performAction(booking, action);
        },
      },
    ]);
  };

  const handleTravelApproval = (booking: Booking) => {
    const bookingId = String(booking.id);
    const input = travelInputs[bookingId] ?? '';
    const fee = Number(input);

    if (input.trim() === '' || !Number.isInteger(fee) || fee < 0) {
      Alert.alert(
        'Biaya tidak valid',
        'Masukkan biaya perjalanan berupa angka nol atau bilangan bulat positif.',
      );
      return;
    }

    Alert.alert(
      'Setujui biaya perjalanan?',
      `Biaya perjalanan yang akan disetujui adalah ${formatRupiah(fee)}.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Setujui',
          onPress: () => {
            void performAction(booking, 'confirm-travel', {
              travel_fee: fee,
            });
          },
        },
      ],
    );
  };

  const handleReject = (booking: Booking) => {
    const bookingId = String(booking.id);
    const reason = (rejectionInputs[bookingId] ?? '').trim();

    if (!reason) {
      Alert.alert('Alasan wajib diisi', 'Masukkan alasan penolakan pesanan.');
      return;
    }

    Alert.alert(
      'Tolak pesanan?',
      'Pesanan akan ditandai sebagai ditolak. Pastikan alasan sudah benar.',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Tolak pesanan',
          style: 'destructive',
          onPress: () => {
            void performAction(booking, 'reject', {
              rejection_reason: reason,
            });
          },
        },
      ],
    );
  };

  const renderBookingCard = (booking: Booking) => {
    const bookingId = String(booking.id);
    const statusInfo = STATUS_INFO[booking.status] ?? {
      label: booking.status,
      color: '#777777',
      background: '#EEEEEE',
    };
    const isBusy = busyBookingId === bookingId;
    const isHouseService = Number(booking.service_id) === 4;
    const houseValidation = validateHouseBooking({
      serviceId: booking.service_id,
      bedroomCount: booking.bedroom_count,
      roomCount: booking.room_count,
      bathroomCount: booking.bathroom_count,
      kitchenCount: booking.kitchen_count,
      latitude: booking.latitude,
      longitude: booking.longitude,
    });
    const houseValidationMessage = houseValidation.messages.join(' ');
    const needsTravelApproval =
      !isHouseService &&
      booking.status === 'pending' &&
      booking.requires_staff_confirmation === true &&
      booking.staff_confirmation_status === 'pending';
    const travelApproved =
      houseValidation.canProcess && (
        isHouseService ||
        booking.requires_staff_confirmation !== true ||
        booking.staff_confirmation_status === 'approved'
      );
    const displayedTravelDistance = houseValidation.distanceKm;
    const quoteUnresolved = booking.manual_quote_status === 'pending' || booking.manual_quote_status === 'offered';
    const paymentUnpaid = booking.payment_status === 'unpaid';
    const isCashPayment = booking.payment_method === 'cash';

    return (
      <View
        key={bookingId}
        style={[
          styles.bookingCard,
          bookingId === requestedBookingId && styles.bookingCardHighlighted,
        ]}
      >
        <View style={styles.cardTopRow}>
          <View style={styles.bookingIdContainer}>
            <Ionicons name="receipt-outline" size={17} color="#16865C" />
            <Text style={styles.bookingId}>Pesanan {bookingId}</Text>
          </View>

          <View
            style={[
              styles.statusBadge,
              { backgroundColor: statusInfo.background },
            ]}
          >
            <Text style={[styles.statusText, { color: statusInfo.color }]}>
              {statusInfo.label}
            </Text>
          </View>
        </View>

        <View style={styles.customerContainer}>
          <View style={styles.customerIcon}>
            {booking.customer_profile_image ? (
              <Image
                source={{
                  uri: getProfileImageUrl(booking.customer_profile_image) ?? undefined,
                }}
                style={styles.customerAvatarImage}
                contentFit="cover"
              />
            ) : (
              <Ionicons name="person-outline" size={21} color="#16865C" />
            )}
          </View>
          <View style={styles.customerInfo}>
            <Text style={styles.customerName}>
              {booking.customer_name || 'Pelanggan'}
            </Text>
            <Text style={styles.customerEmail}>
              {booking.customer_email || '-'}
            </Text>
            <TouchableOpacity
              style={styles.customerPhoneButton}
              onPress={() => void openCustomerPhone(booking.customer_phone)}
              disabled={!booking.customer_phone}
              activeOpacity={0.7}
            >
              <Ionicons
                name="call-outline"
                size={15}
                color={booking.customer_phone ? '#16865C' : '#858585'}
              />
              <Text
                style={[
                  styles.customerPhone,
                  !booking.customer_phone && styles.customerPhoneUnavailable,
                ]}
              >
                {booking.customer_phone || 'Nomor telepon belum tersedia'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.customerWhatsAppButton}
              onPress={() => void openCustomerWhatsApp(booking.customer_phone)}
              disabled={!booking.customer_phone}
              activeOpacity={0.7}
            >
              <Ionicons
                name="logo-whatsapp"
                size={17}
                color={booking.customer_phone ? '#16865C' : '#858585'}
              />
              <Text
                style={[
                  styles.customerWhatsAppText,
                  !booking.customer_phone && styles.customerWhatsAppUnavailable,
                ]}
              >
                WhatsApp
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.divider} />

        <Text style={styles.serviceName}>
          {booking.service_name || 'Layanan CleanService'}
        </Text>

        {booking.room_count !== null && (
          <Text style={styles.detailText}>
            Jumlah kamar: {booking.room_count}
          </Text>
        )}

        {booking.bathroom_count !== null && (
          <Text style={styles.detailText}>
            Jumlah kamar mandi: {booking.bathroom_count}
          </Text>
        )}

        {booking.kitchen_count !== null && (
          <Text style={styles.detailText}>
            Jumlah dapur: {booking.kitchen_count}
          </Text>
        )}

        {isHouseService && booking.bedroom_count !== null && (
          <Text style={styles.detailText}>
            Jumlah kamar tidur: {booking.bedroom_count}
          </Text>
        )}

        {booking.house_size ? (
          <Text style={styles.detailText}>
            Ukuran rumah: {formatHouseSize(booking.house_size)}
          </Text>
        ) : null}

        <View style={styles.infoRow}>
          <Ionicons name="calendar-outline" size={17} color="#777777" />
          <Text style={styles.infoText}>
            {formatDate(booking.booking_date)}
          </Text>
          <Ionicons
            name="time-outline"
            size={17}
            color="#777777"
            style={styles.infoIconSpacing}
          />
          <Text style={styles.infoText}>
            {formatTime(booking.booking_time)}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Ionicons name="location-outline" size={17} color="#777777" />
          <Text style={styles.addressText}>
            {booking.address || 'Alamat tidak tersedia'}
          </Text>
        </View>



        <TouchableOpacity
          style={styles.infoRow}
          onPress={() => void openCustomerMap(booking)}
          disabled={!hasValidCoordinates(booking)}
          activeOpacity={0.7}
        >
          <Ionicons name="navigate-outline" size={17} color="#16865C" />
          <Text style={styles.infoText}>
            {displayedTravelDistance === null
              ? 'Jarak perjalanan tidak dapat diverifikasi.'
              : `Jarak perjalanan: ${displayedTravelDistance.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km`}
          </Text>
        </TouchableOpacity>
        {booking.duration_minutes !== null &&
          booking.duration_minutes !== undefined && (
            <View style={styles.infoRow}>
              <Ionicons name="hourglass-outline" size={17} color="#777777" />
              <Text style={styles.infoText}>
                Durasi: {booking.duration_minutes} menit
              </Text>
            </View>
          )}

        {booking.notes ? (
          <View style={styles.notesBox}>
            <Text style={styles.notesTitle}>Catatan pelanggan</Text>
            <Text style={styles.notesText}>{booking.notes}</Text>
          </View>
        ) : null}

        {booking.rejection_reason ? (
          <View style={styles.rejectionBox}>
            <Text style={styles.rejectionTitle}>Alasan penolakan</Text>
            <Text style={styles.rejectionText}>
              {booking.rejection_reason}
            </Text>
          </View>
        ) : null}

        <View style={styles.divider} />

        {quoteUnresolved ? (
          <View style={styles.actionNotice}>
            <Text style={styles.actionNoticeText}>
              {houseValidationMessage || 'Penawaran lama tidak dapat dilanjutkan. Tolak pesanan lama ini.'}
            </Text>
          </View>
        ) : null}
        {houseValidation.locationMessage ? (
          <View style={styles.actionNotice}>
            <Text style={styles.actionNoticeText}>{houseValidation.locationMessage}</Text>
          </View>
        ) : null}
        {!quoteUnresolved ? <View style={styles.priceRow}>
          <Text style={styles.priceLabel}>Harga layanan</Text>
          <Text style={styles.priceValue}>
            {formatRupiah(booking.service_price)}
          </Text>
        </View> : null}

        {!quoteUnresolved ? <View style={styles.priceRow}>
          <Text style={styles.priceLabel}>Biaya perjalanan</Text>
          <Text style={styles.priceValue}>
            {formatRupiah(booking.travel_fee)}
          </Text>
        </View> : null}

        {!quoteUnresolved ? <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Total pembayaran</Text>
          <Text style={styles.totalValue}>
            {formatRupiah(booking.total_price)}
          </Text>
        </View> : null}

        <View style={styles.paymentRow}>
          <Text style={styles.paymentLabel}>Pembayaran</Text>
          <Text style={styles.paymentValue}>
            {booking.payment_method === 'cash'
              ? 'Tunai'
              : booking.payment_method || '-'}
            {' - '}
            {booking.payment_status === 'paid' ? 'Lunas' : 'Belum dibayar'}
          </Text>
        </View>

        {needsTravelApproval && (
          <View style={styles.travelBox}>
            <View style={styles.actionNotice}>
              <Ionicons
                name="alert-circle-outline"
                size={19}
                color="#B7791F"
              />
              <Text style={styles.actionNoticeText}>
                Booking ditolak. Jarak lokasi layanan maksimal 15 km dari pusat layanan. Gunakan Tolak Pesanan.
              </Text>
            </View>
          </View>
        )}

        {booking.status === 'pending' && (
          <View style={styles.actionSection}>
            {quoteUnresolved ? (
              <Text style={styles.waitingText}>{houseValidationMessage || 'Penawaran lama tidak dapat dilanjutkan. Tolak pesanan lama ini.'}</Text>
            ) : !houseValidation.canProcess ? (
              <Text style={styles.waitingText}>{houseValidationMessage}</Text>
            ) : travelApproved ? (
              <TouchableOpacity
                style={styles.acceptButton}
                onPress={() =>
                  confirmAction(
                    booking,
                    'accept',
                    'Terima pesanan?',
                    'Pesanan akan diterima dan ditugaskan kepada akun Staff Anda.',
                  )
                }
                disabled={isBusy}
              >
                {isBusy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons
                      name="checkmark-circle-outline"
                      size={19}
                      color="#FFFFFF"
                    />
                    <Text style={styles.actionButtonText}>Terima pesanan</Text>
                  </>
                )}
              </TouchableOpacity>
            ) : (
              <Text style={styles.waitingText}>
                Booking ditolak. Jarak lokasi layanan maksimal 15 km dari pusat layanan. Tolak pesanan ini.
              </Text>
            )}

            {expandedRejectId === bookingId ? (
              <View style={styles.rejectForm}>
                <Text style={styles.inputLabel}>Alasan penolakan</Text>
                <TextInput
                  value={rejectionInputs[bookingId] ?? ''}
                  onChangeText={(value) =>
                    setRejectionInputs((previous) => ({
                      ...previous,
                      [bookingId]: value,
                    }))
                  }
                  style={[styles.textInput, styles.multilineInput]}
                  placeholder="Tuliskan alasan penolakan..."
                  placeholderTextColor="#999999"
                  multiline
                  textAlignVertical="top"
                  editable={!isBusy}
                />
                <View style={styles.formButtonRow}>
                  <TouchableOpacity
                    style={styles.secondaryButton}
                    onPress={() => setExpandedRejectId(null)}
                    disabled={isBusy}
                  >
                    <Text style={styles.secondaryButtonText}>Batal</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.rejectButton}
                    onPress={() => handleReject(booking)}
                    disabled={isBusy}
                  >
                    <Text style={styles.actionButtonText}>Tolak pesanan</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.rejectOutlineButton}
                onPress={() => {
                  setExpandedRejectId(bookingId);
                  setExpandedTravelId(null);
                }}
                disabled={isBusy}
              >
                <Ionicons
                  name="close-circle-outline"
                  size={19}
                  color="#D04444"
                />
                <Text style={styles.rejectOutlineText}>Tolak pesanan</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {booking.status === 'accepted' && (
          <View style={styles.actionSection}>
            {!houseValidation.canProcess ? (
              <Text style={styles.waitingText}>{houseValidationMessage}</Text>
            ) : (
            <TouchableOpacity
              style={styles.acceptButton}
              onPress={() =>
                confirmAction(
                  booking,
                  'start',
                  'Mulai pekerjaan?',
                  'Pastikan Anda adalah Staff yang ditugaskan untuk pesanan ini.',
                )
              }
              disabled={isBusy}
            >
              {isBusy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="play-circle-outline" size={19} color="#FFFFFF" />
                  <Text style={styles.actionButtonText}>Mulai pekerjaan</Text>
                </>
              )}
            </TouchableOpacity>
            )}
          </View>
        )}

        {booking.status === 'in_progress' && (
          <View style={styles.actionSection}>
            {!houseValidation.canProcess ? (
              <Text style={styles.waitingText}>{houseValidationMessage}</Text>
            ) : (
            <TouchableOpacity
              style={styles.completeButton}
              onPress={() =>
                confirmAction(
                  booking,
                  'complete',
                  'Selesaikan pekerjaan?',
                  'Pastikan pekerjaan layanan sudah benar-benar selesai.',
                )
              }
              disabled={isBusy}
            >
              {isBusy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons
                    name="checkmark-done-circle-outline"
                    size={19}
                    color="#FFFFFF"
                  />
                  <Text style={styles.actionButtonText}>
                    Selesaikan pekerjaan
                  </Text>
                </>
              )}
            </TouchableOpacity>
            )}
          </View>
        )}

        {booking.status === 'completed' &&
          paymentUnpaid &&
          isCashPayment &&
          houseValidation.canProcess && (
            <View style={styles.actionSection}>
              <View style={styles.actionNotice}>
                <Ionicons
                  name="cash-outline"
                  size={19}
                  color="#16865C"
                />
                <Text style={styles.paymentNoticeText}>
                  Pekerjaan selesai. Konfirmasikan setelah uang tunai diterima.
                </Text>
              </View>

              <TouchableOpacity
                style={styles.completeButton}
                onPress={() =>
                  confirmAction(
                    booking,
                    'confirm-payment',
                    'Konfirmasi pembayaran?',
                    'Pastikan uang tunai dari pelanggan sudah diterima.',
                  )
                }
                disabled={isBusy}
              >
                {isBusy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons
                      name="wallet-outline"
                      size={19}
                      color="#FFFFFF"
                    />
                    <Text style={styles.actionButtonText}>
                      Konfirmasi pembayaran tunai
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}

        {booking.status === 'completed' &&
          booking.payment_status === 'paid' && (
            <View style={styles.paidNotice}>
              <Ionicons
                name="checkmark-circle"
                size={18}
                color="#16865C"
              />
              <Text style={styles.paidNoticeText}>
                Pesanan selesai dan pembayaran sudah lunas.
              </Text>
            </View>
          )}

        {booking.status === 'completed' &&
          paymentUnpaid &&
          !isCashPayment && (
            <Text style={styles.waitingText}>
              Metode pembayaran bukan tunai. Tidak ada tombol konfirmasi tunai.
            </Text>
          )}
      </View>
    );
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#16865C" />
        <Text style={styles.loadingText}>Memuat daftar pesanan...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              void loadBookings(false);
            }}
            tintColor="#16865C"
            colors={['#16865C']}
          />
        }
      >
        <PageHeader
          title="Kelola Pesanan"
          description="Tinjau, konfirmasi, dan perbarui pesanan pelanggan."
        />

        <View style={styles.summaryCard}>
          <View>
            <Text style={styles.summaryCaption}>Total seluruh pesanan</Text>
            <Text style={styles.summaryNumber}>{bookings.length}</Text>
          </View>
          <View style={styles.summaryIcon}>
            <Ionicons name="clipboard-outline" size={30} color={NEO.ink} />
          </View>
        </View>

        {errorMessage !== '' && (
          <View style={styles.errorCard}>
            <Ionicons
              name="alert-circle-outline"
              size={22}
              color="#D32F2F"
            />
            <View style={styles.errorContent}>
              <Text style={styles.errorTitle}>Gagal memuat pesanan</Text>
              <Text style={styles.errorText}>{errorMessage}</Text>
              <TouchableOpacity
                style={styles.retryButton}
                onPress={() => {
                  void loadBookings();
                }}
              >
                <Text style={styles.retryButtonText}>Coba Lagi</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Filter Pesanan</Text>
          <Text style={styles.sectionSubtitle}>
            Pilih status untuk menyaring daftar
          </Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterContainer}
        >
          {FILTERS.map((filter) => {
            const isSelected = selectedFilter === filter.value;
            const count =
              filter.value === 'all'
                ? bookings.length
                : bookings.filter(
                    (booking) => booking.status === filter.value,
                  ).length;

            return (
              <TouchableOpacity
                key={filter.value}
                style={[
                  styles.filterButton,
                  isSelected && styles.filterButtonActive,
                ]}
                onPress={() => setSelectedFilter(filter.value)}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.filterText,
                    isSelected && styles.filterTextActive,
                  ]}
                >
                  {filter.label}
                </Text>
                <Text
                  style={[
                    styles.filterCount,
                    isSelected && styles.filterCountActive,
                  ]}
                >
                  {count}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.listHeader}>
          <Text style={styles.sectionTitle}>Daftar Pesanan</Text>
          <Text style={styles.listCount}>
            {filteredBookings.length} pesanan
          </Text>
        </View>

        {filteredBookings.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Ionicons
                name="file-tray-outline"
                size={34}
                color="#16865C"
              />
            </View>
            <Text style={styles.emptyTitle}>Belum ada pesanan</Text>
            <Text style={styles.emptyText}>
              Tidak ada pesanan pada kategori ini saat ini.
            </Text>
          </View>
        ) : (
          filteredBookings.map(renderBookingCard)
        )}

      </ScrollView>
    </View>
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
    paddingBottom: 38,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: NEO.canvas,
  },
  loadingText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 22,
    gap: 12,
  },
  backButton: {
    width: 43,
    height: 43,
    borderRadius: 4,
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
    ...NEO.cardShadow,
  },
  headerTextContainer: {
    flex: 1,
  },
  headerTitle: {
    color: NEO.ink,
    fontSize: 21,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  headerSubtitle: {
    color: NEO.muted,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 3,
  },
  summaryCard: {
    backgroundColor: '#69b0d6',
    borderRadius: 4,
    padding: 18,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryCaption: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  summaryNumber: {
    color: NEO.ink,
    fontSize: 30,
    fontWeight: '900',
    marginTop: 4,
  },
  summaryIcon: {
    width: 50,
    height: 50,
    borderRadius: 4,
    backgroundColor: NEO.surface,
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
    ...NEO.cardShadow,
  },
  sectionHeader: {
    marginBottom: 12,
  },
  sectionTitle: {
    color: NEO.ink,
    fontSize: 16,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sectionSubtitle: {
    color: NEO.muted,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 3,
  },
  filterContainer: {
    paddingBottom: 20,
    gap: 10,
  },
  filterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: NEO.surface,
    ...NEO.cardShadow,
  },
  filterButtonActive: {
    backgroundColor: '#69b0d6',
    borderColor: NEO.ink,
  },
  filterText: {
    fontSize: 12,
    color: NEO.ink,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  filterTextActive: {
    color: NEO.ink,
    fontWeight: '900',
  },
  filterCount: {
    fontSize: 11,
    color: NEO.ink,
    backgroundColor: NEO.canvas,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    fontWeight: '900',
    overflow: 'hidden',
  },
  filterCountActive: {
    color: NEO.ink,
    backgroundColor: '#E0F2FE',
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  listCount: {
    color: NEO.ink,
    backgroundColor: NEO.surface,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    overflow: 'hidden',
  },
  bookingCard: {
    backgroundColor: NEO.surface,
    borderRadius: 4,
    padding: 16,
    borderWidth: 1,
    borderColor: NEO.ink,
    marginBottom: 16,
    ...NEO.cardShadow,
  },
  bookingCardHighlighted: {
    borderColor: NEO.ink,
    borderWidth: 1,
    backgroundColor: '#FEF9C3',
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 12,
    marginBottom: 14,
    borderBottomWidth: 2,
    borderBottomColor: NEO.ink,
  },
  bookingIdContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bookingId: {
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  statusBadge: {
    borderRadius: 3,
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingHorizontal: 9,
    paddingVertical: 5,
    maxWidth: '58%',
  },
  statusText: {
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  customerContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: NEO.canvas,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    padding: 11,
    marginBottom: 4,
  },
  customerIcon: {
    width: 48,
    height: 48,
    borderRadius: 46,
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  customerAvatarImage: {
    width: '100%',
    height: '100%',
  },
  customerInfo: {
    flex: 1,
  },
  customerName: {
    color: NEO.ink,
    fontSize: 15,
    fontWeight: '900',
  },
  customerEmail: {
    color: NEO.muted,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  customerPhoneButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: NEO.surface,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 8,
  },
  customerPhone: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '800',
    marginLeft: 6,
  },
  customerWhatsAppButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: NEO.green,
    borderWidth: 1.5,
    borderColor: NEO.ink,
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 6,
  },
  customerWhatsAppText: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    marginLeft: 6,
  },
  customerWhatsAppUnavailable: {
    color: NEO.muted,
    fontWeight: '700',
  },
  customerPhoneUnavailable: {
    color: NEO.muted,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    backgroundColor: NEO.ink,
    marginVertical: 14,
  },
  serviceName: {
    color: NEO.ink,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 8,
  },
  detailText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 5,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 9,
    gap: 7,
  },
  infoText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  infoIconSpacing: {
    marginLeft: 8,
  },
  addressText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
    lineHeight: 18,
  },
  notesBox: {
    backgroundColor: NEO.canvas,
    borderWidth: 1,
    borderColor: NEO.ink,
    padding: 11,
    borderRadius: 4,
    marginTop: 12,
  },
  notesTitle: {
    color: NEO.ink,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  notesText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  rejectionBox: {
    backgroundColor: '#FB7185',
    borderWidth: 1,
    borderColor: NEO.ink,
    padding: 11,
    borderRadius: 4,
    marginTop: 12,
  },
  rejectionTitle: {
    color: NEO.ink,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  rejectionText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 18,
  },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 7,
    gap: 8,
  },
  priceLabel: {
    color: NEO.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  priceValue: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '800',
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 2,
    borderTopColor: NEO.ink,
    paddingTop: 11,
    marginTop: 11,
    gap: 8,
  },
  totalLabel: {
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  totalValue: {
    color: NEO.ink,
    fontSize: 17,
    fontWeight: '900',
  },
  paymentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: NEO.canvas,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 12,
    gap: 8,
  },
  paymentLabel: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  paymentValue: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'right',
  },
  actionSection: {
    marginTop: 14,
    gap: 10,
  },
  acceptButton: {
    minHeight: 46,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: '#16865C',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    ...NEO.cardShadow,
  },
  completeButton: {
    minHeight: 46,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: '#2878C8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    ...NEO.cardShadow,
  },
  rejectButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: '#D04444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
    ...NEO.cardShadow,
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  rejectOutlineButton: {
    minHeight: 44,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: '#FFE4E6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    padding: 10,
    ...NEO.cardShadow,
  },
  rejectOutlineText: {
    color: '#B91C1C',
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  travelBox: {
    backgroundColor: '#FEF9C3',
    borderRadius: 4,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: NEO.ink,
  },
  actionNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 10,
  },
  actionNoticeText: {
    flex: 1,
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 17,
  },
  paymentNoticeText: {
    flex: 1,
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 17,
  },
  inputLabel: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 7,
    marginTop: 8,
  },
  textInput: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: NEO.surface,
    borderRadius: 4,
    paddingHorizontal: 11,
    paddingVertical: 9,
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  multilineInput: {
    minHeight: 85,
    textAlignVertical: 'top',
  },
  formButtonRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  primaryButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: NEO.green,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    marginTop: 10,
    ...NEO.cardShadow,
  },
  primaryButtonText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  secondaryButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: NEO.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    ...NEO.cardShadow,
  },
  secondaryButtonText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  rejectForm: {
    marginTop: 6,
    padding: 12,
    backgroundColor: '#FFE4E6',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
  },
  travelButton: {
    minHeight: 44,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: '#B7791F',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 6,
    ...NEO.cardShadow,
  },
  waitingText: {
    color: NEO.muted,
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 8,
  },
  paidNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 13,
    padding: 11,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: NEO.green,
  },
  paidNoticeText: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    flex: 1,
  },
  errorCard: {
    backgroundColor: '#FB7185',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    padding: 14,
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
    ...NEO.cardShadow,
  },
  errorContent: {
    flex: 1,
  },
  errorTitle: {
    color: NEO.ink,
    fontWeight: '900',
    fontSize: 13,
    textTransform: 'uppercase',
  },
  errorText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 4,
    ...NEO.cardShadow,
  },
  retryButtonText: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  emptyCard: {
    backgroundColor: NEO.surface,
    borderRadius: 4,
    padding: 25,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 4,
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
    ...NEO.cardShadow,
  },
  emptyTitle: {
    color: NEO.ink,
    fontSize: 15,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  emptyText: {
    color: NEO.muted,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 6,
  },
  dashboardButton: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    backgroundColor: NEO.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
    marginBottom: 10,
    ...NEO.cardShadow,
  },
  dashboardButtonText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
});
