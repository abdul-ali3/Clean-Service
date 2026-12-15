
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const authenticateToken = require('../middleware/authMiddleware');
const authorizeRole = require('../middleware/authorizeRole');
const fs = require('fs/promises');
const { put, del } = require('@vercel/blob');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { Jimp, JimpMime } = require('jimp');

const router = express.Router();

// REGISTER
router.post('/register', async (req, res) => {
  try {
    const { name, email, phone_number, password, confirmPassword } = req.body;

    if (!name || !email || !phone_number || !password || !confirmPassword) {
      return res.status(400).json({
        status: 'error',
        message: 'Semua kolom wajib diisi.',
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        status: 'error',
        message: 'Password minimal 8 karakter.',
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        status: 'error',
        message: 'Konfirmasi password tidak cocok.',
      });
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = typeof phone_number === 'string' ? phone_number.trim() : '';

    if (!/^08\d{8,11}$/.test(cleanPhone)) {
      return res.status(400).json({
        status: 'error',
        message: 'Nomor telepon harus diawali 08 dan terdiri dari 10-13 digit.',
      });
    }

    if (!cleanName) {
      return res.status(400).json({
        status: 'error',
        message: 'Nama tidak boleh kosong.',
      });
    }

    if ((!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.toLowerCase().endsWith('@gmail.co'))) {
      return res.status(400).json({
        status: 'error',
        message: cleanEmail.toLowerCase().endsWith('@gmail.co') ? 'Domain Gmail tidak lengkap. Gunakan @gmail.com.' : 'Format email tidak valid.',
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `INSERT INTO users (name, email, phone_number, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, email, phone_number, role, created_at`,
      [cleanName, cleanEmail, cleanPhone, passwordHash, 'customer']
    );

    return res.status(201).json({
      status: 'success',
      message: 'Pendaftaran berhasil.',
      data: result.rows[0],
    });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({
        status: 'error',
        message: 'Email sudah terdaftar.',
      });
    }

    console.error('Register error:', error.message);

    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server.',
    });
  }
});

// LOGIN
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        status: 'error',
        message: 'Email dan password wajib diisi.',
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    const result = await pool.query(
      'SELECT * FROM users WHERE email = $1',
      [cleanEmail]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        status: 'error',
        message: 'Email atau password salah.',
      });
    }

    const user = result.rows[0];

    const passwordMatch = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!passwordMatch) {
      return res.status(401).json({
        status: 'error',
        message: 'Email atau password salah.',
      });
    }

    const token = jwt.sign(
      {
        id: user.id,
        role: user.role,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: '1d',
      }
    );

    return res.status(200).json({
      status: 'success',
      message: 'Login berhasil.',
      data: {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
        token,
      },
    });
  } catch (error) {
    console.error('Login error:', error.message);

    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server.',
    });
  }
});

// LOGOUT
router.post('/logout', authenticateToken, async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader.split(' ')[1];

    const expiresAt = new Date(req.user.exp * 1000);

    await pool.query(
      `INSERT INTO revoked_tokens (token, expires_at)
       VALUES ($1, $2)
       ON CONFLICT (token) DO NOTHING`,
      [token, expiresAt]
    );

    return res.status(200).json({
      status: 'success',
      message: 'Logout berhasil.',
    });
  } catch (error) {
    console.error('Logout error:', error.message);

    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server.',
    });
  }
});

// GET PROFILE
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, phone_number, role, created_at, profile_image FROM users WHERE id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Pengguna tidak ditemukan.',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Profil berhasil diambil.',
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Profile error:', error.message);

    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server.',
    });
  }
});


// UPDATE CUSTOMER PROFILE
router.patch(
  '/me',
  authenticateToken,
  authorizeRole('customer', 'staff'),
  async (req, res) => {
    try {
      const { name, email, phone_number } = req.body;

      if (typeof name !== 'string' || typeof email !== 'string') {
        return res.status(400).json({
          status: 'error',
          message: 'Nama dan email wajib diisi.',
        });
      }

      const cleanName = name.trim();
      const cleanEmail = email.trim().toLowerCase();
      const cleanPhone =
        typeof phone_number === 'string' ? phone_number.trim() : '';

      if (
        phone_number !== undefined &&
        !/^08\d{8,11}$/.test(cleanPhone)
      ) {
        return res.status(400).json({
          status: 'error',
          message: 'Nomor telepon harus diawali 08 dan terdiri dari 10-13 digit.',
        });
      }

      if (!cleanName || cleanName.length > 100) {
        return res.status(400).json({
          status: 'error',
          message: 'Nama wajib diisi dan maksimal 100 karakter.',
        });
      }

      if (
        cleanEmail.length > 254 ||
        (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.toLowerCase().endsWith('@gmail.co'))
      ) {
        return res.status(400).json({
          status: 'error',
          message: cleanEmail.toLowerCase().endsWith('@gmail.co') ? 'Domain Gmail tidak lengkap. Gunakan @gmail.com.' : 'Format email tidak valid.',
        });
      }

      const result = await pool.query(
        `UPDATE users
         SET name = $1, email = $2,
             phone_number = COALESCE($3, phone_number)
         WHERE id = $4
         RETURNING id, name, email, phone_number, role, created_at, profile_image`,
        [cleanName, cleanEmail, cleanPhone || null, req.user.id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          status: 'error',
          message: 'Pengguna tidak ditemukan.',
        });
      }

      return res.status(200).json({
        status: 'success',
        message: 'Profil berhasil diperbarui.',
        data: result.rows[0],
      });
    } catch (error) {
      if (error.code === '23505') {
        return res.status(409).json({
          status: 'error',
          message: 'Email sudah digunakan akun lain.',
        });
      }

      console.error('Update profile error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan pada server.',
      });
    }
  }
);


