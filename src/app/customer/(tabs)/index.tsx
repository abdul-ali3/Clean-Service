
import { useCallback, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import API_URL, { getProfileImageUrl } from '../../../services/api';
import {
  unregisterPushToken,
  getUnreadNotificationCount,
} from '../../../services/notifications';
import { Image } from 'expo-image';
import { useFocusEffect, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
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

export default function CustomerDashboard() {
  const [user, setUser] = useState<UserData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [imageError, setImageError] = useState(false);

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
      console.error('Gagal memuat jumlah notifikasi:', error);
    }
  }, []);

  const loadUserData = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setIsLoading(true);

      const savedUser = await SecureStore.getItemAsync('userData');
      const token = await SecureStore.getItemAsync('authToken');

      if (!savedUser || !token) {
        Alert.alert('Sesi berakhir', 'Silakan login kembali.');
        router.replace('/');
        return;
      }

      const cachedUser: UserData = JSON.parse(savedUser);

      if (cachedUser.role !== 'customer') {
        router.replace('/');
        return;
      }

      setUser(cachedUser);
      setImageError(false);

      try {
        const response = await fetch(`${API_URL}/api/auth/me`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const result = await response.json();

        if (
          response.ok &&
          result.data &&
          result.data.role === 'customer'
        ) {
          const latestUser: UserData = result.data;

          setUser(latestUser);
          await SecureStore.setItemAsync(
            'userData',
            JSON.stringify(latestUser),
          );
        }
      } catch {
        // Gunakan data tersimpan jika server sementara tidak terjangkau.
      }
    } catch {
      Alert.alert('Kesalahan', 'Data pengguna tidak dapat dibaca.');
      router.replace('/');
    } finally {
      if (showLoading) setIsLoading(false);
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    if (isRefreshing) return;

    setIsRefreshing(true);

    try {
      await Promise.all([
        loadUserData(false),
        loadUnreadCount(),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, loadUserData, loadUnreadCount]);
  useFocusEffect(
    useCallback(() => {
      void loadUserData();
      void loadUnreadCount();
    }, [loadUserData, loadUnreadCount]),
  );

  const photoUrl = getProfileImageUrl(user?.profile_image);

  const handleLogout = async () => {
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
    } finally {
      await SecureStore.deleteItemAsync('authToken');
      await SecureStore.deleteItemAsync('userData');

      router.replace('/');
    }
  };

  const confirmLogout = () => {
    Alert.alert(
      'Keluar dari akun?',
      'Apakah Anda yakin ingin keluar dari CleanService?',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Keluar',
          style: 'destructive',
          onPress: () => {
            void handleLogout();
          },
        },
      ],
    );
  };

  const handleContactStaff = async () => {
    const message = encodeURIComponent(
      'Halo Staff CleanService, saya ingin bertanya mengenai layanan CleanService.',
    );

    const whatsappUrl = `https://wa.me/6282247396515?text=${message}`;

    try {
      await Linking.openURL(whatsappUrl);
    } catch {
      Alert.alert(
        'WhatsApp tidak dapat dibuka',
        'Pastikan WhatsApp sudah terpasang pada perangkat Anda.',
      );
    }
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#16865C" />
        <Text style={styles.loadingText}>Memuat dashboard...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefresh()}
            colors={['#16865C']}
            tintColor="#16865C"
            title="Memperbarui dashboard..."
            titleColor="#16865C"
          />
        }
      >

<PageHeader
  title="Beranda Customer"
  description="Temukan layanan dan pantau pesanan Anda."
  accessory={<View style={styles.headerActions}>
    <TouchableOpacity
      style={styles.notificationButton}
      onPress={() => router.push('/notifications')}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`Notifikasi, ${unreadCount} belum dibaca`}
    >
      <Ionicons
        name="notifications-outline"
        size={22}
        color="#16865C"
      />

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
      onPress={confirmLogout}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel="Keluar dari akun"
    >
      <Ionicons
        name="log-out-outline"
        size={21}
        color="#D32F2F"
      />
    </TouchableOpacity>
  </View>}
