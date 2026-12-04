-- BesideShop Phase 4: Core relational schema
-- Rules enforced:
-- 1. UUID primary keys, created_at and updated_at on every table.
-- 2. All monetary amounts stored as integer bigint minor units (kobo / cents) with explicit currency char(3). Never floats.
-- 3. Supplier costs and internal notes live strictly in staff-only tables (suppliers, supplier_quote_costs).
-- 4. Uploaded files are stored as Cloudinary authenticated private assets with metadata tracked in Postgres.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

-- Human-readable reference sequences
CREATE SEQUENCE IF NOT EXISTS public.request_ref_seq START 100001;
CREATE SEQUENCE IF NOT EXISTS public.order_ref_seq START 100001;
CREATE SEQUENCE IF NOT EXISTS public.invoice_ref_seq START 100001;
CREATE SEQUENCE IF NOT EXISTS public.receipt_ref_seq START 100001;

-- 1. profiles (1:1 with auth.users)
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  phone text,
  whatsapp_phone text,
  account_type text NOT NULL DEFAULT 'individual'
    CHECK (account_type IN ('individual', 'business')),
  default_city text,
  default_address text,
  onboarding_completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 2. organizations
CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  legal_name text NOT NULL,
  trading_name text,
  cac_number text,
  tin text,
  billing_address text,
  kyb_status text NOT NULL DEFAULT 'unverified'
    CHECK (kyb_status IN ('unverified', 'pending', 'verified', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 3. organization_members
CREATE TABLE public.organization_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member'
    CHECK (role IN ('owner', 'member')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (organization_id, user_id)
);

-- 4. staff (RBAC table; rows managed exclusively by active owners)
CREATE TABLE public.staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users (id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL DEFAULT '',
  role text NOT NULL
    CHECK (role IN ('owner', 'admin', 'sourcing_agent', 'finance', 'compliance', 'support')),
  is_active boolean NOT NULL DEFAULT true,
  added_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 5. kyb_submissions
CREATE TABLE public.kyb_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations (id) ON DELETE CASCADE,
  submitted_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  cac_number text NOT NULL,
  tin text,
  storage_provider text NOT NULL DEFAULT 'cloudinary'
    CHECK (storage_provider = 'cloudinary'),
  cloudinary_public_id text NOT NULL,
  cloudinary_resource_type text NOT NULL DEFAULT 'image'
    CHECK (cloudinary_resource_type IN ('image', 'raw')),
  cloudinary_delivery_type text NOT NULL DEFAULT 'authenticated'
    CHECK (cloudinary_delivery_type = 'authenticated'),
  original_filename text NOT NULL,
  mime_type text NOT NULL,
  byte_size bigint NOT NULL CHECK (byte_size > 0 AND byte_size <= 10485760),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 6. requests
CREATE TABLE public.requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE DEFAULT ('BS-REQ-' || nextval('public.request_ref_seq')::text),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  organization_id uuid REFERENCES public.organizations (id) ON DELETE SET NULL,
  category text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  delivery_city text NOT NULL,
  delivery_address text,
  target_date date,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'sourcing', 'quoted', 'accepted', 'closed')),
  assigned_staff_id uuid REFERENCES public.staff (id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'portal'
    CHECK (source IN ('portal', 'public_inquiry')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 7. request_items
CREATE TABLE public.request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.requests (id) ON DELETE CASCADE,
  item_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'units',
  specifications jsonb NOT NULL DEFAULT '{}'::jsonb,
  target_unit_price_minor bigint CHECK (target_unit_price_minor IS NULL OR target_unit_price_minor >= 0),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 8. suppliers (strictly staff-only; suppliers get no login in v1)
CREATE TABLE public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  country text NOT NULL DEFAULT '',
  contact_name text,
  contact_email text,
  contact_phone text,
  categories text[] NOT NULL DEFAULT '{}'::text[],
  internal_notes text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 9. quotes (versioned; immutable once sent)
CREATE TABLE public.quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.requests (id) ON DELETE CASCADE,
  version_number integer NOT NULL CHECK (version_number >= 1),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'changes_requested', 'accepted', 'declined', 'expired')),
  valid_until timestamptz NOT NULL,
  customer_notes text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  sent_at timestamptz,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (request_id, version_number)
);

