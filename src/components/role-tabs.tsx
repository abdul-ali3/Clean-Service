import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NEO from './neo-theme';

type Role = 'customer' | 'staff';

const TAB_ITEMS = {
  customer: [
    { name: 'index', title: 'Beranda', icon: 'home' },
    { name: 'services', title: 'Layanan', icon: 'sparkles' },
    { name: 'orders', title: 'Pesanan', icon: 'receipt' },
    { name: 'profile', title: 'Profil', icon: 'person' },
  ],
  staff: [
    { name: 'index', title: 'Beranda', icon: 'home' },
    { name: 'orders', title: 'Pesanan', icon: 'receipt' },
    { name: 'services', title: 'Layanan', icon: 'pricetags' },
    { name: 'profile', title: 'Profil', icon: 'person' },
  ],
} as const;

export default function RoleTabs({ role }: { role: Role }) {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: NEO.ink,
        tabBarInactiveTintColor: NEO.ink,
        tabBarHideOnKeyboard: true,
        tabBarItemStyle: { paddingVertical: 4 },
        tabBarLabel: ({ children }) => (
          <Text style={styles.tabLabel}>
            {String(children).toLocaleUpperCase('id-ID')}
          </Text>
        ),
        tabBarStyle: {
          height: 62 + insets.bottom,
          paddingTop: 7,
          paddingBottom: Math.max(insets.bottom, 7),
          backgroundColor: NEO.surface,
          borderTopColor: NEO.line,
          borderTopWidth: 2,
          elevation: 0,
          shadowColor: NEO.ink,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0,
          shadowRadius: 0,
        },
      }}
    >
      {TAB_ITEMS[role].map((item) => (
        <Tabs.Screen
          key={item.name}
          name={item.name}
          options={{
            title: item.title,
            tabBarAccessibilityLabel: item.title,
            tabBarIcon: ({ color, size, focused }) => (
              <View style={[styles.iconFrame, focused && styles.iconFrameActive]}>
                <Ionicons name={item.icon} size={size} color={color as string} />
              </View>
            ),
          }}
        />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabLabel: {
    color: NEO.ink,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  iconFrame: {
    width: 38,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    backgroundColor: NEO.surface,
  },
  iconFrameActive: {
    backgroundColor: '#69b0d6',
    ...NEO.cardShadow,
  },
});
