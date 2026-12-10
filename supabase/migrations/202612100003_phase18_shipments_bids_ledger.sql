-- BesideShop Phase 18 (ERP Phases 4 & 5):
-- 1. Master Shipment Consolidation, CBM/Weight/FOB Landed Cost Apportionment & Import Clearance Demurrage Control
-- 2. Staff-Only Supplier Bid Comparison Matrix (side-by-side factory quotes -> 1-click winning bid -> supplier_quote_costs)
-- 3. Immutable Double-Entry Multi-Currency General Ledger (INITIALLY DEFERRED zero-sum constraint trigger per currency,
--    append-only postings, journal reversals, monthly period locks, and idempotent auto-sync from confirmed payments & AP)
--
-- Financial & security guarantees enforced directly inside PostgreSQL:
-- - Zero floats/decimals: all money in integer bigint minor units, CBM in milli-CBM (bigint), weight in grams (bigint).
-- - Strict staff-only RLS on every table using cached (SELECT public.has_staff_role(...)) / (SELECT public.is_active_staff()).
-- - Zero direct write grants on ledger_accounts, ledger_journals, ledger_postings, ledger_period_locks.
-- - INITIALLY DEFERRED constraint trigger mathematically guarantees SUM(amount_minor) = 0 per currency on every journal.
-- - Append-only triggers block UPDATE/DELETE on posted ledger journals & postings.

CREATE SEQUENCE IF NOT EXISTS public.shipment_ref_seq START 100001;
CREATE SEQUENCE IF NOT EXISTS public.journal_ref_seq START 100001;

-- ===========================================================================
-- PART 1: MASTER SHIPMENTS, CONSOLIDATION, IMPORT CLEARANCE & LANDED COST
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.master_shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE DEFAULT ('BS-SHP-' || nextval('public.shipment_ref_seq')::text),
  title text NOT NULL CHECK (char_length(trim(title)) >= 3),
  shipping_mode text NOT NULL CHECK (shipping_mode IN ('air', 'sea_fcl', 'sea_lcl', 'courier')),
  origin_country text NOT NULL DEFAULT '',
  origin_port_or_hub text NOT NULL DEFAULT '',
  destination_port text NOT NULL DEFAULT 'Lagos',
  carrier_name text NOT NULL DEFAULT '',
  vessel_or_flight text NOT NULL DEFAULT '',
  master_bill_or_awb text NOT NULL DEFAULT '',
  container_number text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'consolidating'
    CHECK (status IN (
      'consolidating',
      'departed_origin',
      'in_transit',
      'arrived_nigeria',
      'customs_clearance',
      'released',
      'delivered'
    )),
  etd_date date,
  eta_date date,
  berth_arrival_at timestamptz,
  terminal_name text NOT NULL DEFAULT '',
  terminal_free_days integer NOT NULL DEFAULT 3 CHECK (terminal_free_days >= 0 AND terminal_free_days <= 60),
  detention_free_days integer NOT NULL DEFAULT 7 CHECK (detention_free_days >= 0 AND detention_free_days <= 90),

  -- Nigeria Import Clearance & Regulatory Checklist
  form_m_number text NOT NULL DEFAULT '',
  paar_number text NOT NULL DEFAULT '',
  customs_sgd_number text NOT NULL DEFAULT '',
  hs_codes_verified boolean NOT NULL DEFAULT false,
  ccvo_ready boolean NOT NULL DEFAULT false,
  marine_insurance_ready boolean NOT NULL DEFAULT false,
  soncap_status text NOT NULL DEFAULT 'not_required'
    CHECK (soncap_status IN ('not_required', 'pending', 'cleared')),
  nafdac_status text NOT NULL DEFAULT 'not_required'
    CHECK (nafdac_status IN ('not_required', 'pending', 'cleared')),

  -- Pooled shipment-level landed cost buckets (NGN minor units)
  freight_pool_ngn_minor bigint NOT NULL DEFAULT 0 CHECK (freight_pool_ngn_minor >= 0),
  duty_clearing_pool_ngn_minor bigint NOT NULL DEFAULT 0 CHECK (duty_clearing_pool_ngn_minor >= 0),
  freight_allocation_driver text NOT NULL DEFAULT 'cbm'
    CHECK (freight_allocation_driver IN ('cbm', 'weight', 'fob_value', 'equal')),
  duty_allocation_driver text NOT NULL DEFAULT 'fob_value'
    CHECK (duty_allocation_driver IN ('fob_value', 'cbm', 'weight', 'equal')),
  last_allocated_at timestamptz,
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.shipment_order_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL REFERENCES public.master_shipments (id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE RESTRICT,
  -- Integer physical dimensions (zero floats): 1.250 CBM = 1250 milli-CBM; 45.5 kg = 45500 grams
  cbm_milli bigint NOT NULL DEFAULT 0 CHECK (cbm_milli >= 0),
  weight_grams bigint NOT NULL DEFAULT 0 CHECK (weight_grams >= 0),
  fob_value_ngn_minor bigint NOT NULL DEFAULT 0 CHECK (fob_value_ngn_minor >= 0),
  hs_code text NOT NULL DEFAULT '',
  allocated_freight_ngn_minor bigint NOT NULL DEFAULT 0 CHECK (allocated_freight_ngn_minor >= 0),
  allocated_duty_clearing_ngn_minor bigint NOT NULL DEFAULT 0 CHECK (allocated_duty_clearing_ngn_minor >= 0),
  allocated_total_ngn_minor bigint NOT NULL DEFAULT 0 CHECK (allocated_total_ngn_minor >= 0),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (shipment_id, order_id)
);

