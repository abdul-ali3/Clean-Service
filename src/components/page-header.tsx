import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import NEO from './neo-theme';

type PageHeaderProps = {
  title: string;
  description: string;
  onBack?: () => void;
  accessory?: ReactNode;
  backLabel?: string;
};

export default function PageHeader({
  title,
  description,
  onBack,
  accessory,
  backLabel = 'Kembali',
}: PageHeaderProps) {
  return (
    <View style={styles.container}>
      <View style={styles.brandRow}>
        {onBack ? (
          <TouchableOpacity
            style={styles.backButton}
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={backLabel}
          >
            <Ionicons name="arrow-back" size={20} color={NEO.ink} />
          </TouchableOpacity>
        ) : null}

        <View style={styles.brandIcon}>
          <Image
            source={require('../../assets/images/loho.png')}
            style={styles.brandLogoImage}
            resizeMode="contain"
          />
        </View>

        <View style={styles.brandCopy}>
          <Text style={styles.brandName}>CleanService</Text>
          <Text style={styles.brandTagline}>Layanan kebersihan Anda</Text>
        </View>

        {accessory ? <View style={styles.accessory}>{accessory}</View> : null}
      </View>

      <View style={styles.pageHeading}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
    gap: 14,
  },
  brandRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 5,
    backgroundColor: NEO.surface,
  },
  brandIcon: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 6,
    backgroundColor: NEO.surface,
    overflow: 'hidden',
    ...NEO.cardShadow,
  },
  brandLogoImage: {
    width: 34,
    height: 34,
  },
  brandCopy: {
    flex: 1,
    minWidth: 0,
  },
  brandName: {
    color: NEO.ink,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  brandTagline: {
    color: NEO.muted,
    fontSize: 11,
    lineHeight: 15,
  },
  accessory: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  pageHeading: {
    gap: 3,
  },
  title: {
    color: NEO.ink,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '900',
    letterSpacing: -0.25,
  },
  description: {
    color: NEO.muted,
    fontSize: 12,
    lineHeight: 18,
  },
});