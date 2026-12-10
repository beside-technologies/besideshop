-- BesideShop Phase 17 (ERP Phase 3): Accounts Payable, Factory Payouts, Nigerian 2024/2025 WHT,
-- Realized FX Gain/Loss, Owner-Configurable Approval Threshold & True Order Margin.
--
-- Hard financial controls enforced directly in PostgreSQL (zero client-side bypasses):
-- 1. All money stored in integer bigint minor units (kobo / cents) and FX rates scaled by 10,000 (zero floats).
-- 2. Direct INSERT, UPDATE, and DELETE on finance_governance_settings, expenditure_requests, and
--    expenditure_payments are REVOKED from anon and authenticated; 100% of mutations flow through
--    SECURITY DEFINER RPCs with strict role checks, row locks (FOR UPDATE), and audit logging.
-- 3. Separation of Duties: bill creator cannot self-approve (Owner solo override logged explicitly).
-- 4. Owner-Configurable High-Value Gate: default NGN 1,000,000 (100,000,000 kobo); only Owner can
--    modify threshold or approve bills at or above the live threshold.
-- 5. Anti-Overpayment & Idempotency: FOR UPDATE row lock + idempotency_key + payment_reference uniqueness
--    + mathematical invariant (amount_paid_minor <= net_payout_minor).
-- 6. Post-Approval Immutability & No-Delete triggers: approved/paid/voided financial fields are locked;
--    corrections require explicit void RPCs with mandatory reasons.
-- 7. Order Cost Discipline: order-linked categories MUST reference a valid order_id (no hiding order losses).
-- 8. Nigerian 2024/2025 WHT Rules: server-computed statutory rates, 2x missing-TIN penalty on taxable local
--    payees, monthly NGN 2,000,000 cumulative small-business exemption guard, and 21st-of-following-month
--    remittance tracking plus inbound vendor NRS IRN capture.
-- 9. Strict Vault & Customer Isolation: only owner, admin, and finance can read AP tables; only owner and
--    finance can disburse or void payments. Customers, support, compliance, and sourcing_agent have zero access.

CREATE SEQUENCE IF NOT EXISTS public.expenditure_ref_seq START 100001;

-- ---------------------------------------------------------------------------
-- 1. public.finance_governance_settings (Singleton: id = 1, Owner-managed)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.finance_governance_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  owner_approval_threshold_ngn_minor bigint NOT NULL DEFAULT 100000000
    CHECK (owner_approval_threshold_ngn_minor >= 0),
  require_proof_for_disbursement boolean NOT NULL DEFAULT false,
  company_is_small_business boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

INSERT INTO public.finance_governance_settings (
  id,
  owner_approval_threshold_ngn_minor,
  require_proof_for_disbursement,
  company_is_small_business
)
VALUES (1, 100000000, false, false)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. public.expenditure_requests (AP Bills, Factory Milestones, Freight, Reimbursements)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expenditure_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE DEFAULT ('BS-EXP-' || nextval('public.expenditure_ref_seq')::text),
  title text NOT NULL CHECK (char_length(trim(title)) >= 3),
  description text NOT NULL DEFAULT '',
  payout_category text NOT NULL
    CHECK (payout_category IN (
      'factory_deposit',
      'factory_balance',
      'air_sea_freight',
      'customs_clearing',
      'local_delivery',
      'inspection_qc',
      'staff_reimbursement',
      'office_operations',
      'marketing_spend',
      'tax_remittance',
      'other'
    )),
  order_id uuid REFERENCES public.orders (id) ON DELETE RESTRICT,
  supplier_id uuid REFERENCES public.suppliers (id) ON DELETE RESTRICT,
  payee_type text NOT NULL
    CHECK (payee_type IN (
      'foreign_factory',
      'local_vendor',
      'freight_forwarder',
      'customs_broker',
      'staff',
      'tax_authority'
    )),
  payee_name text NOT NULL CHECK (char_length(trim(payee_name)) >= 2),
  payee_tin text,
  payee_rc_number text,
  payee_bank_name text NOT NULL DEFAULT '',
  payee_account_number text NOT NULL DEFAULT '',
  payee_account_name text NOT NULL DEFAULT '',
  vendor_invoice_number text,
  vendor_nrs_irn text,
  due_date date,

  -- Multi-currency exact minor-unit financials (FX scaled by 10,000 -> 1.0000 = 10000)
  currency char(3) NOT NULL DEFAULT 'NGN'
    CHECK (currency IN ('NGN', 'USD', 'CNY', 'GBP', 'EUR')),
  amount_gross_minor bigint NOT NULL CHECK (amount_gross_minor > 0),
  fx_rate_to_ngn_scaled bigint NOT NULL DEFAULT 10000
    CHECK (fx_rate_to_ngn_scaled > 0),
  booked_ngn_gross_minor bigint NOT NULL CHECK (booked_ngn_gross_minor > 0),

  -- Nigerian 2024/2025 WHT statutory tracking (computed server-side)
  wht_category text NOT NULL
    CHECK (wht_category IN (
      'foreign_supplier_import',
      'direct_manufacturer_goods',
      'third_party_goods_supply',
      'general_services_resident',
      'professional_consultancy_resident',
      'professional_consultancy_non_resident',
      'staff_reimbursement',
      'exempt_small_business_under_2m'
    )),
  wht_rate_bps integer NOT NULL DEFAULT 0 CHECK (wht_rate_bps >= 0 AND wht_rate_bps <= 3000),
  wht_no_tin_doubled boolean NOT NULL DEFAULT false,
  wht_amount_minor bigint NOT NULL DEFAULT 0
    CHECK (wht_amount_minor >= 0 AND wht_amount_minor < amount_gross_minor),
  wht_exemption_reason text NOT NULL DEFAULT '',
  net_payout_minor bigint NOT NULL
    CHECK (net_payout_minor > 0 AND net_payout_minor = amount_gross_minor - wht_amount_minor),
  booked_ngn_net_minor bigint NOT NULL CHECK (booked_ngn_net_minor > 0),
  amount_paid_minor bigint NOT NULL DEFAULT 0
    CHECK (amount_paid_minor >= 0 AND amount_paid_minor <= net_payout_minor),

  -- WHT remittance tracking (due 21st of following month after payment)
  wht_remittance_status text NOT NULL DEFAULT 'not_applicable'
    CHECK (wht_remittance_status IN ('not_applicable', 'pending', 'remitted')),
  wht_due_date date,
  wht_remitted_at timestamptz,
  wht_remittance_reference text,

  -- Governance & approval trail
  requires_owner_approval boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN (
      'pending_approval',
      'approved',
      'partially_paid',
      'paid',
      'rejected',
      'voided'
    )),
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  approved_by uuid REFERENCES auth.users (id) ON DELETE RESTRICT,
  approved_at timestamptz,
  approval_note text,
  owner_self_approved boolean NOT NULL DEFAULT false,
  rejected_by uuid REFERENCES auth.users (id) ON DELETE RESTRICT,
  rejected_at timestamptz,
  rejection_reason text,
  voided_by uuid REFERENCES auth.users (id) ON DELETE RESTRICT,
  voided_at timestamptz,
  void_reason text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),

  -- Enforced business invariants
  CONSTRAINT chk_expenditure_ngn_fx_unity
    CHECK (currency <> 'NGN' OR fx_rate_to_ngn_scaled = 10000),
  CONSTRAINT chk_expenditure_order_required_for_order_costs
    CHECK (
      payout_category NOT IN (
        'factory_deposit',
        'factory_balance',
        'air_sea_freight',
        'customs_clearing',
        'local_delivery',
        'inspection_qc'
      )
      OR order_id IS NOT NULL
    )
);

