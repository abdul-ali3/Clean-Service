-- Additive, repeatable fields for Staff quotes on houses with more than 10 bedrooms.
-- Existing bookings keep the default status and their saved transaction snapshots.
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS manual_quote_status VARCHAR(20) NOT NULL DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS quoted_service_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS quoted_duration_minutes INTEGER;
