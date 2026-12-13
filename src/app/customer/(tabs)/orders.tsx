import { useCallback, useState } from 'react';
import { useFocusEffect, router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { apiRequest } from '../../../services/api';
import { Ionicons } from '@expo/vector-icons';
import NEO from '../../../components/neo-theme';
import PageHeader from '../../../components/page-header';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

type Booking = {
  id: number;
  customer_id: number;
  service_name: string;
  room_count?: number | null;
  bathroom_count?: number | null;
  kitchen_count?: number | null;
  bedroom_count?: number | null;
  house_size?: string | null;
  service_price: string | number;
  address: string;
  booking_date: string;
  booking_time: string;
  notes: string | null;
  status: string;
  rejection_reason: string | null;
  duration_minutes: number;
  travel_distance_km: string | number | null;
  travel_fee: string | number;
  requires_staff_confirmation: boolean;
  staff_confirmation_status: string;
  payment_status: string;
  payment_method: string;
  total_price: string | number;
  manual_quote_status?: string | null;
  quoted_service_price?: string | number | null;
  quoted_duration_minutes?: number | null;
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

  const PAYMENT_INFO: Record<string, { label: string; color: string; background: string }> = {
  paid: { label: 'Sudah dibayar', color: '#000000', background: '#4ADE80' },
  unpaid: { label: 'Belum dibayar', color: '#000000', background: '#FB923C' },
};

const STATUS_INFO: Record<string, { label: string; color: string; background: string }> = {
  pending: { label: 'Menunggu konfirmasi', color: '#000000', background: '#FB923C' },
  accepted: { label: 'Diterima', color: '#000000', background: '#4ADE80' },
  in_progress: { label: 'Sedang dikerjakan', color: '#000000', background: '#FACC15' },
  completed: { label: 'Selesai', color: '#000000', background: '#4ADE80' },
  rejected: { label: 'Ditolak', color: '#000000', background: '#FB7185' },
  cancelled: { label: 'Dibatalkan', color: '#000000', background: '#FFFFFF' },
};


export default function OrdersScreen() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [selectedFilter, setSelectedFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

    const loadBookings = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMessage('');

      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        Alert.alert('Sesi berakhir', 'Silakan login kembali.');
        router.replace('/');
        return;
      }

      const result = await apiRequest<BookingsResponse>(
        '/api/bookings/my-bookings',
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (result?.status !== 'success') {
        throw new Error(
          result?.message || 'Gagal mengambil riwayat pemesanan.',
        );
      }

      if (!Array.isArray(result.data)) {
        throw new Error('Data pemesanan dari server tidak valid.');
      }

      setBookings(result.data);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Tidak dapat terhubung ke server.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  const refreshBookings = useCallback(async () => {
    setIsRefreshing(true);

    try {
      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        Alert.alert('Sesi berakhir', 'Silakan login kembali.');
        router.replace('/');
        return;
      }

      const result = await apiRequest<BookingsResponse>(
        '/api/bookings/my-bookings',
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (result?.status !== 'success') {
        throw new Error(
          result?.message || 'Gagal memperbarui pesanan.',
        );
      }

      if (!Array.isArray(result.data)) {
        throw new Error('Data pemesanan dari server tidak valid.');
      }

      setBookings(result.data);
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : 'Tidak dapat terhubung ke server.';

      Alert.alert('Gagal memperbarui', message);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

    useFocusEffect(

    useCallback(() => {
      loadBookings();
    }, [loadBookings]),
  );

  const filteredBookings =
    selectedFilter === 'all'
      ? bookings
      : bookings.filter((booking) => booking.status === selectedFilter);

  const formatDate = (date: string) => {
    const [year, month, day] = date.split('-');

    return new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
    ).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      pending: 'Menunggu konfirmasi',
      accepted: 'Diterima',
      rejected: 'Ditolak',
      in_progress: 'Sedang dikerjakan',
      completed: 'Selesai',
      cancelled: 'Dibatalkan',
    };

    return labels[status] || status;
  };

  const getPaymentLabel = (status: string) => {
    return status === 'paid' ? 'Sudah dibayar' : 'Belum dibayar';
  };

  return (
    <View style={styles.container}>
      <PageHeader
        title="Pesanan Saya"
        description="Pantau jadwal, status, dan pembayaran pesanan Anda."
      />

      {isLoading ? (
        <ActivityIndicator size="large" color="#198754" />
      ) : errorMessage ? (
        <View style={styles.centerContent}>
          <Text style={styles.errorText}>{errorMessage}</Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={loadBookings}
          >
            <Text style={styles.retryButtonText}>Coba Lagi</Text>
          </TouchableOpacity>
        </View>
      ) : bookings.length === 0 ? (
        <View style={styles.centerContent}>
          <Text style={styles.emptyTitle}>Belum Ada Pesanan</Text>
          <Text style={styles.emptyText}>
            Pesanan layanan yang Anda buat akan muncul di sini.
          </Text>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => { void refreshBookings(); }}
              tintColor="#198754"
              colors={["#198754"]}
            />
          }
        >
          <View style={styles.filterSection}>
            <Text style={styles.filterTitle}>Filter Status Pesanan</Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterList}
            >
              {FILTERS.map((filter) => {
                const count =
                  filter.value === 'all'
                    ? bookings.length
                    : bookings.filter(
                        (booking) => booking.status === filter.value,
                      ).length;

                const isActive = selectedFilter === filter.value;

                return (
                  <TouchableOpacity
                    key={filter.value}
                    activeOpacity={0.8}
                    onPress={() => setSelectedFilter(filter.value)}
                    style={[
                      styles.filterChip,
                      isActive && styles.filterChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        isActive && styles.filterChipTextActive,
                      ]}
                    >
                      {filter.label}
                    </Text>

                    <View
                      style={[
                        styles.filterCount,
                        isActive && styles.filterCountActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterCountText,
                          isActive && styles.filterCountTextActive,
                        ]}
                      >
                        {count}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {filteredBookings.length === 0 ? (
            <View style={styles.filterEmpty}>
              <Text style={styles.emptyTitle}>Belum Ada Pesanan</Text>
              <Text style={styles.emptyText}>
                Tidak ada pesanan dengan status {
                  FILTERS.find((filter) => filter.value === selectedFilter)?.label
                }.
              </Text>
            </View>
          ) : (
            filteredBookings.map((booking) => {
              const statusInfo = STATUS_INFO[booking.status] ?? {
                label: getStatusLabel(booking.status),
                color: '#000000',
                background: '#FFFFFF',
              };
              const paymentInfo = PAYMENT_INFO[booking.payment_status] ?? {
                label: getPaymentLabel(booking.payment_status),
                color: '#000000',
                background: '#FFFFFF',
              };
              const unitSummary = [
                booking.bedroom_count != null ? `${booking.bedroom_count} kamar tidur` : null,
                booking.room_count != null ? `${booking.room_count} kamar` : null,
                booking.bathroom_count != null ? `${booking.bathroom_count} kamar mandi` : null,
                booking.kitchen_count != null ? `${booking.kitchen_count} dapur` : null,
              ].filter(Boolean).join(' · ');

              return (
                <View key={booking.id} style={styles.orderCard}>
                  <View style={styles.orderHeader}>
                    <View style={styles.orderHeading}>
                      <Text style={styles.serviceName} numberOfLines={1}>
                        {booking.service_name}
                      </Text>
                      <Text style={styles.orderId}>PESANAN {booking.id}</Text>
                    </View>
                    <View style={[styles.statusContainer, { backgroundColor: statusInfo.background }]}>
                      <Text style={[styles.statusText, { color: statusInfo.color }]}>
                        {statusInfo.label}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.orderBody}>
                    <View style={styles.infoCell}>
                      <Text style={styles.infoCellLabel}>TANGGAL & JAM</Text>
                      <View style={styles.infoValueRow}>
                        <Ionicons name="calendar-outline" size={15} color={NEO.ink} />
                        <Text style={styles.infoText} numberOfLines={1}>
                          {formatDate(booking.booking_date)}
                        </Text>
                      </View>
                      <View style={styles.infoValueRow}>
                        <Ionicons name="time-outline" size={15} color={NEO.ink} />
                        <Text style={styles.infoText}>{booking.booking_time.slice(0, 5)}</Text>
                      </View>
                    </View>
                    <View style={styles.infoCell}>
                      <Text style={styles.infoCellLabel}>ALAMAT & UNIT</Text>
                      <View style={styles.infoValueRow}>
                        <Ionicons name="location-outline" size={15} color={NEO.ink} />
                        <Text style={styles.infoText} numberOfLines={2}>
                          {booking.address}
                        </Text>
                      </View>
                      <Text style={styles.unitSummary} numberOfLines={2}>
                        {unitSummary || 'Jumlah unit tidak dicatat'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.orderFooter}>
                    <View style={styles.paymentSummary}>
                      <Text style={styles.infoCellLabel}>PEMBAYARAN</Text>
                      <Text style={styles.paymentMethod}>
                        {booking.payment_method === 'cash' ? 'Tunai' : booking.payment_method || 'Tunai'}
                      </Text>
                      <View style={[styles.paymentBadge, { backgroundColor: paymentInfo.background }]}>
                        <Text style={[styles.paymentBadgeText, { color: paymentInfo.color }]}>
                          {paymentInfo.label}
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      style={styles.detailButton}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`Buka detail pesanan nomor ${booking.id}`}
                      onPress={() => router.push({
                        pathname: '/customer/detail',
                        params: { id: String(booking.id) },
                      } as any)}
                    >
                      <Text style={styles.detailButtonText}>DETAIL</Text>
                      <Ionicons name="arrow-forward" size={17} color={NEO.ink} />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}


const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: NEO.canvas,
    paddingHorizontal: 18,
    paddingTop: 55,
    paddingBottom: 28,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: NEO.muted,
    marginTop: 4,
    marginBottom: 22,
    lineHeight: 18,
  },

  // ================= FILTER SECTION =================
  filterSection: {
    marginBottom: 20,
  },
  filterTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 12,
  },
  filterList: {
    paddingBottom: 6,
    paddingRight: 8,
    gap: 10,
  },
  filterChip: {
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
  filterChipActive: {
    backgroundColor: '#69b0d6',
    borderColor: NEO.ink,
  },
  filterChipText: {
    fontSize: 12,
    color: NEO.ink,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  filterChipTextActive: {
    color: NEO.ink,
    fontWeight: '900',
  },
  filterCount: {
    minWidth: 22,
    height: 22,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: NEO.ink,
    backgroundColor: NEO.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  filterCountActive: {
    backgroundColor: '#E0F2FE',
  },
  filterCountText: {
    fontSize: 11,
    color: NEO.ink,
    fontWeight: '900',
  },
  filterCountTextActive: {
    color: NEO.ink,
  },
  filterEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    paddingHorizontal: 20,
    backgroundColor: NEO.surface,
    borderRadius: 4,
    marginTop: 6,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },

  // ================= STATE (LOADING/ERROR/EMPTY) =================
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  errorText: {
    color: NEO.ink,
    backgroundColor: '#FB7185',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 12,
    textAlign: 'center',
    marginBottom: 16,
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 18,
    ...NEO.cardShadow,
  },
  retryButton: {
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 4,
    ...NEO.cardShadow,
  },
  retryButtonText: {
    color: NEO.ink,
    fontWeight: '900',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  emptyText: {
    color: NEO.muted,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 6,
    fontSize: 12,
    lineHeight: 18,
  },

  // ================= KARTU PESANAN =================
  orderCard: {
    backgroundColor: NEO.surface,
    borderRadius: 4,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
    paddingBottom: 10,
    marginBottom: 10,
    borderBottomWidth: 2,
    borderBottomColor: NEO.ink,
  },
  orderHeading: {
    flex: 1,
    minWidth: 0,
  },
  serviceName: {
    fontSize: 16,
    fontWeight: '900',
    color: NEO.ink,
    marginBottom: 4,
  },
  orderId: {
    alignSelf: 'flex-start',
    fontSize: 10,
    color: NEO.ink,
    backgroundColor: NEO.canvas,
    borderWidth: 1.5,
    borderColor: NEO.ink,
    borderRadius: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  infoText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '700',
    color: NEO.ink,
    lineHeight: 16,
  },
  statusContainer: {
    alignSelf: 'flex-start',
    maxWidth: '48%',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  orderBody: {
    flexDirection: 'row',
    gap: 10,
  },
  infoCell: {
    flex: 1,
    minWidth: 0,
    gap: 4,
    backgroundColor: NEO.canvas,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    padding: 8,
  },
  infoCellLabel: {
    color: NEO.ink,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  infoValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 3,
  },
  unitSummary: {
    marginTop: 4,
    color: NEO.muted,
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 14,
  },
  orderFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 2,
    borderTopColor: NEO.ink,
  },
  paymentSummary: {
    flex: 1,
    minWidth: 0,
  },
  paymentMethod: {
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '900',
    marginTop: 2,
  },
  paymentBadge: {
    alignSelf: 'flex-start',
    marginTop: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
  },
  paymentBadgeText: {
    fontSize: 9,
    lineHeight: 13,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  detailButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    backgroundColor: '#69b0d6',
    ...NEO.cardShadow,
  },
  detailButtonText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  rejectionText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 18,
    marginTop: 6,
    marginBottom: 8,
    backgroundColor: '#FB7185',
    padding: 11,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
  },
  divider: {
    height: 1,
    backgroundColor: NEO.ink,
    marginVertical: 12,
  },

  // ================= HARGA & PEMBAYARAN =================
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 10,
  },
  totalLabel: {
    fontWeight: '900',
    color: NEO.ink,
    fontSize: 13,
    textTransform: 'uppercase',
  },
  totalPrice: {
    fontWeight: '900',
    color: NEO.ink,
    fontSize: 17,
  },
  paymentContainer: {
    backgroundColor: NEO.surface,
    padding: 11,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    marginTop: 10,
    gap: 8,
  },
  paymentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  paymentLine: {
    color: NEO.ink,
    fontWeight: '700',
    fontSize: 12,
    lineHeight: 18,
  },
  statusContainerLine: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    marginTop: 6,
    marginBottom: 8,
  },
  statusTextLine: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  confirmationText: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 17,
    marginTop: 11,
    backgroundColor: '#FEF08A',
    padding: 11,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
  },
});