-- ---------------------------------------------------------------------------
-- 3. public.expenditure_payments (Discrete Partial/Full Payouts + Realized FX)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expenditure_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.expenditure_requests (id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL UNIQUE CHECK (char_length(trim(idempotency_key)) >= 8),
  currency char(3) NOT NULL CHECK (currency IN ('NGN', 'USD', 'CNY', 'GBP', 'EUR')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  settlement_fx_rate_to_ngn_scaled bigint NOT NULL DEFAULT 10000
    CHECK (settlement_fx_rate_to_ngn_scaled > 0),
  booked_ngn_share_minor bigint NOT NULL CHECK (booked_ngn_share_minor > 0),
  settlement_ngn_minor bigint NOT NULL CHECK (settlement_ngn_minor > 0),
  -- Positive = FX loss (more NGN spent than booked); Negative = FX gain (less NGN spent)
  realized_fx_diff_minor bigint NOT NULL DEFAULT 0,
  payment_method text NOT NULL
    CHECK (payment_method IN (
      'bank_transfer',
      'wire_swift',
      'domiciliary_transfer',
      'fx_bureau',
      'card',
      'cash'
    )),
  payment_reference text NOT NULL CHECK (char_length(trim(payment_reference)) >= 3),
  source_bank_account_label text NOT NULL DEFAULT '',
  paid_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  paid_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  notes text NOT NULL DEFAULT '',
  is_voided boolean NOT NULL DEFAULT false,
  voided_by uuid REFERENCES auth.users (id) ON DELETE RESTRICT,
  voided_at timestamptz,
  void_reason text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT chk_expenditure_payment_ngn_fx_unity
    CHECK (currency <> 'NGN' OR settlement_fx_rate_to_ngn_scaled = 10000)
);

-- ---------------------------------------------------------------------------
-- 4. public.expenditure_documents (Private Cloudinary Authenticated Proofs)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expenditure_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.expenditure_requests (id) ON DELETE CASCADE,
  payment_id uuid REFERENCES public.expenditure_payments (id) ON DELETE SET NULL,
  doc_kind text NOT NULL
    CHECK (doc_kind IN (
      'vendor_invoice',
      'proforma',
      'payout_receipt',
      'reimbursement_receipt',
      'wht_remittance_receipt',
      'other'
    )),
  storage_provider text NOT NULL DEFAULT 'cloudinary'
    CHECK (storage_provider = 'cloudinary'),
  cloudinary_public_id text NOT NULL CHECK (char_length(trim(cloudinary_public_id)) >= 4),
  cloudinary_resource_type text NOT NULL CHECK (cloudinary_resource_type IN ('image', 'raw')),
  cloudinary_delivery_type text NOT NULL DEFAULT 'authenticated'
    CHECK (cloudinary_delivery_type = 'authenticated'),
  original_filename text NOT NULL CHECK (char_length(trim(original_filename)) >= 1),
  mime_type text NOT NULL,
  byte_size bigint NOT NULL CHECK (byte_size > 0 AND byte_size <= 10485760),
  uploaded_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- ---------------------------------------------------------------------------
-- 5. Updated-At Triggers
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_finance_governance_updated_at ON public.finance_governance_settings;
CREATE TRIGGER trg_finance_governance_updated_at
  BEFORE UPDATE ON public.finance_governance_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_expenditure_requests_updated_at ON public.expenditure_requests;
CREATE TRIGGER trg_expenditure_requests_updated_at
  BEFORE UPDATE ON public.expenditure_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_expenditure_payments_updated_at ON public.expenditure_payments;
CREATE TRIGGER trg_expenditure_payments_updated_at
  BEFORE UPDATE ON public.expenditure_payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_expenditure_documents_updated_at ON public.expenditure_documents;
CREATE TRIGGER trg_expenditure_documents_updated_at
  BEFORE UPDATE ON public.expenditure_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 6. Anti-Tamper & Append-Only Financial Triggers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.block_expenditure_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Deleting expenditure bills or disbursement records is prohibited. Use voiding with a mandatory audit reason.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_expenditure_requests_no_delete ON public.expenditure_requests;
CREATE TRIGGER trg_expenditure_requests_no_delete
  BEFORE DELETE ON public.expenditure_requests
  FOR EACH ROW EXECUTE FUNCTION public.block_expenditure_delete();

DROP TRIGGER IF EXISTS trg_expenditure_payments_no_delete ON public.expenditure_payments;
CREATE TRIGGER trg_expenditure_payments_no_delete
  BEFORE DELETE ON public.expenditure_payments
  FOR EACH ROW EXECUTE FUNCTION public.block_expenditure_delete();

CREATE OR REPLACE FUNCTION public.lock_expenditure_after_approval()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status IN ('approved', 'partially_paid', 'paid', 'voided', 'rejected') THEN
    IF NEW.amount_gross_minor IS DISTINCT FROM OLD.amount_gross_minor
      OR NEW.currency IS DISTINCT FROM OLD.currency
      OR NEW.fx_rate_to_ngn_scaled IS DISTINCT FROM OLD.fx_rate_to_ngn_scaled
      OR NEW.booked_ngn_gross_minor IS DISTINCT FROM OLD.booked_ngn_gross_minor
      OR NEW.wht_category IS DISTINCT FROM OLD.wht_category
      OR NEW.wht_rate_bps IS DISTINCT FROM OLD.wht_rate_bps
      OR NEW.wht_amount_minor IS DISTINCT FROM OLD.wht_amount_minor
      OR NEW.net_payout_minor IS DISTINCT FROM OLD.net_payout_minor
      OR NEW.booked_ngn_net_minor IS DISTINCT FROM OLD.booked_ngn_net_minor
      OR NEW.payout_category IS DISTINCT FROM OLD.payout_category
      OR NEW.order_id IS DISTINCT FROM OLD.order_id
      OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
      OR NEW.payee_type IS DISTINCT FROM OLD.payee_type
      OR NEW.payee_name IS DISTINCT FROM OLD.payee_name
      OR NEW.payee_bank_name IS DISTINCT FROM OLD.payee_bank_name
      OR NEW.payee_account_number IS DISTINCT FROM OLD.payee_account_number
      OR NEW.payee_account_name IS DISTINCT FROM OLD.payee_account_name
      OR NEW.vendor_invoice_number IS DISTINCT FROM OLD.vendor_invoice_number
    THEN
      RAISE EXCEPTION 'Financial terms and payee bank details are immutable after bill approval or closure. Void and re-issue a new bill instead.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_expenditure_requests_lock_after_approval ON public.expenditure_requests;
CREATE TRIGGER trg_expenditure_requests_lock_after_approval
  BEFORE UPDATE ON public.expenditure_requests
  FOR EACH ROW EXECUTE FUNCTION public.lock_expenditure_after_approval();

-- ---------------------------------------------------------------------------
-- 7. Indexes (all FKs + duplicate invoice prevention + WHT/order queries)
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_expenditure_unique_vendor_invoice
  ON public.expenditure_requests (
    COALESCE(supplier_id::text, lower(trim(payee_name))),
    lower(trim(vendor_invoice_number))
  )
  WHERE vendor_invoice_number IS NOT NULL
    AND trim(vendor_invoice_number) <> ''
    AND status NOT IN ('rejected', 'voided');

CREATE UNIQUE INDEX IF NOT EXISTS idx_expenditure_payment_unique_ref
  ON public.expenditure_payments (request_id, lower(trim(payment_reference)))
  WHERE is_voided = false;

CREATE INDEX IF NOT EXISTS idx_expenditure_requests_status_created
  ON public.expenditure_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_expenditure_requests_order
  ON public.expenditure_requests (order_id)
  WHERE order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_expenditure_requests_supplier
  ON public.expenditure_requests (supplier_id)
  WHERE supplier_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_expenditure_requests_created_by
  ON public.expenditure_requests (created_by);

CREATE INDEX IF NOT EXISTS idx_expenditure_requests_approved_by
  ON public.expenditure_requests (approved_by)
  WHERE approved_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_expenditure_requests_wht_pending
  ON public.expenditure_requests (wht_due_date ASC)
  WHERE wht_remittance_status = 'pending';

CREATE INDEX IF NOT EXISTS idx_expenditure_requests_payee_month
  ON public.expenditure_requests (lower(trim(payee_name)), created_at DESC)
  WHERE status NOT IN ('rejected', 'voided');

CREATE INDEX IF NOT EXISTS idx_expenditure_payments_request
  ON public.expenditure_payments (request_id, paid_at DESC);

CREATE INDEX IF NOT EXISTS idx_expenditure_payments_paid_by
  ON public.expenditure_payments (paid_by);

CREATE INDEX IF NOT EXISTS idx_expenditure_documents_request
  ON public.expenditure_documents (request_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_expenditure_documents_payment
  ON public.expenditure_documents (payment_id)
  WHERE payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_expenditure_documents_uploaded_by
  ON public.expenditure_documents (uploaded_by);

-- ---------------------------------------------------------------------------
-- 8. Strict Finance/Admin/Owner Row-Level Security & Least-Privilege Grants
-- ---------------------------------------------------------------------------
ALTER TABLE public.finance_governance_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenditure_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenditure_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenditure_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS finance_governance_select ON public.finance_governance_settings;
CREATE POLICY finance_governance_select ON public.finance_governance_settings
  FOR SELECT TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'finance'])));