-- ===========================================================================
-- PART 2: STAFF-ONLY SUPPLIER BID COMPARISON MATRIX
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.supplier_bids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.requests (id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers (id) ON DELETE RESTRICT,
  currency char(3) NOT NULL DEFAULT 'USD' CHECK (currency IN ('NGN', 'USD', 'CNY', 'GBP', 'EUR')),
  unit_cost_minor bigint NOT NULL CHECK (unit_cost_minor > 0),
  total_cost_minor bigint NOT NULL CHECK (total_cost_minor > 0),
  fx_rate_to_ngn_scaled bigint NOT NULL DEFAULT 10000 CHECK (fx_rate_to_ngn_scaled > 0),
  ngn_equivalent_minor bigint NOT NULL CHECK (ngn_equivalent_minor > 0),
  moq integer NOT NULL DEFAULT 1 CHECK (moq >= 1),
  lead_time_days integer NOT NULL DEFAULT 14 CHECK (lead_time_days >= 1 AND lead_time_days <= 365),
  incoterm text NOT NULL DEFAULT 'EXW' CHECK (incoterm IN ('EXW', 'FOB', 'CIF', 'DDP', 'LOCAL')),
  quality_tier text NOT NULL DEFAULT 'Standard',
  notes text NOT NULL DEFAULT '',
  is_selected boolean NOT NULL DEFAULT false,
  selected_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  selected_at timestamptz,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_supplier_bid_ngn_fx CHECK (currency <> 'NGN' OR fx_rate_to_ngn_scaled = 10000)
);

-- ===========================================================================
-- PART 3: IMMUTABLE DOUBLE-ENTRY MULTI-CURRENCY GENERAL LEDGER
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.ledger_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (char_length(trim(code)) >= 3),
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  account_type text NOT NULL CHECK (account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense')),
  currency_code char(3) NOT NULL CHECK (currency_code IN ('NGN', 'USD', 'CNY', 'GBP', 'EUR')),
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT ledger_accounts_id_currency_unique UNIQUE (id, currency_code)
);

