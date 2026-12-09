
require('dotenv').config();

const express = require('express');
const path = require('path');
const pool = require('./db');
const authRoutes = require('./routes/auth');
const authenticateToken = require('./middleware/authMiddleware');
const authorizeRole = require('./middleware/authorizeRole');
const servicesRoutes = require('./routes/services');
const bookingsRoutes = require('./routes/bookings');
const manualQuotesRoutes = require('./routes/manualQuotes');
const notificationsRoutes = require('./routes/notifications');

const app = express();

app.use(express.json({ limit: '100kb' }));

// Menyediakan akses gambar profil yang sudah diunggah.
app.use(
  '/uploads',
  express.static(path.join(__dirname, 'uploads'), {
    dotfiles: 'deny',
    index: false,
    maxAge: '7d',
  })
);

// Halaman utama API
app.get('/', (req, res) => {
  res.json({
    message: 'API CleanService berhasil dijalankan',
  });
});

// Pengujian koneksi database
app.get('/api/test-db', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT NOW() AS waktu, current_database() AS database'
    );

    res.json({
      status: 'success',
      message: 'Database berhasil terhubung',
      data: result.rows[0],
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Gagal mengakses database',
    });
  }
});

// Menghubungkan API autentikasi
app.use('/api/auth', authRoutes);
app.use('/api/services', servicesRoutes);
app.use('/api/bookings', bookingsRoutes);
app.use('/api/bookings', manualQuotesRoutes);
app.use('/api/notifications', notificationsRoutes);

// TEST KHUSUS CUSTOMER
app.get(
  '/api/test/customer',
  authenticateToken,
  authorizeRole('customer'),
  (req, res) => {
    res.json({
      status: 'success',
      message: 'Akses pelanggan berhasil.',
    });
  }
);

// TEST KHUSUS STAFF
app.get(
  '/api/test/staff',
  authenticateToken,
  authorizeRole('staff'),
  (req, res) => {
    res.json({
      status: 'success',
      message: 'Akses petugas berhasil.',
    });
  }
);


app.use((req, res) => {
  res.status(404).json({
    status: 'error',
    message: 'Endpoint API tidak ditemukan.',
  });
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      status: 'error',
      message: 'Format data yang dikirim tidak valid.',
    });
  }

  if (error.type === 'entity.too.large') {
    return res.status(413).json({
      status: 'error',
      message: 'Ukuran data yang dikirim terlalu besar.',
    });
  }

  console.error('Unhandled server error:', error.message);

  return res.status(500).json({
    status: 'error',
    message: 'Terjadi kesalahan pada server.',
  });
});
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server CleanService berjalan di port ${PORT}`);
});
