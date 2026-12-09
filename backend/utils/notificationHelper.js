const pool = require('../db');

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

// Menyimpan notifikasi dan mengirim push ke perangkat pengguna.
async function createNotification({
  userId,
  bookingId = null,
  type,
  title,
  message,
  data = {},
}) {
  try {
    const notificationResult = await pool.query(
      `INSERT INTO notifications
        (user_id, booking_id, type, title, message, data)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, user_id, booking_id, type, title, message, data,
                 is_read, created_at`,
      [userId, bookingId, type, title, message, JSON.stringify(data)]
    );

    const notification = notificationResult.rows[0];

    const tokenResult = await pool.query(
      `SELECT id, expo_push_token
       FROM push_tokens
       WHERE user_id = $1 AND is_active = TRUE`,
      [userId]
    );

    if (tokenResult.rows.length === 0) {
      return notification;
    }

    const messages = tokenResult.rows.map((token) => ({
      to: token.expo_push_token,
      sound: 'default',
      title,
      body: message,
      data: {
        ...data,
        notificationId: notification.id,
        bookingId,
        type,
      },
    }));

    try {
      const response = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messages),
      });

      if (!response.ok) {
        const responseText = await response.text();
        console.error('Expo Push HTTP error:', response.status, responseText);
        return notification;
      }

      const pushResult = await response.json();

      if (pushResult.data) {
        pushResult.data.forEach((ticket, index) => {
          if (ticket.status === 'error') {
            console.error(
              'Expo Push ticket error:',
              ticket.message,
              ticket.details || ''
            );
          }
        });
      }
    } catch (pushError) {
      console.error('Expo Push sending error:', pushError.message);
    }

    return notification;
  } catch (error) {
    console.error('Create notification error:', error.message);
    return null;
  }
}

// Mengirim notifikasi kepada seluruh akun Staff aktif.
async function notifyAllStaff(notificationData) {
  try {
    const staffResult = await pool.query(
      `SELECT id
       FROM users
       WHERE role = 'staff'`
    );

    await Promise.all(
      staffResult.rows.map((staff) =>
        createNotification({
          ...notificationData,
          userId: staff.id,
        })
      )
    );
  } catch (error) {
    console.error('Notify all staff error:', error.message);
  }
}

module.exports = {
  createNotification,
  notifyAllStaff,
};
