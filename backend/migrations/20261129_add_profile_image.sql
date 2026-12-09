-- Menambahkan lokasi foto profil untuk setiap pengguna.
-- Akun lama tetap aman karena kolom ini boleh bernilai NULL.

ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS profile_image TEXT;