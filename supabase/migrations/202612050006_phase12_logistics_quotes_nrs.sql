-- BesideShop Phase 12: Partner Upgrades
-- 1. Origin Warehouse stage ('origin_warehouse') + structured logistics tracking on orders
-- 2. Competitive multi-supplier quote comparison rationale on quote_options
-- 3. Nigeria Revenue Service (NRS) Company Tax Profile + NRS-compliant tax invoice snapshots & clearance fields

-- ---------------------------------------------------------------------------
-- 1. Add 'origin_warehouse' to orders.status & order_milestones.stage CHECK constraints safely
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%awaiting_payment%'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I;', c.conname);
  END LOOP;

  ALTER TABLE public.orders
    ADD CONSTRAINT orders_status_check CHECK (status IN (
      'awaiting_payment',
      'payment_review',
      'paid',
      'purchasing',
      'sample_approval',
      'production',
      'origin_warehouse',
      'inspection',
      'shipping',
      'customs',
      'out_for_delivery',
      'delivered',
      'cancelled',
      'disputed'
    ));

  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.order_milestones'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%awaiting_payment%'
  LOOP
    EXECUTE format('ALTER TABLE public.order_milestones DROP CONSTRAINT %I;', c.conname);
  END LOOP;

  ALTER TABLE public.order_milestones
    ADD CONSTRAINT order_milestones_stage_check CHECK (stage IN (
      'awaiting_payment',
      'payment_review',
      'paid',
      'purchasing',
      'sample_approval',
      'production',
      'origin_warehouse',
      'inspection',
      'shipping',
      'customs',
      'out_for_delivery',
      'delivered',
      'cancelled',
      'disputed'
    ));
END;
$$;

-- Add structured shipment & origin warehouse tracking fields on orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS origin_country text,
  ADD COLUMN IF NOT EXISTS origin_warehouse_location text,
  ADD COLUMN IF NOT EXISTS carrier_name text,
  ADD COLUMN IF NOT EXISTS tracking_number text,
  ADD COLUMN IF NOT EXISTS estimated_arrival_date date,
  ADD COLUMN IF NOT EXISTS warehouse_received_at timestamptz,
  ADD COLUMN IF NOT EXISTS departed_origin_at timestamptz,
  ADD COLUMN IF NOT EXISTS arrived_nigeria_at timestamptz;

