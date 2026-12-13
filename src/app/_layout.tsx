import { useEffect, useRef } from 'react';
import { DefaultTheme, ThemeProvider, Stack, router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { markNotificationAsRead } from '../services/notifications';

// Mengatur tampilan notifikasi ketika aplikasi sedang terbuka.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export default function RootLayout() {
  const handledResponses = useRef(new Set<string>());

  useEffect(() => {
    let isMounted = true;

    const handleNotificationResponse = async (
      response: Notifications.NotificationResponse,
    ) => {
      const responseId = response.notification.request.identifier;

      // Mencegah respons notifikasi yang sama diproses dua kali.
      if (handledResponses.current.has(responseId)) {
        return;
      }

      handledResponses.current.add(responseId);

      try {
        const data = response.notification.request.content
          .data as Record<string, unknown>;

        const rawBookingId = data.bookingId ?? data.booking_id;
        const bookingId = String(rawBookingId ?? '');

        if (!/^[1-9]\d*$/.test(bookingId)) {
          console.warn('Notifikasi tidak memiliki bookingId yang valid.');
          return;
        }

        const savedUser = await SecureStore.getItemAsync('userData');
        const token = await SecureStore.getItemAsync('authToken');

        if (!isMounted || !savedUser || !token) {
          return;
        }

        const userData: { role?: string } = JSON.parse(savedUser);
        const rawNotificationId = data.notificationId ?? data.notification_id;
        const notificationId =
          typeof rawNotificationId === 'number'
            ? rawNotificationId
            : typeof rawNotificationId === 'string' && /^[1-9]\d*$/.test(rawNotificationId)
              ? Number(rawNotificationId)
              : Number.NaN;

        if (Number.isSafeInteger(notificationId) && notificationId > 0) {
          try {
            await markNotificationAsRead(token, notificationId);
          } catch (error) {
            // Navigasi tetap berjalan; status baca hanya berubah jika API berhasil.
            console.warn('Gagal menandai notifikasi push sebagai dibaca:', error);
          }
        }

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
        }
      } catch (error) {
        console.error('Gagal membuka pesanan dari notifikasi:', error);
      } finally {
        try {
          await Notifications.clearLastNotificationResponseAsync();
        } catch (error) {
          console.warn('Gagal membersihkan respons notifikasi:', error);
        }
      }
    };

    // Menangani notifikasi yang ditekan ketika aplikasi sedang berjalan.
    const subscription =
      Notifications.addNotificationResponseReceivedListener(
        handleNotificationResponse,
      );

    // Menangani notifikasi yang membuka aplikasi dari kondisi tertutup.
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) {
        void handleNotificationResponse(response);
      }
    });

    return () => {
      isMounted = false;
      subscription.remove();
    };
  }, []);

  return (
    <ThemeProvider value={DefaultTheme}>
      <Stack
        screenOptions={{
          headerShown: false,
        }}
      />
    </ThemeProvider>
  );
}