CREATE TABLE IF NOT EXISTS public.ledger_period_locks (
  period_ym char(7) PRIMARY KEY CHECK (period_ym ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  locked_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  lock_note text NOT NULL DEFAULT '',
  locked_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.ledger_journals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_number text NOT NULL UNIQUE DEFAULT ('BS-JRN-' || nextval('public.journal_ref_seq')::text),
  idempotency_key text NOT NULL UNIQUE CHECK (char_length(trim(idempotency_key)) >= 6),
  entry_date date NOT NULL DEFAULT (timezone('utc', now()))::date,
  description text NOT NULL CHECK (char_length(trim(description)) >= 3),
  source_type text NOT NULL DEFAULT 'manual'
    CHECK (source_type IN ('manual', 'customer_payment', 'ap_disbursement', 'reversal', 'adjustment')),
  source_id uuid,
  reversed_journal_id uuid REFERENCES public.ledger_journals (id) ON DELETE RESTRICT,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  posted_by uuid REFERENCES auth.users (id) ON DELETE RESTRICT,
  posted_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.ledger_postings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id uuid NOT NULL REFERENCES public.ledger_journals (id) ON DELETE RESTRICT,
  account_id uuid NOT NULL REFERENCES public.ledger_accounts (id) ON DELETE RESTRICT,
  currency_code char(3) NOT NULL CHECK (currency_code IN ('NGN', 'USD', 'CNY', 'GBP', 'EUR')),
  -- Signed minor units: positive = Debit, negative = Credit. Must sum to 0 per currency within each journal.
  amount_minor bigint NOT NULL CHECK (amount_minor <> 0),
  line_memo text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_ledger_posting_account_currency
    FOREIGN KEY (account_id, currency_code)
    REFERENCES public.ledger_accounts (id, currency_code)
);

-- Seed Standard BesideShop Multi-Currency Chart of Accounts
INSERT INTO public.ledger_accounts (code, name, account_type, currency_code, is_system)
VALUES
  ('1010-NGN', 'Cash at Bank (NGN)', 'asset', 'NGN', true),
  ('1010-USD', 'Domiciliary Bank Account (USD)', 'asset', 'USD', true),
  ('1010-CNY', 'RMB Settlement Account (CNY)', 'asset', 'CNY', true),
  ('1100-NGN', 'Accounts Receivable - Customers (NGN)', 'asset', 'NGN', true),
  ('1200-NGN', 'Goods in Transit & Supplier Prepayments (NGN)', 'asset', 'NGN', true),
  ('2010-NGN', 'Accounts Payable - Local Vendors (NGN)', 'liability', 'NGN', true),
  ('2010-USD', 'Accounts Payable - Foreign Suppliers (USD)', 'liability', 'USD', true),
  ('2010-CNY', 'Accounts Payable - Foreign Suppliers (CNY)', 'liability', 'CNY', true),
  ('2100-NGN', 'Customer Deposits & Deferred Revenue (NGN)', 'liability', 'NGN', true),
  ('2200-NGN', 'Output VAT Payable - NRS (NGN)', 'liability', 'NGN', true),
  ('2210-NGN', 'Withholding Tax (WHT) Payable - NRS (NGN)', 'liability', 'NGN', true),
  ('3010-NGN', 'Owner Capital & Retained Earnings (NGN)', 'equity', 'NGN', true),
  ('4010-NGN', 'Procurement & Sourcing Revenue (NGN)', 'revenue', 'NGN', true),
  ('4020-NGN', 'Sourcing Service Fee Revenue (NGN)', 'revenue', 'NGN', true),
  ('4090-NGN', 'Realized FX Gain (NGN)', 'revenue', 'NGN', true),
  ('5010-NGN', 'Cost of Goods Sourced - Factories (NGN)', 'expense', 'NGN', true),
  ('5020-NGN', 'International Air & Sea Freight (NGN)', 'expense', 'NGN', true),
  ('5030-NGN', 'Customs Duty & Port Clearing (NGN)', 'expense', 'NGN', true),
  ('5040-NGN', 'QC Inspection & Local Delivery (NGN)', 'expense', 'NGN', true),
  ('5090-NGN', 'Realized FX Loss (NGN)', 'expense', 'NGN', true),
  ('6010-NGN', 'Staff & Operating Overhead (NGN)', 'expense', 'NGN', true)
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Updated-At Triggers
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_master_shipments_updated_at ON public.master_shipments;
CREATE TRIGGER trg_master_shipments_updated_at
  BEFORE UPDATE ON public.master_shipments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_shipment_allocations_updated_at ON public.shipment_order_allocations;
CREATE TRIGGER trg_shipment_allocations_updated_at
  BEFORE UPDATE ON public.shipment_order_allocations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_supplier_bids_updated_at ON public.supplier_bids;
CREATE TRIGGER trg_supplier_bids_updated_at
  BEFORE UPDATE ON public.supplier_bids
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_ledger_accounts_updated_at ON public.ledger_accounts;
CREATE TRIGGER trg_ledger_accounts_updated_at
  BEFORE UPDATE ON public.ledger_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_ledger_period_locks_updated_at ON public.ledger_period_locks;
CREATE TRIGGER trg_ledger_period_locks_updated_at
  BEFORE UPDATE ON public.ledger_period_locks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Double-Entry Zero-Sum Deferred Constraint Trigger + Immutability Triggers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_ledger_journal_zero_sum()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_line_count integer;
  v_bad_currency text;
BEGIN
  SELECT count(*)::integer INTO v_line_count
  FROM public.ledger_postings
  WHERE journal_id = NEW.id;

  IF v_line_count < 2 THEN
    RAISE EXCEPTION 'Double-entry invariant violated: journal % must contain at least 2 posting lines.', NEW.journal_number
      USING ERRCODE = '23514';
  END IF;

  SELECT p.currency_code INTO v_bad_currency
  FROM public.ledger_postings p
  WHERE p.journal_id = NEW.id
  GROUP BY p.currency_code
  HAVING sum(p.amount_minor) <> 0
  LIMIT 1;

  IF v_bad_currency IS NOT NULL THEN
    RAISE EXCEPTION 'Double-entry invariant violated: postings in currency % do not sum to zero in journal %.', v_bad_currency, NEW.journal_number
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ledger_journal_zero_sum ON public.ledger_journals;
CREATE CONSTRAINT TRIGGER trg_ledger_journal_zero_sum
  AFTER INSERT ON public.ledger_journals
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_ledger_journal_zero_sum();

CREATE OR REPLACE FUNCTION public.block_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Ledger journals and postings are strictly append-only. Post a reversing journal entry instead.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_ledger_journals_append_only ON public.ledger_journals;
CREATE TRIGGER trg_ledger_journals_append_only
  BEFORE UPDATE OR DELETE ON public.ledger_journals
  FOR EACH ROW EXECUTE FUNCTION public.block_ledger_mutation();

DROP TRIGGER IF EXISTS trg_ledger_postings_append_only ON public.ledger_postings;
CREATE TRIGGER trg_ledger_postings_append_only
  BEFORE UPDATE OR DELETE ON public.ledger_postings
  FOR EACH ROW EXECUTE FUNCTION public.block_ledger_mutation();

-- ---------------------------------------------------------------------------
-- Indexes (all FK columns + hot queries)
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_master_shipments_status_eta
  ON public.master_shipments (status, eta_date ASC);

CREATE INDEX IF NOT EXISTS idx_master_shipments_created_by
  ON public.master_shipments (created_by)
  WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_shipment_allocations_shipment
  ON public.shipment_order_allocations (shipment_id);

CREATE INDEX IF NOT EXISTS idx_shipment_allocations_order
  ON public.shipment_order_allocations (order_id);

CREATE INDEX IF NOT EXISTS idx_supplier_bids_request
  ON public.supplier_bids (request_id, ngn_equivalent_minor ASC);

CREATE INDEX IF NOT EXISTS idx_supplier_bids_supplier
  ON public.supplier_bids (supplier_id);

CREATE INDEX IF NOT EXISTS idx_supplier_bids_created_by
  ON public.supplier_bids (created_by)
  WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ledger_journals_entry_date
  ON public.ledger_journals (entry_date DESC, posted_at DESC);

CREATE INDEX IF NOT EXISTS idx_ledger_journals_source
  ON public.ledger_journals (source_type, source_id)
  WHERE source_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ledger_journals_reversed
  ON public.ledger_journals (reversed_journal_id)
  WHERE reversed_journal_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ledger_postings_journal
  ON public.ledger_postings (journal_id);

CREATE INDEX IF NOT EXISTS idx_ledger_postings_account
  ON public.ledger_postings (account_id, currency_code);

CREATE INDEX IF NOT EXISTS idx_ledger_period_locks_locked_by
  ON public.ledger_period_locks (locked_by);

-- ---------------------------------------------------------------------------
-- Strict Staff-Only RLS & Least-Privilege Grants
-- ---------------------------------------------------------------------------
ALTER TABLE public.master_shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_order_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_period_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_postings ENABLE ROW LEVEL SECURITY;

-- Shipments: all active staff can read; owner/admin/sourcing_agent can manage
DROP POLICY IF EXISTS master_shipments_staff_select ON public.master_shipments;
CREATE POLICY master_shipments_staff_select ON public.master_shipments
  FOR SELECT TO authenticated
  USING ((SELECT public.is_active_staff()));

DROP POLICY IF EXISTS master_shipments_ops_write ON public.master_shipments;
CREATE POLICY master_shipments_ops_write ON public.master_shipments
  FOR ALL TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent'])))
  WITH CHECK ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent'])));

DROP POLICY IF EXISTS shipment_allocations_staff_select ON public.shipment_order_allocations;
CREATE POLICY shipment_allocations_staff_select ON public.shipment_order_allocations
  FOR SELECT TO authenticated
  USING ((SELECT public.is_active_staff()));

DROP POLICY IF EXISTS shipment_allocations_ops_write ON public.shipment_order_allocations;
CREATE POLICY shipment_allocations_ops_write ON public.shipment_order_allocations
  FOR ALL TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent'])))
  WITH CHECK ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent'])));

-- Supplier Bids: strictly hidden from customers and support/compliance (owner, admin, sourcing_agent, finance only)
DROP POLICY IF EXISTS supplier_bids_staff_select ON public.supplier_bids;
CREATE POLICY supplier_bids_staff_select ON public.supplier_bids
  FOR SELECT TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'finance'])));

