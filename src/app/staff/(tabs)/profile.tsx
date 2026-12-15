import { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Image } from 'expo-image';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import API_URL, { ApiError, apiRequest, getProfileImageUrl } from '../../../services/api';
import NEO from '../../../components/neo-theme';
import PageHeader from '../../../components/page-header';
import { unregisterPushToken } from '../../../services/notifications';

type UserProfile = {
  id: number;
  name: string;
  email: string;
  phone_number: string | null;
  role: 'customer' | 'staff';
  created_at: string | null;
  profile_image: string | null;
};

type ProfileResponse = {
  status: string;
  message: string;
  data: UserProfile;
};

export default function StaffProfileScreen() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const loadProfile = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMessage('');

      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        router.replace('/');
        return;
      }

      const result = await apiRequest<ProfileResponse>('/api/auth/me', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (result.status !== 'success') {
        throw new Error(
          result.message || 'Gagal mengambil informasi profil.',
        );
      }

      if (!result.data || result.data.role !== 'staff') {
        Alert.alert(
          'Akses ditolak',
          'Halaman ini hanya dapat diakses oleh Staff.',
        );
        router.replace('/');
        return;
      }

      setProfile(result.data);
      setNameInput(result.data.name);
      setEmailInput(result.data.email);
      setPhoneInput(result.data.phone_number || '');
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
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadProfile();
    }, [loadProfile]),
  );

  const handleSaveProfile = async () => {
    const name = nameInput.trim();
    const email = emailInput.trim().toLowerCase();
    const phone = phoneInput.trim();

    const wantsPasswordChange =
      currentPassword.length > 0 ||
      newPassword.length > 0 ||
      confirmNewPassword.length > 0;

    if (!name || name.length > 100) {
      Alert.alert('Nama tidak valid', 'Nama wajib diisi dan maksimal 100 karakter.');
      return;
    }

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      Alert.alert('Email tidak valid', 'Masukkan alamat email yang benar.');
      return;
    }

    if (phone && !/^08\d{8,11}$/.test(phone)) {
      Alert.alert(
        'Nomor telepon tidak valid',
        'Gunakan format nomor Indonesia, misalnya 081234567890.',
      );
      return;
    }

    if (wantsPasswordChange) {
      if (!currentPassword || !newPassword || !confirmNewPassword) {
        Alert.alert('Password belum lengkap', 'Isi password lama, password baru, dan konfirmasi password.');
        return;
      }

      if (newPassword.length < 8) {
        Alert.alert('Password tidak valid', 'Password baru minimal 8 karakter.');
        return;
      }

      if (newPassword !== confirmNewPassword) {
        Alert.alert('Konfirmasi tidak cocok', 'Konfirmasi password baru tidak cocok.');
        return;
      }

      if (currentPassword === newPassword) {
        Alert.alert('Password tidak valid', 'Password baru harus berbeda dari password lama.');
        return;
      }
    }

    try {
      setIsSaving(true);
      setIsChangingPassword(wantsPasswordChange);
      setErrorMessage('');
      setSuccessMessage('');

      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        router.replace('/');
        return;
      }

      const profileResult = await apiRequest<ProfileResponse>('/api/auth/me', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name,
          email,
          ...(phone ? { phone_number: phone } : {}),
        }),
      });

      if (profileResult.status !== 'success') {
        throw new Error(
          profileResult.message || 'Gagal menyimpan perubahan profil.',
        );
      }

      setProfile(profileResult.data);
      setNameInput(profileResult.data.name);
      setEmailInput(profileResult.data.email);
      setPhoneInput(profileResult.data.phone_number || '');

      if (wantsPasswordChange) {
        const passwordResult = await apiRequest<{
          status?: string;
          message?: string;
        }>('/api/auth/me/password', {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            currentPassword,
            newPassword,
            confirmPassword: confirmNewPassword,
          }),
        });

        if (passwordResult.status !== 'success') {
          throw new Error(
            passwordResult.message || 'Profil tersimpan, tetapi password gagal diubah.',
          );
        }

        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setShowCurrentPassword(false);
        setShowNewPassword(false);
        setShowConfirmPassword(false);
      }

      setIsEditing(false);
      setSuccessMessage(
        wantsPasswordChange
          ? 'Profil dan password berhasil diperbarui.'
          : 'Informasi profil berhasil diperbarui.',
      );

      Alert.alert(
        'Berhasil',
        wantsPasswordChange
          ? 'Profil dan password berhasil diperbarui.'
          : 'Informasi profil berhasil diperbarui.',
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await SecureStore.deleteItemAsync('authToken');
        await SecureStore.deleteItemAsync('userData');
        router.replace('/');
        return;
      }

      Alert.alert(
        'Gagal menyimpan perubahan',
        error instanceof Error
          ? error.message
          : 'Tidak dapat terhubung ke server.',
      );
    } finally {
      setIsSaving(false);
      setIsChangingPassword(false);
    }
  };  const handleChangePhoto = async () => {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          'Izin galeri diperlukan',
          'Izinkan CleanService mengakses galeri untuk mengganti foto profil.',
        );
        return;
      }

      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
      });

      if (selection.canceled || !selection.assets[0]) {
        return;
      }

      setIsUploading(true);
      setErrorMessage('');
      setSuccessMessage('');

      const optimizedImage = await ImageManipulator.manipulateAsync(
        selection.assets[0].uri,
        [{ resize: { width: 512, height: 512 } }],
        {
          compress: 0.82,
          format: ImageManipulator.SaveFormat.JPEG,
        },
      );

      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        router.replace('/');
        return;
      }

      const formData = new FormData();
      formData.append('photo', {
        uri: optimizedImage.uri,
        name: 'profile.jpg',
        type: 'image/jpeg',
      } as unknown as Blob);

      const result = await apiRequest<ProfileResponse>('/api/auth/me/photo', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      if (result.status !== 'success') {
        throw new Error(result.message || 'Gagal mengganti foto profil.');
      }

      setProfile(result.data);
      setSuccessMessage('Foto profil berhasil diperbarui.');
      Alert.alert('Berhasil', 'Foto profil Staff berhasil diperbarui.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await SecureStore.deleteItemAsync('authToken');
        await SecureStore.deleteItemAsync('userData');
        router.replace('/');
        return;
      }

      Alert.alert(
        'Gagal mengganti foto',
        error instanceof Error
          ? error.message
          : 'Tidak dapat terhubung ke server.',
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleResetPhoto = () => {
    Alert.alert(
      'Reset foto profil?',
      'Foto profil akan dihapus dan avatar default akan ditampilkan.',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setIsUploading(true);
              setErrorMessage('');
              setSuccessMessage('');

              try {
                const token = await SecureStore.getItemAsync('authToken');

                if (!token) {
                  router.replace('/');
                  return;
                }

                const result = await apiRequest<ProfileResponse>(
                  '/api/auth/me/photo',
                  {
                    method: 'DELETE',
                    headers: { Authorization: `Bearer ${token}` },
                  },
                );

                if (result.status !== 'success') {
                  throw new Error(result.message || 'Gagal mereset foto profil.');
                }

                setProfile(result.data);
                setSuccessMessage('Foto profil berhasil direset.');
                Alert.alert('Berhasil', 'Foto profil berhasil direset.');
              } catch (error) {
                if (error instanceof ApiError && error.status === 401) {
                  await SecureStore.deleteItemAsync('authToken');
                  await SecureStore.deleteItemAsync('userData');
                  router.replace('/');
                  return;
                }

                Alert.alert(
                  'Gagal mereset foto',
                  error instanceof Error
                    ? error.message
                    : 'Tidak dapat terhubung ke server.',
                );
              } finally {
                setIsUploading(false);
              }
            })();
          },
        },
      ],
    );
  };
  const getInitials = (name: string) => {
    return name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join('')
      .toUpperCase();
  };

  const formatDate = (date: string | null) => {
    if (!date) {
      return 'Tidak tersedia';
    }

    const parsed = new Date(date);

    if (Number.isNaN(parsed.getTime())) {
      return 'Tidak tersedia';
    }

    return parsed.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const getPhotoUrl = () => getProfileImageUrl(profile?.profile_image);

  const handleLogout = () => {
    Alert.alert(
      'Keluar dari akun?',
      'Apakah Anda yakin ingin keluar dari CleanService?',
      [
        {
          text: 'Batal',
          style: 'cancel',
        },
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

                  await apiRequest('/api/auth/logout', {
                    method: 'POST',
                    headers: {
                      Authorization: `Bearer ${token}`,
                    },
                    timeoutMs: 5000,
                  });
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

  const photoUrl = getPhotoUrl();

  return (
    <View style={styles.container}>
      {isLoading || (!!errorMessage && !profile) ? (
        <PageHeader
          title="Profil Staff"
          description="Kelola informasi dan preferensi akun petugas."
        />
      ) : null}

      {isLoading ? (
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color="#16865C" />
          <Text style={styles.loadingText}>
            Memuat informasi profil...
          </Text>
        </View>
      ) : errorMessage && !profile ? (
        <View style={styles.centerContent}>
          <Ionicons
            name="alert-circle-outline"
            size={48}
            color="#D04444"
          />
          <Text style={styles.errorTitle}>
            Profil Tidak Dapat Dimuat
          </Text>
          <Text style={styles.errorText}>{errorMessage}</Text>

          <TouchableOpacity
            style={styles.primaryButton}
            activeOpacity={0.7}
            onPress={() => {
              void loadProfile();
            }}
          >
            <Text style={styles.primaryButtonText}>Coba Lagi</Text>
          </TouchableOpacity>
        </View>
      ) : profile ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <PageHeader
            title="Profil Staff"
            description="Kelola informasi dan preferensi akun petugas."
          />
          <View style={styles.profileCard}>
            <View style={styles.avatar}>
              {photoUrl ? (
                <Image
                  source={{ uri: photoUrl }}
                  style={styles.avatarImage}
                  contentFit="cover"
                  cachePolicy="none"
                  accessibilityLabel="Foto profil Staff"
                />
              ) : (
                <Text style={styles.avatarText}>
                  {getInitials(profile.name)}
                </Text>
              )}
            </View>

            <TouchableOpacity
              style={[styles.changePhotoButton, isUploading && styles.disabledButton]}
              activeOpacity={0.7}
              disabled={isUploading}
              onPress={() => {
                void handleChangePhoto();
              }}
            >
              {isUploading ? (
                <ActivityIndicator size="small" color={NEO.ink} />
              ) : (
                <Ionicons name="camera-outline" size={17} color={NEO.ink} />
              )}
              <Text style={styles.changePhotoButtonText}>
                {isUploading ? 'Mengunggah foto...' : 'Ubah Foto Profil'}
              </Text>
            </TouchableOpacity>
            {profile.profile_image ? (
              <TouchableOpacity
                style={[styles.changePhotoButton, isUploading && styles.disabledButton]}
                activeOpacity={0.7}
                disabled={isUploading}
                onPress={handleResetPhoto}
              >
                {isUploading ? (
                  <ActivityIndicator size="small" color={NEO.ink} />
                ) : null}
                <Text style={styles.changePhotoButtonText}>
                  {isUploading ? 'Mereset foto...' : 'Reset Foto Profil'}
                </Text>
              </TouchableOpacity>
            ) : null}
            <Text style={styles.profileName}>{profile.name}</Text>
            <Text style={styles.profileEmail}>{profile.email}</Text>

            <View style={styles.roleBadge}>
              <Ionicons
                name="shield-checkmark"
                size={15}
                color={NEO.ink}
              />
              <Text style={styles.roleText}>Staff CleanService</Text>
            </View>
          </View>

          <View style={styles.infoCard}>
            <View style={styles.sectionHeader}>
              <Ionicons
                name="person-circle-outline"
                size={22}
                color="#16865C"
              />
              <Text style={styles.sectionTitle}>Informasi Akun</Text>

              {!isEditing ? (
                <TouchableOpacity
                  style={{ marginLeft: 'auto' }}
                  activeOpacity={0.7}
                  onPress={() => {
                    setNameInput(profile.name);
                    setEmailInput(profile.email);
                    setPhoneInput(profile.phone_number || '');
                    setIsEditing(true);
                    setErrorMessage('');
                    setSuccessMessage('');
                  }}
                >
                  <Text style={styles.editProfileButtonText}>Edit Profil</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {isEditing ? (
              <>
                <Text style={styles.inputLabel}>Nama Lengkap</Text>
                <TextInput
                  style={styles.editTextInput}
                  value={nameInput}
                  onChangeText={setNameInput}
                  placeholder="Masukkan nama lengkap"
                  maxLength={100}
                  autoCapitalize="words"
                />

                <Text style={styles.inputLabel}>Alamat Email</Text>
                <TextInput
                  style={styles.editTextInput}
                  value={emailInput}
                  onChangeText={setEmailInput}
                  placeholder="Masukkan alamat email"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={254}
                />

                <Text style={styles.inputLabel}>Nomor Telepon</Text>
                <TextInput
                  style={[styles.editTextInput, styles.phoneInputSpacing]}
                  value={phoneInput}
                  onChangeText={setPhoneInput}
                  placeholder="Contoh: 081234567890"
                  keyboardType="phone-pad"
                  maxLength={13}
                />

                <View style={styles.sectionHeader}>
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={22}
                    color="#16865C"
                  />
                  <Text style={styles.sectionTitle}>Keamanan Akun</Text>
                </View>

                <Text style={styles.infoLabel}>
                  Masukkan password lama untuk mengatur password baru.
                </Text>

                <Text style={styles.inputLabel}>Password Lama</Text>
                <View style={styles.passwordFieldContainer}>
                  <TextInput
                    style={styles.passwordFieldInput}
                    value={currentPassword}
                    onChangeText={setCurrentPassword}
                    placeholder="Masukkan password lama"
                    secureTextEntry={!showCurrentPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isChangingPassword}
                  />
                  <TouchableOpacity
                    onPress={() => setShowCurrentPassword(!showCurrentPassword)}
                    disabled={isChangingPassword}
                    hitSlop={10}
                  >
                    <Ionicons
                      name={showCurrentPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={22}
                      color="#777777"
                    />
                  </TouchableOpacity>
                </View>

                <Text style={styles.inputLabel}>Password Baru</Text>
                <View style={styles.passwordFieldContainer}>
                  <TextInput
                    style={styles.passwordFieldInput}
                    value={newPassword}
                    onChangeText={setNewPassword}
                    placeholder="Minimal 8 karakter"
                    secureTextEntry={!showNewPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isChangingPassword}
                  />
                  <TouchableOpacity
                    onPress={() => setShowNewPassword(!showNewPassword)}
                    disabled={isChangingPassword}
                    hitSlop={10}
                  >
                    <Ionicons
                      name={showNewPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={22}
                      color="#777777"
                    />
                  </TouchableOpacity>
                </View>

                <Text style={styles.inputLabel}>Konfirmasi Password Baru</Text>
                <View style={styles.passwordFieldContainer}>
                  <TextInput
                    style={styles.passwordFieldInput}
                    value={confirmNewPassword}
                    onChangeText={setConfirmNewPassword}
                    placeholder="Ulangi password baru"
                    secureTextEntry={!showConfirmPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isChangingPassword}
                  />
                  <TouchableOpacity
                    onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                    disabled={isChangingPassword}
                    hitSlop={10}
                  >
                    <Ionicons
                      name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={22}
                      color="#777777"
                    />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={[
                    styles.editSaveButton,
                    isSaving && styles.disabledButton,
                  ]}
                  activeOpacity={0.7}
                  disabled={isSaving}
                  onPress={() => {
                    void handleSaveProfile();
                  }}
                >
                  {isSaving ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Ionicons name="save-outline" size={19} color="#FFFFFF" />
                  )}
                  <Text style={styles.editSaveButtonText}>
                    {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.editCancelButton}
                  activeOpacity={0.7}
                  disabled={isSaving}
                  onPress={() => {
                    setNameInput(profile.name);
                    setEmailInput(profile.email);
                    setPhoneInput(profile.phone_number || '');
                    setCurrentPassword('');
                    setNewPassword('');
                    setConfirmNewPassword('');
                    setShowCurrentPassword(false);
                    setShowNewPassword(false);
                    setShowConfirmPassword(false);
                    setIsEditing(false);
                    setErrorMessage('');
                    setSuccessMessage('');
                  }}
                >
                  <Text style={styles.editCancelButtonText}>Batal</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Nama Lengkap</Text>
                  <Text style={styles.infoValue}>{profile.name}</Text>
                </View>

                <View style={styles.divider} />

                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Alamat Email</Text>
                  <Text style={styles.infoValue}>{profile.email}</Text>
                </View>

                <View style={styles.divider} />

                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Nomor Telepon</Text>
                  <Text style={styles.infoValue}>
                    {profile.phone_number?.trim() || 'Belum tersedia'}
                  </Text>
                </View>

                <View style={styles.divider} />

                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Jenis Akun</Text>
                  <Text style={styles.infoValue}>Staff</Text>
                </View>

                <View style={styles.divider} />

                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Tanggal Bergabung</Text>
                  <Text style={styles.infoValue}>
                    {formatDate(profile.created_at)}
                  </Text>
                </View>
              </>
            )}
          </View>

          {successMessage ? (
            <Text style={styles.successMessage}>{successMessage}</Text>
          ) : null}

          {errorMessage ? (
            <Text style={styles.errorMessage}>{errorMessage}</Text>
          ) : null}

          <TouchableOpacity
            style={styles.logoutButton}
            activeOpacity={0.7}
            onPress={handleLogout}
            accessibilityRole="button"
            accessibilityLabel="Keluar dari akun"
          >
            <Ionicons name="log-out-outline" size={21} color="#D04444" />
            <Text style={styles.logoutText}>Keluar dari Akun</Text>
          </TouchableOpacity>

          <Text style={styles.footerText}>
            CleanService - Layanan Kebersihan
          </Text>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: NEO.canvas,
    paddingTop: 55,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 18,
    backgroundColor: NEO.canvas,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 82,
    backgroundColor: NEO.surface,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  backButtonText: {
    fontSize: 12,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
  },
  headerTitle: {
    fontSize: 21,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
  },
  headerSpacer: {
    width: 82,
  },
  centerContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  loadingText: {
    marginTop: 12,
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  errorTitle: {
    marginTop: 12,
    fontSize: 16,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
  },
  errorText: {
    marginTop: 10,
    fontSize: 12,
    fontWeight: '800',
    color: NEO.ink,
    backgroundColor: '#FB7185',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    textAlign: 'center',
    lineHeight: 18,
    ...NEO.cardShadow,
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 38,
  },

  // ================= KARTU PROFIL =================
  profileCard: {
    backgroundColor: '#69b0d6',
    borderRadius: 4,
    padding: 20,
    alignItems: 'center',
    marginBottom: 18,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  avatar: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: NEO.surface,
    borderWidth: 1,
    borderColor: NEO.ink,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 12,
    ...NEO.cardShadow,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    fontSize: 28,
    fontWeight: '900',
    color: NEO.ink,
  },
  changePhotoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: NEO.surface,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 9,
    marginTop: 4,
    marginBottom: 14,
    ...NEO.cardShadow,
  },
  changePhotoButtonText: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  profileName: {
    fontSize: 20,
    fontWeight: '900',
    color: NEO.ink,
    textAlign: 'center',
  },
  profileEmail: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '700',
    color: NEO.ink,
    textAlign: 'center',
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 3,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginTop: 14,
  },
  roleText: {
    fontSize: 10,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },

  // ================= KARTU ID & INFO =================
  idCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: NEO.surface,
    borderRadius: 4,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  idIcon: {
    width: 46,
    height: 46,
    borderRadius: 4,
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  idTextContainer: {
    flex: 1,
  },
  idLabel: {
    fontSize: 10,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  idValue: {
    marginTop: 4,
    fontSize: 17,
    fontWeight: '900',
    color: NEO.ink,
  },
  infoCard: {
    backgroundColor: NEO.surface,
    borderRadius: 4,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 2,
    borderBottomColor: NEO.ink,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  infoItem: {
    paddingVertical: 10,
  },
  infoLabel: {
    fontSize: 10,
    fontWeight: '900',
    color: NEO.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 5,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '800',
    color: NEO.ink,
    lineHeight: 20,
  },
  divider: {
    height: 1,
    backgroundColor: NEO.ink,
  },

  // ================= FORM EDIT =================
  inputLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 7,
    marginTop: 12,
  },
  editTextInput: {
    backgroundColor: NEO.canvas,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '700',
    color: NEO.ink,
  },
  phoneInputSpacing: {
    marginBottom: 20,
  },
  editSaveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#16865C',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingVertical: 12,
    marginTop: 22,
    minHeight: 46,
    ...NEO.cardShadow,
  },
  editSaveButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  editCancelButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: NEO.surface,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingVertical: 12,
    marginTop: 10,
    minHeight: 44,
    ...NEO.cardShadow,
  },
  editCancelButtonText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  editProfileButtonText: {
    color: NEO.ink,
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    overflow: 'hidden',
  },
  disabledButton: {
    opacity: 0.5,
  },
  successMessage: {
    color: NEO.ink,
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 14,
    ...NEO.cardShadow,
  },
  passwordFieldContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 12,
    backgroundColor: NEO.canvas,
    marginBottom: 10,
  },
  passwordFieldInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '700',
    color: NEO.ink,
  },

  // ================= NOTICE & LOGOUT =================
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    padding: 12,
    marginBottom: 20,
    ...NEO.cardShadow,
  },
  noticeText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '800',
    color: NEO.ink,
    lineHeight: 17,
  },
  primaryButton: {
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 18,
    ...NEO.cardShadow,
  },
  primaryButtonText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  errorMessage: {
    color: NEO.ink,
    backgroundColor: '#FB7185',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 14,
    ...NEO.cardShadow,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFE4E6',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingVertical: 13,
    minHeight: 46,
    ...NEO.cardShadow,
  },
  logoutText: {
    color: '#B91C1C',
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  footerText: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: NEO.muted,
    textAlign: 'center',
    marginTop: 26,
  },
});