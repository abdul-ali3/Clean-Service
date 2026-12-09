const express = require('express');
const pool = require('../db');
const authenticateToken = require('../middleware/authMiddleware');
const authorizeRole = require('../middleware/authorizeRole');

const router = express.Router();

// Semua endpoint notifikasi hanya dapat diakses pengguna yang login.
router.use(authenticateToken);
router.use(authorizeRole('customer', 'staff'));

// Mendaftarkan atau memperbarui token perangkat.
router.post('/register-token', async (req, res) => {
  try {
    const { expo_push_token, device_type } = req.body;

    if (
      typeof expo_push_token !== 'string' ||
      !/^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(expo_push_token)
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Format Expo Push Token tidak valid.',
      });
    }

    const allowedDeviceTypes = ['android', 'ios', 'unknown'];
    const deviceType = allowedDeviceTypes.includes(device_type)
      ? device_type
      : 'unknown';

    const result = await pool.query(
      `INSERT INTO push_tokens
        (user_id, expo_push_token, device_type, is_active, updated_at)
       VALUES ($1, $2, $3, TRUE, NOW())
       ON CONFLICT (expo_push_token)
       DO UPDATE SET
         user_id = EXCLUDED.user_id,
         device_type = EXCLUDED.device_type,
         is_active = TRUE,
         updated_at = NOW()
       RETURNING id, device_type, is_active`,
      [req.user.id, expo_push_token, deviceType]
    );

    return res.status(200).json({
      status: 'success',
      message: 'Token perangkat berhasil didaftarkan.',
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Register push token error:', error.message);

    return res.status(500).json({
      status: 'error',
      message: 'Gagal mendaftarkan token perangkat.',
    });
  }
});

// Menonaktifkan token perangkat saat pengguna logout.
router.post('/unregister-token', async (req, res) => {
  try {
    const { expo_push_token } = req.body;

    if (
      typeof expo_push_token !== 'string' ||
      !/^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(expo_push_token)
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Format Expo Push Token tidak valid.',
      });
    }

    const result = await pool.query(
      `UPDATE push_tokens
       SET is_active = FALSE, updated_at = NOW()
       WHERE expo_push_token = $1 AND user_id = $2
       RETURNING id, is_active`,
      [expo_push_token, req.user.id]
    );

    return res.json({
      status: 'success',
      message: 'Token perangkat berhasil dinonaktifkan.',
      data: {
        deactivated: result.rowCount > 0,
      },
    });
  } catch (error) {
    console.error('Unregister push token error:', error.message);

    return res.status(500).json({
      status: 'error',
      message: 'Gagal menonaktifkan token perangkat.',
    });
  }
});
// Mengambil riwayat notifikasi milik pengguna yang sedang login.
router.get('/', async (req, res) => {
  try {
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isInteger(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), 100)
      : 30;

    const result = await pool.query(
      `SELECT id, booking_id, type, title, message, data, is_read, created_at
       FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [req.user.id, limit]
    );

    return res.json({
      status: 'success',
      data: result.rows,
    });
  } catch (error) {
    console.error('Get notifications error:', error.message);

    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil riwayat notifikasi.',
    });
  }
});

// Menghitung notifikasi yang belum dibaca.
router.get('/unread-count', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT COUNT(*)::INTEGER AS unread_count
       FROM notifications
       WHERE user_id = $1 AND is_read = FALSE`,
      [req.user.id]
    );

    return res.json({
      status: 'success',
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Get unread count error:', error.message);

    return res.status(500).json({
      status: 'error',
      message: 'Gagal menghitung notifikasi.',
    });
  }
});

// Menandai satu notifikasi sebagai sudah dibaca.
router.patch('/:id/read', async (req, res) => {
  try {
    const notificationId = Number(req.params.id);

    if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'ID notifikasi tidak valid.',
      });
    }

    const result = await pool.query(
      `UPDATE notifications
       SET is_read = TRUE
       WHERE id = $1 AND user_id = $2
       RETURNING id, is_read`,
      [notificationId, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Notifikasi tidak ditemukan.',
      });
    }

    return res.json({
      status: 'success',
      message: 'Notifikasi berhasil ditandai sudah dibaca.',
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Mark notification read error:', error.message);

    return res.status(500).json({
      status: 'error',
      message: 'Gagal memperbarui notifikasi.',
    });
  }
});

// Menandai semua notifikasi pengguna sebagai sudah dibaca.
router.patch('/read-all', async (req, res) => {
  try {
    const result = await pool.query(
      `UPDATE notifications
       SET is_read = TRUE
       WHERE user_id = $1 AND is_read = FALSE`,
      [req.user.id]
    );

    return res.json({
      status: 'success',
      message: 'Semua notifikasi berhasil ditandai sudah dibaca.',
      data: {
        updated_count: result.rowCount,
      },
    });
  } catch (error) {
    console.error('Mark all notifications read error:', error.message);

    return res.status(500).json({
      status: 'error',
      message: 'Gagal memperbarui notifikasi.',
    });
  }
});

module.exports = router;