DROP POLICY IF EXISTS supplier_bids_sourcing_write ON public.supplier_bids;
CREATE POLICY supplier_bids_sourcing_write ON public.supplier_bids
  FOR ALL TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent'])))
  WITH CHECK ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent'])));

-- General Ledger: strictly owner, admin, finance SELECT only (zero direct writes; all writes via RPCs!)
DROP POLICY IF EXISTS ledger_accounts_select ON public.ledger_accounts;
CREATE POLICY ledger_accounts_select ON public.ledger_accounts
  FOR SELECT TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'finance'])));

DROP POLICY IF EXISTS ledger_period_locks_select ON public.ledger_period_locks;
CREATE POLICY ledger_period_locks_select ON public.ledger_period_locks
  FOR SELECT TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'finance'])));

DROP POLICY IF EXISTS ledger_journals_select ON public.ledger_journals;
CREATE POLICY ledger_journals_select ON public.ledger_journals
  FOR SELECT TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'finance'])));

DROP POLICY IF EXISTS ledger_postings_select ON public.ledger_postings;
CREATE POLICY ledger_postings_select ON public.ledger_postings
  FOR SELECT TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'finance'])));

REVOKE ALL ON public.master_shipments,
  public.shipment_order_allocations,
  public.supplier_bids,
  public.ledger_accounts,
  public.ledger_period_locks,
  public.ledger_journals,
  public.ledger_postings
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.master_shipments, public.shipment_order_allocations, public.supplier_bids TO authenticated;
GRANT SELECT ON public.ledger_accounts, public.ledger_period_locks, public.ledger_journals, public.ledger_postings TO authenticated;
GRANT ALL ON public.master_shipments,
  public.shipment_order_allocations,
  public.supplier_bids,
  public.ledger_accounts,
  public.ledger_period_locks,
  public.ledger_journals,
  public.ledger_postings
TO service_role;