// CHANGE CUSTOMER PASSWORD
router.patch(
  '/me/password',
  authenticateToken,
  authorizeRole('customer', 'staff'),
  async (req, res) => {
    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string' ||
      typeof confirmPassword !== 'string' ||
      !currentPassword ||
      !newPassword ||
      !confirmPassword
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Semua kolom password wajib diisi.',
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        status: 'error',
        message: 'Password baru minimal 8 karakter.',
      });
    }

    if (Buffer.byteLength(newPassword, 'utf8') > 72) {
      return res.status(400).json({
        status: 'error',
        message: 'Password baru terlalu panjang. Maksimal 72 byte.',
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        status: 'error',
        message: 'Konfirmasi password baru tidak cocok.',
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        status: 'error',
        message: 'Password baru harus berbeda dari password lama.',
      });
    }

    let client;

    try {
      client = await pool.connect();
      await client.query('BEGIN');

      const result = await client.query(
        'SELECT password_hash FROM users WHERE id = $1 FOR UPDATE',
        [req.user.id]
      );

      if (result.rows.length === 0) {
        await client.query('ROLLBACK');

        return res.status(404).json({
          status: 'error',
          message: 'Pengguna tidak ditemukan.',
        });
      }

      const passwordMatch = await bcrypt.compare(
        currentPassword,
        result.rows[0].password_hash
      );

      if (!passwordMatch) {
        await client.query('ROLLBACK');

        return res.status(401).json({
          status: 'error',
          message: 'Password lama tidak benar.',
        });
      }

      const passwordHash = await bcrypt.hash(newPassword, 12);

      await client.query(
        'UPDATE users SET password_hash = $1 WHERE id = $2',
        [passwordHash, req.user.id]
      );

      await client.query('COMMIT');

      return res.status(200).json({
        status: 'success',
        message: 'Password berhasil diubah.',
      });
    } catch (error) {
      if (client) {
        try {
          await client.query('ROLLBACK');
        } catch {}
      }

      console.error('Change password error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan pada server.',
      });
    } finally {
      if (client) {
        client.release();
      }
    }
  }
);

// UPLOAD CUSTOMER PROFILE PHOTO
const profileUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024,
  },
  fileFilter: (req, file, callback) => {
    const allowedTypes = [
      'image/jpeg',
      'image/png',
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      return callback(
        new Error('Format foto harus JPG atau PNG.')
      );
    }

    callback(null, true);
  },
});