DROP POLICY IF EXISTS expenditure_requests_select ON public.expenditure_requests;
CREATE POLICY expenditure_requests_select ON public.expenditure_requests
  FOR SELECT TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'finance'])));

DROP POLICY IF EXISTS expenditure_payments_select ON public.expenditure_payments;
CREATE POLICY expenditure_payments_select ON public.expenditure_payments
  FOR SELECT TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'finance'])));

DROP POLICY IF EXISTS expenditure_documents_select ON public.expenditure_documents;
CREATE POLICY expenditure_documents_select ON public.expenditure_documents
  FOR SELECT TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'finance'])));

-- Zero direct writes from authenticated or anon: 100% of writes go through SECURITY DEFINER RPCs
REVOKE ALL ON public.finance_governance_settings,
  public.expenditure_requests,
  public.expenditure_payments,
  public.expenditure_documents
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.finance_governance_settings,
  public.expenditure_requests,
  public.expenditure_payments,
  public.expenditure_documents
TO authenticated;

GRANT ALL ON public.finance_governance_settings,
  public.expenditure_requests,
  public.expenditure_payments,
  public.expenditure_documents
TO service_role;

-- ---------------------------------------------------------------------------
-- 9. Internal Helper: Compute Exact Integer NGN Conversion (rate scaled by 10,000)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.convert_minor_to_ngn_minor(
  p_amount_minor bigint,
  p_currency text,
  p_fx_rate_scaled bigint
)
RETURNS bigint
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  IF p_amount_minor <= 0 THEN
    RETURN 0;
  END IF;
  IF upper(trim(COALESCE(p_currency, 'NGN'))) = 'NGN' THEN
    RETURN p_amount_minor;
  END IF;
  -- Exact integer rounded conversion: (amount_minor * fx_rate_scaled + 5000) / 10000
  RETURN GREATEST(1, ((p_amount_minor * p_fx_rate_scaled) + 5000) / 10000);
