const express = require('express');
const pool = require('../db');

const authenticateToken = require('../middleware/authMiddleware');
const authorizeRole = require('../middleware/authorizeRole');

const router = express.Router();

const MAX_SERVICE_NAME_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_UNIT_LABEL_LENGTH = 50;

function parseServiceId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parsePrice(value) {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parseDuration(value) {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    return null;
  }

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0
    ? parsed
    : null;
}

function validateServiceInput(
  body,
  { partial = false, currentService = null } = {}
) {
  const input = body && typeof body === 'object' && !Array.isArray(body)
    ? body
    : {};
  const result = {};

  if (!partial || Object.hasOwn(input, 'name')) {
    if (typeof input.name !== 'string' || !input.name.trim()) {
      return { error: 'Nama layanan wajib berupa teks dan tidak boleh kosong.' };
    }

    result.name = input.name.trim();
    if (result.name.length > MAX_SERVICE_NAME_LENGTH) {
      return { error: `Nama layanan maksimal ${MAX_SERVICE_NAME_LENGTH} karakter.` };
    }
  }

  if (!partial || Object.hasOwn(input, 'description')) {
    if (
      input.description !== undefined &&
      input.description !== null &&
      typeof input.description !== 'string'
    ) {
      return { error: 'Deskripsi harus berupa teks atau null.' };
    }

    result.description =
      typeof input.description === 'string' && input.description.trim()
        ? input.description.trim()
        : null;

    if (result.description && result.description.length > MAX_DESCRIPTION_LENGTH) {
      return { error: `Deskripsi maksimal ${MAX_DESCRIPTION_LENGTH} karakter.` };
    }
  }

  if (!partial || Object.hasOwn(input, 'price')) {
    result.price = parsePrice(input.price);
    if (result.price === null) {
      return { error: 'Harga harus berupa angka nol atau lebih.' };
    }
  }

  if (!partial || Object.hasOwn(input, 'duration_minutes')) {
    result.duration_minutes = parseDuration(input.duration_minutes);
    if (result.duration_minutes === null) {
      return {
        error: 'Durasi harus berupa bilangan bulat lebih dari nol.',
      };
    }
  }

  const hasUnitCountConfig = Object.hasOwn(input, 'uses_unit_count');
  if (!partial || hasUnitCountConfig) {
    const usesUnitCount = hasUnitCountConfig
      ? input.uses_unit_count
      : false;
    if (typeof usesUnitCount !== 'boolean') {
      return { error: 'uses_unit_count harus berupa boolean true atau false.' };
    }
    result.uses_unit_count = usesUnitCount;
  }

  const hasUnitLabel = Object.hasOwn(input, 'unit_label');
  if (!partial || hasUnitLabel) {
    const unitLabel = hasUnitLabel ? input.unit_label : null;
    if (unitLabel !== null && typeof unitLabel !== 'string') {
      return { error: 'Label unit harus berupa teks atau null.' };
    }

    const normalizedUnitLabel =
      typeof unitLabel === 'string' && unitLabel.trim()
        ? unitLabel.trim()
        : null;
    if (normalizedUnitLabel && normalizedUnitLabel.length > MAX_UNIT_LABEL_LENGTH) {
      return {
        error: `Label unit maksimal ${MAX_UNIT_LABEL_LENGTH} karakter.`,
      };
    }
    result.unit_label = normalizedUnitLabel;
  }

  const effectiveUsesUnitCount = hasUnitCountConfig || !partial
    ? result.uses_unit_count
    : currentService?.uses_unit_count ?? false;
  const effectiveUnitLabel = hasUnitLabel || !partial
    ? result.unit_label
    : currentService?.unit_label ?? null;

  if (
    effectiveUsesUnitCount &&
    (typeof effectiveUnitLabel !== 'string' || !effectiveUnitLabel.trim())
  ) {
    return {
      error: 'Label unit wajib diisi jika jumlah unit diaktifkan.',
    };
  }

  return { data: result };
}

