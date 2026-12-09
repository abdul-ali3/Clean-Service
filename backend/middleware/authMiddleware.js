
const jwt = require('jsonwebtoken');
const pool = require('../db');

async function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      status: 'error',
      message: 'Token autentikasi tidak ditemukan.',
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    const result = await pool.query(
      'SELECT id FROM revoked_tokens WHERE token = $1',
      [token]
    );

    if (result.rows.length > 0) {
      return res.status(401).json({
        status: 'error',
        message: 'Token sudah dicabut. Silakan login kembali.',
      });
    }

    req.user = decoded;

    next();
  } catch (error) {
    if (
      error.name === 'JsonWebTokenError' ||
      error.name === 'TokenExpiredError'
    ) {
      return res.status(401).json({
        status: 'error',
        message: 'Token tidak valid atau sudah kedaluwarsa.',
      });
    }

    console.error('Authentication error:', error.message);

    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server.',
    });
  }
}

module.exports = authenticateToken;