/>


        <View style={styles.welcomeCard}>
          <View style={styles.welcomeLabel}>
            <Ionicons
              name="home-outline"
              size={15}
              color={NEO.ink}
            />
            <Text style={styles.welcomeLabelText}>
              DASHBOARD PELANGGAN
            </Text>
          </View>

          <TouchableOpacity
            style={styles.profileGreeting}
            activeOpacity={0.8}
            onPress={() => router.push('/customer/profile' as any)}
            accessibilityRole="button"
            accessibilityLabel="Buka profil pelanggan"
          >
            <View style={styles.profileAvatar}>
              {photoUrl && !imageError ? (
                <Image
                  source={{ uri: photoUrl }}
                  style={styles.profileAvatarImage}
                  contentFit="cover"
                  cachePolicy="disk"
                  onError={() => setImageError(true)}
                  accessibilityLabel="Foto profil pelanggan"
                />
              ) : (
                <Ionicons name="person" size={28} color={NEO.ink} />
              )}
            </View>

            <View style={styles.profileGreetingText}>
              <Text style={styles.profileGreetingHint}>
                Selamat datang,
              </Text>

              <Text style={styles.welcomeTitle}>
                {user?.name || 'Pelanggan'}
              </Text>

              <Text style={styles.profileGreetingAction}>
                Lihat profil
              </Text>
            </View>

            <Ionicons
              name="chevron-forward"
              size={20}
              color="#D9F7E9"
            />
          </TouchableOpacity>

          <Text style={styles.welcomeDescription}>
            Rumah bersih, hati nyaman. Kami siap membantu kebutuhan
            kebersihan Anda.
          </Text>

          <TouchableOpacity
            style={styles.primaryButton}
            activeOpacity={0.8}
            onPress={() => router.push('/customer/services')}
            accessibilityRole="button"
          >
            <Ionicons
              name="calendar-outline"
              size={19}
              color="#16865C"
            />

            <Text style={styles.primaryButtonText}>
              Pesan Layanan Sekarang
            </Text>

            <Ionicons
              name="arrow-forward"
              size={18}
              color="#16865C"
            />
          </TouchableOpacity>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Menu Utama</Text>
          <Text style={styles.sectionSubtitle}>
            Pilih kebutuhan Anda
          </Text>
        </View>

        <View style={styles.menuContainer}>
          <TouchableOpacity
            style={styles.menuCard}
            activeOpacity={0.75}
            onPress={() => router.push('/customer/services')}
            accessibilityRole="button"
          >
            <View
              style={[styles.menuIconContainer, styles.serviceIcon]}
            >
              <Ionicons
                name="sparkles-outline"
                size={25}
                color="#16865C"
              />
            </View>

            <View style={styles.menuTextContainer}>
              <Text style={styles.menuTitle}>Lihat Layanan</Text>
              <Text style={styles.menuDescription}>
                Temukan layanan kebersihan yang tersedia.
              </Text>
            </View>

            <Ionicons
              name="chevron-forward"
              size={21}
              color="#9AA7A0"
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuCard}
            activeOpacity={0.75}
            onPress={() => router.push('/customer/orders' as any)}
            accessibilityRole="button"
          >
            <View
              style={[styles.menuIconContainer, styles.orderIcon]}
            >
              <Ionicons
                name="receipt-outline"
                size={25}
                color="#2878C8"
              />
            </View>

            <View style={styles.menuTextContainer}>
              <Text style={styles.menuTitle}>Pesanan Saya</Text>
              <Text style={styles.menuDescription}>
                Pantau status dan riwayat pesanan Anda.
              </Text>
            </View>

            <Ionicons
              name="chevron-forward"
              size={21}
              color="#9AA7A0"
            />
          </TouchableOpacity>
        </View>

        <View style={styles.accountCard}>
          <View style={styles.accountHeader}>
            <Ionicons
              name="shield-checkmark-outline"
              size={21}
              color="#16865C"
            />
            <Text style={styles.accountTitle}>Akun Anda</Text>
          </View>

          <Text style={styles.accountName}>{user?.name}</Text>
          <Text style={styles.accountEmail}>{user?.email}</Text>

          <View style={styles.accountRole}>
            <View style={styles.roleDot} />
            <Text style={styles.accountRoleText}>
              Akun Pelanggan
            </Text>
          </View>
        </View>

        <Text style={styles.footerText}>
          CleanService - Kebersihan lebih mudah.
        </Text>
      </ScrollView>

      {/* Tombol WhatsApp berada di luar ScrollView */}
      <TouchableOpacity
        style={styles.whatsappFloatingButton}
        activeOpacity={0.8}
        onPress={() => void handleContactStaff()}
        accessibilityRole="button"
        accessibilityLabel="Hubungi Staff melalui WhatsApp"
      >
        <Ionicons
          name="logo-whatsapp"
          size={30}
          color="#FFFFFF"
        />
      </TouchableOpacity>
    </View>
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
    width: 56,
    height: 56,
    borderRadius: 46,
    backgroundColor: '#E0F2FE', // Biru muda lembut saat default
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

  profileAvatarText: {
    color: NEO.ink,
    fontSize: 22,
    fontWeight: '900',
  },

  profileGreetingText: {
    flex: 1,
  },

  profileGreetingHint: {
    color: NEO.muted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 2,
  },

  profileGreetingAction: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginTop: 4,
  },

  welcomeTitle: {
    color: NEO.ink,
    fontSize: 19,
    fontWeight: '900',
    lineHeight: 25,
  },

  welcomeDescription: {
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 20,
    marginTop: 2,
    marginBottom: 18,
  },

  primaryButton: {
    minHeight: 52,
    backgroundColor: '#E0F2FE',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    ...NEO.cardShadow,
  },

  primaryButtonText: {
    color: NEO.ink,
    fontSize: 13,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    flex: 1,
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

  serviceIcon: {
    backgroundColor: '#BBF7D0',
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

  whatsappFloatingButton: {
    position: 'absolute',
    right: 20,
    bottom: 25,
    width: 58,
    height: 58,
    borderRadius: 4,
    backgroundColor: '#4ADE80',
    borderWidth: 1,
    borderColor: NEO.ink,
    justifyContent: 'center',
    alignItems: 'center',
    ...NEO.cardShadow,
    zIndex: 10,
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