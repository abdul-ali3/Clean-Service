import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { apiRequest } from './api';

const PUSH_TOKEN_KEY = 'expoPushToken';
const ANDROID_CHANNEL_ID = 'cleanservice-default';

// Mendaftarkan perangkat agar dapat menerima notifikasi.
export async function registerPushToken(authToken: string): Promise<void> {
  try {
    console.log('DEBUG NOTIFICATION ENV:', {
      executionEnvironment: Constants.executionEnvironment,
      storeClient: ExecutionEnvironment.StoreClient,
      appOwnership: Constants.appOwnership,
      expoGoConfig: Boolean(Constants.expoGoConfig),
    });

    if (
      Constants.expoGoConfig ||
      Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
      Constants.appOwnership === 'expo'
    ) {
      console.log(
        'Pendaftaran push notification dilewati karena aplikasi berjalan di Expo Go.',
      );
      return;
    }
    // Push notification membutuhkan perangkat fisik.
    if (!Device.isDevice) {
      console.log('Push notification dilewati: bukan perangkat fisik.');
      return;
    }

    // Membuat channel khusus notifikasi pada Android.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
        name: 'Notifikasi CleanService',
        description: 'Pemberitahuan pesanan dan aktivitas CleanService.',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#22C55E',
        sound: 'default',
        enableVibrate: true,
        enableLights: true,
      });
    }

    // Memeriksa izin notifikasi.
    let permission = await Notifications.getPermissionsAsync();

    // Meminta izin jika belum diberikan.
    if (!permission.granted) {
      permission = await Notifications.requestPermissionsAsync();
    }

    if (!permission.granted) {
      console.log('Izin notifikasi belum diberikan pengguna.');
      return;
    }

    // Mengambil EAS Project ID dari app.json.
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;

    if (!projectId) {
      console.error('EAS Project ID tidak ditemukan.');
      return;
    }

    // Mengambil Expo Push Token perangkat.
    const tokenResult = await Notifications.getExpoPushTokenAsync({
      projectId,
    });

    const expoPushToken = tokenResult.data;

    if (!expoPushToken) {
      console.error('Expo Push Token tidak berhasil diperoleh.');
      return;
    }

    // Menyimpan token agar dapat dinonaktifkan saat logout.
    await SecureStore.setItemAsync(PUSH_TOKEN_KEY, expoPushToken);

    // Mendaftarkan token ke backend CleanService.
    await apiRequest('/api/notifications/register-token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        expo_push_token: expoPushToken,
        device_type:
          Platform.OS === 'android' || Platform.OS === 'ios'
            ? Platform.OS
            : 'unknown',
      }),
    });

    console.log('Expo Push Token berhasil didaftarkan.');
  } catch (error) {
    // Kegagalan push notification tidak boleh menggagalkan login.
    console.error('Pendaftaran push notification gagal:', error);
  }
}

// Menonaktifkan token perangkat ketika pengguna logout.
export async function unregisterPushToken(
  authToken: string,
): Promise<void> {
  try {
    const expoPushToken = await SecureStore.getItemAsync(PUSH_TOKEN_KEY);

    if (!expoPushToken) {
      return;
    }

    await apiRequest('/api/notifications/unregister-token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        expo_push_token: expoPushToken,
      }),
      timeoutMs: 5000,
    });

    // Hapus token lokal hanya setelah backend berhasil menonaktifkannya.
    await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);

    console.log('Expo Push Token berhasil dinonaktifkan.');
  } catch (error) {
    // Token lokal dipertahankan jika backend gagal dihubungi.
    // Logout tetap dapat dilanjutkan.
    console.error('Penonaktifan push token gagal:', error);
  }
}


// Struktur satu data notifikasi dari backend.
export type NotificationItem = {
  id: number;
  booking_id: number | null;
  type: string;
  title: string;
  message: string;
  data: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
};

// Mengambil jumlah notifikasi yang belum dibaca.
export async function getUnreadNotificationCount(
  authToken: string,
): Promise<number> {
  const result = await apiRequest<{
    status: string;
    data: { unread_count: number };
  }>('/api/notifications/unread-count', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  });

  if (result.status !== 'success') {
    throw new Error('Gagal mengambil jumlah notifikasi.');
  }

  return Number(result.data.unread_count) || 0;
}

// Mengambil riwayat notifikasi pengguna.
export async function getNotifications(
  authToken: string,
  limit = 30,
): Promise<NotificationItem[]> {
  const result = await apiRequest<{
    status: string;
    data: NotificationItem[];
  }>(`/api/notifications?limit=${limit}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  });

  if (result.status !== 'success' || !Array.isArray(result.data)) {
    throw new Error('Gagal mengambil riwayat notifikasi.');
  }

  return result.data;
}

// Menandai satu notifikasi sebagai sudah dibaca.
export async function markNotificationAsRead(
  authToken: string,
  notificationId: number,
): Promise<void> {
  const result = await apiRequest<{
    status: string;
  }>(`/api/notifications/${notificationId}/read`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  });

  if (result.status !== 'success') {
    throw new Error('Gagal menandai notifikasi sebagai dibaca.');
  }
}

// Menandai semua notifikasi sebagai sudah dibaca.
export async function markAllNotificationsAsRead(
  authToken: string,
): Promise<number> {
  const result = await apiRequest<{
    status: string;
    data: { updated_count: number };
  }>('/api/notifications/read-all', {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  });

  if (result.status !== 'success') {
    throw new Error('Gagal menandai semua notifikasi sebagai dibaca.');
  }

  return Number(result.data.updated_count) || 0;
}