-- ===========================================================================
-- RPC 1: Advance Master Shipment Stage & Broadcast Milestone to All Linked Orders
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.advance_master_shipment_stage(
  p_shipment_id uuid,
  p_new_status text,
  p_milestone_summary text DEFAULT '',
  p_broadcast_to_orders boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_ship public.master_shipments;
  v_order_stage text;
  v_title text;
  v_summary text;
  v_alloc RECORD;
  v_updated_orders integer := 0;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agents can advance shipment stages.'
      USING ERRCODE = '42501';
  END IF;

  IF p_new_status NOT IN (
    'consolidating', 'departed_origin', 'in_transit',
    'arrived_nigeria', 'customs_clearance', 'released', 'delivered'
  ) THEN
    RAISE EXCEPTION 'Invalid master shipment status: %', p_new_status USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_ship FROM public.master_shipments WHERE id = p_shipment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Master shipment not found.' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.master_shipments
  SET
    status = p_new_status,
    berth_arrival_at = CASE
      WHEN p_new_status = 'arrived_nigeria' AND berth_arrival_at IS NULL THEN timezone('utc', now())
      ELSE berth_arrival_at
    END
  WHERE id = p_shipment_id;

  IF p_broadcast_to_orders THEN
    v_order_stage := CASE p_new_status
      WHEN 'consolidating' THEN 'origin_warehouse'
      WHEN 'departed_origin' THEN 'shipping'
      WHEN 'in_transit' THEN 'shipping'
      WHEN 'arrived_nigeria' THEN 'customs'
      WHEN 'customs_clearance' THEN 'customs'
      WHEN 'released' THEN 'out_for_delivery'
      WHEN 'delivered' THEN 'delivered'
    END;

    v_title := CASE p_new_status
      WHEN 'consolidating' THEN 'Consolidated at origin warehouse'
      WHEN 'departed_origin' THEN 'Departed origin port/airport'
      WHEN 'in_transit' THEN 'Master shipment in international transit'
      WHEN 'arrived_nigeria' THEN 'Arrived at destination port in Nigeria'
      WHEN 'customs_clearance' THEN 'Undergoing Nigeria import customs clearance'
      WHEN 'released' THEN 'Cleared customs and out for local delivery'
      WHEN 'delivered' THEN 'Delivered from consolidated shipment'
    END;

    v_summary := COALESCE(
      NULLIF(trim(COALESCE(p_milestone_summary, '')), ''),
      format('Updated via consolidated shipment %s (%s).', v_ship.reference, COALESCE(NULLIF(v_ship.vessel_or_flight, ''), v_ship.shipping_mode))
    );

    FOR v_alloc IN
      SELECT a.order_id
      FROM public.shipment_order_allocations a
      JOIN public.orders o ON o.id = a.order_id
      WHERE a.shipment_id = p_shipment_id
        AND o.status NOT IN ('cancelled', 'disputed', 'delivered')
    LOOP
      UPDATE public.orders
      SET
        status = v_order_stage,
        carrier_name = COALESCE(NULLIF(v_ship.carrier_name, ''), carrier_name),
        tracking_number = COALESCE(NULLIF(v_ship.master_bill_or_awb, ''), tracking_number),
        estimated_arrival_date = COALESCE(v_ship.eta_date, estimated_arrival_date),
        departed_origin_at = CASE
          WHEN p_new_status = 'departed_origin' AND departed_origin_at IS NULL THEN timezone('utc', now())
          ELSE departed_origin_at
        END,
        arrived_nigeria_at = CASE
          WHEN p_new_status = 'arrived_nigeria' AND arrived_nigeria_at IS NULL THEN timezone('utc', now())
          ELSE arrived_nigeria_at
        END
      WHERE id = v_alloc.order_id;

      INSERT INTO public.order_milestones (
        order_id,
        stage,
        title,
        summary,
        is_customer_visible,
        created_by
      )
      VALUES (
        v_alloc.order_id,
        v_order_stage,
        v_title,
        v_summary,
        true,
        v_actor
      );

      v_updated_orders := v_updated_orders + 1;
    END LOOP;
  END IF;

  PERFORM public.write_audit_log(
    'advance_master_shipment_stage',
    'master_shipments',
    p_shipment_id,
    jsonb_build_object('status', v_ship.status),
    jsonb_build_object('status', p_new_status, 'orders_updated', v_updated_orders),
    '{}'::jsonb
  );

  RETURN jsonb_build_object('status', p_new_status, 'orders_updated', v_updated_orders);
END;
$$;

REVOKE ALL ON FUNCTION public.advance_master_shipment_stage(uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advance_master_shipment_stage(uuid, text, text, boolean) TO authenticated;

-- ===========================================================================
-- RPC 2: Exact Integer Apportionment of Shipment Landed Costs Across Linked Orders
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.apportion_shipment_landed_costs(
  p_shipment_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ship public.master_shipments;
  v_count integer := 0;
  v_freight_denom bigint := 0;
  v_duty_denom bigint := 0;
  v_freight_remaining bigint := 0;
  v_duty_remaining bigint := 0;
  v_idx integer := 0;
  v_alloc RECORD;
  v_freight_weight bigint;
  v_duty_weight bigint;
  v_freight_share bigint;
  v_duty_share bigint;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'finance']) THEN
    RAISE EXCEPTION 'Unauthorised to apportion shipment landed costs.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ship FROM public.master_shipments WHERE id = p_shipment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Master shipment not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT count(*)::integer INTO v_count
  FROM public.shipment_order_allocations
  WHERE shipment_id = p_shipment_id;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'Attach at least one customer order to this shipment before allocating landed costs.'
      USING ERRCODE = '22023';
  END IF;

  SELECT
    COALESCE(sum(
      CASE v_ship.freight_allocation_driver
        WHEN 'cbm' THEN cbm_milli
        WHEN 'weight' THEN weight_grams
        WHEN 'fob_value' THEN fob_value_ngn_minor
        ELSE 1
      END
    ), 0)::bigint,
    COALESCE(sum(
      CASE v_ship.duty_allocation_driver
        WHEN 'fob_value' THEN fob_value_ngn_minor
        WHEN 'cbm' THEN cbm_milli
        WHEN 'weight' THEN weight_grams
        ELSE 1
      END
    ), 0)::bigint
  INTO v_freight_denom, v_duty_denom
  FROM public.shipment_order_allocations
  WHERE shipment_id = p_shipment_id;

  v_freight_remaining := v_ship.freight_pool_ngn_minor;
  v_duty_remaining := v_ship.duty_clearing_pool_ngn_minor;

  FOR v_alloc IN
    SELECT * FROM public.shipment_order_allocations
    WHERE shipment_id = p_shipment_id
    ORDER BY created_at ASC, id ASC
    FOR UPDATE
  LOOP
    v_idx := v_idx + 1;
    v_freight_weight := CASE v_ship.freight_allocation_driver
      WHEN 'cbm' THEN v_alloc.cbm_milli
      WHEN 'weight' THEN v_alloc.weight_grams
      WHEN 'fob_value' THEN v_alloc.fob_value_ngn_minor
      ELSE 1
    END;
    v_duty_weight := CASE v_ship.duty_allocation_driver
      WHEN 'fob_value' THEN v_alloc.fob_value_ngn_minor
      WHEN 'cbm' THEN v_alloc.cbm_milli
      WHEN 'weight' THEN v_alloc.weight_grams
      ELSE 1
    END;

    -- Last order receives exact remainder so SUM(allocated) === pool to the exact kobo (zero drift)
    IF v_idx = v_count THEN
      v_freight_share := v_freight_remaining;
      v_duty_share := v_duty_remaining;
    ELSE
      v_freight_share := CASE
        WHEN v_freight_denom > 0 THEN (v_ship.freight_pool_ngn_minor * v_freight_weight) / v_freight_denom
        ELSE v_ship.freight_pool_ngn_minor / v_count
      END;
      v_duty_share := CASE
        WHEN v_duty_denom > 0 THEN (v_ship.duty_clearing_pool_ngn_minor * v_duty_weight) / v_duty_denom
        ELSE v_ship.duty_clearing_pool_ngn_minor / v_count
      END;
      v_freight_remaining := v_freight_remaining - v_freight_share;
      v_duty_remaining := v_duty_remaining - v_duty_share;
    END IF;

    UPDATE public.shipment_order_allocations
    SET
      allocated_freight_ngn_minor = v_freight_share,
      allocated_duty_clearing_ngn_minor = v_duty_share,
      allocated_total_ngn_minor = v_freight_share + v_duty_share
    WHERE id = v_alloc.id;
  END LOOP;

  UPDATE public.master_shipments
  SET last_allocated_at = timezone('utc', now())
  WHERE id = p_shipment_id;

  PERFORM public.write_audit_log(
    'apportion_shipment_landed_costs',
    'master_shipments',
    p_shipment_id,
    NULL,
    jsonb_build_object(
      'orders_allocated', v_count,
      'freight_pool_ngn_minor', v_ship.freight_pool_ngn_minor,
      'duty_clearing_pool_ngn_minor', v_ship.duty_clearing_pool_ngn_minor
    ),
    '{}'::jsonb
  );

  RETURN jsonb_build_object(
    'orders_allocated', v_count,
    'freight_pool_ngn_minor', v_ship.freight_pool_ngn_minor,
    'duty_clearing_pool_ngn_minor', v_ship.duty_clearing_pool_ngn_minor
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apportion_shipment_landed_costs(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apportion_shipment_landed_costs(uuid) TO authenticated;

-- ===========================================================================
-- RPC 3: Select Winning Supplier Bid -> Records Hidden Staff Supplier Cost
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.select_winning_supplier_bid(
  p_bid_id uuid
)
RETURNS public.supplier_bids
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_bid public.supplier_bids;
  v_updated public.supplier_bids;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agents can select winning supplier bids.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_bid FROM public.supplier_bids WHERE id = p_bid_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Supplier bid not found.' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.supplier_bids
  SET is_selected = false
  WHERE request_id = v_bid.request_id
    AND id <> p_bid_id
    AND is_selected = true;

  UPDATE public.supplier_bids
  SET
    is_selected = true,
    selected_by = v_actor,
    selected_at = timezone('utc', now())
  WHERE id = p_bid_id
  RETURNING * INTO v_updated;

  -- Record the winning factory cost inside staff-only supplier_quote_costs
  INSERT INTO public.supplier_quote_costs (
    request_id,
    supplier_id,
    supplier_cost_minor,
    currency,
    internal_notes,
    created_by
  )
  VALUES (
    v_bid.request_id,
    v_bid.supplier_id,
    v_bid.total_cost_minor,
    v_bid.currency,
    format('Selected winning bid (%s, MOQ %s, %s days lead time). %s', v_bid.incoterm, v_bid.moq, v_bid.lead_time_days, v_bid.notes),
    v_actor
  );

  PERFORM public.write_audit_log(
    'select_winning_supplier_bid',
    'supplier_bids',
    p_bid_id,
    NULL,
    jsonb_build_object(
      'request_id', v_bid.request_id,
      'supplier_id', v_bid.supplier_id,
      'total_cost_minor', v_bid.total_cost_minor,
      'currency', v_bid.currency
    ),
    '{}'::jsonb
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.select_winning_supplier_bid(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.select_winning_supplier_bid(uuid) TO authenticated;

-- ===========================================================================
-- RPC 4: Post Balanced Double-Entry Ledger Journal (Owner / Finance ONLY)
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.post_ledger_journal(
  p_idempotency_key text,
  p_entry_date date,
  p_description text,
  p_lines jsonb,
  p_source_type text DEFAULT 'manual',
  p_source_id uuid DEFAULT NULL
)
RETURNS public.ledger_journals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_period char(7) := to_char(COALESCE(p_entry_date, (timezone('utc', now()))::date), 'YYYY-MM');
  v_existing public.ledger_journals;
  v_journal public.ledger_journals;
  v_line jsonb;
  v_acct_id uuid;
  v_acct_currency char(3);
  v_amt bigint;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'finance']) THEN
    RAISE EXCEPTION 'Only Owner or Finance Officers can post General Ledger journals.'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.ledger_period_locks WHERE period_ym = v_period) THEN
    RAISE EXCEPTION 'Accounting period % is locked. Unlock or post an adjustment in an open period.', v_period
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing
  FROM public.ledger_journals
  WHERE idempotency_key = trim(p_idempotency_key);
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) < 2 THEN
    RAISE EXCEPTION 'A double-entry journal requires at least 2 posting lines.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.ledger_journals (
    idempotency_key,
    entry_date,
    description,
    source_type,
    source_id,
    posted_by
  )
  VALUES (
    trim(p_idempotency_key),
    COALESCE(p_entry_date, (timezone('utc', now()))::date),
    trim(p_description),
    COALESCE(NULLIF(trim(p_source_type), ''), 'manual'),
    p_source_id,
    v_actor
  )
  RETURNING * INTO v_journal;

  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
  LOOP
    SELECT id, currency_code INTO v_acct_id, v_acct_currency
    FROM public.ledger_accounts
    WHERE (id::text = COALESCE(v_line->>'account_id', '') OR code = COALESCE(v_line->>'account_code', ''))
      AND is_active = true
    LIMIT 1;

    IF v_acct_id IS NULL THEN
      RAISE EXCEPTION 'Active ledger account not found for line: %', v_line::text USING ERRCODE = 'P0002';
    END IF;

    v_amt := (v_line->>'amount_minor')::bigint;
    IF v_amt IS NULL OR v_amt = 0 THEN
      RAISE EXCEPTION 'Posting line amount_minor must be non-zero.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.ledger_postings (
      journal_id,
      account_id,
      currency_code,
      amount_minor,
      line_memo
    )
    VALUES (
      v_journal.id,
      v_acct_id,
      v_acct_currency,
      v_amt,
      trim(COALESCE(v_line->>'memo', ''))
    );
  END LOOP;

  -- Deferred constraint trigger trg_ledger_journal_zero_sum validates zero-sum per currency on COMMIT
  PERFORM public.write_audit_log(
    'post_ledger_journal',
    'ledger_journals',
    v_journal.id,
    NULL,
    jsonb_build_object(
      'journal_number', v_journal.journal_number,
      'entry_date', v_journal.entry_date,
      'source_type', v_journal.source_type
    ),
    '{}'::jsonb
  );

  RETURN v_journal;