-- 10. quote_options (e.g. Air freight vs Sea freight)
CREATE TABLE public.quote_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id uuid NOT NULL REFERENCES public.quotes (id) ON DELETE CASCADE,
  label text NOT NULL,
  shipping_mode text NOT NULL
    CHECK (shipping_mode IN ('air', 'sea', 'courier', 'local')),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  total_minor bigint NOT NULL CHECK (total_minor >= 0),
  delivery_window_note text NOT NULL DEFAULT '',
  is_selected boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 11. quote_lines (customer-facing lines only; every line marked fixed or estimate)
CREATE TABLE public.quote_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_option_id uuid NOT NULL REFERENCES public.quote_options (id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  label text NOT NULL,
  line_type text NOT NULL
    CHECK (line_type IN ('product', 'service_fee', 'freight', 'duty_clearing', 'delivery', 'other')),
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  pricing_kind text NOT NULL
    CHECK (pricing_kind IN ('fixed', 'estimate')),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 12. supplier_quote_costs (staff-only table for supplier pricing and internal notes)
CREATE TABLE public.supplier_quote_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.requests (id) ON DELETE CASCADE,
  quote_option_id uuid REFERENCES public.quote_options (id) ON DELETE SET NULL,
  supplier_id uuid REFERENCES public.suppliers (id) ON DELETE SET NULL,
  supplier_cost_minor bigint NOT NULL CHECK (supplier_cost_minor >= 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  internal_notes text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 13. orders (frozen snapshot of accepted quote option; one order per quote)
CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE DEFAULT ('BS-ORD-' || nextval('public.order_ref_seq')::text),
  request_id uuid NOT NULL REFERENCES public.requests (id) ON DELETE RESTRICT,
  quote_id uuid NOT NULL UNIQUE REFERENCES public.quotes (id) ON DELETE RESTRICT,
  quote_option_id uuid NOT NULL UNIQUE REFERENCES public.quote_options (id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  organization_id uuid REFERENCES public.organizations (id) ON DELETE SET NULL,
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  snapshot_total_minor bigint NOT NULL CHECK (snapshot_total_minor >= 0),
  snapshot_lines jsonb NOT NULL DEFAULT '[]'::jsonb,
  shipping_mode text NOT NULL
    CHECK (shipping_mode IN ('air', 'sea', 'courier', 'local')),
  delivery_city text NOT NULL,
  delivery_address text,
  is_custom_production boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'awaiting_payment'
    CHECK (status IN (
      'awaiting_payment',
      'payment_review',
      'paid',
      'purchasing',
      'sample_approval',
      'production',
      'inspection',
      'shipping',
      'customs',
      'out_for_delivery',
      'delivered',
      'cancelled',
      'disputed'
    )),
  assigned_staff_id uuid REFERENCES public.staff (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 14. order_milestones
CREATE TABLE public.order_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  stage text NOT NULL
    CHECK (stage IN (
      'awaiting_payment',
      'payment_review',
      'paid',
      'purchasing',
      'sample_approval',
      'production',
      'inspection',
      'shipping',
      'customs',
      'out_for_delivery',
      'delivered',
      'cancelled',
      'disputed'
    )),
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  occurred_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  is_customer_visible boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 15. evidence (dated photos/videos stored on Cloudinary authenticated delivery)
CREATE TABLE public.evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  milestone_id uuid REFERENCES public.order_milestones (id) ON DELETE SET NULL,
  kind text NOT NULL
    CHECK (kind IN (
      'sample_photo',
      'sample_video',
      'production_photo',
      'inspection_photo',
      'inspection_video',
      'packing_photo',
      'delivery_proof'
    )),
  caption text NOT NULL DEFAULT '',
  captured_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  storage_provider text NOT NULL DEFAULT 'cloudinary'
    CHECK (storage_provider = 'cloudinary'),
  cloudinary_public_id text NOT NULL,
  cloudinary_resource_type text NOT NULL DEFAULT 'image'
    CHECK (cloudinary_resource_type IN ('image', 'video', 'raw')),
  cloudinary_delivery_type text NOT NULL DEFAULT 'authenticated'
    CHECK (cloudinary_delivery_type = 'authenticated'),
  original_filename text NOT NULL,
  mime_type text NOT NULL,
  byte_size bigint NOT NULL CHECK (byte_size > 0 AND byte_size <= 52428800),
  uploaded_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 16. sample_approvals
CREATE TABLE public.sample_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  round_number integer NOT NULL DEFAULT 1 CHECK (round_number >= 1),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'changes_requested')),
  customer_notes text NOT NULL DEFAULT '',
  decided_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (order_id, round_number)
);

-- 17. payments
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  organization_id uuid REFERENCES public.organizations (id) ON DELETE SET NULL,
  method text NOT NULL DEFAULT 'bank_transfer'
    CHECK (method IN ('bank_transfer', 'paystack', 'monnify')),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  expected_amount_minor bigint NOT NULL CHECK (expected_amount_minor >= 0),
  submitted_amount_minor bigint NOT NULL CHECK (submitted_amount_minor >= 0),
  confirmed_amount_minor bigint CHECK (confirmed_amount_minor IS NULL OR confirmed_amount_minor >= 0),
  status text NOT NULL DEFAULT 'pending_proof'
    CHECK (status IN (
      'pending_proof',
      'under_review',
      'confirmed',
      'rejected',
      'part_paid',
      'overpaid',
      'refunded'
    )),
  transfer_reference text,
  storage_provider text NOT NULL DEFAULT 'cloudinary'
    CHECK (storage_provider = 'cloudinary'),
  proof_cloudinary_public_id text,
  proof_cloudinary_resource_type text
    CHECK (proof_cloudinary_resource_type IS NULL OR proof_cloudinary_resource_type IN ('image', 'raw')),
  proof_cloudinary_delivery_type text
    CHECK (proof_cloudinary_delivery_type IS NULL OR proof_cloudinary_delivery_type = 'authenticated'),
  proof_original_filename text,
  proof_mime_type text,
  proof_byte_size bigint CHECK (proof_byte_size IS NULL OR (proof_byte_size > 0 AND proof_byte_size <= 10485760)),
  reviewed_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 18. payment_events (staff/server only; deduplicates webhook and bank verification events)
CREATE TABLE public.payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid REFERENCES public.payments (id) ON DELETE SET NULL,
  provider text NOT NULL
    CHECK (provider IN ('manual_bank', 'paystack', 'monnify')),
  provider_event_id text NOT NULL,
  event_type text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (provider, provider_event_id)
);

