
import { Link, router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { loginUser } from '../services/auth';
import { registerPushToken } from '../services/notifications';
import NEO from '../components/neo-theme';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const [errors, setErrors] = useState({
    email: '',
    password: '',
  });

  useEffect(() => {
    let isMounted = true;

    Promise.all([
      SecureStore.getItemAsync('rememberedEmail'),
      SecureStore.getItemAsync('authToken'),
      SecureStore.getItemAsync('userData'),
    ])
      .then(async ([savedEmail, savedToken, savedUser]) => {
        if (!isMounted) return;

        if (savedEmail) {
          setEmail(savedEmail);
          setRememberMe(true);
        }

        if (savedEmail && savedToken && savedUser) {
          try {
            const user: { role?: string } = JSON.parse(savedUser);
            await registerPushToken(savedToken);
            if (user.role === 'customer') {
              router.replace('/customer' as any);
            } else if (user.role === 'staff') {
              router.replace('/staff' as any);
            }
          } catch {
            // Data sesi yang tidak valid akan ditangani saat login berikutnya.
          }
        }
      })
      .catch(() => {
        // Prefill bersifat opsional; kegagalannya tidak menghalangi login.
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleLogin = async () => {
    const nextErrors = {
      email: '',
      password: '',
    };

    const trimmedEmail = email.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!trimmedEmail) {
      nextErrors.email = 'Email wajib diisi.';
    } else if (
      !emailPattern.test(trimmedEmail) ||
      trimmedEmail.toLowerCase().endsWith('@gmail.co')
    ) {
      nextErrors.email = trimmedEmail.toLowerCase().endsWith('@gmail.co')
        ? 'Domain Gmail tidak lengkap. Gunakan @gmail.com.'
        : 'Format email tidak valid.';
    }

    if (!password) {
      nextErrors.password = 'Kata sandi wajib diisi.';
    }

    setErrors(nextErrors);

    if (nextErrors.email || nextErrors.password) {
      if (nextErrors.email) {
        emailRef.current?.focus();
      } else {
        passwordRef.current?.focus();
      }

      return;
    }

    setIsLoading(true);

    try {
      const result = await loginUser(trimmedEmail, password);

      try {
        if (rememberMe) {
          await SecureStore.setItemAsync('rememberedEmail', trimmedEmail);
        } else {
          await SecureStore.deleteItemAsync('rememberedEmail');
        }
      } catch {
        // Login tetap berjalan jika penyimpanan preferensi gagal.
      }

      await SecureStore.setItemAsync('authToken', result.token);

      await SecureStore.setItemAsync(
        'userData',
        JSON.stringify(result.user),
      );

      // Daftarkan perangkat untuk menerima notifikasi aplikasi.
      await registerPushToken(result.token);

      if (result.user.role === 'customer') {
        router.replace('/customer' as any);
      } else if (result.user.role === 'staff') {
        router.replace('/staff' as any);
      } else {
        await SecureStore.deleteItemAsync('authToken');
        await SecureStore.deleteItemAsync('userData');

        Alert.alert('Login Gagal', 'Peran akun tidak dikenali.');
      }
    } catch (error) {
      Alert.alert(
        'Login Gagal',
        error instanceof Error
          ? error.message
          : 'Tidak dapat terhubung ke server.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={styles.logoContainer}>
        <Text style={styles.logo}>CleanService</Text>
        <Text style={styles.subtitle}>
          Layanan kebersihan lebih mudah
        </Text>
      </View>

      <View style={styles.form}>
        <Text style={styles.title}>Selamat Datang</Text>

        <Text style={styles.description}>
          Silakan masuk ke akun Anda.
        </Text>

        <Text style={styles.label}>Email</Text>

        <TextInput
          ref={emailRef}
          style={[styles.input, errors.email !== '' && styles.inputError]}
          placeholder="Masukkan email"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            if (errors.email) {
              setErrors((previous) => ({ ...previous, email: '' }));
            }
          }}
        />

        {errors.email !== '' && (
          <Text style={styles.errorText}>
            {errors.email}
          </Text>
        )}

        <Text style={styles.label}>Kata Sandi</Text>

        <View style={[styles.passwordContainer, errors.password !== '' && styles.inputError]}>
          <TextInput
            ref={passwordRef}
            style={styles.passwordInput}
            placeholder="Masukkan kata sandi"
            secureTextEntry={!showPassword}
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              if (errors.password) {
                setErrors((previous) => ({ ...previous, password: '' }));
              }
            }}
          />

          <TouchableOpacity
            onPress={() => setShowPassword(!showPassword)}
          >
            <Ionicons
              name={
                showPassword
                  ? 'eye-off-outline'
                  : 'eye-outline'
              }
              size={22}
              color="#777777"
            />
          </TouchableOpacity>
        </View>

        {errors.password !== '' && (
          <Text style={styles.errorText}>
            {errors.password}
          </Text>
        )}

        <TouchableOpacity
          style={styles.rememberMeRow}
          onPress={() => setRememberMe((current) => !current)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: rememberMe }}
          accessibilityLabel="Ingat email saya di perangkat ini"
          disabled={isLoading}
        >
          <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
            {rememberMe ? <Ionicons name="checkmark" size={15} color="#FFFFFF" /> : null}
          </View>
          <Text style={styles.rememberMeText}>Ingat saya</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.loginButton,
            isLoading && styles.loginButtonDisabled,
          ]}
          onPress={handleLogin}
          disabled={isLoading}
        >
          {isLoading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.loginButtonText}>
              Masuk
            </Text>
          )}
        </TouchableOpacity>

        <View style={styles.registerContainer}>
          <Text style={styles.registerText}>
            Belum punya akun?
          </Text>

          <Link href="/register" asChild>
            <TouchableOpacity>
              <Text style={styles.registerLink}>
                {' '}Daftar
              </Text>
            </TouchableOpacity>
          </Link>
        </View>
      </View>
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
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 32,
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 26,
  },
  logo: {
    fontSize: 28,
    fontWeight: '900',
    color: NEO.ink,
  },
  subtitle: {
    fontSize: 12,
    color: '#858585',
    marginTop: 8,
  },
  form: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    padding: 20,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: NEO.ink,
    ...NEO.cardShadow,
  },
  title: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#222222',
  },
  description: {
    fontSize: 12,
    color: '#858585',
    marginTop: 6,
    marginBottom: 22,
  },
  label: {
    fontSize: 12,
    fontWeight: 'bold',
    marginBottom: 7,
    color: '#303A34',
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: '#000000',
    borderRadius: 6,
    paddingHorizontal: 11,
    marginBottom: 14,
    backgroundColor: '#FFFFFF',
    fontSize: 13,
    color: '#303A34',
  },
  inputError: {
    borderColor: '#000000',
    backgroundColor: '#FB7185',
  },
  passwordContainer: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#000000',
    borderRadius: 6,
    paddingHorizontal: 11,
    marginBottom: 14,
    backgroundColor: '#FFFFFF',
  },
  passwordInput: {
    flex: 1,
    height: '100%',
    fontSize: 13,
    color: '#303A34',
  },
  errorText: {
    color: '#D04444',
    fontSize: 11,
    marginTop: -8,
    marginBottom: 14,
  },
  rememberMeRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 9,
    marginTop: -4,
    marginBottom: 5,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderWidth: 1,
    borderColor: '#9AA59E',
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkboxChecked: {
    backgroundColor: '#69b0d6',
    borderColor: '#000000',
  },
  rememberMeText: {
    color: '#303A34',
    fontSize: 13,
  },
  loginButton: {
    height: 46,
    backgroundColor: '#69b0d6',
    borderWidth: 1,
    borderColor: NEO.ink,
    borderRadius: 5,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    ...NEO.cardShadow,
  },
  loginButtonDisabled: {
    opacity: 0.6,
  },
  loginButtonText: {
    color:' #69b0d6',
    fontSize: 12,
    fontWeight: 'bold',
  },
  registerContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 22,
  },
  registerText: {
    color: '#858585',
    fontSize: 12,
  },
  registerLink: {
    color: 'black',
    fontWeight: 'bold',
    fontSize: 12,
  },
});
