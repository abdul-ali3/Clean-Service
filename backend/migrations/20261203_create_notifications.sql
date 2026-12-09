-- Membuat tabel notifikasi untuk Customer dan Staff.
-- Riwayat notifikasi tersimpan meskipun aplikasi ditutup.

CREATE TABLE IF NOT EXISTS public.notifications (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL
        REFERENCES public.users(id) ON DELETE CASCADE,
    booking_id BIGINT
        REFERENCES public.bookings(id) ON DELETE SET NULL,
    type VARCHAR(50) NOT NULL,
    title VARCHAR(150) NOT NULL,
    message TEXT NOT NULL,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Mempercepat pengambilan riwayat notifikasi pengguna.
CREATE INDEX IF NOT EXISTS idx_notifications_user_created
ON public.notifications (user_id, created_at DESC);

-- Mempercepat penghitungan notifikasi yang belum dibaca.
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
ON public.notifications (user_id, is_read)
WHERE is_read = FALSE;


-- Menyimpan token perangkat untuk pengiriman Expo Push Notification.
CREATE TABLE IF NOT EXISTS public.push_tokens (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL
        REFERENCES public.users(id) ON DELETE CASCADE,
    expo_push_token TEXT NOT NULL UNIQUE,
    device_type VARCHAR(20) NOT NULL DEFAULT 'unknown',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Mempercepat pencarian token aktif milik pengguna.
CREATE INDEX IF NOT EXISTS idx_push_tokens_user_active
ON public.push_tokens (user_id, is_active);