-- 19. invoices (official payment instructions issued only after quote acceptance)
CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE DEFAULT ('BS-INV-' || nextval('public.invoice_ref_seq')::text),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE RESTRICT,
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  total_minor bigint NOT NULL CHECK (total_minor >= 0),
  bank_name text,
  account_name text,
  account_number text,
  payment_reference text NOT NULL,
  due_at timestamptz,
  status text NOT NULL DEFAULT 'issued'
    CHECK (status IN ('issued', 'paid', 'void')),
  storage_provider text NOT NULL DEFAULT 'cloudinary'
    CHECK (storage_provider = 'cloudinary'),
  cloudinary_public_id text,
  cloudinary_resource_type text DEFAULT 'raw'
    CHECK (cloudinary_resource_type IS NULL OR cloudinary_resource_type IN ('raw', 'image')),
  cloudinary_delivery_type text DEFAULT 'authenticated'
    CHECK (cloudinary_delivery_type IS NULL OR cloudinary_delivery_type = 'authenticated'),
  issued_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 20. receipts (issued only after verified payment)
CREATE TABLE public.receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE DEFAULT ('BS-RCP-' || nextval('public.receipt_ref_seq')::text),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL REFERENCES public.payments (id) ON DELETE RESTRICT,
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  storage_provider text NOT NULL DEFAULT 'cloudinary'
    CHECK (storage_provider = 'cloudinary'),
  cloudinary_public_id text,
  cloudinary_resource_type text DEFAULT 'raw'
    CHECK (cloudinary_resource_type IS NULL OR cloudinary_resource_type IN ('raw', 'image')),
  cloudinary_delivery_type text DEFAULT 'authenticated'
    CHECK (cloudinary_delivery_type IS NULL OR cloudinary_delivery_type = 'authenticated'),
  issued_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  issued_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 21. messages (linked to a request or an order)
CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid REFERENCES public.requests (id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders (id) ON DELETE CASCADE,
  sender_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  sender_is_staff boolean NOT NULL DEFAULT false,
  body text NOT NULL CHECK (char_length(trim(body)) > 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CHECK (request_id IS NOT NULL OR order_id IS NOT NULL)
);

-- 22. attachments (request references, artwork, specs, chat files on Cloudinary authenticated delivery)
CREATE TABLE public.attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  organization_id uuid REFERENCES public.organizations (id) ON DELETE SET NULL,
  request_id uuid REFERENCES public.requests (id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders (id) ON DELETE CASCADE,
  message_id uuid REFERENCES public.messages (id) ON DELETE CASCADE,
  purpose text NOT NULL DEFAULT 'request_reference'
    CHECK (purpose IN ('request_reference', 'artwork', 'spec_sheet', 'chat', 'other')),
  storage_provider text NOT NULL DEFAULT 'cloudinary'
    CHECK (storage_provider = 'cloudinary'),
  cloudinary_public_id text NOT NULL,
  cloudinary_resource_type text NOT NULL DEFAULT 'image'
    CHECK (cloudinary_resource_type IN ('image', 'raw', 'video')),
  cloudinary_delivery_type text NOT NULL DEFAULT 'authenticated'
    CHECK (cloudinary_delivery_type = 'authenticated'),
  original_filename text NOT NULL,
  mime_type text NOT NULL,
  byte_size bigint NOT NULL CHECK (byte_size > 0 AND byte_size <= 20971520),
  uploaded_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CHECK (request_id IS NOT NULL OR order_id IS NOT NULL OR message_id IS NOT NULL)
);

-- 23. notifications
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  link_path text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 24. pricing_tiers (published service fee schedule in integer kobo, editable by owner/admin)
CREATE TABLE public.pricing_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sort_order integer NOT NULL UNIQUE,
  label text NOT NULL,
  min_value_minor bigint NOT NULL CHECK (min_value_minor >= 0),
  max_value_minor bigint CHECK (max_value_minor IS NULL OR max_value_minor >= min_value_minor),
  fee_minor bigint CHECK (fee_minor IS NULL OR fee_minor >= 0),
  is_custom boolean NOT NULL DEFAULT false,
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CHECK ((is_custom = true AND fee_minor IS NULL) OR (is_custom = false AND fee_minor IS NOT NULL))
);

-- 25. audit_log (strictly append-only; never editable or deletable)
CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  entity_table text NOT NULL,
  entity_id uuid,
  before_state jsonb,
  after_state jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Useful indexes for fast RLS checks and portal/admin queries
CREATE INDEX idx_org_members_user ON public.organization_members (user_id, organization_id);
CREATE INDEX idx_staff_user_active ON public.staff (user_id) WHERE is_active = true;
CREATE INDEX idx_requests_user ON public.requests (user_id, created_at DESC);
CREATE INDEX idx_requests_org ON public.requests (organization_id, created_at DESC);
CREATE INDEX idx_requests_status ON public.requests (status, created_at DESC);
CREATE INDEX idx_quotes_request ON public.quotes (request_id, version_number DESC);
CREATE INDEX idx_orders_user ON public.orders (user_id, created_at DESC);
CREATE INDEX idx_orders_org ON public.orders (organization_id, created_at DESC);
CREATE INDEX idx_orders_status ON public.orders (status, created_at DESC);
CREATE INDEX idx_payments_order ON public.payments (order_id, created_at DESC);
CREATE INDEX idx_messages_request ON public.messages (request_id, created_at ASC);
CREATE INDEX idx_messages_order ON public.messages (order_id, created_at ASC);
CREATE INDEX idx_notifications_user_unread ON public.notifications (user_id, read_at, created_at DESC);
CREATE INDEX idx_attachments_request ON public.attachments (request_id);
CREATE INDEX idx_attachments_order ON public.attachments (order_id);
CREATE INDEX idx_audit_log_entity ON public.audit_log (entity_table, entity_id, created_at DESC);

-- Attach updated_at triggers to every table
DO $$
DECLARE
  tbl text;
  tables text[] := ARRAY[
    'profiles',
    'organizations',
    'organization_members',
    'staff',
    'kyb_submissions',
    'requests',
    'request_items',
    'suppliers',
    'quotes',
    'quote_options',
    'quote_lines',
    'supplier_quote_costs',
    'orders',
    'order_milestones',
    'evidence',
    'sample_approvals',
    'payments',
    'payment_events',
    'invoices',
    'receipts',
    'messages',
    'attachments',
    'notifications',
    'pricing_tiers',
    'audit_log'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END;
$$;
