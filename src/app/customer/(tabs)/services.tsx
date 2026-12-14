import { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import { apiRequest } from '../../../services/api';
import NEO from '../../../components/neo-theme';
import PageHeader from '../../../components/page-header';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

type Service = {
  id: number;
  name: string;
  description: string | null;
  price: string | number;
  duration_minutes: number;
  uses_unit_count?: boolean;
  unit_label?: string | null;
};

type ServicesResponse = {
  status: string;
  message: string;
  data: Service[];
};

export default function ServicesScreen() {
  const insets = useSafeAreaInsets();
  const [services, setServices] = useState<Service[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const loadServices = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMessage('');

      const result = await apiRequest<ServicesResponse>(
        '/api/services',
      );

      if (result?.status !== 'success') {
        throw new Error(
          result?.message || 'Gagal mengambil daftar layanan.',
        );
      }

      if (!Array.isArray(result.data)) {
        throw new Error('Data layanan dari server tidak valid.');
      }

      setServices(result.data);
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

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  const formatRupiah = (price: string | number) => {
    return `Rp${Number(price).toLocaleString('id-ID')}`;
  };

  const handleOrder = (service: Service) => {
    router.push({
      pathname: '/customer/booking',
      params: {
        serviceId: String(service.id),
        serviceName: service.name,
        servicePrice: String(service.price),
        serviceDuration: String(service.duration_minutes),
        usesUnitCount: String(service.uses_unit_count === true),
        unitLabel: service.unit_label ?? '',
      },
    } as any);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}
      showsVerticalScrollIndicator={false}
    >
      <PageHeader
        title="Layanan Kebersihan"
        description="Temukan layanan yang sesuai dengan kebutuhan Anda."
      />

      {isLoading ? (
        <View style={styles.messageCard}>
          <ActivityIndicator size="large" color="#16865C" />
          <Text style={styles.loadingText}>
            Memuat daftar layanan...
          </Text>
        </View>
      ) : errorMessage !== '' ? (
        <View style={styles.messageCard}>
          <Text style={styles.messageIcon}>!</Text>
          <Text style={styles.messageTitle}>
            Gagal Memuat Layanan
          </Text>
          <Text style={styles.messageDescription}>
            {errorMessage}
          </Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={loadServices}
            activeOpacity={0.8}
          >
            <Text style={styles.retryButtonText}>Coba Lagi</Text>
          </TouchableOpacity>
        </View>
      ) : services.length === 0 ? (
        <View style={styles.messageCard}>
          <Text style={styles.messageIcon}>{"\u{1F9F9}"}</Text>
          <Text style={styles.messageTitle}>
            Belum Ada Layanan
          </Text>
          <Text style={styles.messageDescription}>
            Saat ini belum ada layanan kebersihan yang tersedia.
          </Text>
        </View>
      ) : (
        <View style={styles.servicesContainer}>
          <View style={styles.sectionHeading}>
            <Text style={styles.resultTitle}>Pilihan Layanan</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countText}>
                {services.length} layanan
              </Text>
            </View>
          </View>

          {services.map((service) => (
            <View key={service.id} style={styles.serviceCard}>
              <View style={styles.cardTop}>
                <View style={styles.serviceIconContainer}>
                  <Text style={styles.serviceIcon}>
                    {"\u{1F9F9}"}
                  </Text>
                </View>
                <View style={styles.availableBadge}>
                  <View style={styles.availableDot} />
                  <Text style={styles.availableText}>Tersedia</Text>
                </View>
              </View>

              <Text style={styles.serviceName}>
                {service.name}
              </Text>

              <Text style={styles.serviceDescription}>
                {service.description || 'Tidak ada deskripsi layanan.'}
              </Text>

              <View style={styles.cardDivider} />

              <View style={styles.serviceInfo}>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>HARGA LAYANAN</Text>
                  <Text style={styles.servicePrice}>
                    {formatRupiah(service.price)}
                  </Text>
                </View>

                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>DURASI</Text>
                  <Text style={styles.serviceDuration}>
                    {service.duration_minutes} menit
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.orderButton}
                activeOpacity={0.8}
                onPress={() => handleOrder(service)}
              >
                <Text style={styles.orderButtonText}>
                  Pesan Layanan
                </Text>
                <Text style={styles.orderButtonArrow}>{"\u2192"}</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: NEO.canvas,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 24,
  },
  header: {
    marginBottom: 22,
  },
  backButtonContainer: {
    alignSelf: 'flex-start',
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginBottom: 20,
    backgroundColor: NEO.surface,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  backButtonText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  headingContainer: {
    gap: 6,
  },
  eyebrow: {
    color: NEO.ink,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1.5,
  },
  title: {
    fontSize: 21,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: NEO.muted,
    lineHeight: 18,
  },
  servicesContainer: {
    gap: 16,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  resultTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  countBadge: {
    backgroundColor: '#69b0d6',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  countText: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },

  // ================= KARTU LAYANAN =================
  serviceCard: {
    backgroundColor: NEO.surface,
    padding: 16,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  serviceIconContainer: {
    width: 50,
    height: 50,
    borderRadius: 4,
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    alignItems: 'center',
    justifyContent: 'center',
    ...NEO.cardShadow,
  },
  serviceIcon: {
    fontSize: 25,
  },
  availableBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: NEO.green,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: NEO.ink,
    gap: 6,
  },
  availableDot: {
    width: 6,
    height: 6,
    borderRadius: 2,
    backgroundColor: NEO.ink,
  },
  availableText: {
    color: NEO.ink,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  serviceName: {
    fontSize: 17,
    fontWeight: '900',
    color: NEO.ink,
  },
  serviceDescription: {
    fontSize: 12,
    fontWeight: '600',
    color: NEO.muted,
    lineHeight: 18,
    marginTop: 6,
  },
  cardDivider: {
    height: 2,
    backgroundColor: NEO.ink,
    marginTop: 14,
    marginBottom: 14,
  },
  serviceInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 16,
  },
  infoItem: {
    flex: 1,
    backgroundColor: NEO.canvas,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    padding: 10,
  },
  infoLabel: {
    fontSize: 9,
    color: NEO.ink,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  servicePrice: {
    fontSize: 16,
    fontWeight: '900',
    color: NEO.ink,
  },
  serviceDuration: {
    fontSize: 14,
    fontWeight: '900',
    color: NEO.ink,
  },

  // ================= TOMBOL PESAN =================
  orderButton: {
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 4,
    ...NEO.cardShadow,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderButtonText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  orderButtonArrow: {
    color: NEO.ink,
    fontSize: 16,
    fontWeight: '900',
    marginLeft: 8,
  },

  // ================= PESAN STATUS (LOADING/ERROR/KOSONG) =================
  messageCard: {
    backgroundColor: NEO.surface,
    padding: 25,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  messageIcon: {
    fontSize: 32,
    fontWeight: '900',
    color: NEO.ink,
    marginBottom: 12,
  },
  loadingText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 12,
  },
  messageTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
  messageDescription: {
    fontSize: 12,
    fontWeight: '600',
    color: NEO.muted,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 6,
  },
  retryButton: {
    backgroundColor: NEO.coral,
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 4,
    marginTop: 18,
    ...NEO.cardShadow,
  },
  retryButtonText: {
    color: NEO.ink,
    fontWeight: '900',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});