END;
$$;

REVOKE ALL ON FUNCTION public.convert_minor_to_ngn_minor(bigint, text, bigint) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. RPC 1: Update Finance Governance Settings (Owner ONLY)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_finance_governance_settings(
  p_owner_approval_threshold_ngn_minor bigint,
  p_require_proof_for_disbursement boolean,
  p_company_is_small_business boolean
)
RETURNS public.finance_governance_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_before public.finance_governance_settings;
  v_after public.finance_governance_settings;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only the Owner can change payout approval thresholds and tax governance settings.'
      USING ERRCODE = '42501';
  END IF;

  IF p_owner_approval_threshold_ngn_minor IS NULL OR p_owner_approval_threshold_ngn_minor < 0 THEN
    RAISE EXCEPTION 'Approval threshold must be zero or a positive minor-unit NGN amount.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_before FROM public.finance_governance_settings WHERE id = 1 FOR UPDATE;

  UPDATE public.finance_governance_settings
  SET
    owner_approval_threshold_ngn_minor = p_owner_approval_threshold_ngn_minor,
    require_proof_for_disbursement = COALESCE(p_require_proof_for_disbursement, false),
    company_is_small_business = COALESCE(p_company_is_small_business, false),
    updated_by = v_actor
  WHERE id = 1
  RETURNING * INTO v_after;

  -- Re-evaluate requires_owner_approval on all pending bills immediately so lowering threshold protects pending queue
  UPDATE public.expenditure_requests
  SET requires_owner_approval = (booked_ngn_gross_minor >= v_after.owner_approval_threshold_ngn_minor)
  WHERE status = 'pending_approval';

  PERFORM public.write_audit_log(
    'update_finance_governance_settings',
    'finance_governance_settings',
    NULL,
    to_jsonb(v_before),
    to_jsonb(v_after),
    '{}'::jsonb
  );

  RETURN v_after;
END;
$$;

