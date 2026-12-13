
import { useCallback, useState } from 'react';
import { useFocusEffect, router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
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

import {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  type NotificationItem,
} from '../services/notifications';
import NEO from '../components/neo-theme';
import PageHeader from '../components/page-header';

const formatDate = (dateString: string) => {
  const date = new Date(dateString);

  if (Number.isNaN(date.getTime())) {
    return '-';
  }

  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getNotificationIcon = (type: string) => {
  switch (type) {
    case 'new_booking':
      return 'calendar-outline';
    case 'booking_accepted':
      return 'checkmark-circle-outline';
    case 'booking_rejected':
      return 'close-circle-outline';
    case 'booking_started':
      return 'construct-outline';
    case 'booking_completed':
      return 'checkmark-done-circle-outline';
    case 'booking_cancelled':
      return 'ban-outline';
    case 'payment_confirmed':
      return 'cash-outline';
    case 'travel_fee_approved':
      return 'car-outline';
    case 'manual_quote_requested':
    case 'manual_quote_offered':
      return 'pricetag-outline';
    case 'manual_quote_accepted':
      return 'checkmark-circle-outline';
    case 'manual_quote_rejected':
      return 'close-circle-outline';
    case 'booking_edited':
    case 'booking_edited_travel_confirmation':
      return 'create-outline';
    default:
      return 'notifications-outline';
  }
};

export default function NotificationsScreen() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [processingId, setProcessingId] = useState<number | null>(null);

  const unreadCount = notifications.filter(
    (item) => !item.is_read,
  ).length;

  const loadNotifications = useCallback(async (refresh = false) => {
    try {
      setLoadError('');
      if (refresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        Alert.alert(
          'Sesi berakhir',
          'Silakan login kembali.',
          [
            {
              text: 'OK',
              onPress: () => router.replace('/'),
            },
          ],
        );
        return;
      }

      const result = await getNotifications(token);
      setNotifications(result);
    } catch (error) {
      console.error('Gagal memuat notifikasi:', error);
      setLoadError('Tidak dapat memuat notifikasi. Periksa koneksi internet Anda, lalu coba lagi.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadNotifications();
    }, [loadNotifications]),
  );

  const handleNotificationPress = async (item: NotificationItem) => {
    if (processingId !== null) {
      return;
    }

    try {
      setProcessingId(item.id);

      // Tandai dibaca hanya jika notifikasi masih belum dibaca.
      if (!item.is_read) {
        const token = await SecureStore.getItemAsync('authToken');

        if (!token) {
          Alert.alert('Sesi berakhir', 'Silakan login kembali.');
          router.replace('/');
          return;
        }

        await markNotificationAsRead(token, item.id);

        setNotifications((current) =>
          current.map((notification) =>
            notification.id === item.id
              ? { ...notification, is_read: true }
              : notification,
          ),
        );
      }

      // Ambil ID pesanan dari data notifikasi.
      const rawBookingId =
        item.booking_id ??
        item.data?.bookingId ??
        item.data?.booking_id;

      const bookingId = String(rawBookingId ?? '');

      if (!/^[1-9]\d*$/.test(bookingId)) {
        Alert.alert(
          'Pesanan tidak ditemukan',
          'Notifikasi ini tidak terhubung dengan pesanan tertentu.',
        );
        return;
      }

      // Tentukan halaman tujuan berdasarkan peran pengguna.
      const savedUser = await SecureStore.getItemAsync('userData');

      if (!savedUser) {
        Alert.alert('Sesi berakhir', 'Silakan login kembali.');
        router.replace('/');
        return;
      }

      const userData: { role?: string } = JSON.parse(savedUser);

      if (userData.role === 'customer') {
        router.push({
          pathname: '/customer/detail',
          params: { id: bookingId },
        });
      } else if (userData.role === 'staff') {
        router.push({
          pathname: '/staff/orders',
          params: { bookingId },
        });
      } else {
        Alert.alert(
          'Akses tidak dikenali',
          'Silakan login kembali.',
        );
      }
    } catch (error) {
      console.error('Gagal membuka pesanan dari notifikasi:', error);
      Alert.alert(
        'Gagal',
        'Notifikasi atau pesanan belum berhasil dibuka.',
      );
    } finally {
      setProcessingId(null);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (unreadCount === 0 || isMarkingAll) {
      return;
    }

    try {
      setIsMarkingAll(true);

      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        Alert.alert('Sesi berakhir', 'Silakan login kembali.');
        router.replace('/');
        return;
      }

      await markAllNotificationsAsRead(token);

      setNotifications((current) =>
        current.map((item) => ({
          ...item,
          is_read: true,
        })),
      );
    } catch (error) {
      console.error('Gagal menandai semua notifikasi:', error);
      Alert.alert('Gagal', 'Tidak dapat menandai semua notifikasi sebagai dibaca.');
    } finally {
      setIsMarkingAll(false);
    }
  };


  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.listContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadNotifications(true)}
            colors={['#16865C']}
            tintColor="#16865C"
          />
        }
      >
      <PageHeader
        title="Notifikasi"
        description={`${unreadCount} notifikasi belum dibaca.`}
        accessory={<View style={styles.headerIcon}>
          <Ionicons name="notifications-outline" size={23} color={NEO.ink} />
        </View>}
      />

      {!isLoading && !loadError && unreadCount > 0 && (
        <TouchableOpacity
          style={styles.markAllButton}
          onPress={handleMarkAllAsRead}
          disabled={isMarkingAll}
          activeOpacity={0.7}
        >
          {isMarkingAll ? (
            <ActivityIndicator size="small" color="#16865C" />
          ) : (
            <Ionicons
              name="checkmark-done-outline"
              size={18}
              color="#16865C"
            />
          )}

          <Text style={styles.markAllText}>
            Tandai semua dibaca
          </Text>
        </TouchableOpacity>
      )}

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={NEO.ink} />
            <Text style={styles.loadingText}>Memuat notifikasi...</Text>
          </View>
        ) : loadError ? (
          <View style={styles.errorContainer}>
            <View style={styles.emptyIcon}>
              <Ionicons name="alert-circle-outline" size={34} color={NEO.ink} />
            </View>
            <Text style={styles.emptyTitle}>Notifikasi Gagal Dimuat</Text>
            <Text style={styles.emptyDescription}>{loadError}</Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => void loadNotifications()}
              activeOpacity={0.75}
              accessibilityRole="button"
            >
              <Ionicons name="refresh-outline" size={18} color={NEO.ink} />
              <Text style={styles.retryButtonText}>Coba Lagi</Text>
            </TouchableOpacity>
          </View>
        ) : notifications.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIcon}>
              <Ionicons
                name="notifications-off-outline"
                size={38}
                color="#16865C"
              />
            </View>

            <Text style={styles.emptyTitle}>
              Belum Ada Notifikasi
            </Text>

            <Text style={styles.emptyDescription}>
              Notifikasi mengenai pesanan dan aktivitas akun Anda akan muncul di sini.
            </Text>
          </View>
        ) : (
          notifications.map((item) => {
            const isProcessing = processingId === item.id;

            return (
              <TouchableOpacity
                key={item.id}
                style={[
                  styles.notificationCard,
                  !item.is_read && styles.unreadCard,
                ]}
                onPress={() => void handleNotificationPress(item)}
                disabled={processingId !== null}
                activeOpacity={0.75}
              >
                <View style={styles.notificationIcon}>
                  <Ionicons
                    name={getNotificationIcon(item.type) as keyof typeof Ionicons.glyphMap}
                    size={23}
                    color={NEO.ink}
                  />
                </View>

                <View style={styles.notificationContent}>
                  <View style={styles.notificationTitleRow}>
                    <Text style={styles.notificationTitle}>
                      {item.title}
                    </Text>

                    {!item.is_read && (
                      <View style={styles.unreadDot} />
                    )}
                  </View>

                  <Text style={styles.notificationMessage}>
                    {item.message}
                  </Text>

                  <Text style={styles.notificationDate}>
                    {formatDate(item.created_at)}
                  </Text>
                </View>

                {isProcessing && (
                  <ActivityIndicator
                    size="small"
                    color={NEO.ink}
                  />
                )}
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: NEO.canvas,
    paddingTop: 55,
  },

  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: NEO.canvas,
  },

  loadingText: {
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 12,
  },

  errorContainer: {
    flex: 1,
    minHeight: 280,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 25,
    paddingVertical: 32,
  },

  retryButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    marginTop: 18,
    borderRadius: 4,
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },

  retryButtonText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },


  headerIcon: {
    width: 43,
    height: 43,
    borderRadius: 6,
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
  },

  markAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 7,
    marginHorizontal: 20,
    marginBottom: 14,
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: 4,
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },

  markAllText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.45,
  },

  scrollView: {
    flex: 1,
  },

  listContainer: {
    paddingHorizontal: 20,
    paddingBottom: 35,
    flexGrow: 1,
  },

  notificationCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: NEO.surface,
    borderRadius: 6,
    padding: 15,
    marginBottom: 12,
    gap: 12,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },

  unreadCard: {
    backgroundColor: '#FFF8C8',
    borderColor: NEO.ink,
  },

  notificationIcon: {
    width: 43,
    height: 43,
    borderRadius: 4,
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
  },

  notificationContent: {
    flex: 1,
  },

  notificationTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },

  notificationTitle: {
    flex: 1,
    color: '#26352D',
    fontSize: 14,
    fontWeight: 'bold',
  },

  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#16865C',
  },

  notificationMessage: {
    color: '#555555',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 7,
  },

  notificationDate: {
    color: '#999999',
    fontSize: 10,
    marginTop: 9,
  },

  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 25,
    paddingVertical: 80,
  },

  emptyIcon: {
    width: 75,
    height: 75,
    borderRadius: 6,
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
  },

  emptyTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#26352D',
  },

  emptyDescription: {
    fontSize: 12,
    lineHeight: 19,
    color: '#888888',
    textAlign: 'center',
    marginTop: 9,
  },
});
