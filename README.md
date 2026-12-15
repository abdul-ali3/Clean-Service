# CleanService

Aplikasi layanan pemesanan jasa kebersihan rumah berbasis Android menggunakan React Native dan Expo. Aplikasi ini memiliki dua jenis pengguna, yaitu Customer dan Staff.

## Fitur Aplikasi

### Customer
- Registrasi dan login akun.
- Melihat daftar layanan kebersihan.
- Membuat dan melihat pemesanan layanan.
- Mengelola profil dan foto profil.
- Melihat notifikasi serta pembaruan status pemesanan.

### Staff
- Login sebagai Staff.
- Melihat dan mengelola pemesanan pelanggan.
- Memperbarui status pemesanan.
- Mengelola layanan dan penawaran sesuai fitur aplikasi.
- Mengelola profil dan foto profil.
- Menerima notifikasi pemesanan.

## Teknologi

### Frontend
- React Native
- Expo SDK 58
- Expo Router
- TypeScript
- Expo Notifications
- Expo Location
- React Native WebView

### Backend
- Node.js
- Express 5
- PostgreSQL
- JSON Web Token (JWT)
- bcrypt
- Multer
- Vercel Blob untuk penyimpanan foto profil

## Struktur Proyek

```text
CleanService/
├── src/
│   ├── app/              # Halaman dan navigasi aplikasi
│   ├── components/       # Komponen antarmuka
│   └── services/         # Komunikasi API dan layanan aplikasi
├── assets/               # Gambar, ikon, dan aset aplikasi
├── backend/
│   ├── migrations/       # Migrasi database
│   ├── routes/           # Endpoint API
│   ├── db.js             # Koneksi database
│   ├── server.js         # Entry point backend
│   └── package.json
├── package.json
└── README.md
```

## Persyaratan

Sebelum menjalankan proyek, siapkan:
- Node.js dan npm.
- PostgreSQL atau database PostgreSQL yang dapat diakses.
- Android Studio atau perangkat Android untuk menjalankan aplikasi.
- Expo CLI melalui `npx expo`.

## Instalasi dan Menjalankan Backend

Masuk ke direktori backend:

```bash
cd backend
npm install
```

Buat file `.env` di dalam folder `backend` dengan konfigurasi berikut:

```env
PORT=3000

DB_HOST=alamat_host_database
DB_PORT=5432
DB_NAME=nama_database
DB_USER=username_database
DB_PASSWORD=password_database

JWT_SECRET=ganti_dengan_secret_yang_kuat

BLOB_STORE_ID=
BLOB_READ_WRITE_TOKEN=
```

Isi nilai konfigurasi sesuai database dan layanan penyimpanan yang digunakan. Jangan membagikan atau mengunggah file `.env` yang berisi kredensial.

Jalankan backend:

```bash
npm start
```

Backend akan berjalan pada port yang ditentukan melalui `PORT`.

## Instalasi dan Menjalankan Frontend

Buka terminal baru dari direktori utama proyek:

```bash
npm install
```

Atur alamat backend melalui file `.env` di direktori utama:

```env
EXPO_PUBLIC_API_URL=http://ALAMAT_IP_BACKEND:3000
```

Ganti `ALAMAT_IP_BACKEND` dengan alamat IP komputer yang menjalankan backend jika aplikasi diuji melalui perangkat Android fisik. Pastikan komputer dan perangkat berada pada jaringan yang dapat saling terhubung.

Jika `EXPO_PUBLIC_API_URL` tidak diatur, aplikasi menggunakan alamat API default yang telah dikonfigurasi pada `src/services/api.ts`.

Jalankan aplikasi:

```bash
npx expo start
```

Untuk menjalankan melalui Android:

```bash
npx expo start --android
```

## Database

Backend menggunakan PostgreSQL. File migrasi database tersedia di:

```text
backend/migrations/
```

Jalankan migrasi yang diperlukan pada database sebelum menggunakan aplikasi. Pastikan konfigurasi koneksi database sudah benar.

Pastikan database PostgreSQL sudah dibuat dan seluruh migrasi yang diperlukan sudah diterapkan. Jangan menjalankan ulang migrasi yang sudah diterapkan.

## Catatan Keamanan

- Jangan mengunggah `.env`, token, password, atau kredensial database ke repository.
- Jangan memasukkan `node_modules` atau file hasil build ke repository.
- Gunakan `EXPO_PUBLIC_API_URL` untuk mengatur alamat backend sesuai lingkungan pengujian.
- Pastikan backend dan database dapat diakses sebelum menguji fitur pemesanan.

## Repository

GitHub: https://github.com/abdul-ali3/Clean-Service