router.post(
  '/me/photo',
  authenticateToken,
  authorizeRole('customer', 'staff'),
  (req, res, next) => {
    profileUpload.single('photo')(req, res, (error) => {
      if (error) {
        const statusCode =
          error instanceof multer.MulterError &&
          error.code === 'LIMIT_FILE_SIZE'
            ? 413
            : 400;

        return res.status(statusCode).json({
          status: 'error',
          message: error.message,
        });
      }

      next();
    });
  },
  async (req, res) => {
    let uploadedBlobUrl;

    try {
      if (!req.file) {
        return res.status(400).json({
          status: 'error',
          message: 'Pilih foto profil terlebih dahulu.',
        });
      }

      let decodedImage;

      try {
        decodedImage = await Jimp.fromBuffer(req.file.buffer, {
          exifRotate: true,
          'image/png': {
            maxResolutionInMP: 20,
          },
          'image/jpeg': {
            maxResolutionInMP: 20,
            maxMemoryUsageInMB: 128,
          },
        });
      } catch (error) {
        return res.status(400).json({
          status: 'error',
          message: 'File bukan gambar yang valid.',
        });
      }

      const imageWidth = decodedImage.bitmap.width;
      const imageHeight = decodedImage.bitmap.height;

      if (
        !['image/jpeg', 'image/png'].includes(decodedImage.mime) ||
        !imageWidth ||
        !imageHeight ||
        imageWidth * imageHeight > 20000000
      ) {
        return res.status(400).json({
          status: 'error',
          message: 'Format atau ukuran gambar tidak didukung.',
        });
      }

      const scale = Math.min(
        512 / imageWidth,
        512 / imageHeight,
        1
      );

      if (scale < 1) {
        decodedImage.resize({
          w: Math.max(1, Math.round(imageWidth * scale)),
          h: Math.max(1, Math.round(imageHeight * scale)),
        });
      }

      const imageBuffer = await decodedImage.getBuffer(
        JimpMime.jpeg,
        { quality: 82 }
      );

      const filename = `profiles/${crypto.randomUUID()}.jpg`;

      const blob = await put(filename, imageBuffer, {
        access: 'public',
        contentType: 'image/jpeg',
        addRandomSuffix: false,
      });

      uploadedBlobUrl = blob.url;

      const client = await pool.connect();
      let oldImage = null;
      let profile;

      try {
        await client.query('BEGIN');

        const previousResult = await client.query(
          'SELECT profile_image FROM users WHERE id = $1 FOR UPDATE',
          [req.user.id]
        );

        if (previousResult.rows.length === 0) {
          await client.query('ROLLBACK');
          await del(uploadedBlobUrl).catch(() => {});
          uploadedBlobUrl = null;

          return res.status(404).json({
            status: 'error',
            message: 'Pengguna tidak ditemukan.',
          });
        }

        oldImage = previousResult.rows[0].profile_image;

        const result = await client.query(
          `UPDATE users
           SET profile_image = $1
           WHERE id = $2
           RETURNING id, name, email, phone_number, role, created_at, profile_image`,
          [uploadedBlobUrl, req.user.id]
        );

        await client.query('COMMIT');

        profile = result.rows[0];
        uploadedBlobUrl = null;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }

      // Hapus foto lama dari penyimpanan lokal jika masih digunakan.
      const oldImagePrefix = '/uploads/profiles/';

      if (
        typeof oldImage === 'string' &&
        oldImage.startsWith(oldImagePrefix)
      ) {
        const oldFilename = oldImage.slice(oldImagePrefix.length);

        if (/^[0-9a-f-]{36}\.jpg$/i.test(oldFilename)) {
          const oldPath = path.join(
            __dirname,
            '..',
            'uploads',
            'profiles',
            oldFilename
          );

          await fs.unlink(oldPath).catch(() => {});
        }
      }

      // Hapus foto lama dari Vercel Blob jika berasal dari penyimpanan Blob.
      if (typeof oldImage === 'string' && oldImage.startsWith('https://')) {
        try {
          const oldUrl = new URL(oldImage);

          if (
            oldUrl.hostname.endsWith('.public.blob.vercel-storage.com')
          ) {
            await del(oldImage);
          }
        } catch (error) {
          console.warn('Gagal menghapus foto Blob lama:', error.message);
        }
      }

      return res.status(200).json({
        status: 'success',
        message: 'Foto profil berhasil diperbarui.',
        data: profile,
      });
    } catch (error) {
      if (uploadedBlobUrl) {
        await del(uploadedBlobUrl).catch(() => {});
      }

      console.error('Upload profile photo error:', error.message);

      return res.status(500).json({
        status: 'error',
        message: 'Gagal memperbarui foto profil.',
      });
    }
  }
);

// RESET PROFILE PHOTO
router.delete(
  '/me/photo',
  authenticateToken,
  authorizeRole('customer', 'staff'),
  async (req, res) => {
    let client;
    let oldImage = null;
    let profile;

    try {
      client = await pool.connect();
      await client.query('BEGIN');

      const previousResult = await client.query(
        'SELECT profile_image FROM users WHERE id = $1 FOR UPDATE',
        [req.user.id]
      );

      if (previousResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({
          status: 'error',
          message: 'Pengguna tidak ditemukan.',
        });
      }

      oldImage = previousResult.rows[0].profile_image;

      const result = await client.query(
        `UPDATE users
         SET profile_image = NULL
         WHERE id = $1
         RETURNING id, name, email, phone_number, role, created_at, profile_image`,
        [req.user.id]
      );

      await client.query('COMMIT');
      profile = result.rows[0];
    } catch (error) {
      if (client) {
        await client.query('ROLLBACK').catch(() => {});
      }

      console.error('Reset profile photo error:', error.message);
      return res.status(500).json({
        status: 'error',
        message: 'Gagal mereset foto profil.',
      });
    } finally {
      if (client) {
        client.release();
      }
    }

    if (typeof oldImage === 'string') {
      if (oldImage.startsWith('/uploads/profiles/')) {
        const oldFilename = oldImage.slice('/uploads/profiles/'.length);

        if (/^[0-9a-f-]{36}\.jpg$/i.test(oldFilename)) {
          const oldPath = path.join(
            __dirname,
            '..',
            'uploads',
            'profiles',
            oldFilename
          );

          await fs.unlink(oldPath).catch((error) => {
            console.warn('Gagal menghapus foto profil lokal lama:', error.message);
          });
        }
      } else {
        try {
          const oldUrl = new URL(oldImage);

          if (oldUrl.hostname.endsWith('.public.blob.vercel-storage.com')) {
            await del(oldImage);
          }
        } catch (error) {
          console.warn('Gagal menghapus foto Blob lama:', error.message);
        }
      }
    }

    return res.status(200).json({
      status: 'success',
      message: 'Foto profil berhasil direset.',
      data: profile,
    });
  }
);
module.exports = router;