END;
$$;

REVOKE ALL ON FUNCTION public.post_ledger_journal(text, date, text, jsonb, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_ledger_journal(text, date, text, jsonb, text, uuid) TO authenticated;

-- ===========================================================================
-- RPC 5: Reverse a Posted Journal Entry (Immutable Correction)
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.reverse_ledger_journal(
  p_journal_id uuid,
  p_reason text
)
RETURNS public.ledger_journals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_orig public.ledger_journals;
  v_clean_reason text := trim(COALESCE(p_reason, ''));
  v_today date := (timezone('utc', now()))::date;
  v_period char(7) := to_char(v_today, 'YYYY-MM');
  v_rev public.ledger_journals;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'finance']) THEN
    RAISE EXCEPTION 'Only Owner or Finance Officers can reverse ledger journals.' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'Provide a clear reversal reason (at least 5 characters).' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM public.ledger_period_locks WHERE period_ym = v_period) THEN
    RAISE EXCEPTION 'Current accounting period % is locked.', v_period USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_orig FROM public.ledger_journals WHERE id = p_journal_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Journal entry not found.' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (SELECT 1 FROM public.ledger_journals WHERE reversed_journal_id = p_journal_id) THEN
    RAISE EXCEPTION 'Journal % has already been reversed.', v_orig.journal_number USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.ledger_journals (
    idempotency_key,
    entry_date,
    description,
    source_type,
    source_id,
    reversed_journal_id,
    posted_by
  )
  VALUES (
    'rev:' || p_journal_id::text,
    v_today,
    format('Reversal of %s: %s', v_orig.journal_number, v_clean_reason),
    'reversal',
    v_orig.source_id,
    p_journal_id,
    v_actor
  )
  RETURNING * INTO v_rev;

  INSERT INTO public.ledger_postings (
    journal_id,
    account_id,
    currency_code,
    amount_minor,
    line_memo
  )
  SELECT
    v_rev.id,
    account_id,
    currency_code,
    -amount_minor,
    'Reversal: ' || line_memo
  FROM public.ledger_postings
  WHERE journal_id = p_journal_id;

  PERFORM public.write_audit_log(
    'reverse_ledger_journal',
    'ledger_journals',
    v_rev.id,
    jsonb_build_object('original_journal', v_orig.journal_number),
    jsonb_build_object('reversal_journal', v_rev.journal_number),
    jsonb_build_object('reason', v_clean_reason)
  );

  RETURN v_rev;