REVOKE ALL ON FUNCTION public.update_finance_governance_settings(bigint, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_finance_governance_settings(bigint, boolean, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- 11. RPC 2: Create Expenditure / Payout Bill (Server-Computed WHT, FX & Threshold)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_expenditure_request(
  p_title text,
  p_description text,
  p_payout_category text,
  p_order_id uuid,
  p_supplier_id uuid,
  p_payee_type text,
  p_payee_name text,
  p_payee_tin text,
  p_payee_rc_number text,
  p_payee_bank_name text,
  p_payee_account_number text,
  p_payee_account_name text,
  p_vendor_invoice_number text,
  p_vendor_nrs_irn text,
  p_due_date date,
  p_currency text,
  p_amount_gross_minor bigint,
  p_fx_rate_to_ngn_scaled bigint,
  p_wht_category text,
  p_wht_exemption_reason text DEFAULT ''
)
RETURNS public.expenditure_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_gov public.finance_governance_settings;
  v_currency char(3) := upper(trim(COALESCE(p_currency, 'NGN')));
  v_fx bigint := CASE WHEN upper(trim(COALESCE(p_currency, 'NGN'))) = 'NGN' THEN 10000 ELSE COALESCE(p_fx_rate_to_ngn_scaled, 0) END;
  v_clean_tin text := NULLIF(trim(COALESCE(p_payee_tin, '')), '');
  v_clean_payee text := trim(COALESCE(p_payee_name, ''));
  v_base_bps integer := 0;
  v_effective_bps integer := 0;
  v_no_tin_doubled boolean := false;
  v_wht_minor bigint := 0;
  v_net_minor bigint := 0;
  v_booked_ngn_gross bigint := 0;
  v_booked_ngn_net bigint := 0;
  v_monthly_payee_ngn bigint := 0;
  v_month_start timestamptz := date_trunc('month', timezone('utc', now()));
  v_requires_owner boolean := false;
  v_created public.expenditure_requests;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'finance']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Finance can create payout bills.'
      USING ERRCODE = '42501';
  END IF;

  IF p_amount_gross_minor IS NULL OR p_amount_gross_minor <= 0 THEN
    RAISE EXCEPTION 'Gross bill amount must be greater than zero.' USING ERRCODE = '22023';
  END IF;

  IF v_currency NOT IN ('NGN', 'USD', 'CNY', 'GBP', 'EUR') THEN
    RAISE EXCEPTION 'Unsupported currency: %', v_currency USING ERRCODE = '22023';
  END IF;

  IF v_currency <> 'NGN' AND v_fx <= 0 THEN
    RAISE EXCEPTION 'A positive booking FX rate to NGN is required for % bills.', v_currency USING ERRCODE = '22023';
  END IF;

  IF p_payout_category IN (
    'factory_deposit', 'factory_balance', 'air_sea_freight',
    'customs_clearing', 'local_delivery', 'inspection_qc'
  ) AND p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order-linked cost categories (%) must reference an Order ID so order margins remain accurate.', p_payout_category
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_gov FROM public.finance_governance_settings WHERE id = 1;

  v_booked_ngn_gross := public.convert_minor_to_ngn_minor(p_amount_gross_minor, v_currency, v_fx);

  -- Enforce Nigeria 2024/2025 Deduction of Tax at Source (Withholding) Regulations server-side
  CASE p_wht_category
    WHEN 'foreign_supplier_import' THEN
      v_base_bps := 0;
    WHEN 'direct_manufacturer_goods' THEN
      v_base_bps := 0;
      IF trim(COALESCE(p_wht_exemption_reason, '')) = '' THEN
        RAISE EXCEPTION 'Provide a brief exemption note confirming direct manufacturer/producer supply.'
          USING ERRCODE = '22023';
      END IF;
    WHEN 'staff_reimbursement' THEN
      v_base_bps := 0;
    WHEN 'exempt_small_business_under_2m' THEN
      IF NOT v_gov.company_is_small_business THEN
        RAISE EXCEPTION 'Small-business WHT exemption is disabled in Finance Governance Settings (annual turnover must be NGN 25M or less).'
          USING ERRCODE = '22023';
      END IF;
      IF v_clean_tin IS NULL THEN
        RAISE EXCEPTION 'Small-business WHT exemption requires the vendor to have a valid Tax Identification Number (TIN).'
          USING ERRCODE = '22023';
      END IF;
      -- Advisory lock prevents concurrent sub-millisecond split-billing race for same payee
      PERFORM pg_advisory_xact_lock(hashtext('wht_sb_' || lower(v_clean_payee)));
      -- Anti-split-billing check: cumulative non-voided bills to this payee this calendar month must not exceed NGN 2,000,000
      SELECT COALESCE(sum(booked_ngn_gross_minor), 0)::bigint
      INTO v_monthly_payee_ngn
      FROM public.expenditure_requests
      WHERE lower(trim(payee_name)) = lower(v_clean_payee)
        AND created_at >= v_month_start
        AND status NOT IN ('rejected', 'voided');

      IF (v_monthly_payee_ngn + v_booked_ngn_gross) > 200000000 THEN
        RAISE EXCEPTION 'Cumulative monthly payout to % exceeds the NGN 2,000,000 small-business exemption threshold. Select the applicable taxable WHT category instead.', v_clean_payee
          USING ERRCODE = '22023';
      END IF;
      v_base_bps := 0;
    WHEN 'third_party_goods_supply' THEN
      v_base_bps := 200; -- 2%
    WHEN 'general_services_resident' THEN
      v_base_bps := 200; -- 2%
    WHEN 'professional_consultancy_resident' THEN
      v_base_bps := 500; -- 5% (2024/2025 reduced rate)
    WHEN 'professional_consultancy_non_resident' THEN
      v_base_bps := 1000; -- 10%
    ELSE
      RAISE EXCEPTION 'Invalid WHT category: %', p_wht_category USING ERRCODE = '22023';
  END CASE;

  -- Statutory missing-TIN 2x penalty on Nigerian domestic taxable supplies
  IF v_base_bps > 0 AND p_wht_category <> 'professional_consultancy_non_resident' AND v_clean_tin IS NULL THEN
    v_effective_bps := v_base_bps * 2;
    v_no_tin_doubled := true;
  ELSE
    v_effective_bps := v_base_bps;
    v_no_tin_doubled := false;
  END IF;

  v_wht_minor := ((p_amount_gross_minor * v_effective_bps) + 5000) / 10000;
  v_net_minor := p_amount_gross_minor - v_wht_minor;
  v_booked_ngn_net := public.convert_minor_to_ngn_minor(v_net_minor, v_currency, v_fx);
  v_requires_owner := (v_booked_ngn_gross >= v_gov.owner_approval_threshold_ngn_minor);

  INSERT INTO public.expenditure_requests (
    title,
    description,
    payout_category,
    order_id,
    supplier_id,
    payee_type,
    payee_name,
    payee_tin,
    payee_rc_number,
    payee_bank_name,
    payee_account_number,
    payee_account_name,
    vendor_invoice_number,
    vendor_nrs_irn,
    due_date,
    currency,
    amount_gross_minor,
    fx_rate_to_ngn_scaled,
    booked_ngn_gross_minor,
    wht_category,
    wht_rate_bps,
    wht_no_tin_doubled,
    wht_amount_minor,
    wht_exemption_reason,
    net_payout_minor,
    booked_ngn_net_minor,
    wht_remittance_status,
    requires_owner_approval,
    status,
    created_by
  )
  VALUES (
    trim(p_title),
    trim(COALESCE(p_description, '')),
    p_payout_category,
    p_order_id,
    p_supplier_id,
    p_payee_type,
    v_clean_payee,
    v_clean_tin,
    NULLIF(trim(COALESCE(p_payee_rc_number, '')), ''),
    trim(COALESCE(p_payee_bank_name, '')),
    trim(COALESCE(p_payee_account_number, '')),
    trim(COALESCE(p_payee_account_name, '')),
    NULLIF(trim(COALESCE(p_vendor_invoice_number, '')), ''),
    NULLIF(trim(COALESCE(p_vendor_nrs_irn, '')), ''),
    p_due_date,
    v_currency,
    p_amount_gross_minor,
    v_fx,
    v_booked_ngn_gross,
    p_wht_category,
    v_effective_bps,
    v_no_tin_doubled,
    v_wht_minor,
    trim(COALESCE(p_wht_exemption_reason, '')),
    v_net_minor,
    v_booked_ngn_net,
    CASE WHEN v_wht_minor > 0 THEN 'pending' ELSE 'not_applicable' END,
    v_requires_owner,
    'pending_approval',
    v_actor
  )
  RETURNING * INTO v_created;

  PERFORM public.write_audit_log(
    'create_expenditure_request',
    'expenditure_requests',
    v_created.id,
    NULL,
    jsonb_build_object(
      'reference', v_created.reference,
      'payout_category', v_created.payout_category,
      'order_id', v_created.order_id,
      'currency', v_created.currency,
      'amount_gross_minor', v_created.amount_gross_minor,
      'wht_rate_bps', v_created.wht_rate_bps,
      'wht_no_tin_doubled', v_created.wht_no_tin_doubled,
      'net_payout_minor', v_created.net_payout_minor,
      'requires_owner_approval', v_created.requires_owner_approval
    ),
    '{}'::jsonb
  );

  RETURN v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.create_expenditure_request(
  text, text, text, uuid, uuid, text, text, text, text, text, text, text, text, text, date, text, bigint, bigint, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_expenditure_request(
  text, text, text, uuid, uuid, text, text, text, text, text, text, text, text, text, date, text, bigint, bigint, text, text
) TO authenticated;

-- ---------------------------------------------------------------------------
-- 12. RPC 3: Approve Expenditure Request (Enforces Separation of Duties + Live Owner Threshold)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_expenditure_request(
  p_request_id uuid,
  p_note text DEFAULT ''
)
RETURNS public.expenditure_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_is_owner boolean := public.has_staff_role(ARRAY['owner']);
  v_bill public.expenditure_requests;
  v_gov public.finance_governance_settings;
  v_updated public.expenditure_requests;
  v_needs_owner boolean;
  v_self_approved boolean := false;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'finance']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Finance can approve payout bills.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_bill FROM public.expenditure_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expenditure bill not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_bill.status <> 'pending_approval' THEN
    RAISE EXCEPTION 'Only bills in pending_approval status can be approved (current: %).', v_bill.status
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_gov FROM public.finance_governance_settings WHERE id = 1;

  -- Enforce Separation of Duties: creator cannot approve their own bill unless Owner
  IF v_bill.created_by = v_actor THEN
    IF NOT v_is_owner THEN
      RAISE EXCEPTION 'Separation of duties violation: you cannot approve a payout bill that you created. Have Finance or the Owner approve it.'
        USING ERRCODE = '42501';
    END IF;
    v_self_approved := true;
  END IF;

  -- Enforce live Owner-only high-value threshold (default NGN 1,000,000, configurable by Owner)
  v_needs_owner := v_bill.requires_owner_approval
    OR (v_bill.booked_ngn_gross_minor >= v_gov.owner_approval_threshold_ngn_minor);

  IF v_needs_owner AND NOT v_is_owner THEN
    RAISE EXCEPTION 'This bill meets or exceeds the Owner approval threshold (NGN % equivalent). Only the Owner can approve it.',
      (v_gov.owner_approval_threshold_ngn_minor / 100)
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.expenditure_requests
  SET
    status = 'approved',
    requires_owner_approval = v_needs_owner,
    approved_by = v_actor,
    approved_at = timezone('utc', now()),
    approval_note = NULLIF(trim(COALESCE(p_note, '')), ''),
    owner_self_approved = v_self_approved
  WHERE id = p_request_id
  RETURNING * INTO v_updated;

  PERFORM public.write_audit_log(
    'approve_expenditure_request',
    'expenditure_requests',
    p_request_id,
    jsonb_build_object('status', v_bill.status),
    jsonb_build_object(
      'status', v_updated.status,
      'owner_self_approved', v_self_approved,
      'requires_owner_approval', v_needs_owner
    ),
    jsonb_build_object('note', trim(COALESCE(p_note, '')))
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_expenditure_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_expenditure_request(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 13. RPC 4: Reject Expenditure Request (Mandatory Reason)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reject_expenditure_request(
  p_request_id uuid,
  p_reason text
)
RETURNS public.expenditure_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_bill public.expenditure_requests;
  v_updated public.expenditure_requests;
  v_clean_reason text := trim(COALESCE(p_reason, ''));
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'finance']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Finance can reject payout bills.'
      USING ERRCODE = '42501';
  END IF;

  IF char_length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'Provide a clear rejection reason (at least 5 characters).' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_bill FROM public.expenditure_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expenditure bill not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_bill.status <> 'pending_approval' THEN
    RAISE EXCEPTION 'Only pending_approval bills can be rejected (current: %).', v_bill.status
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.expenditure_requests
  SET
    status = 'rejected',
    rejected_by = v_actor,
    rejected_at = timezone('utc', now()),
    rejection_reason = v_clean_reason,
    wht_remittance_status = 'not_applicable'
  WHERE id = p_request_id
  RETURNING * INTO v_updated;

  PERFORM public.write_audit_log(
    'reject_expenditure_request',
    'expenditure_requests',
    p_request_id,
    jsonb_build_object('status', v_bill.status),
    jsonb_build_object('status', v_updated.status),
    jsonb_build_object('reason', v_clean_reason)
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.reject_expenditure_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_expenditure_request(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 14. RPC 5: Record Disbursement (Owner / Finance ONLY, Row-Locked, FX Gain/Loss, WHT Due Date)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_expenditure_payment(
  p_request_id uuid,
  p_amount_minor bigint,
  p_settlement_fx_rate_to_ngn_scaled bigint,
  p_payment_method text,
  p_payment_reference text,
  p_idempotency_key text,
  p_source_bank_account_label text DEFAULT '',
  p_notes text DEFAULT '',
  p_paid_at timestamptz DEFAULT NULL
)
RETURNS public.expenditure_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_bill public.expenditure_requests;
  v_gov public.finance_governance_settings;
  v_doc_count integer := 0;
  v_fx bigint;
  v_paid_ts timestamptz := COALESCE(p_paid_at, timezone('utc', now()));
  v_booked_ngn_share bigint;
  v_settlement_ngn bigint;
  v_fx_diff bigint;
  v_new_total_paid bigint;
  v_new_status text;
  v_wht_due date;
  v_payment public.expenditure_payments;
BEGIN
  -- Strictly Finance & Owner can release cash/record bank disbursements
  IF NOT public.has_staff_role(ARRAY['owner', 'finance']) THEN
    RAISE EXCEPTION 'Only Owner or Finance Officers can record bank disbursements.'
      USING ERRCODE = '42501';
  END IF;

  IF p_amount_minor IS NULL OR p_amount_minor <= 0 THEN
    RAISE EXCEPTION 'Disbursement amount must be greater than zero.' USING ERRCODE = '22023';
  END IF;

  IF char_length(trim(COALESCE(p_payment_reference, ''))) < 3 THEN
    RAISE EXCEPTION 'A bank transfer or wire reference (at least 3 characters) is required.' USING ERRCODE = '22023';
  END IF;

  IF char_length(trim(COALESCE(p_idempotency_key, ''))) < 8 THEN
    RAISE EXCEPTION 'Valid idempotency key is required.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_bill FROM public.expenditure_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expenditure bill not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_bill.status NOT IN ('approved', 'partially_paid') THEN
    RAISE EXCEPTION 'Cannot disburse against a bill in % status. Bill must be approved first.', v_bill.status
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_gov FROM public.finance_governance_settings WHERE id = 1;
  IF v_gov.require_proof_for_disbursement THEN
    SELECT count(*)::integer INTO v_doc_count
    FROM public.expenditure_documents
    WHERE request_id = p_request_id;
    IF v_doc_count = 0 THEN
      RAISE EXCEPTION 'Finance Governance requires at least one supporting invoice/proforma document attached before disbursement.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Hard mathematical overpayment lock
  IF (v_bill.amount_paid_minor + p_amount_minor) > v_bill.net_payout_minor THEN
    RAISE EXCEPTION 'Overpayment blocked: remaining net balance is % minor units, cannot disburse %.',
      (v_bill.net_payout_minor - v_bill.amount_paid_minor), p_amount_minor
      USING ERRCODE = '22023';
  END IF;

  v_fx := CASE
    WHEN v_bill.currency = 'NGN' THEN 10000
    ELSE COALESCE(p_settlement_fx_rate_to_ngn_scaled, v_bill.fx_rate_to_ngn_scaled)
  END;

  IF v_bill.currency <> 'NGN' AND v_fx <= 0 THEN
    RAISE EXCEPTION 'A positive settlement FX rate to NGN is required for % disbursements.', v_bill.currency
      USING ERRCODE = '22023';
  END IF;

  v_booked_ngn_share := public.convert_minor_to_ngn_minor(p_amount_minor, v_bill.currency, v_bill.fx_rate_to_ngn_scaled);
  v_settlement_ngn := public.convert_minor_to_ngn_minor(p_amount_minor, v_bill.currency, v_fx);
  v_fx_diff := v_settlement_ngn - v_booked_ngn_share;

  INSERT INTO public.expenditure_payments (
    request_id,
    idempotency_key,
    currency,
    amount_minor,
    settlement_fx_rate_to_ngn_scaled,
    booked_ngn_share_minor,
    settlement_ngn_minor,
    realized_fx_diff_minor,
    payment_method,
    payment_reference,
    source_bank_account_label,
    paid_at,
    paid_by,
    notes
  )
  VALUES (
    p_request_id,
    trim(p_idempotency_key),
    v_bill.currency,
    p_amount_minor,
    v_fx,
    v_booked_ngn_share,
    v_settlement_ngn,
    v_fx_diff,
    p_payment_method,
    trim(p_payment_reference),
    trim(COALESCE(p_source_bank_account_label, '')),
    v_paid_ts,
    v_actor,
    trim(COALESCE(p_notes, ''))
  )
  RETURNING * INTO v_payment;

  v_new_total_paid := v_bill.amount_paid_minor + p_amount_minor;
  v_new_status := CASE
    WHEN v_new_total_paid >= v_bill.net_payout_minor THEN 'paid'
    ELSE 'partially_paid'
  END;

  -- WHT statutory remittance deadline: 21st day of the month following payment
  v_wht_due := CASE
    WHEN v_bill.wht_amount_minor > 0 AND v_bill.wht_due_date IS NULL
    THEN (date_trunc('month', v_paid_ts AT TIME ZONE 'UTC')::date + INTERVAL '1 month' + INTERVAL '20 days')::date
    ELSE v_bill.wht_due_date
  END;

  UPDATE public.expenditure_requests
  SET
    amount_paid_minor = v_new_total_paid,
    status = v_new_status,
    wht_due_date = v_wht_due
  WHERE id = p_request_id;

  PERFORM public.write_audit_log(
    'record_expenditure_payment',
    'expenditure_payments',
    v_payment.id,
    jsonb_build_object('bill_status', v_bill.status, 'amount_paid_minor', v_bill.amount_paid_minor),
    jsonb_build_object(
      'bill_status', v_new_status,
      'amount_paid_minor', v_new_total_paid,
      'disbursed_minor', p_amount_minor,
      'realized_fx_diff_minor', v_fx_diff,
      'payment_reference', v_payment.payment_reference
    ),
    jsonb_build_object('request_id', p_request_id)
  );

  RETURN v_payment;
END;
$$;

REVOKE ALL ON FUNCTION public.record_expenditure_payment(
  uuid, bigint, bigint, text, text, text, text, text, timestamptz
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_expenditure_payment(
  uuid, bigint, bigint, text, text, text, text, text, timestamptz
) TO authenticated;

-- ---------------------------------------------------------------------------
-- 15. RPC 6: Void Disbursement (Owner / Finance ONLY, Recalculates Bill Balance)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.void_expenditure_payment(
  p_payment_id uuid,
  p_reason text
)
RETURNS public.expenditure_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_payment public.expenditure_payments;
  v_bill public.expenditure_requests;
  v_clean_reason text := trim(COALESCE(p_reason, ''));
  v_recalc_paid bigint := 0;
  v_new_status text;
  v_updated public.expenditure_payments;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'finance']) THEN
    RAISE EXCEPTION 'Only Owner or Finance Officers can void disbursements.' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'Provide a clear reason (at least 5 characters) to void a disbursement.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_payment FROM public.expenditure_payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Disbursement record not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_payment.is_voided THEN
    RAISE EXCEPTION 'This disbursement is already voided.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_bill FROM public.expenditure_requests WHERE id = v_payment.request_id FOR UPDATE;

  IF v_bill.wht_remittance_status = 'remitted' AND NOT public.has_staff_role(ARRAY['owner']) THEN
    RAISE EXCEPTION 'WHT has already been remitted for this bill. Only the Owner can void a disbursement after WHT remittance.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.expenditure_payments
  SET
    is_voided = true,
    voided_by = v_actor,
    voided_at = timezone('utc', now()),
    void_reason = v_clean_reason
  WHERE id = p_payment_id
  RETURNING * INTO v_updated;

  SELECT COALESCE(sum(amount_minor), 0)::bigint
  INTO v_recalc_paid
  FROM public.expenditure_payments
  WHERE request_id = v_bill.id
    AND is_voided = false;

  v_new_status := CASE
    WHEN v_recalc_paid >= v_bill.net_payout_minor THEN 'paid'
    WHEN v_recalc_paid > 0 THEN 'partially_paid'
    ELSE 'approved'
  END;

  UPDATE public.expenditure_requests
  SET
    amount_paid_minor = v_recalc_paid,
    status = v_new_status,
    wht_due_date = CASE
      WHEN v_recalc_paid = 0 AND wht_remittance_status = 'pending' THEN NULL
      ELSE wht_due_date
    END
  WHERE id = v_bill.id;

  PERFORM public.write_audit_log(
    'void_expenditure_payment',
    'expenditure_payments',
    p_payment_id,
    jsonb_build_object('is_voided', false, 'bill_paid_minor', v_bill.amount_paid_minor),
    jsonb_build_object('is_voided', true, 'bill_paid_minor', v_recalc_paid, 'bill_status', v_new_status),
    jsonb_build_object('reason', v_clean_reason, 'request_id', v_bill.id)
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.void_expenditure_payment(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_expenditure_payment(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 16. RPC 7: Void Expenditure Request (Blocked if Active Payments Exist)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.void_expenditure_request(
  p_request_id uuid,
  p_reason text
)
RETURNS public.expenditure_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_bill public.expenditure_requests;
  v_active_payments integer := 0;
  v_clean_reason text := trim(COALESCE(p_reason, ''));
  v_updated public.expenditure_requests;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'finance']) THEN
    RAISE EXCEPTION 'Only Owner or Finance Officers can void payout bills.' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'Provide a clear reason (at least 5 characters) to void a bill.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_bill FROM public.expenditure_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expenditure bill not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_bill.status IN ('voided', 'rejected') THEN
    RAISE EXCEPTION 'Bill is already closed (%).', v_bill.status USING ERRCODE = '22023';
  END IF;

  SELECT count(*)::integer INTO v_active_payments
  FROM public.expenditure_payments
  WHERE request_id = p_request_id
    AND is_voided = false;

  IF v_active_payments > 0 THEN
    RAISE EXCEPTION 'Cannot void a bill that still has % active disbursement(s). Void the disbursement(s) first.', v_active_payments
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.expenditure_requests
  SET
    status = 'voided',
    voided_by = v_actor,
    voided_at = timezone('utc', now()),
    void_reason = v_clean_reason,
    wht_remittance_status = 'not_applicable'
  WHERE id = p_request_id
  RETURNING * INTO v_updated;

  PERFORM public.write_audit_log(
    'void_expenditure_request',
    'expenditure_requests',
    p_request_id,
    jsonb_build_object('status', v_bill.status),
    jsonb_build_object('status', 'voided'),
    jsonb_build_object('reason', v_clean_reason)
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.void_expenditure_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_expenditure_request(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 17. RPC 8: Record WHT Remittance to NRS/FIRS (Owner / Finance ONLY)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_wht_remittance(
  p_request_id uuid,
  p_remittance_reference text,
  p_remitted_at timestamptz DEFAULT NULL
)
RETURNS public.expenditure_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_bill public.expenditure_requests;
  v_clean_ref text := trim(COALESCE(p_remittance_reference, ''));
  v_updated public.expenditure_requests;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'finance']) THEN
    RAISE EXCEPTION 'Only Owner or Finance Officers can record WHT remittances.' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_clean_ref) < 3 THEN
    RAISE EXCEPTION 'Enter the official NRS/FIRS WHT remittance receipt reference.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_bill FROM public.expenditure_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expenditure bill not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_bill.wht_amount_minor <= 0 OR v_bill.status IN ('rejected', 'voided') THEN
    RAISE EXCEPTION 'No remittable WHT applies to this bill.' USING ERRCODE = '22023';
  END IF;

  IF v_bill.amount_paid_minor <= 0 THEN
    RAISE EXCEPTION 'WHT is remitted after disbursement/settlement has occurred.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.expenditure_requests
  SET
    wht_remittance_status = 'remitted',
    wht_remitted_at = COALESCE(p_remitted_at, timezone('utc', now())),
    wht_remittance_reference = v_clean_ref
  WHERE id = p_request_id
  RETURNING * INTO v_updated;

  PERFORM public.write_audit_log(
    'record_wht_remittance',
    'expenditure_requests',
    p_request_id,
    jsonb_build_object('wht_remittance_status', v_bill.wht_remittance_status),
    jsonb_build_object(
      'wht_remittance_status', 'remitted',
      'wht_remittance_reference', v_clean_ref,
      'wht_amount_minor', v_bill.wht_amount_minor
    ),
    '{}'::jsonb
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.record_wht_remittance(uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_wht_remittance(uuid, text, timestamptz) TO authenticated;

-- ---------------------------------------------------------------------------
-- 18. RPC 9: Attach Private Cloudinary Proof Document to an Expenditure Bill
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.attach_expenditure_document(
  p_request_id uuid,
  p_payment_id uuid,
  p_doc_kind text,
  p_cloudinary_public_id text,
  p_cloudinary_resource_type text,
  p_original_filename text,
  p_mime_type text,
  p_byte_size bigint
)
RETURNS public.expenditure_documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_doc public.expenditure_documents;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'finance']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Finance can attach AP proof documents.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.expenditure_requests WHERE id = p_request_id) THEN
    RAISE EXCEPTION 'Expenditure bill not found.' USING ERRCODE = 'P0002';
  END IF;

  IF trim(COALESCE(p_cloudinary_public_id, '')) NOT LIKE 'besideshop/expenditure_document/%' THEN
    RAISE EXCEPTION 'Invalid expenditure document storage path.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.expenditure_documents (
    request_id,
    payment_id,
    doc_kind,
    cloudinary_public_id,
    cloudinary_resource_type,
    original_filename,
    mime_type,
    byte_size,
    uploaded_by
  )
  VALUES (
    p_request_id,
    p_payment_id,
    p_doc_kind,
    trim(p_cloudinary_public_id),
    p_cloudinary_resource_type,
    trim(p_original_filename),
    trim(p_mime_type),
    p_byte_size,
    v_actor
  )
  RETURNING * INTO v_doc;

  PERFORM public.write_audit_log(
    'attach_expenditure_document',
    'expenditure_documents',
    v_doc.id,
    NULL,
    jsonb_build_object('request_id', p_request_id, 'doc_kind', p_doc_kind, 'filename', v_doc.original_filename),
    '{}'::jsonb
  );

  RETURN v_doc;
END;
$$;

REVOKE ALL ON FUNCTION public.attach_expenditure_document(
  uuid, uuid, text, text, text, text, text, bigint
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attach_expenditure_document(
  uuid, uuid, text, text, text, text, text, bigint
) TO authenticated;