-- Upgrade record_order_milestone to support origin_warehouse and auto-stamp transit milestones
CREATE OR REPLACE FUNCTION public.record_order_milestone(
  p_order_id uuid,
  p_stage text,
  p_title text,
  p_summary text DEFAULT '',
  p_is_customer_visible boolean DEFAULT true,
  p_is_custom_production boolean DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_clean_title text := trim(COALESCE(p_title, ''));
  v_clean_summary text := trim(COALESCE(p_summary, ''));
  v_milestone_id uuid;
  v_now timestamptz := timezone('utc', now());
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agent can record fulfilment milestones';
  END IF;

  IF p_stage NOT IN (
    'purchasing',
    'sample_approval',
    'production',
    'origin_warehouse',
    'inspection',
    'shipping',
    'customs',
    'out_for_delivery',
    'delivered',
    'disputed',
    'cancelled'
  ) THEN
    RAISE EXCEPTION 'Invalid fulfilment stage: %', p_stage;
  END IF;

  IF char_length(v_clean_title) < 3 OR char_length(v_clean_title) > 160 THEN
    RAISE EXCEPTION 'Milestone title must be between 3 and 160 characters';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_order.status IN ('awaiting_payment', 'payment_review')
     AND p_stage NOT IN ('cancelled', 'disputed')
  THEN
    RAISE EXCEPTION 'Order cannot advance to % before cleared payment is confirmed by Finance', p_stage;
  END IF;

  IF v_order.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled orders cannot advance to new stages';
  END IF;

  UPDATE public.orders
  SET
    status = p_stage,
    is_custom_production = CASE
      WHEN p_stage IN ('sample_approval', 'production') THEN true
      WHEN p_is_custom_production IS NOT NULL THEN p_is_custom_production
      ELSE is_custom_production
    END,
    warehouse_received_at = CASE
      WHEN p_stage = 'origin_warehouse' AND warehouse_received_at IS NULL THEN v_now
      ELSE warehouse_received_at
    END,
    departed_origin_at = CASE
      WHEN p_stage = 'shipping' AND departed_origin_at IS NULL THEN v_now
      ELSE departed_origin_at
    END,
    arrived_nigeria_at = CASE
      WHEN p_stage IN ('customs', 'out_for_delivery', 'delivered') AND arrived_nigeria_at IS NULL THEN v_now
      ELSE arrived_nigeria_at
    END
  WHERE id = v_order.id;

  INSERT INTO public.order_milestones (
    order_id,
    stage,
    title,
    summary,
    is_customer_visible,
    created_by
  )
  VALUES (
    v_order.id,
    p_stage,
    v_clean_title,
    v_clean_summary,
    COALESCE(p_is_customer_visible, true),
    auth.uid()
  )
  RETURNING id INTO v_milestone_id;

  IF COALESCE(p_is_customer_visible, true) THEN
    INSERT INTO public.notifications (user_id, kind, title, body, link_path)
    VALUES (
      v_order.user_id,
      CASE WHEN p_stage = 'delivered' THEN 'order_delivered' ELSE 'milestone_updated' END,
      v_clean_title || ' (' || v_order.reference || ')',
      COALESCE(NULLIF(v_clean_summary, ''), 'Order status updated to ' || replace(p_stage, '_', ' ') || '.'),
      '/app/orders/' || v_order.reference
    );
  END IF;

  PERFORM public.write_audit_log(
    'record_order_milestone',
    'order_milestones',
    v_milestone_id,
    jsonb_build_object('order_status', v_order.status, 'is_custom_production', v_order.is_custom_production),
    jsonb_build_object(
      'order_id', v_order.id,
      'order_reference', v_order.reference,
      'stage', p_stage,
      'title', v_clean_title,
      'is_customer_visible', COALESCE(p_is_customer_visible, true)
    )
  );

  RETURN v_milestone_id;
END;
$$;

-- Staff RPC to update structured origin warehouse & freight tracking metadata
CREATE OR REPLACE FUNCTION public.update_order_logistics(
  p_order_id uuid,
  p_origin_country text DEFAULT NULL,
  p_origin_warehouse_location text DEFAULT NULL,
  p_carrier_name text DEFAULT NULL,
  p_tracking_number text DEFAULT NULL,
  p_estimated_arrival_date date DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agent can update shipment tracking details';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  UPDATE public.orders
  SET
    origin_country = NULLIF(trim(COALESCE(p_origin_country, '')), ''),
    origin_warehouse_location = NULLIF(trim(COALESCE(p_origin_warehouse_location, '')), ''),
    carrier_name = NULLIF(trim(COALESCE(p_carrier_name, '')), ''),
    tracking_number = NULLIF(trim(COALESCE(p_tracking_number, '')), ''),
    estimated_arrival_date = p_estimated_arrival_date
  WHERE id = v_order.id;

  PERFORM public.write_audit_log(
    'update_order_logistics',
    'orders',
    v_order.id,
    jsonb_build_object(
      'origin_country', v_order.origin_country,
      'origin_warehouse_location', v_order.origin_warehouse_location,
      'carrier_name', v_order.carrier_name,
      'tracking_number', v_order.tracking_number,
      'estimated_arrival_date', v_order.estimated_arrival_date
    ),
    jsonb_build_object(
      'order_reference', v_order.reference,
      'origin_country', NULLIF(trim(COALESCE(p_origin_country, '')), ''),
      'origin_warehouse_location', NULLIF(trim(COALESCE(p_origin_warehouse_location, '')), ''),
      'carrier_name', NULLIF(trim(COALESCE(p_carrier_name, '')), ''),
      'tracking_number', NULLIF(trim(COALESCE(p_tracking_number, '')), ''),
      'estimated_arrival_date', p_estimated_arrival_date
    )
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Competitive Multi-Supplier Quote Comparison Rationale on quote_options
-- ---------------------------------------------------------------------------
ALTER TABLE public.quote_options
  ADD COLUMN IF NOT EXISTS comparison_rationale text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS quality_tier text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS warranty_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_recommended boolean NOT NULL DEFAULT false;

-- Upgrade save_quote_draft to store comparison_rationale, quality_tier, warranty_note, and is_recommended
CREATE OR REPLACE FUNCTION public.save_quote_draft(
  p_request_id uuid,
  p_quote_id uuid DEFAULT NULL,
  p_valid_until timestamptz DEFAULT NULL,
  p_customer_notes text DEFAULT '',
  p_options jsonb DEFAULT '[]'::jsonb,
  p_supplier_costs jsonb DEFAULT '[]'::jsonb
)
RETURNS TABLE (quote_id uuid, version_number integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request public.requests%ROWTYPE;
  v_quote public.quotes%ROWTYPE;
  v_quote_id uuid;
  v_version integer;
  v_opt jsonb;
  v_line jsonb;
  v_opt_id uuid;
  v_first_opt_id uuid := NULL;
  v_opt_label text;
  v_opt_mode text;
  v_opt_currency char(3);
  v_opt_window text;
  v_opt_rationale text;
  v_opt_quality text;
  v_opt_warranty text;
  v_opt_recommended boolean;
  v_opt_total bigint;
  v_line_idx integer;
  v_line_label text;
  v_line_type text;
  v_line_kind text;
  v_line_currency char(3);
  v_line_amount bigint;
  v_line_notes text;
  v_cost jsonb;
  v_cost_supplier_id uuid;
  v_cost_amount bigint;
  v_cost_currency char(3);
  v_cost_notes text;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agent can create or edit quote drafts';
  END IF;

  SELECT * INTO v_request
  FROM public.requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found';
  END IF;

  IF v_request.status IN ('accepted', 'closed') THEN
    RAISE EXCEPTION 'Cannot draft a quote for a request with status %', v_request.status;
  END IF;

  IF EXISTS (SELECT 1 FROM public.orders o WHERE o.request_id = v_request.id) THEN
    RAISE EXCEPTION 'An order already exists for this request';
  END IF;

  IF p_valid_until IS NULL OR p_valid_until <= timezone('utc', now()) THEN
    RAISE EXCEPTION 'Quote validity date must be in the future';
  END IF;

  IF p_options IS NULL OR jsonb_typeof(p_options) <> 'array' OR jsonb_array_length(p_options) < 1 THEN
    RAISE EXCEPTION 'A quote must include at least one shipping or supplier option';
  END IF;

  IF jsonb_array_length(p_options) > 6 THEN
    RAISE EXCEPTION 'A quote can include at most 6 options';
  END IF;

  IF p_supplier_costs IS NOT NULL AND jsonb_typeof(p_supplier_costs) <> 'array' THEN
    RAISE EXCEPTION 'Supplier costs must be a JSON array';
  END IF;

  IF p_quote_id IS NULL THEN
    SELECT COALESCE(MAX(q.version_number), 0) + 1
    INTO v_version
    FROM public.quotes q
    WHERE q.request_id = v_request.id;

    INSERT INTO public.quotes (
      request_id,
      version_number,
      status,
      valid_until,
      customer_notes,
      created_by
    )
    VALUES (
      v_request.id,
      v_version,
      'draft',
      p_valid_until,
      trim(COALESCE(p_customer_notes, '')),
      auth.uid()
    )
    RETURNING id INTO v_quote_id;
  ELSE
    SELECT * INTO v_quote
    FROM public.quotes
    WHERE id = p_quote_id
      AND request_id = v_request.id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Draft quote not found for this request';
    END IF;

    IF v_quote.status <> 'draft' THEN
      RAISE EXCEPTION 'Sent or decided quotes are immutable. Create a new quote version instead.';
    END IF;

    v_quote_id := v_quote.id;
    v_version := v_quote.version_number;

    UPDATE public.quotes
    SET
      valid_until = p_valid_until,
      customer_notes = trim(COALESCE(p_customer_notes, ''))
    WHERE id = v_quote_id;

    DELETE FROM public.supplier_quote_costs sqc
    WHERE sqc.request_id = v_request.id
      AND sqc.quote_option_id IN (
        SELECT qo.id FROM public.quote_options qo WHERE qo.quote_id = v_quote_id
      );

    DELETE FROM public.quote_options
    WHERE quote_id = v_quote_id;
  END IF;

  FOR v_opt IN SELECT value FROM jsonb_array_elements(p_options)
  LOOP
    v_opt_label := trim(COALESCE(v_opt ->> 'label', ''));
    v_opt_mode := trim(COALESCE(v_opt ->> 'shipping_mode', ''));
    v_opt_currency := upper(trim(COALESCE(v_opt ->> 'currency', 'NGN')));
    v_opt_window := trim(COALESCE(v_opt ->> 'delivery_window_note', ''));
    v_opt_rationale := trim(COALESCE(v_opt ->> 'comparison_rationale', ''));
    v_opt_quality := trim(COALESCE(v_opt ->> 'quality_tier', ''));
    v_opt_warranty := trim(COALESCE(v_opt ->> 'warranty_note', ''));
    v_opt_recommended := COALESCE((v_opt ->> 'is_recommended')::boolean, false);

    IF char_length(v_opt_label) < 2 OR char_length(v_opt_label) > 120 THEN
      RAISE EXCEPTION 'Every quote option needs a clear label (2 to 120 characters)';
    END IF;

    IF v_opt_mode NOT IN ('air', 'sea', 'courier', 'local') THEN
      RAISE EXCEPTION 'Invalid shipping mode: %', v_opt_mode;
    END IF;

    IF v_opt_currency !~ '^[A-Z]{3}$' THEN
      RAISE EXCEPTION 'Option currency must be a 3-letter ISO code';
    END IF;

    IF (v_opt -> 'lines') IS NULL
      OR jsonb_typeof(v_opt -> 'lines') <> 'array'
      OR jsonb_array_length(v_opt -> 'lines') < 1
    THEN
      RAISE EXCEPTION 'Option "%" must have at least one cost line item', v_opt_label;
    END IF;

    IF jsonb_array_length(v_opt -> 'lines') > 30 THEN
      RAISE EXCEPTION 'Option "%" cannot exceed 30 line items', v_opt_label;
    END IF;

    v_opt_total := 0;

    INSERT INTO public.quote_options (
      quote_id,
      label,
      shipping_mode,
      currency,
      total_minor,
      delivery_window_note,
      comparison_rationale,
      quality_tier,
      warranty_note,
      is_recommended,
      is_selected
    )
    VALUES (
      v_quote_id,
      v_opt_label,
      v_opt_mode,
      v_opt_currency,
      0,
      v_opt_window,
      left(v_opt_rationale, 1200),
      left(v_opt_quality, 80),
      left(v_opt_warranty, 160),
      v_opt_recommended,
      false
    )
    RETURNING id INTO v_opt_id;

    IF v_first_opt_id IS NULL THEN
      v_first_opt_id := v_opt_id;
    END IF;

    v_line_idx := 0;
    FOR v_line IN SELECT value FROM jsonb_array_elements(v_opt -> 'lines')
    LOOP
      v_line_label := trim(COALESCE(v_line ->> 'label', ''));
      v_line_type := trim(COALESCE(v_line ->> 'line_type', ''));
      v_line_kind := trim(COALESCE(v_line ->> 'pricing_kind', ''));
      v_line_currency := upper(trim(COALESCE(v_line ->> 'currency', v_opt_currency)));
      v_line_notes := trim(COALESCE(v_line ->> 'notes', ''));

      IF char_length(v_line_label) < 2 OR char_length(v_line_label) > 160 THEN
        RAISE EXCEPTION 'Each quote line item must have a clear label';
      END IF;

      IF v_line_type NOT IN ('product', 'service_fee', 'freight', 'duty_clearing', 'delivery', 'other') THEN
        RAISE EXCEPTION 'Invalid quote line type: %', v_line_type;
      END IF;

      IF v_line_kind NOT IN ('fixed', 'estimate') THEN
        RAISE EXCEPTION 'Each quote line must be marked fixed or estimate';
      END IF;

      IF v_line_currency <> v_opt_currency THEN
        RAISE EXCEPTION 'Currency mismatch: line currency % does not match option currency %', v_line_currency, v_opt_currency;
      END IF;

      IF (v_line ->> 'amount_minor') IS NULL OR (v_line ->> 'amount_minor') !~ '^\d+$' THEN
        RAISE EXCEPTION 'Line "%" amount_minor must be a non-negative integer in minor units', v_line_label;
      END IF;

      v_line_amount := (v_line ->> 'amount_minor')::bigint;
      v_opt_total := v_opt_total + v_line_amount;

      INSERT INTO public.quote_lines (
        quote_option_id,
        sort_order,
        label,
        line_type,
        amount_minor,
        currency,
        pricing_kind,
        notes
      )
      VALUES (
        v_opt_id,
        v_line_idx,
        v_line_label,
        v_line_type,
        v_line_amount,
        v_line_currency,
        v_line_kind,
        v_line_notes
      );

      v_line_idx := v_line_idx + 1;
    END LOOP;

    UPDATE public.quote_options
    SET total_minor = v_opt_total
    WHERE id = v_opt_id;
  END LOOP;

  IF p_supplier_costs IS NOT NULL AND jsonb_array_length(p_supplier_costs) > 0 THEN
    FOR v_cost IN SELECT value FROM jsonb_array_elements(p_supplier_costs)
    LOOP
      v_cost_currency := upper(trim(COALESCE(v_cost ->> 'currency', 'USD')));
      v_cost_notes := trim(COALESCE(v_cost ->> 'internal_notes', ''));

      IF v_cost_currency !~ '^[A-Z]{3}$' THEN
        RAISE EXCEPTION 'Supplier cost currency must be a 3-letter ISO code';
      END IF;

      IF (v_cost ->> 'supplier_cost_minor') IS NULL OR (v_cost ->> 'supplier_cost_minor') !~ '^\d+$' THEN
        RAISE EXCEPTION 'Supplier cost amount must be a non-negative integer in minor units';
      END IF;

      v_cost_amount := (v_cost ->> 'supplier_cost_minor')::bigint;
      v_cost_supplier_id := NULLIF(trim(COALESCE(v_cost ->> 'supplier_id', '')), '')::uuid;

      IF v_cost_supplier_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.suppliers s WHERE s.id = v_cost_supplier_id
      ) THEN
        RAISE EXCEPTION 'Referenced supplier does not exist';
      END IF;

      INSERT INTO public.supplier_quote_costs (
        request_id,
        quote_option_id,
        supplier_id,
        supplier_cost_minor,
        currency,
        internal_notes,
        created_by
      )
      VALUES (
        v_request.id,
        v_first_opt_id,
        v_cost_supplier_id,
        v_cost_amount,
        v_cost_currency,
        v_cost_notes,
        auth.uid()
      );
    END LOOP;
  END IF;

  PERFORM public.write_audit_log(
    'save_quote_draft',
    'quotes',
    v_quote_id,
    NULL,
    jsonb_build_object(
      'request_id', v_request.id,
      'reference', v_request.reference,
      'version_number', v_version,
      'valid_until', p_valid_until,
      'options_count', jsonb_array_length(p_options)
    )
  );

  RETURN QUERY SELECT v_quote_id, v_version;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Nigeria Revenue Service (NRS) Company Tax Profile & Compliant Tax Invoice Fields
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.company_tax_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name text NOT NULL DEFAULT 'BesideBanq Technologies Limited',
  trading_name text NOT NULL DEFAULT 'BesideShop',
  nrs_tax_id text NOT NULL DEFAULT '',
  cac_rc_number text NOT NULL DEFAULT '',
  registered_address text NOT NULL DEFAULT 'Lagos, Nigeria',
  contact_email text NOT NULL DEFAULT 'sales@besideshop.org',
  vat_registered boolean NOT NULL DEFAULT false,
  default_vat_rate_bps integer NOT NULL DEFAULT 0 CHECK (default_vat_rate_bps BETWEEN 0 AND 2500),
  vat_category_code text NOT NULL DEFAULT 'E' CHECK (vat_category_code IN ('S', 'Z', 'E')),
  is_active boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_company_tax_profiles_updated_at ON public.company_tax_profiles;
CREATE TRIGGER trg_company_tax_profiles_updated_at
  BEFORE UPDATE ON public.company_tax_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.company_tax_profiles ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.company_tax_profiles FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.company_tax_profiles TO authenticated;
GRANT ALL ON TABLE public.company_tax_profiles TO service_role;

DROP POLICY IF EXISTS company_tax_profiles_select ON public.company_tax_profiles;
CREATE POLICY company_tax_profiles_select ON public.company_tax_profiles
  FOR SELECT TO authenticated
  USING (is_active = true OR public.has_staff_role(ARRAY['owner', 'admin', 'finance']));

-- Seed one initial active row if none exists (Owner fills in real NRS Tax ID & CAC RC via Admin)
INSERT INTO public.company_tax_profiles (
  legal_name,
  trading_name,
  nrs_tax_id,
  cac_rc_number,
  registered_address,
  contact_email,
  vat_registered,
  default_vat_rate_bps,
  vat_category_code,
  is_active
)
SELECT
  'BesideShop (BesideBanq Group)',
  'BesideShop',
  '',
  '',
  'Lagos, Nigeria',
  'sales@besideshop.org',
  false,
  0,
  'E',
  true
WHERE NOT EXISTS (SELECT 1 FROM public.company_tax_profiles);

-- Owner / Admin RPC to manage NRS Company Tax Profile
CREATE OR REPLACE FUNCTION public.upsert_company_tax_profile(
  p_legal_name text,
  p_trading_name text,
  p_nrs_tax_id text,
  p_cac_rc_number text,
  p_registered_address text,
  p_contact_email text,
  p_vat_registered boolean,
  p_default_vat_rate_bps integer,
  p_vat_category_code text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_id uuid;
  v_clean_legal text := trim(COALESCE(p_legal_name, ''));
  v_clean_trading text := COALESCE(NULLIF(trim(COALESCE(p_trading_name, '')), ''), 'BesideShop');
  v_clean_tax_id text := upper(trim(COALESCE(p_nrs_tax_id, '')));
  v_clean_rc text := upper(trim(COALESCE(p_cac_rc_number, '')));
  v_clean_addr text := trim(COALESCE(p_registered_address, ''));
  v_clean_email text := lower(trim(COALESCE(p_contact_email, 'sales@besideshop.org')));
  v_vat_bps integer := COALESCE(p_default_vat_rate_bps, 0);
  v_vat_cat text := upper(trim(COALESCE(p_vat_category_code, 'E')));
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin']) THEN
    RAISE EXCEPTION 'Only Owner or Operations Admin can update the NRS Company Tax Profile';
  END IF;

  IF char_length(v_clean_legal) < 2 OR char_length(v_clean_legal) > 160 THEN
    RAISE EXCEPTION 'Enter a valid registered legal entity name';
  END IF;

  IF v_vat_bps < 0 OR v_vat_bps > 2500 THEN
    RAISE EXCEPTION 'VAT rate must be between 0 percent and 25 percent (0 to 2500 bps)';
  END IF;

  IF v_vat_cat NOT IN ('S', 'Z', 'E') THEN
    RAISE EXCEPTION 'VAT category code must be S (Standard), Z (Zero-rated), or E (Exempt)';
  END IF;

  IF NOT COALESCE(p_vat_registered, false) THEN
    v_vat_bps := 0;
    v_vat_cat := 'E';
  END IF;

  SELECT id INTO v_existing_id FROM public.company_tax_profiles WHERE is_active = true LIMIT 1;

  IF v_existing_id IS NULL THEN
    INSERT INTO public.company_tax_profiles (
      legal_name,
      trading_name,
      nrs_tax_id,
      cac_rc_number,
      registered_address,
      contact_email,
      vat_registered,
      default_vat_rate_bps,
      vat_category_code,
      is_active,
      updated_by
    )
    VALUES (
      v_clean_legal,
      v_clean_trading,
      v_clean_tax_id,
      v_clean_rc,
      v_clean_addr,
      v_clean_email,
      COALESCE(p_vat_registered, false),
      v_vat_bps,
      v_vat_cat,
      true,
      auth.uid()
    )
    RETURNING id INTO v_existing_id;
  ELSE
    UPDATE public.company_tax_profiles
    SET
      legal_name = v_clean_legal,
      trading_name = v_clean_trading,
      nrs_tax_id = v_clean_tax_id,
      cac_rc_number = v_clean_rc,
      registered_address = v_clean_addr,
      contact_email = v_clean_email,
      vat_registered = COALESCE(p_vat_registered, false),
      default_vat_rate_bps = v_vat_bps,
      vat_category_code = v_vat_cat,
      updated_by = auth.uid()
    WHERE id = v_existing_id;
  END IF;

  PERFORM public.write_audit_log(
    'upsert_company_tax_profile',
    'company_tax_profiles',
    v_existing_id,
    NULL,
    jsonb_build_object(
      'legal_name', v_clean_legal,
      'nrs_tax_id', v_clean_tax_id,
      'cac_rc_number', v_clean_rc,
      'vat_registered', COALESCE(p_vat_registered, false),
      'default_vat_rate_bps', v_vat_bps,
      'vat_category_code', v_vat_cat
    )
  );

  RETURN v_existing_id;
END;
$$;

-- Extend public.invoices with mandatory Nigeria Revenue Service (NRS) tax invoice & MBS clearance columns
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS invoice_type_code text NOT NULL DEFAULT '380',
  ADD COLUMN IF NOT EXISTS supply_date date NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS subtotal_minor bigint NOT NULL DEFAULT 0 CHECK (subtotal_minor >= 0),
  ADD COLUMN IF NOT EXISTS vat_rate_bps integer NOT NULL DEFAULT 0 CHECK (vat_rate_bps BETWEEN 0 AND 2500),
  ADD COLUMN IF NOT EXISTS vat_amount_minor bigint NOT NULL DEFAULT 0 CHECK (vat_amount_minor >= 0),
  ADD COLUMN IF NOT EXISTS vat_category_code text NOT NULL DEFAULT 'E' CHECK (vat_category_code IN ('S', 'Z', 'E')),
  ADD COLUMN IF NOT EXISTS supplier_legal_name text NOT NULL DEFAULT 'BesideShop (BesideBanq Group)',
  ADD COLUMN IF NOT EXISTS supplier_tax_id text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS supplier_cac_number text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS supplier_address text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS buyer_legal_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS buyer_tax_id text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS buyer_address text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS nrs_irn text,
  ADD COLUMN IF NOT EXISTS nrs_csid text,
  ADD COLUMN IF NOT EXISTS nrs_clearance_status text NOT NULL DEFAULT 'ready'
    CHECK (nrs_clearance_status IN ('ready', 'submitted', 'cleared')),
  ADD COLUMN IF NOT EXISTS nrs_cleared_at timestamptz;

UPDATE public.invoices
SET subtotal_minor = total_minor
WHERE subtotal_minor = 0 AND total_minor > 0;

-- Automatic BEFORE INSERT trigger on public.invoices to snapshot NRS supplier tax profile, buyer tax ID, and exact integer VAT split
CREATE OR REPLACE FUNCTION public.populate_invoice_nrs_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tax public.company_tax_profiles%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_prof public.profiles%ROWTYPE;
  v_rate integer := 0;
  v_subtotal bigint;
BEGIN
  SELECT * INTO v_tax FROM public.company_tax_profiles WHERE is_active = true LIMIT 1;
  IF FOUND THEN
    NEW.supplier_legal_name := COALESCE(NULLIF(v_tax.legal_name, ''), NEW.supplier_legal_name);
    NEW.supplier_tax_id := COALESCE(v_tax.nrs_tax_id, '');
    NEW.supplier_cac_number := COALESCE(v_tax.cac_rc_number, '');
    NEW.supplier_address := COALESCE(v_tax.registered_address, '');

    IF v_tax.vat_registered AND v_tax.default_vat_rate_bps > 0 THEN
      v_rate := v_tax.default_vat_rate_bps;
      NEW.vat_rate_bps := v_rate;
      NEW.vat_category_code := v_tax.vat_category_code;
    ELSE
      v_rate := 0;
      NEW.vat_rate_bps := 0;
      NEW.vat_category_code := COALESCE(v_tax.vat_category_code, 'E');
    END IF;
  END IF;

  -- Compute VAT-inclusive integer breakdown so subtotal_minor + vat_amount_minor = total_minor to the exact kobo
  IF v_rate > 0 THEN
    v_subtotal := ROUND((NEW.total_minor::numeric * 10000) / (10000 + v_rate))::bigint;
    NEW.subtotal_minor := v_subtotal;
    NEW.vat_amount_minor := GREATEST(0, NEW.total_minor - v_subtotal);
  ELSE
    NEW.subtotal_minor := NEW.total_minor;
    NEW.vat_amount_minor := 0;
  END IF;

  NEW.supply_date := COALESCE(NEW.supply_date, CURRENT_DATE);
  NEW.invoice_type_code := COALESCE(NULLIF(NEW.invoice_type_code, ''), '380');

  SELECT * INTO v_order FROM public.orders WHERE id = NEW.order_id;
  IF FOUND THEN
    SELECT * INTO v_prof FROM public.profiles WHERE id = v_order.user_id;
    IF v_order.organization_id IS NOT NULL THEN
      SELECT * INTO v_org FROM public.organizations WHERE id = v_order.organization_id;
    END IF;

    NEW.buyer_legal_name := COALESCE(
      NULLIF(trim(COALESCE(v_org.legal_name, '')), ''),
      NULLIF(trim(COALESCE(v_prof.full_name, '')), ''),
      COALESCE(v_prof.email, 'BesideShop Customer')
    );
    NEW.buyer_tax_id := COALESCE(trim(COALESCE(v_org.tin, '')), '');
    NEW.buyer_address := COALESCE(
      NULLIF(trim(COALESCE(v_org.billing_address, '')), ''),
      trim(COALESCE(v_order.delivery_address, '') || CASE WHEN COALESCE(v_order.delivery_address, '') <> '' THEN ', ' ELSE '' END || v_order.delivery_city)
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_invoices_populate_nrs_tax ON public.invoices;
CREATE TRIGGER trg_invoices_populate_nrs_tax
  BEFORE INSERT ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.populate_invoice_nrs_fields();

-- Finance / Admin / Owner RPC to record NRS Access Point Provider IRN / CSID clearance on an invoice
CREATE OR REPLACE FUNCTION public.record_invoice_nrs_clearance(
  p_invoice_id uuid,
  p_nrs_irn text,
  p_nrs_csid text DEFAULT '',
  p_status text DEFAULT 'cleared'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv public.invoices%ROWTYPE;
  v_clean_irn text := trim(COALESCE(p_nrs_irn, ''));
  v_clean_csid text := trim(COALESCE(p_nrs_csid, ''));
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'finance']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Finance can record NRS invoice clearance';
  END IF;

  IF p_status NOT IN ('ready', 'submitted', 'cleared') THEN
    RAISE EXCEPTION 'Invalid NRS clearance status';
  END IF;

  IF p_status = 'cleared' AND char_length(v_clean_irn) < 4 THEN
    RAISE EXCEPTION 'Enter the valid NRS Invoice Reference Number (IRN) when marking cleared';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  UPDATE public.invoices
  SET
    nrs_irn = NULLIF(v_clean_irn, ''),
    nrs_csid = NULLIF(v_clean_csid, ''),
    nrs_clearance_status = p_status,
    nrs_cleared_at = CASE WHEN p_status = 'cleared' THEN timezone('utc', now()) ELSE nrs_cleared_at END,
    -- Clear cached PDF so next download embeds the updated NRS IRN/CSID stamp
    cloudinary_public_id = NULL
  WHERE id = v_inv.id;

  PERFORM public.write_audit_log(
    'record_invoice_nrs_clearance',
    'invoices',
    v_inv.id,
    jsonb_build_object('nrs_clearance_status', v_inv.nrs_clearance_status, 'nrs_irn', v_inv.nrs_irn),
    jsonb_build_object('invoice_number', v_inv.invoice_number, 'nrs_clearance_status', p_status, 'nrs_irn', v_clean_irn)
  );
END;
$$;

-- Lock all Phase 12 RPC execution privileges to authenticated callers only
REVOKE ALL ON FUNCTION public.record_order_milestone(uuid, text, text, text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_order_milestone(uuid, text, text, text, boolean, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.update_order_logistics(uuid, text, text, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_order_logistics(uuid, text, text, text, text, date) TO authenticated;

REVOKE ALL ON FUNCTION public.save_quote_draft(uuid, uuid, timestamptz, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_quote_draft(uuid, uuid, timestamptz, text, jsonb, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.upsert_company_tax_profile(text, text, text, text, text, text, boolean, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_company_tax_profile(text, text, text, text, text, text, boolean, integer, text) TO authenticated;

REVOKE ALL ON FUNCTION public.record_invoice_nrs_clearance(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_invoice_nrs_clearance(uuid, text, text, text) TO authenticated;