END;
$$;

REVOKE ALL ON FUNCTION public.reverse_ledger_journal(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_ledger_journal(uuid, text) TO authenticated;

-- ===========================================================================
-- RPC 6: Lock Accounting Period (Owner ONLY)
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.lock_ledger_period(
  p_period_ym text,
  p_note text DEFAULT ''
)
RETURNS public.ledger_period_locks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_clean char(7) := trim(COALESCE(p_period_ym, ''));
  v_lock public.ledger_period_locks;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only the Owner can close and lock an accounting period.' USING ERRCODE = '42501';
  END IF;

  IF v_clean !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'Period must use YYYY-MM format.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.ledger_period_locks (period_ym, locked_by, lock_note)
  VALUES (v_clean, v_actor, trim(COALESCE(p_note, '')))
  ON CONFLICT (period_ym) DO UPDATE SET lock_note = EXCLUDED.lock_note
  RETURNING * INTO v_lock;

  PERFORM public.write_audit_log(
    'lock_ledger_period',
    'ledger_period_locks',
    NULL,
    NULL,
    jsonb_build_object('period_ym', v_clean),
    jsonb_build_object('note', trim(COALESCE(p_note, '')))
  );

  RETURN v_lock;
END;
$$;

REVOKE ALL ON FUNCTION public.lock_ledger_period(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lock_ledger_period(text, text) TO authenticated;

-- ===========================================================================
-- RPC 7: Idempotent Auto-Sync from Confirmed Customer Payments & AP Disbursements
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.sync_ledger_from_operations()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rec RECORD;
  v_key text;
  v_expense_code text;
  v_lines jsonb;
  v_posted_inflows integer := 0;
  v_posted_outflows integer := 0;
  v_period char(7);
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'finance']) THEN
    RAISE EXCEPTION 'Only Owner or Finance Officers can run General Ledger operational sync.'
      USING ERRCODE = '42501';
  END IF;

  -- A. Confirmed NGN customer payments -> Dr Cash at Bank (1010-NGN) / Cr Procurement Revenue (4010-NGN)
  FOR v_rec IN
    SELECT
      p.id,
      COALESCE(p.confirmed_amount_minor, p.submitted_amount_minor) AS amt_minor,
      COALESCE(p.reviewed_at, p.created_at)::date AS entry_date,
      o.reference AS order_ref
    FROM public.payments p
    JOIN public.orders o ON o.id = p.order_id
    WHERE p.status = 'confirmed'
      AND p.currency = 'NGN'
      AND COALESCE(p.confirmed_amount_minor, p.submitted_amount_minor) > 0
  LOOP
    v_key := 'op_cust_pay:' || v_rec.id::text;
    v_period := to_char(v_rec.entry_date, 'YYYY-MM');
    IF EXISTS (SELECT 1 FROM public.ledger_journals WHERE idempotency_key = v_key)
      OR EXISTS (SELECT 1 FROM public.ledger_period_locks WHERE period_ym = v_period) THEN
      CONTINUE;
    END IF;

    v_lines := jsonb_build_array(
      jsonb_build_object('account_code', '1010-NGN', 'amount_minor', v_rec.amt_minor, 'memo', 'Confirmed inflow ' || v_rec.order_ref),
      jsonb_build_object('account_code', '4010-NGN', 'amount_minor', -v_rec.amt_minor, 'memo', 'Customer procurement revenue ' || v_rec.order_ref)
    );

    PERFORM public.post_ledger_journal(
      v_key,
      v_rec.entry_date,
      'Confirmed customer payment for ' || v_rec.order_ref,
      v_lines,
      'customer_payment',
      v_rec.id
    );
    v_posted_inflows := v_posted_inflows + 1;
  END LOOP;

  -- B. Active AP disbursements -> Dr Cost/Expense (booked share) + Dr/Cr FX Loss/Gain / Cr Cash at Bank (settled NGN)
  FOR v_rec IN
    SELECT
      ap.id,
      ap.paid_at::date AS entry_date,
      ap.booked_ngn_share_minor,
      ap.settlement_ngn_minor,
      ap.realized_fx_diff_minor,
      ap.payment_reference,
      req.reference AS bill_ref,
      req.payout_category,
      req.payee_name
    FROM public.expenditure_payments ap
    JOIN public.expenditure_requests req ON req.id = ap.request_id
    WHERE ap.is_voided = false
      AND req.status NOT IN ('rejected', 'voided')
  LOOP
    v_key := 'op_ap_pay:' || v_rec.id::text;
    v_period := to_char(v_rec.entry_date, 'YYYY-MM');
    IF EXISTS (SELECT 1 FROM public.ledger_journals WHERE idempotency_key = v_key)
      OR EXISTS (SELECT 1 FROM public.ledger_period_locks WHERE period_ym = v_period) THEN
      CONTINUE;
    END IF;

    v_expense_code := CASE v_rec.payout_category
      WHEN 'factory_deposit' THEN '5010-NGN'
      WHEN 'factory_balance' THEN '5010-NGN'
      WHEN 'air_sea_freight' THEN '5020-NGN'
      WHEN 'customs_clearing' THEN '5030-NGN'
      WHEN 'local_delivery' THEN '5040-NGN'
      WHEN 'inspection_qc' THEN '5040-NGN'
      WHEN 'tax_remittance' THEN '2210-NGN'
      ELSE '6010-NGN'
    END;

    v_lines := jsonb_build_array(
      jsonb_build_object('account_code', v_expense_code, 'amount_minor', v_rec.booked_ngn_share_minor, 'memo', v_rec.bill_ref || ' - ' || v_rec.payee_name),
      jsonb_build_object('account_code', '1010-NGN', 'amount_minor', -v_rec.settlement_ngn_minor, 'memo', 'Disbursement ref ' || v_rec.payment_reference)
    );

    IF v_rec.realized_fx_diff_minor > 0 THEN
      v_lines := v_lines || jsonb_build_array(
        jsonb_build_object('account_code', '5090-NGN', 'amount_minor', v_rec.realized_fx_diff_minor, 'memo', 'Realized FX loss on ' || v_rec.bill_ref)
      );
    ELSIF v_rec.realized_fx_diff_minor < 0 THEN
      v_lines := v_lines || jsonb_build_array(
        jsonb_build_object('account_code', '4090-NGN', 'amount_minor', v_rec.realized_fx_diff_minor, 'memo', 'Realized FX gain on ' || v_rec.bill_ref)
      );
    END IF;

    PERFORM public.post_ledger_journal(
      v_key,
      v_rec.entry_date,
      format('AP Disbursement %s (%s)', v_rec.bill_ref, v_rec.payee_name),
      v_lines,
      'ap_disbursement',
      v_rec.id
    );
    v_posted_outflows := v_posted_outflows + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'posted_inflows', v_posted_inflows,
    'posted_outflows', v_posted_outflows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_ledger_from_operations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_ledger_from_operations() TO authenticated;
