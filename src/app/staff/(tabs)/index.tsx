import { useCallback, useState } from 'react';
import { useFocusEffect, router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
import NEO from '../../../components/neo-theme';
import PageHeader from '../../../components/page-header';
import { Image } from 'expo-image';
import API_URL, { ApiError, apiRequest, getProfileImageUrl } from '../../../services/api';
import {
  unregisterPushToken,
  getUnreadNotificationCount,
} from '../../../services/notifications';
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

type UserData = {
  id: number;
  name: string;
  email: string;
  role: 'customer' | 'staff';
  profile_image?: string | null;
};

type Booking = {
  id: number;
  status: string;
};

type BookingsResponse = {
  status: string;
  message: string;
  data: Booking[];
};

export default function StaffDashboard() {
  const [user, setUser] = useState<UserData | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);

  const loadUnreadCount = useCallback(async () => {
  try {
    const token = await SecureStore.getItemAsync('authToken');

    if (!token) {
      setUnreadCount(0);
      return;
    }

    const count = await getUnreadNotificationCount(token);
    setUnreadCount(count);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await SecureStore.deleteItemAsync('authToken');
        await SecureStore.deleteItemAsync('userData');
        setUnreadCount(0);
        router.replace('/');
        return;
      }

      console.error('Gagal memuat jumlah notifikasi Staff:', error);
    }
  }, []);

  const loadDashboard = useCallback(async (showLoading = true) => {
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

      const userData: UserData = JSON.parse(savedUser);

      if (userData.role !== 'staff') {
        Alert.alert(
          'Akses ditolak',
          'Halaman ini hanya dapat diakses oleh Staff.',
        );
        router.replace('/');
        return;
      }

      setUser(userData);

      // Ambil foto profil terbaru. Jika gagal, gunakan data cache.
      try {
        const profileResult = await apiRequest<{
          status?: string;
          data?: UserData;
        }>('/api/auth/me', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (
          profileResult.status === 'success' &&
          profileResult.data &&
          profileResult.data.role === 'staff'
        ) {
          setUser(profileResult.data);
          await SecureStore.setItemAsync(
            'userData',
            JSON.stringify(profileResult.data),
          );
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          await SecureStore.deleteItemAsync('authToken');
          await SecureStore.deleteItemAsync('userData');
          router.replace('/');
          return;
        }

        // Jika koneksi gagal, dashboard tetap menggunakan data cache.
      }

      const result = await apiRequest<BookingsResponse>('/api/bookings/', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (result.status !== 'success') {
        throw new Error(
          result.message || 'Gagal mengambil data pesanan.',
        );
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
      void loadDashboard();
      void loadUnreadCount();
    }, [loadDashboard, loadUnreadCount]),
  );

  const getCount = (status: string) => {
    return bookings.filter((booking) => booking.status === status).length;
  };

  const handleLogout = () => {
    Alert.alert(
      'Keluar dari akun?',
      'Apakah Anda yakin ingin keluar dari CleanService?',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Keluar',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                const token = await SecureStore.getItemAsync('authToken');

                if (token) {
                  // Nonaktifkan token notifikasi sebelum JWT dicabut.
                  await unregisterPushToken(token);

                  const controller = new AbortController();
                  let timeoutId: ReturnType<typeof setTimeout> | undefined;

                  try {
                    await Promise.race([
                      fetch(`${API_URL}/api/auth/logout`, {
                        method: 'POST',
                        headers: {
                          Authorization: `Bearer ${token}`,
                        },
                        signal: controller.signal,
                      }),
                      new Promise<null>((resolve) => {
                        timeoutId = setTimeout(() => {
                          controller.abort();
                          resolve(null);
                        }, 5000);
                      }),
                    ]);
                  } catch {
                    // Logout lokal tetap dilanjutkan jika server gagal dihubungi.
                  } finally {
                    if (timeoutId) {
                      clearTimeout(timeoutId);
                    }
                  }
                }
              } catch {
                // Sesi lokal tetap dihapus jika server tidak terjangkau.
              } finally {
                await SecureStore.deleteItemAsync('authToken');
                await SecureStore.deleteItemAsync('userData');
                router.replace('/');
              }
            })();
          },
        },
      ],
    );
  };

  const statistics = [
    {
      title: 'Menunggu',
      status: 'pending',
      icon: 'time-outline' as const,
      color: '#D99016',
      background: '#FFF5DF',
    },
    {
      title: 'Diterima',
      status: 'accepted',
      icon: 'checkmark-circle-outline' as const,
      color: '#2878C8',
      background: '#EAF2FC',
    },
    {
      title: 'Dikerjakan',
      status: 'in_progress',
      icon: 'construct-outline' as const,
      color: '#8A62C7',
      background: '#F2EDFA',
    },
    {
      title: 'Selesai',
      status: 'completed',
      icon: 'checkmark-done-circle-outline' as const,
      color: '#16865C',
      background: '#E8F6EF',
    },
    {
      title: 'Ditolak',
      status: 'rejected',
      icon: 'close-circle-outline' as const,
      color: '#D04444',
      background: '#FDECEC',
    },
    {
      title: 'Dibatalkan',
      status: 'cancelled',
      icon: 'ban-outline' as const,
      color: '#777777',
      background: '#EEEEEE',
    },
  ];

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#16865C" />
        <Text style={styles.loadingText}>Memuat dashboard Staff...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={() => { void loadDashboard(false); }}
          tintColor="#16865C"
          colors={['#16865C']}
        />
      }
    >
      <PageHeader
        title="Beranda Staff"
        description="Ringkasan aktivitas layanan dan pesanan hari ini."
        accessory={<View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.notificationButton}
            onPress={() => router.push('/notifications')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Notifikasi, ${unreadCount} belum dibaca`}
          >
            <Ionicons name="notifications-outline" size={22} color="#16865C" />

            {unreadCount > 0 && (
              <View style={styles.notificationBadge}>
                <Text style={styles.notificationBadgeText}>
                  {unreadCount > 99 ? '99+' : unreadCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.logoutButton}
            onPress={handleLogout}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Keluar dari akun"
          >
            <Ionicons name="log-out-outline" size={21} color="#D32F2F" />
          </TouchableOpacity>
        </View>}
      />

      <View style={styles.welcomeCard}>
        <View style={styles.welcomeLabel}>
          <Ionicons name="briefcase-outline" size={15} color={NEO.ink} />
          <Text style={styles.welcomeLabelText}>DASHBOARD PETUGAS</Text>
        </View>

        <TouchableOpacity
          style={styles.profileGreeting}
          activeOpacity={0.8}
          onPress={() => router.push('/staff/profile' as any)}
          accessibilityRole="button"
          accessibilityLabel="Buka Profil Staff"
        >
          <View style={styles.profileAvatar}>
            {user?.profile_image ? (
              <Image
                source={{
                  uri: getProfileImageUrl(user.profile_image) ?? undefined,
                }}
                style={styles.profileAvatarImage}
                contentFit="cover"
              />
            ) : (
              <Ionicons name="person" size={29} color="#16865C" />
            )}
          </View>

          <View style={styles.profileGreetingText}>
            <Text style={styles.welcomeTitle}>
              Halo, {user?.name || 'Staff'}!
            </Text>
            <Text style={styles.profileGreetingAction}>
              Lihat profil
              <Ionicons name="chevron-forward" size={14} color="#D9F7E9" />
            </Text>
          </View>
        </TouchableOpacity>

        <Text style={styles.welcomeDescription}>
          Selamat bekerja. Pantau dan kelola pesanan pelanggan melalui
          dashboard CleanService.
        </Text>

        <View style={styles.totalContainer}>
          <View>
            <Text style={styles.totalCaption}>Total seluruh pesanan</Text>
            <Text style={styles.totalNumber}>{bookings.length}</Text>
          </View>
          <Ionicons name="clipboard-outline" size={39} color="#D9F7E9" />
        </View>
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Ringkasan Pesanan</Text>
        <Text style={styles.sectionSubtitle}>
          Jumlah pesanan berdasarkan status
        </Text>
      </View>

      {errorMessage !== '' && (
        <View style={styles.errorCard}>
          <Ionicons name="alert-circle-outline" size={22} color="#D32F2F" />
          <View style={styles.errorContent}>
            <Text style={styles.errorTitle}>Gagal memuat pesanan</Text>
            <Text style={styles.errorText}>{errorMessage}</Text>
            <TouchableOpacity
              onPress={() => { void loadDashboard(); }}
              style={styles.retryButton}
            >
              <Text style={styles.retryButtonText}>Coba Lagi</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <View style={styles.statisticsContainer}>
        {statistics.map((item) => (
          <TouchableOpacity
            key={item.status}
            style={styles.statCard}
            activeOpacity={0.75}
            onPress={() =>
              router.push({
                pathname: '/staff/orders',
                params: { status: item.status },
              } as any)
            }
            accessibilityRole="button"
            accessibilityLabel={`Lihat pesanan ${item.title}, ${getCount(item.status)} pesanan`}
          >
            <View
              style={[
                styles.statIconContainer,
                { backgroundColor: item.background },
              ]}
            >
              <Ionicons
                name={item.icon}
                size={22}
                color={item.color}
              />
            </View>
            <Text style={styles.statNumber}>
              {getCount(item.status)}
            </Text>
            <Text style={styles.statTitle}>{item.title}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Menu Utama</Text>
        <Text style={styles.sectionSubtitle}>
          Kelola aktivitas pekerjaan Anda
        </Text>
      </View>

      <View style={styles.menuContainer}>
        <TouchableOpacity
          style={styles.menuCard}
          activeOpacity={0.75}
          onPress={() => router.push('/staff/orders' as any)}
          accessibilityRole="button"
        >
          <View style={[styles.menuIconContainer, styles.orderIcon]}>
            <Ionicons name="receipt-outline" size={25} color="#2878C8" />
          </View>
          <View style={styles.menuTextContainer}>
            <Text style={styles.menuTitle}>Kelola Pesanan</Text>
            <Text style={styles.menuDescription}>
              Periksa, terima, dan proses pesanan pelanggan.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={21} color="#9AA7A0" />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.menuCard}
          activeOpacity={0.75}
          onPress={() => router.push('/staff/services' as any)}
          accessibilityRole="button"
          accessibilityLabel="Kelola daftar paket layanan"
        >
          <View style={[styles.menuIconContainer, styles.orderIcon]}>
            <Ionicons name="pricetags-outline" size={25} color="#16865C" />
          </View>
          <View style={styles.menuTextContainer}>
            <Text style={styles.menuTitle}>Daftar Paket</Text>
            <Text style={styles.menuDescription}>
              Tambah, edit, aktifkan, nonaktifkan, atau hapus layanan.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={21} color="#9AA7A0" />
        </TouchableOpacity>


      </View>

      <View style={styles.accountCard}>
        <View style={styles.accountHeader}>
          <Ionicons
            name="shield-checkmark-outline"
            size={21}
            color="#16865C"
          />
          <Text style={styles.accountTitle}>Informasi Akun</Text>
        </View>

        <Text style={styles.accountName}>{user?.name}</Text>
        <Text style={styles.accountEmail}>{user?.email}</Text>

        <View style={styles.accountRole}>
          <View style={styles.roleDot} />
          <Text style={styles.accountRoleText}>Akun Staff</Text>
        </View>
      </View>

      <Text style={styles.footerText}>
        CleanService - Kebersihan lebih mudah.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: NEO.canvas,
  },
  contentContainer: {
    paddingHorizontal: 20,
    paddingTop: 55,
    paddingBottom: 40,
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
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 25,
  },
  brandContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandIcon: {
    width: 43,
    height: 43,
    borderRadius: 4,
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
    ...NEO.cardShadow,
  },
  logo: {
    fontSize: 20,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: NEO.muted,
    marginTop: 3,
  },
  logoutButton: {
    width: 43,
    height: 43,
    borderRadius: 4,
    backgroundColor: '#FFE4E6',
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
    ...NEO.cardShadow,
  },

  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  notificationButton: {
    width: 43,
    height: 43,
    borderRadius: 4,
    backgroundColor: NEO.surface,
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    ...NEO.cardShadow,
  },
  notificationBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 3,
    backgroundColor: '#FB7185',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
  },
  notificationBadgeText: {
    color: NEO.ink,
    fontSize: 10,
    fontWeight: '900',
  },

  welcomeCard: {
    backgroundColor: '#69b0d6',
    padding: 20,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    marginBottom: 28,
    ...NEO.cardShadow,
  },
  welcomeLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: NEO.surface,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 16,
  },
  welcomeLabelText: {
    color: NEO.ink,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  profileGreeting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: NEO.surface,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    padding: 12,
    marginBottom: 14,
  },
  profileAvatar: {
    width: 58,
    height: 58,
    borderRadius: 46,
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  profileAvatarImage: {
    width: '100%',
    height: '100%',
  },
  profileGreetingText: {
    flex: 1,
  },
  profileGreetingAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginTop: 4,
  },
  welcomeTitle: {
    color: NEO.ink,
    fontSize: 21,
    fontWeight: '900',
    lineHeight: 27,
  },
  welcomeDescription: {
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 20,
    marginTop: 2,
    marginBottom: 18,
  },
  totalContainer: {
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...NEO.cardShadow,
  },
  totalCaption: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  totalNumber: {
    color: NEO.ink,
    fontSize: 28,
    fontWeight: '900',
    marginTop: 2,
  },
  sectionHeader: {
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sectionSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: NEO.muted,
    marginTop: 3,
  },
  statisticsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  statCard: {
    width: '48%',
    minHeight: 122,
    backgroundColor: NEO.surface,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    padding: 14,
    marginBottom: 14,
    alignItems: 'center',
    ...NEO.cardShadow,
  },
  statIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 24,
    fontWeight: '900',
    color: NEO.ink,
    marginTop: 10,
  },
  statTitle: {
    fontSize: 11,
    fontWeight: '900',
    color: NEO.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 3,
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
    letterSpacing: 0.3,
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
    fontWeight: '900',
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  menuContainer: {
    gap: 14,
  },
  menuCard: {
    minHeight: 86,
    backgroundColor: NEO.surface,
    borderRadius: 4,
    padding: 14,
    borderWidth: 1,
    borderColor: NEO.ink,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...NEO.cardShadow,
  },
  menuIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
  },
  orderIcon: {
    backgroundColor: '#BAE6FD',
  },
  menuTextContainer: {
    flex: 1,
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  menuDescription: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
    color: NEO.muted,
    marginTop: 4,
  },
  accountCard: {
    backgroundColor: NEO.surface,
    padding: 16,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    marginTop: 26,
    ...NEO.cardShadow,
  },
  accountHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 10,
    marginBottom: 12,
    borderBottomWidth: 2,
    borderBottomColor: NEO.ink,
  },
  accountTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  accountName: {
    fontSize: 16,
    fontWeight: '900',
    color: NEO.ink,
  },
  accountEmail: {
    fontSize: 13,
    fontWeight: '700',
    color: NEO.muted,
    marginTop: 4,
  },
  accountRole: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 12,
    gap: 6,
  },
  roleDot: {
    width: 7,
    height: 7,
    borderRadius: 2,
    backgroundColor: NEO.ink,
  },
  accountRoleText: {
    color: NEO.ink,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  footerText: {
    textAlign: 'center',
    color: NEO.muted,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 26,
  },
});