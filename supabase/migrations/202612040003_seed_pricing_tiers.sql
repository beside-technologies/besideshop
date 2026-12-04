-- Seed published BesideShop service fee schedule (guide.md Section 7)
-- All values stored as integer kobo (1 NGN = 100 kobo) in NGN.

INSERT INTO public.pricing_tiers (
  sort_order,
  label,
  min_value_minor,
  max_value_minor,
  fee_minor,
  is_custom,
  currency,
  is_active
)
VALUES
  (1,  'Up to NGN 100,000',                    0,            10000000,     1000000,  false, 'NGN', true),
  (2,  'NGN 100,001 to NGN 1,000,000',         10000100,     100000000,    2500000,  false, 'NGN', true),
  (3,  'NGN 1,000,001 to NGN 3,000,000',       100000100,    300000000,    5000000,  false, 'NGN', true),
  (4,  'NGN 3,000,001 to NGN 5,000,000',       300000100,    500000000,    10000000, false, 'NGN', true),
  (5,  'NGN 5,000,001 to NGN 10,000,000',      500000100,    1000000000,   15000000, false, 'NGN', true),
  (6,  'NGN 10,000,001 to NGN 50,000,000',     1000000100,   5000000000,   20000000, false, 'NGN', true),
  (7,  'NGN 50,000,001 to NGN 100,000,000',    5000000100,   10000000000,  25000000, false, 'NGN', true),
  (8,  'NGN 100,000,001 to NGN 150,000,000',   10000000100,  15000000000,  30000000, false, 'NGN', true),
  (9,  'NGN 150,000,001 to NGN 250,000,000',   15000000100,  25000000000,  40000000, false, 'NGN', true),
  (10, 'Above NGN 250,000,000',                25000000100,  NULL,         NULL,     true,  'NGN', true)
ON CONFLICT (sort_order) DO NOTHING;
