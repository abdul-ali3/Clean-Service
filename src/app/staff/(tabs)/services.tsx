import { useCallback, useState } from 'react';
import { useFocusEffect, router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
import { ApiError, apiRequest } from '../../../services/api';
import NEO from '../../../components/neo-theme';
import PageHeader from '../../../components/page-header';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type ServiceItem = {
  id: number;
  name: string;
  description: string | null;
  price: number | string;
  duration_minutes: number;
  is_active: boolean;
  uses_unit_count?: boolean;
  unit_label?: string | null;
};

type ServicesResponse = {
  status: string;
  message: string;
  data: ServiceItem[];
};

type ServiceForm = {
  name: string;
  description: string;
  price: string;
  duration: string;
  usesUnitCount: boolean;
  unitLabel: string;
};

const EMPTY_FORM: ServiceForm = {
  name: '',
  description: '',
  price: '',
  duration: '',
  usesUnitCount: false,
  unitLabel: '',
};
const FILTERS = [
  { label: 'Semua', value: 'all' },
  { label: 'Aktif', value: 'active' },
  { label: 'Nonaktif', value: 'inactive' },
] as const;

function formatRupiah(value: string | number) {
  const amount = Number(value);
  return `Rp${(Number.isFinite(amount) ? amount : 0).toLocaleString('id-ID')}`;
}

export default function StaffServicesScreen() {
  const insets = useSafeAreaInsets();
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [formVisible, setFormVisible] = useState(false);
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [form, setForm] = useState<ServiceForm>(EMPTY_FORM);

  const loadServices = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setErrorMessage('');

    try {
      const token = await SecureStore.getItemAsync('authToken');
      const userData = await SecureStore.getItemAsync('userData');
      if (!token || !userData) {
        router.replace('/');
        return;
      }
      const user = JSON.parse(userData) as { role?: string };
      if (user.role !== 'staff') {
        Alert.alert('Akses ditolak', 'Menu ini hanya tersedia untuk Staff.');
        router.replace('/');
        return;
      }

      const result = await apiRequest<ServicesResponse>(
        `/api/services/staff/list?status=${filter}`,
        { method: 'GET', headers: { Authorization: `Bearer ${token}` } },
      );
      if (result.status !== 'success' || !Array.isArray(result.data)) {
        throw new Error(result.message || 'Data layanan dari server tidak valid.');
      }
      setServices(result.data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await SecureStore.deleteItemAsync('authToken');
        await SecureStore.deleteItemAsync('userData');
        router.replace('/');
        return;
      }
      setErrorMessage(error instanceof Error ? error.message : 'Gagal memuat daftar paket.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [filter]);

  useFocusEffect(useCallback(() => {
    void loadServices();
  }, [loadServices]));

  const openAddForm = () => {
    setEditingService(null);
    setForm(EMPTY_FORM);
    setFormVisible(true);
  };

  const openEditForm = (service: ServiceItem) => {
    setEditingService(service);
    setForm({
      name: service.name,
      description: service.description ?? '',
      price: String(service.price),
      duration: String(service.duration_minutes),
      usesUnitCount: service.uses_unit_count === true,
      unitLabel: service.unit_label ?? '',
    });
    setFormVisible(true);
  };

  const saveService = async () => {
    const price = Number(form.price);
    const duration = Number(form.duration);
    if (!form.name.trim()) {
      Alert.alert('Nama paket wajib diisi', 'Masukkan nama layanan.');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      Alert.alert('Harga tidak valid', 'Masukkan harga nol atau lebih.');
      return;
    }
    if (!Number.isSafeInteger(duration) || duration <= 0) {
      Alert.alert('Durasi tidak valid', 'Masukkan durasi dalam menit, berupa bilangan bulat lebih dari nol.');
      return;
    }
    const unitLabel = form.unitLabel.trim();
    if (form.usesUnitCount && !unitLabel) {
      Alert.alert('Label unit wajib diisi', 'Masukkan label seperti ruangan, kursi, atau area.');
      return;
    }
    if (form.usesUnitCount && unitLabel.length > 50) {
      Alert.alert('Label unit terlalu panjang', 'Label unit maksimal 50 karakter.');
      return;
    }

    setIsSaving(true);
    try {
      const token = await SecureStore.getItemAsync('authToken');
      if (!token) {
        router.replace('/');
        return;
      }
      const result = await apiRequest<{ status: string; message?: string }>(
        editingService ? `/api/services/${editingService.id}` : '/api/services',
        {
          method: editingService ? 'PUT' : 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: form.name.trim(),
            description: form.description.trim() || null,
            price,
            duration_minutes: duration,
            uses_unit_count: form.usesUnitCount,
            unit_label: form.usesUnitCount ? unitLabel : null,
          }),
        },
      );
      if (result.status !== 'success') throw new Error(result.message || 'Paket gagal disimpan.');
      setFormVisible(false);
      await loadServices(true);
      Alert.alert('Berhasil', result.message || 'Paket berhasil disimpan.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await SecureStore.deleteItemAsync('authToken');
        await SecureStore.deleteItemAsync('userData');
        router.replace('/');
        return;
      }
      Alert.alert('Gagal menyimpan paket', error instanceof Error ? error.message : 'Terjadi kesalahan.');
    } finally {
      setIsSaving(false);
    }
  };

  const runServiceAction = async (service: ServiceItem, action: 'activate' | 'deactivate' | 'delete') => {
    setBusyId(service.id);
    try {
      const token = await SecureStore.getItemAsync('authToken');
      if (!token) {
        router.replace('/');
        return;
      }
      const result = await apiRequest<{
        status: string;
        message?: string;
        data?: { deleted?: boolean };
      }>(`/api/services/${service.id}${action === 'delete' ? '' : `/${action}`}`, {
        method: action === 'delete' ? 'DELETE' : 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (result.status !== 'success') throw new Error(result.message || 'Tindakan gagal diproses.');
      await loadServices(true);
      Alert.alert('Berhasil', result.message || 'Status paket diperbarui.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await SecureStore.deleteItemAsync('authToken');
        await SecureStore.deleteItemAsync('userData');
        router.replace('/');
        return;
      }
      Alert.alert('Tindakan gagal', error instanceof Error ? error.message : 'Terjadi kesalahan.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmAction = (service: ServiceItem, action: 'activate' | 'deactivate' | 'delete') => {
    const title = action === 'delete'
      ? 'Hapus paket?'
      : action === 'deactivate' ? 'Nonaktifkan paket?' : 'Aktifkan paket?';
    const message = action === 'delete'
      ? 'Jika layanan pernah dipakai dalam booking, sistem hanya menonaktifkannya agar riwayat tetap utuh.'
      : action === 'deactivate'
        ? 'Paket tidak akan tampil dan tidak dapat dipilih Customer untuk booking baru.'
        : 'Paket akan tampil kembali untuk Customer.';
    Alert.alert(title, message, [
      { text: 'Batal', style: 'cancel' },
      {
        text: action === 'delete' ? 'Hapus' : action === 'deactivate' ? 'Nonaktifkan' : 'Aktifkan',
        style: action === 'delete' || action === 'deactivate' ? 'destructive' : 'default',
        onPress: () => { void runServiceAction(service, action); },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28 }]}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void loadServices(true)} tintColor="#16865C" />}
        keyboardShouldPersistTaps="handled"
      >
        <PageHeader
          title="Daftar Paket"
          description="Kelola layanan yang ditampilkan kepada Customer."
          accessory={
            <TouchableOpacity
              style={styles.addButton}
              onPress={openAddForm}
              activeOpacity={0.7}
            >
              <Ionicons name="add" size={19} color={NEO.ink} />
              <Text style={styles.addButtonText}>Tambah</Text>
            </TouchableOpacity>
          }
        />

        <View style={styles.filterRow}>
          {FILTERS.map((item) => (
            <TouchableOpacity
              key={item.value}
              style={[styles.filterButton, filter === item.value && styles.filterButtonActive]}
              onPress={() => setFilter(item.value)}
            >
              <Text style={[styles.filterText, filter === item.value && styles.filterTextActive]}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {errorMessage ? (
          <View style={styles.noticeCard}>
            <Text style={styles.errorText}>{errorMessage}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => void loadServices()}>
              <Text style={styles.retryText}>Coba lagi</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color="#16865C" />
            <Text style={styles.subtitle}>Memuat daftar paket...</Text>
          </View>
        ) : services.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="albums-outline" size={34} color="#16865C" />
            <Text style={styles.emptyTitle}>Belum ada paket</Text>
            <Text style={styles.subtitle}>Paket akan tampil di sini setelah ditambahkan.</Text>
          </View>
        ) : services.map((service) => (
          <View key={service.id} style={styles.serviceCard}>
            <View style={styles.cardHeading}>
              <View style={styles.cardTitleGroup}>
                <Text style={styles.serviceName}>{service.name}</Text>
                <View style={[styles.statusBadge, service.is_active ? styles.activeBadge : styles.inactiveBadge]}>
                  <Text style={[styles.statusText, service.is_active ? styles.activeText : styles.inactiveText]}>
                    {service.is_active ? 'Aktif' : 'Nonaktif'}
                  </Text>
                </View>
              </View>
              <Text style={styles.servicePrice}>{formatRupiah(service.price)}</Text>
            </View>
            <Text style={styles.description}>{service.description || 'Tidak ada deskripsi.'}</Text>
            <Text style={styles.duration}>Durasi: {service.duration_minutes} menit</Text>
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.editButton} onPress={() => openEditForm(service)}>
                <Ionicons name="create-outline" size={17} color="#17231D" />
                <Text style={styles.editButtonText}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={service.is_active ? styles.deactivateButton : styles.activateButton}
                disabled={busyId === service.id}
                onPress={() => confirmAction(service, service.is_active ? 'deactivate' : 'activate')}
              >
                {busyId === service.id ? <ActivityIndicator size="small" color="#17231D" /> : (
                  <>
                    <Ionicons name={service.is_active ? 'eye-off-outline' : 'eye-outline'} size={17} color="#17231D" />
                    <Text style={styles.editButtonText}>{service.is_active ? 'Nonaktifkan' : 'Aktifkan'}</Text>
                  </>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.deleteButton}
                disabled={busyId === service.id}
                onPress={() => confirmAction(service, 'delete')}
              >
                <Ionicons name="trash-outline" size={17} color="#A12D2D" />
                <Text style={styles.deleteButtonText}>Hapus</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </ScrollView>

      <Modal visible={formVisible} animationType="slide" transparent onRequestClose={() => setFormVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { paddingBottom: insets.bottom + 20 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingService ? 'Edit Paket' : 'Tambah Paket'}</Text>
              <TouchableOpacity onPress={() => setFormVisible(false)} disabled={isSaving}>
                <Ionicons name="close" size={24} color="#17231D" />
              </TouchableOpacity>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Nama layanan *</Text>
              <TextInput style={styles.input} value={form.name} onChangeText={(name) => setForm((current) => ({ ...current, name }))} maxLength={100} placeholder="Contoh: Pembersihan Kamar" />
              <Text style={styles.inputLabel}>Deskripsi</Text>
              <TextInput style={[styles.input, styles.multilineInput]} value={form.description} onChangeText={(description) => setForm((current) => ({ ...current, description }))} maxLength={2000} multiline placeholder="Jelaskan layanan" />
              <Text style={styles.inputLabel}>Harga (Rupiah) *</Text>
              <TextInput style={styles.input} value={form.price} onChangeText={(price) => setForm((current) => ({ ...current, price: price.replace(/[^0-9.]/g, '') }))} keyboardType="decimal-pad" placeholder="Contoh: 150000" />
              <Text style={styles.inputLabel}>Durasi (menit) *</Text>
              <TextInput style={styles.input} value={form.duration} onChangeText={(duration) => setForm((current) => ({ ...current, duration: duration.replace(/[^0-9]/g, '') }))} keyboardType="number-pad" placeholder="Contoh: 120" />
              <View style={styles.unitConfigRow}>
                <View style={styles.unitConfigCopy}>
                  <Text style={styles.unitConfigTitle}>Gunakan jumlah unit</Text>
                  <Text style={styles.unitConfigDescription}>
                    Harga dan durasi dasar akan dikalikan dengan jumlah unit Customer.
                  </Text>
                </View>
                <Switch
                  value={form.usesUnitCount}
                  onValueChange={(usesUnitCount) => setForm((current) => ({ ...current, usesUnitCount }))}
                  trackColor={{ false: '#9AA39D', true: '#16865C' }}
                  thumbColor="#FFFFFF"
                  accessibilityLabel="Gunakan jumlah unit"
                  accessibilityState={{ checked: form.usesUnitCount }}
                />
              </View>
              {form.usesUnitCount ? (
                <>
                  <Text style={styles.inputLabel}>Label unit *</Text>
                  <TextInput
                    style={styles.input}
                    value={form.unitLabel}
                    onChangeText={(unitLabel) => setForm((current) => ({ ...current, unitLabel }))}
                    maxLength={50}
                    placeholder="Contoh: ruangan, kursi, area"
                    accessibilityLabel="Label unit"
                  />
                  <Text style={styles.unitConfigDescription}>Maksimal 50 karakter.</Text>
                </>
              ) : null}
              <TouchableOpacity style={[styles.saveButton, isSaving && styles.disabledButton]} onPress={() => void saveService()} disabled={isSaving}>
                {isSaving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveButtonText}>{editingService ? 'Simpan Perubahan' : 'Tambah Paket'}</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: NEO.canvas },
  content: { paddingHorizontal: 18, gap: 14 },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 5, alignSelf: 'flex-start' },
  backText: { color: '#17231D', fontWeight: '700' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  title: { color: '#17231D', fontSize: 25, fontWeight: '900' },
  subtitle: { color: '#5D6A62', fontSize: 13, marginTop: 4 },
  addButton: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#69b0d6', borderWidth: 1, borderColor: NEO.ink, borderRadius: 6, paddingHorizontal: 11, paddingVertical: 9, ...NEO.cardShadow },
  addButtonText: { color: NEO.ink, fontWeight: '800' },
  filterRow: { flexDirection: 'row', gap: 8 },
  filterButton: { borderWidth: 1, borderColor: NEO.ink, borderRadius: 5, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#FFFFFF' },
  filterButtonActive: { backgroundColor: '#69b0d6' },
  filterText: { color: '#39463E', fontWeight: '700' },
  filterTextActive: { color: '#126B49' },
  serviceCard: { backgroundColor: NEO.surface, borderWidth: 1, borderColor: NEO.ink, borderRadius: 6, padding: 14, gap: 9, ...NEO.cardShadow },
  cardHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  cardTitleGroup: { flex: 1, gap: 6 },
  serviceName: { color: '#17231D', fontSize: 17, fontWeight: '900' },
  servicePrice: { color: '#126B49', fontWeight: '900', fontSize: 16 },
  statusBadge: { borderWidth: 1, borderColor: NEO.ink, borderRadius: 4, paddingVertical: 3, paddingHorizontal: 9, alignSelf: 'flex-start' },
  activeBadge: { backgroundColor: NEO.green },
  inactiveBadge: { backgroundColor: NEO.coral },
  statusText: { fontSize: 11, fontWeight: '800' },
  activeText: { color: '#126B49' },
  inactiveText: { color: '#66716A' },
  description: { color: '#46534B', lineHeight: 20 },
  duration: { color: '#5D6A62', fontSize: 13, fontWeight: '600' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 3 },
  editButton: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: NEO.ink, borderRadius: 5, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: NEO.surface, ...NEO.cardShadow },
  deactivateButton: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: NEO.ink, borderRadius: 5, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: NEO.orange, ...NEO.cardShadow },
  activateButton: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: NEO.ink, borderRadius: 5, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: NEO.green, ...NEO.cardShadow },
  deleteButton: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: NEO.ink, borderRadius: 5, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: NEO.coral, ...NEO.cardShadow },
  editButtonText: { color: '#17231D', fontSize: 12, fontWeight: '800' },
  deleteButtonText: { color: '#A12D2D', fontSize: 12, fontWeight: '800' },
  loading: { alignItems: 'center', gap: 10, paddingVertical: 42 },
  emptyCard: { alignItems: 'center', gap: 7, backgroundColor: NEO.surface, borderWidth: 1, borderColor: NEO.ink, borderRadius: 6, padding: 25, ...NEO.cardShadow },
  emptyTitle: { color: '#17231D', fontSize: 17, fontWeight: '900' },
  noticeCard: { backgroundColor: '#FFF5F5', borderWidth: 1, borderColor: '#A12D2D', borderRadius: 6, padding: 12, gap: 8 },
  errorText: { color: '#A12D2D' },
  retryButton: { alignSelf: 'flex-start', padding: 5 },
  retryText: { color: '#126B49', fontWeight: '800' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.42)' },
  modalCard: { maxHeight: '92%', backgroundColor: NEO.canvas, borderTopLeftRadius: 6, borderTopRightRadius: 6, borderTopWidth: 2, borderColor: NEO.ink, paddingHorizontal: 18, paddingTop: 18 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  modalTitle: { color: '#17231D', fontSize: 20, fontWeight: '900' },
  inputLabel: { color: '#26332B', fontWeight: '800', marginTop: 10, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#17231D', borderRadius: 6, backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 10, color: '#17231D' },
  multilineInput: { minHeight: 82, textAlignVertical: 'top' },
  unitConfigRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 16, padding: 12, borderWidth: 1, borderColor: NEO.ink, borderRadius: 6, backgroundColor: '#FFFFFF' },
  unitConfigCopy: { flex: 1, gap: 4 },
  unitConfigTitle: { color: '#17231D', fontWeight: '800' },
  unitConfigDescription: { color: '#5D6A62', fontSize: 12, lineHeight: 17 },
  saveButton: { backgroundColor: '#69b0d6', borderWidth: 1, borderColor: NEO.ink, borderRadius: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, marginTop: 18, ...NEO.cardShadow },
  disabledButton: { opacity: 0.6 },
  saveButtonText: { color: NEO.ink, fontWeight: '900' },
});
