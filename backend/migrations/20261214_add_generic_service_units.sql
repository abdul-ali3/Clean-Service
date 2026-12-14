-- Add generic unit configuration and immutable per-booking unit snapshots.
-- Existing bookings remain unchanged: all new booking fields are nullable.
ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS uses_unit_count BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS unit_label VARCHAR(50) NULL;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS unit_count INTEGER NULL,
  ADD COLUMN IF NOT EXISTS unit_price_snapshot NUMERIC(12, 2) NULL,
  ADD COLUMN IF NOT EXISTS unit_duration_snapshot INTEGER NULL,
  ADD COLUMN IF NOT EXISTS unit_label_snapshot VARCHAR(50) NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'bookings_unit_count_range_check'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_unit_count_range_check
      CHECK (unit_count IS NULL OR unit_count BETWEEN 1 AND 10);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'bookings_unit_snapshot_complete_check'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_unit_snapshot_complete_check
      CHECK (
        unit_count IS NULL
        OR (
          unit_price_snapshot IS NOT NULL
          AND unit_price_snapshot >= 0
          AND unit_duration_snapshot IS NOT NULL
          AND unit_duration_snapshot > 0
          AND unit_label_snapshot IS NOT NULL
          AND btrim(unit_label_snapshot) <> ''
        )
      );
  END IF;
END
$$;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'services_unit_label_required_check'
      AND conrelid = 'public.services'::regclass
  ) THEN
    ALTER TABLE public.services
      ADD CONSTRAINT services_unit_label_required_check
      CHECK (
        NOT uses_unit_count
        OR (
          unit_label IS NOT NULL
          AND btrim(unit_label) <> ''
        )
      );
  END IF;
END
$$;