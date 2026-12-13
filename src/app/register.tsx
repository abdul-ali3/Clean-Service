
import { Link, useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { apiRequest } from '../services/api';
import NEO from '../components/neo-theme';

export default function RegisterScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const nameRef = useRef<ComponentRef<typeof TextInput>>(null);
  const phoneRef = useRef<ComponentRef<typeof TextInput>>(null);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmPasswordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [errors, setErrors] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    confirmPassword: '',
  });

  const handleRegister = async () => {
    if (isSubmitting) return;

    const trimmedName = name.trim();
    const cleanPhone = phone.trim();
    const trimmedEmail = email.trim();

    const nextErrors = {
      name: '',
      phone: '',
      email: '',
      password: '',
      confirmPassword: '',
    };

    if (!trimmedName) {
      nextErrors.name = 'Nama lengkap wajib diisi.';
    }

    if (!/^08\d{8,11}$/.test(cleanPhone)) {
      nextErrors.phone =
        'Nomor telepon harus diawali 08 dan terdiri dari 10-13 digit.';
    }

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
    } else if (password.length < 8) {
      nextErrors.password = 'Kata sandi minimal 8 karakter.';
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Konfirmasi kata sandi wajib diisi.';
    } else if (password !== confirmPassword) {
      nextErrors.confirmPassword = 'Konfirmasi kata sandi tidak sama.';
    }

    setErrors(nextErrors);

    if (
      nextErrors.name ||
      nextErrors.phone ||
      nextErrors.email ||
      nextErrors.password ||
      nextErrors.confirmPassword
    ) {
      if (nextErrors.name) {
        nameRef.current?.focus();
      } else if (nextErrors.phone) {
        phoneRef.current?.focus();
      } else if (nextErrors.email) {
        emailRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      } else {
        confirmPasswordRef.current?.focus();
      }

      return;
    }

    setIsSubmitting(true);

    try {
      const result = await apiRequest<{
        status?: string;
        message?: string;
      }>('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: trimmedName,
          phone_number: cleanPhone,
          email: trimmedEmail,
          password,
          confirmPassword,
        }),
      });

      if (result?.status !== 'success') {
        throw new Error(result?.message || 'Pendaftaran gagal.');
      }

      Alert.alert(
        'Pendaftaran Berhasil',
        result.message || 'Akun berhasil dibuat. Silakan login.',
        [
          {
            text: 'Ke Halaman Login',
            onPress: () => router.replace('/'),
          },
        ]
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Tidak dapat menghubungi server. Silakan coba lagi.';

      Alert.alert('Pendaftaran Gagal', message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <Text style={styles.logo}>CleanService</Text>
        <Text style={styles.subtitle}>
          Buat akun pelanggan baru
        </Text>
      </View>

      <View style={styles.form}>
        <Text style={styles.title}>Daftar Akun</Text>
        <Text style={styles.description}>
          Lengkapi data diri Anda untuk mendaftar.
        </Text>

        <Text style={styles.label}>Nama Lengkap</Text>
        <TextInput
          ref={nameRef}
          style={[styles.input, errors.name !== '' && styles.inputError]}
          placeholder="Masukkan nama lengkap"
          value={name}
          onChangeText={(value) => {
            setName(value);
            if (errors.name) {
              setErrors((previous) => ({ ...previous, name: '' }));
            }
          }}
        />

        {errors.name !== '' && (
          <Text style={styles.errorText}>
            {errors.name}
          </Text>
        )}

        <Text style={styles.label}>Nomor Telepon</Text>
        <TextInput
          ref={phoneRef}
          style={[styles.input, errors.phone !== '' && styles.inputError]}
          placeholder="Contoh: 081234567890"
          keyboardType="phone-pad"
          value={phone}
          onChangeText={(value) => {
            setPhone(value);
            if (errors.phone) {
              setErrors((previous) => ({ ...previous, phone: '' }));
            }
          }}
          maxLength={13}
        />

        {errors.phone !== '' && (
          <Text style={styles.errorText}>
            {errors.phone}
          </Text>
        )}

        <Text style={styles.label}>Email</Text>
        <TextInput
          ref={emailRef}
          style={[styles.input, errors.email !== '' && styles.inputError]}
          placeholder="Masukkan email"
          keyboardType="email-address"
          autoCapitalize="none"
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
            placeholder="Kata Sandi"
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
              name={showPassword ? 'eye-off-outline' : 'eye-outline'}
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

        <Text style={styles.label}>Konfirmasi Kata Sandi</Text>
        <View style={[styles.passwordContainer, errors.confirmPassword !== '' && styles.inputError]}>
          <TextInput
            ref={confirmPasswordRef}
            style={styles.passwordInput}
            placeholder="Ulangi kata sandi"
            secureTextEntry={!showConfirmPassword}
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value);
              if (errors.confirmPassword) {
                setErrors((previous) => ({ ...previous, confirmPassword: '' }));
              }
            }}
          />

          <TouchableOpacity
            onPress={() =>
              setShowConfirmPassword(!showConfirmPassword)
            }
          >
            <Ionicons
              name={
                showConfirmPassword
                  ? 'eye-off-outline'
                  : 'eye-outline'
              }
              size={22}
              color="#777777"
            />
          </TouchableOpacity>
        </View>

        {errors.confirmPassword !== '' && (
          <Text style={styles.errorText}>
            {errors.confirmPassword}
          </Text>
        )}

        <TouchableOpacity
          style={styles.registerButton}
          onPress={handleRegister}
          disabled={isSubmitting}
        >
          <Text style={styles.registerButtonText}>
            {isSubmitting ? 'Memproses...' : 'Daftar'}
          </Text>
        </TouchableOpacity>

        <View style={styles.loginContainer}>
          <Text style={styles.loginText}>
            Sudah punya akun?
          </Text>

          <Link href="/" asChild>
            <TouchableOpacity>
              <Text style={styles.loginLink}>Login</Text>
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
  header: {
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
    borderColor: '#000000',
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
  inputError: {
    borderColor: '#000000',
    backgroundColor: '#FB7185',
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
  registerButton: {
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
  registerButtonText: {
    color: NEO.ink,
    fontSize: 12,
    fontWeight: 'bold',
  },
  loginContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 22,
  },
  loginText: {
    color: '#858585',
    fontSize: 12,
  },
  loginLink: {
    color: 'black',
    fontWeight: 'bold',
    fontSize: 12,
    marginLeft: 6,
  },
});