function sendServerError(res, action, error) {
  console.error(`${action} error:`, error.message);
  return res.status(500).json({
    status: 'error',
    message: 'Terjadi kesalahan pada server.',
  });
}

// Customer hanya menerima layanan aktif.
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, description, price, duration_minutes,
              uses_unit_count, unit_label
       FROM services
       WHERE is_active = TRUE
       ORDER BY id ASC`
    );

    return res.status(200).json({
      status: 'success',
      message: 'Daftar layanan berhasil diambil.',
      data: result.rows,
    });
  } catch (error) {
    return sendServerError(res, 'Get services', error);
  }
});

// Staff dapat melihat layanan aktif dan nonaktif, dengan filter opsional.
router.get(
  '/staff/list',
  authenticateToken,
  authorizeRole('staff'),
  async (req, res) => {
    const filter = req.query.status ?? 'all';
    if (!['all', 'active', 'inactive'].includes(filter)) {
      return res.status(400).json({
        status: 'error',
        message: 'Filter status harus all, active, atau inactive.',
      });
    }

    try {
      const result = await pool.query(
        `SELECT id, name, description, price, duration_minutes,
                uses_unit_count, unit_label, is_active, updated_at
         FROM services
         WHERE $1 = 'all'
            OR is_active = ($1 = 'active')
         ORDER BY id ASC`,
        [filter]
      );

      return res.status(200).json({
        status: 'success',
        message: 'Daftar layanan Staff berhasil diambil.',
        data: result.rows,
      });
    } catch (error) {
      return sendServerError(res, 'Get staff services', error);
    }
  }
);

// Detail layanan Customer hanya boleh diambil jika layanan aktif.
router.get('/:id', async (req, res) => {
  const id = parseServiceId(req.params.id);
  if (!id) {
    return res.status(400).json({
      status: 'error',
      message: 'ID layanan tidak valid.',
    });
  }

  try {
    const result = await pool.query(
      `SELECT id, name, description, price, duration_minutes,
              uses_unit_count, unit_label
       FROM services
       WHERE id = $1 AND is_active = TRUE`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Layanan tidak ditemukan.',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Detail layanan berhasil diambil.',
      data: result.rows[0],
    });
  } catch (error) {
    return sendServerError(res, 'Get service detail', error);
  }
});

router.post(
  '/',
  authenticateToken,
  authorizeRole('staff'),
  async (req, res) => {
    const validation = validateServiceInput(req.body);
    if (validation.error) {
      return res.status(400).json({ status: 'error', message: validation.error });
    }

    const {
      name,
      description,
      price,
      duration_minutes,
      uses_unit_count,
      unit_label,
    } = validation.data;

    try {
      const result = await pool.query(
        `INSERT INTO services
           (name, description, price, duration_minutes, uses_unit_count,
            unit_label, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)
         RETURNING id, name, description, price, duration_minutes,
                   uses_unit_count, unit_label, is_active, updated_at`,
        [name, description, price, duration_minutes, uses_unit_count, unit_label]
      );

      return res.status(201).json({
        status: 'success',
        message: 'Layanan berhasil ditambahkan.',
        data: result.rows[0],
      });
    } catch (error) {
      return sendServerError(res, 'Add service', error);
    }
  }
);

router.put(
  '/:id',
  authenticateToken,
  authorizeRole('staff'),
  async (req, res) => {
    const id = parseServiceId(req.params.id);
    if (!id) {
      return res.status(400).json({ status: 'error', message: 'ID layanan tidak valid.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const currentResult = await client.query(
        `SELECT uses_unit_count, unit_label
         FROM services
         WHERE id = $1
         FOR UPDATE`,
        [id]
      );

      if (currentResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ status: 'error', message: 'Layanan tidak ditemukan.' });
      }

      const validation = validateServiceInput(req.body, {
        partial: true,
        currentService: currentResult.rows[0],
      });
      if (validation.error) {
        await client.query('ROLLBACK');
        return res.status(400).json({ status: 'error', message: validation.error });
      }

      const data = validation.data;
      if (Object.keys(data).length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          status: 'error',
          message: 'Minimal satu data layanan harus diubah.',
        });
      }

      const result = await client.query(
        `UPDATE services
         SET name = COALESCE($1, name),
             description = CASE WHEN $2 THEN $3 ELSE description END,
             price = COALESCE($4, price),
             duration_minutes = COALESCE($5, duration_minutes),
             uses_unit_count = COALESCE($6, uses_unit_count),
             unit_label = CASE WHEN $7 THEN $8 ELSE unit_label END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $9
         RETURNING id, name, description, price, duration_minutes,
                   uses_unit_count, unit_label, is_active, updated_at`,
        [
          data.name ?? null,
          Object.hasOwn(data, 'description'),
          data.description ?? null,
          data.price ?? null,
          data.duration_minutes ?? null,
          data.uses_unit_count ?? null,
          Object.hasOwn(data, 'unit_label'),
          data.unit_label ?? null,
          id,
        ]
      );

      await client.query('COMMIT');

      return res.status(200).json({
        status: 'success',
        message: 'Layanan berhasil diperbarui.',
        data: result.rows[0],
      });
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {}
      return sendServerError(res, 'Update service', error);
    } finally {
      client.release();
    }
  }
);

async function updateServiceStatus(req, res, isActive) {
  const id = parseServiceId(req.params.id);
  if (!id) {
    return res.status(400).json({ status: 'error', message: 'ID layanan tidak valid.' });
  }

  try {
    const result = await pool.query(
      `UPDATE services
       SET is_active = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND is_active <> $1
       RETURNING id, name, is_active`,
      [isActive, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Layanan tidak ditemukan atau statusnya sudah sesuai.',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: isActive ? 'Layanan berhasil diaktifkan.' : 'Layanan berhasil dinonaktifkan.',
      data: result.rows[0],
    });
  } catch (error) {
    return sendServerError(res, isActive ? 'Activate service' : 'Deactivate service', error);
  }
}

router.patch(
  '/:id/activate',
  authenticateToken,
  authorizeRole('staff'),
  (req, res) => updateServiceStatus(req, res, true)
);

router.patch(
  '/:id/deactivate',
  authenticateToken,
  authorizeRole('staff'),
  (req, res) => updateServiceStatus(req, res, false)
);

// Hapus permanen hanya jika belum pernah dipakai; selain itu arsipkan.
router.delete(
  '/:id',
  authenticateToken,
  authorizeRole('staff'),
  async (req, res) => {
    const id = parseServiceId(req.params.id);
    if (!id) {
      return res.status(400).json({ status: 'error', message: 'ID layanan tidak valid.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const serviceResult = await client.query(
        'SELECT id, name, is_active FROM services WHERE id = $1 FOR UPDATE',
        [id]
      );

      if (serviceResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ status: 'error', message: 'Layanan tidak ditemukan.' });
      }

      const bookingResult = await client.query(
        'SELECT EXISTS (SELECT 1 FROM bookings WHERE service_id = $1) AS is_used',
        [id]
      );

      if (bookingResult.rows[0].is_used) {
        const result = await client.query(
          `UPDATE services
           SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
           WHERE id = $1
           RETURNING id, name, is_active`,
          [id]
        );
        await client.query('COMMIT');

        return res.status(200).json({
          status: 'success',
          message: 'Layanan pernah digunakan dan dinonaktifkan agar riwayat booking tetap utuh.',
          data: { ...result.rows[0], deleted: false },
        });
      }

      await client.query('DELETE FROM services WHERE id = $1', [id]);
      await client.query('COMMIT');

      return res.status(200).json({
        status: 'success',
        message: 'Layanan berhasil dihapus.',
        data: { id, deleted: true },
      });
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {}

      if (error.code === '23503') {
        return res.status(409).json({
          status: 'error',
          message: 'Layanan masih memiliki relasi dan tidak dapat dihapus.',
        });
      }

      return sendServerError(res, 'Delete service', error);
    } finally {
      client.release();
    }
  }
);

module.exports = router;
