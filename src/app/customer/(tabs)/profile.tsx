import { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Image } from 'expo-image';
import API_URL, { apiRequest, getProfileImageUrl } from '../../../services/api';
import NEO from '../../../components/neo-theme';
import PageHeader from '../../../components/page-header';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

type UserProfile = {
  id: number;
  name: string;
  email: string;
  phone_number: string;
  role: 'customer' | 'staff';
  created_at: string | null;
  profile_image: string | null;
};

type ProfileResponse = {
  status: string;
  message: string;
  data: UserProfile;
};

export default function CustomerProfileScreen() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [imageError, setImageError] = useState(false);

  const applyProfile = (data: UserProfile) => {
    setProfile(data);
    setNameInput(data.name);
    setEmailInput(data.email);
    setPhoneInput(data.phone_number || '');
    setImageError(false);
  };


  const loadProfile = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMessage('');

      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        router.replace('/');
        return;
      }

      const result = await apiRequest<ProfileResponse>(
        '/api/auth/me',
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (result?.status !== 'success') {
        throw new Error(
          result?.message || 'Gagal mengambil informasi profil.',
        );
      }

      if (!result.data || result.data.role !== 'customer') {
        throw new Error('Data akun pelanggan tidak valid.');
      }

      applyProfile(result.data);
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

  useFocusEffect(
    useCallback(() => {
      loadProfile();
    }, [loadProfile]),
  );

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

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return 'Tidak tersedia';
    }

    return parsedDate.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const getPhotoUrl = () => getProfileImageUrl(profile?.profile_image);

  const handleSaveProfile = async () => {
    const cleanName = nameInput.trim();
    const cleanEmail = emailInput.trim().toLowerCase();
    const cleanPhone = phoneInput.trim();

    const wantsPasswordChange = Boolean(
      currentPassword || newPassword || confirmNewPassword,
    );

if (!cleanName || !cleanEmail || !cleanPhone) {
  setErrorMessage('Nama, email, dan nomor telepon wajib diisi.');
  return;
}

if (!/^08\d{8,11}$/.test(cleanPhone)) {
  setErrorMessage(
    'Nomor telepon harus diawali 08 dan terdiri dari 10–13 digit angka.',
  );
  return;
}

    if (cleanName.length > 100) {
      setErrorMessage('Nama maksimal 100 karakter.');
      return;
    }

    if (wantsPasswordChange) {
      if (!currentPassword || !newPassword || !confirmNewPassword) {
        setErrorMessage('Lengkapi semua kolom password untuk menggantinya.');
        return;
      }

      if (newPassword.length < 8) {
        setErrorMessage('Password baru minimal 8 karakter.');
        return;
      }

      if (newPassword !== confirmNewPassword) {
        setErrorMessage('Konfirmasi password baru tidak cocok.');
        return;
      }

      if (currentPassword === newPassword) {
        setErrorMessage('Password baru harus berbeda dari password lama.');
        return;
      }
    }

    let passwordChanged = false;

    try {
      setIsSaving(true);
      setErrorMessage('');
      setSuccessMessage('');

      const token = await SecureStore.getItemAsync('authToken');

      if (!token) {
        router.replace('/');
        return;
      }

      // Ubah password terlebih dahulu jika kolom password diisi.
      if (wantsPasswordChange) {
        const passwordResult = await apiRequest<{
          status: string;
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

        if (passwordResult?.status !== 'success') {
          throw new Error(
            passwordResult?.message || 'Gagal mengubah password.',
          );
        }

        passwordChanged = true;
      }

      // Simpan informasi profil.
      const result = await apiRequest<ProfileResponse>(
        '/api/auth/me',
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: cleanName,
            email: cleanEmail,
            phone_number: cleanPhone,
          }),
        },
      );

      if (result?.status !== 'success') {
        throw new Error(
          result?.message || 'Gagal menyimpan profil.',
        );
      }

      applyProfile(result.data);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setIsEditing(false);

      setSuccessMessage(
        passwordChanged
          ? 'Profil dan password berhasil diperbarui.'
          : 'Profil berhasil diperbarui.',
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Tidak dapat menyimpan perubahan.';

      setErrorMessage(
        passwordChanged
          ? `Password berhasil diubah, tetapi profil gagal disimpan: ${message}`
          : message,
      );
    } finally {
      setIsSaving(false);
    }
  };
  const handleChangePhoto = async () => {
    try {
      setErrorMessage('');
      setSuccessMessage('');

      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        setErrorMessage(
          'Izin galeri diperlukan untuk memilih foto profil.',
        );
        return;
      }

      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
      });

      if (selection.canceled || !selection.assets.length) {
        return;
      }

      setIsUploading(true);

      const selectedPhoto = selection.assets[0];

      const resizedPhoto = await ImageManipulator.manipulateAsync(
        selectedPhoto.uri,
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

      formData.append(
        'photo',
        {
          uri: resizedPhoto.uri,
          name: 'profile.jpg',
          type: 'image/jpeg',
        } as any,
      );

      const result = await apiRequest<ProfileResponse>(
        '/api/auth/me/photo',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        },
      );

      if (result?.status !== 'success') {
        throw new Error(
          result?.message || 'Gagal memperbarui foto profil.',
        );
      }

      applyProfile(result.data);
      setSuccessMessage('Foto profil berhasil diperbarui.');
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Tidak dapat mengunggah foto profil.',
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

                if (result?.status !== 'success') {
                  throw new Error(result?.message || 'Gagal mereset foto profil.');
                }

                applyProfile(result.data);
                setSuccessMessage('Foto profil berhasil direset.');
              } catch (error) {
                setErrorMessage(
                  error instanceof Error
                    ? error.message
                    : 'Tidak dapat mereset foto profil.',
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
  const photoUrl = getPhotoUrl();

  return (
    <View style={styles.container}>
      {isLoading || (!!errorMessage && !profile) ? (
        <PageHeader
          title="Profil Saya"
          description="Kelola informasi dan preferensi akun Anda."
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
          <Text style={styles.errorTitle}>
            Profil Tidak Dapat Dimuat
          </Text>
          <Text style={styles.errorText}>{errorMessage}</Text>

          <TouchableOpacity
            style={styles.primaryButton}
            activeOpacity={0.7}
            onPress={loadProfile}
          >
            <Text style={styles.primaryButtonText}>Coba Lagi</Text>
          </TouchableOpacity>
        </View>
      ) : profile ? (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            <PageHeader
              title="Profil Saya"
              description="Kelola informasi dan preferensi akun Anda."
            />
            <View style={styles.profileCard}>
              <View style={styles.avatar}>
                {photoUrl && !imageError ? (
                  <Image
                    source={{ uri: photoUrl }}
                    style={styles.avatarImage}
                    contentFit="cover"
                    cachePolicy="none"
                    onError={() => setImageError(true)}
                    accessibilityLabel="Foto profil pelanggan"
                  />
                ) : (
                  <Ionicons name="person" size={44} color={NEO.ink} />
                )}
              </View>

              <TouchableOpacity
                style={styles.photoButton}
                activeOpacity={0.7}
                onPress={handleChangePhoto}
                disabled={isUploading}
              >
                {isUploading ? (
                  <ActivityIndicator color={NEO.ink} size="small" />
                ) : (
                  <Text style={styles.photoButtonText}>
                    Ganti Foto Profil
                  </Text>
                )}
              </TouchableOpacity>

              {profile.profile_image ? (
                <TouchableOpacity
                  style={[styles.photoButton, isUploading && styles.disabledButton]}
                  activeOpacity={0.7}
                  onPress={handleResetPhoto}
                  disabled={isUploading}
                >
                  {isUploading ? (
                    <ActivityIndicator color={NEO.ink} size="small" />
                  ) : null}
                  <Text style={styles.photoButtonText}>
                    {isUploading ? 'Mereset foto...' : 'Reset Foto Profil'}
                  </Text>
                </TouchableOpacity>
              ) : null}

              <Text style={styles.profileName}>{profile.name}</Text>
              <Text style={styles.profileEmail}>{profile.email}</Text>

              <View style={styles.roleBadge}>
                <Text style={styles.roleText}>
                  Pelanggan CleanService
                </Text>
              </View>
            </View>

            <View style={styles.infoCard}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>
                  Informasi Akun
                </Text>

                {!isEditing && (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => {
                      setNameInput(profile.name);
                      setEmailInput(profile.email);
                      setPhoneInput(profile.phone_number || '');
                      setErrorMessage('');
                      setSuccessMessage('');
                      setIsEditing(true);
                    }}
                  >
                    <Text style={styles.editText}>Edit Profil</Text>
                  </TouchableOpacity>
                )}
              </View>

              {isEditing ? (
                <>
                  <Text style={styles.inputLabel}>Nama Lengkap</Text>
                  <TextInput
                    style={styles.textInput}
                    value={nameInput}
                    onChangeText={setNameInput}
                    placeholder="Masukkan nama lengkap"
                    maxLength={100}
                    autoCapitalize="words"
                    editable={!isSaving}
                  />

                  <Text style={styles.inputLabel}>Alamat Email</Text>
                  <TextInput
                    style={styles.textInput}
                    value={emailInput}
                    onChangeText={setEmailInput}
                    placeholder="Masukkan alamat email"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={254}
                    editable={!isSaving}
                  />

                  <Text style={styles.inputLabel}>Nomor Telepon</Text>
                  <TextInput
                    style={styles.textInput}
                    value={phoneInput}
                    onChangeText={(value) => setPhoneInput(value.replace(/\D/g, ''))}
                    placeholder="Contoh: 081234567890"
                    keyboardType="phone-pad"
                    maxLength={13}
                    editable={!isSaving}
                  />

                  <View style={{ marginTop: 24 }}>
                    <Text style={styles.sectionTitle}>Ubah Password</Text>
                    <Text style={styles.infoLabel}>
                      Isi bagian ini jika ingin mengganti password akun.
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
                        editable={!isSaving}
                      />
                      <TouchableOpacity
                        onPress={() => setShowCurrentPassword(!showCurrentPassword)}
                        disabled={isSaving}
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
                        editable={!isSaving}
                      />
                      <TouchableOpacity
                        onPress={() => setShowNewPassword(!showNewPassword)}
                        disabled={isSaving}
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
                        editable={!isSaving}
                      />
                      <TouchableOpacity
                        onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                        disabled={isSaving}
                        hitSlop={10}
                      >
                        <Ionicons
                          name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                          size={22}
                          color="#777777"
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={[
                      styles.primaryButton,
                      isSaving && styles.disabledButton,
                    ]}
                    activeOpacity={0.7}
                    onPress={handleSaveProfile}
                    disabled={isSaving}
                  >
                    {isSaving ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryButtonText}>
                        Simpan Perubahan
                      </Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.cancelButton}
                    activeOpacity={0.7}
                    disabled={isSaving}
                    onPress={() => {
                      setNameInput(profile.name);
                      setEmailInput(profile.email);
                      setPhoneInput(profile.phone_number || '');
                      setCurrentPassword('');
                      setNewPassword('');
                      setConfirmNewPassword('');
                      setIsEditing(false);
                      setErrorMessage('');
                    }}
                  >
                    <Text style={styles.cancelButtonText}>
                      Batal
                    </Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <View style={styles.infoItem}>
                    <Text style={styles.infoLabel}>Nama Lengkap</Text>
                    <Text style={styles.infoValue}>
                      {profile.name}
                    </Text>
                  </View>

                  <View style={styles.divider} />

                  <View style={styles.infoItem}>
                    <Text style={styles.infoLabel}>Alamat Email</Text>
                    <Text style={styles.infoValue}>
                      {profile.email}
                    </Text>
                  </View>

                  <View style={styles.infoItem}>
                    <Text style={styles.infoLabel}>Nomor Telepon</Text>
                    <Text style={styles.infoValue}>
                      {profile.phone_number || 'Belum diisi'}
                    </Text>
                  </View>

                  <View style={styles.divider} />

                  <View style={styles.infoItem}>
                    <Text style={styles.infoLabel}>Jenis Akun</Text>
                    <Text style={styles.infoValue}>Pelanggan</Text>
                  </View>

                  <View style={styles.divider} />

                  <View style={styles.infoItem}>
                    <Text style={styles.infoLabel}>
                      Tanggal Bergabung
                    </Text>
                    <Text style={styles.infoValue}>
                      {formatDate(profile.created_at)}
                    </Text>
                  </View>
                </>
              )}
            </View>

            {errorMessage ? (
              <Text style={styles.errorMessage}>{errorMessage}</Text>
            ) : null}

            {successMessage ? (
              <Text style={styles.successMessage}>
                {successMessage}
              </Text>
            ) : null}

            <Text style={styles.footerText}>
              Terima kasih telah menggunakan CleanService.
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>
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
    paddingVertical: 9,
    paddingHorizontal: 12,
    minWidth: 78,
    backgroundColor: NEO.surface,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: NEO.ink,
    alignItems: 'center',
    ...NEO.cardShadow,
  },
  backButtonText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  headerTitle: {
    fontSize: 21,
    fontWeight: '900',
    color: NEO.ink,
    textTransform: 'uppercase',
  },
  headerSpacer: {
    width: 78,
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 38,
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 25,
  },
  loadingText: {
    color: NEO.ink,
    marginTop: 12,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  errorTitle: {
    color: NEO.ink,
    fontSize: 16,
    fontWeight: '900',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  errorText: {
    color: NEO.ink,
    backgroundColor: '#FB7185',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    textAlign: 'center',
    marginBottom: 18,
    fontSize: 12,
    fontWeight: '800',
    ...NEO.cardShadow,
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
    backgroundColor: '#E0F2FE', // Biru muda lembut saat default
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    color: NEO.ink,
    fontSize: 28,
    fontWeight: '900',
  },
  photoButton: {
    backgroundColor: NEO.surface,
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 4,
    marginBottom: 14,
    minWidth: 145,
    alignItems: 'center',
    ...NEO.cardShadow,
  },
  photoButtonText: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  profileName: {
    color: NEO.ink,
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
  },
  profileEmail: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
    textAlign: 'center',
  },
  roleBadge: {
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 3,
    marginTop: 14,
  },
  roleText: {
    color: NEO.ink,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },

  // ================= KARTU ID PELANGGAN =================
  customerIdCard: {
    backgroundColor: NEO.surface,
    borderRadius: 4,
    padding: 18,
    marginBottom: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  customerIdLabel: {
    color: NEO.ink,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  customerIdValue: {
    color: NEO.ink,
    fontSize: 24,
    fontWeight: '900',
    marginTop: 5,
  },
  customerIdHint: {
    color: NEO.muted,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 6,
  },

  // ================= KARTU INFO & FORM =================
  infoCard: {
    backgroundColor: NEO.surface,
    borderRadius: 4,
    padding: 16,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 2,
    borderBottomColor: NEO.ink,
  },
  sectionTitle: {
    color: NEO.ink,
    fontSize: 15,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  editText: {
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
  infoItem: {
    paddingVertical: 10,
  },
  infoLabel: {
    color: NEO.muted,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 5,
  },
  infoValue: {
    color: NEO.ink,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 20,
  },
  divider: {
    height: 1,
    backgroundColor: NEO.ink,
  },
  inputLabel: {
    color: NEO.ink,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 7,
    marginTop: 12,
  },
  textInput: {
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '700',
    color: NEO.ink,
    backgroundColor: NEO.canvas,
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

  // ================= TOMBOL =================
  primaryButton: {
    backgroundColor: NEO.green,
    borderWidth: 1,
    borderColor: NEO.ink,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 4,
    alignItems: 'center',
    marginTop: 22,
    minHeight: 46,
    justifyContent: 'center',
    ...NEO.cardShadow,
  },
  primaryButtonText: {
    color: NEO.ink,
    fontWeight: '900',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  disabledButton: {
    opacity: 0.6,
  },
  cancelButton: {
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#FFE4E6',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 4,
    marginTop: 10,
    minHeight: 44,
    justifyContent: 'center',
    ...NEO.cardShadow,
  },
  cancelButtonText: {
    color: NEO.ink,
    fontWeight: '900',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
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
    marginTop: 16,
    ...NEO.cardShadow,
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
    marginTop: 16,
    ...NEO.cardShadow,
  },
  footerText: {
    color: NEO.muted,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    textAlign: 'center',
    marginTop: 26,
  },
});
