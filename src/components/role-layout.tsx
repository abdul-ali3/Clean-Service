import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect, Stack } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import NEO from './neo-theme';

type Role = 'customer' | 'staff';

export default function RoleLayout({ role }: { role: Role }) {
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const checkSession = async () => {
      try {
        const [token, savedUser] = await Promise.all([
          SecureStore.getItemAsync('authToken'),
          SecureStore.getItemAsync('userData'),
        ]);

        if (!token || !savedUser) return;

        const user: { role?: string } = JSON.parse(savedUser);
        if (isMounted && user.role === role) setIsAuthorized(true);
      } catch {
        if (isMounted) setIsAuthorized(false);
      } finally {
        if (isMounted) setIsCheckingSession(false);
      }
    };

    void checkSession();
    return () => {
      isMounted = false;
    };
  }, [role]);

  if (isCheckingSession) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={NEO.ink} />
      </View>
    );
  }

  if (!isAuthorized) return <Redirect href="/" />;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: NEO.canvas },
      }}
    />
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: NEO.canvas,
  },
});
