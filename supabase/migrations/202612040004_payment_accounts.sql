-- BesideShop Phase 4: Dynamic server-managed settlement bank accounts (zero rebuild needed to update)
-- Security rules:
-- 1. Never readable by anon or directly by customers; payment details appear only on official order invoices.
-- 2. Only an active Owner can create, update, deactivate, or change the default settlement account.
-- 3. Every change is recorded in the append-only audit_log.

CREATE TABLE public.payment_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  bank_name text NOT NULL,
  account_name text NOT NULL,
  account_number text NOT NULL,
  routing_or_swift text,
  instructions text NOT NULL DEFAULT 'Include your order reference in your transfer narration.',
  is_active boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- At most one active default settlement account per currency
CREATE UNIQUE INDEX idx_payment_accounts_default_currency
  ON public.payment_accounts (currency)
  WHERE is_default = true AND is_active = true;

CREATE TRIGGER trg_payment_accounts_updated_at
  BEFORE UPDATE ON public.payment_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.payment_accounts ENABLE ROW LEVEL SECURITY;

-- Readable only by Owner, Operations Admin, and Finance staff (zero anon or direct customer access)
CREATE POLICY payment_accounts_select_staff ON public.payment_accounts
  FOR SELECT TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'finance']));

-- Direct table writes strictly restricted to active Owners (anti-fraud safeguard)
CREATE POLICY payment_accounts_write_owner_only ON public.payment_accounts
  FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['owner']))
  WITH CHECK (public.has_staff_role(ARRAY['owner']));

-- Owner-only RPC to add or update a settlement account and optionally promote it to default
CREATE OR REPLACE FUNCTION public.upsert_payment_account(
  p_account_id uuid,
  p_label text,
  p_currency char(3),
  p_bank_name text,
  p_account_name text,
  p_account_number text,
  p_routing_or_swift text DEFAULT NULL,
  p_instructions text DEFAULT 'Include your order reference in your transfer narration.',
  p_is_active boolean DEFAULT true,
  p_is_default boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.payment_accounts%ROWTYPE;
  v_saved_id uuid;
  v_currency char(3) := upper(trim(p_currency));
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only an active owner can add or change settlement bank accounts';
  END IF;

  IF p_is_default AND NOT p_is_active THEN
    RAISE EXCEPTION 'An inactive bank account cannot be set as the default account';
  END IF;

  IF p_account_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.payment_accounts WHERE id = p_account_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Settlement account not found';
    END IF;
  END IF;

  IF p_is_default THEN
    UPDATE public.payment_accounts
    SET is_default = false,
        updated_by = auth.uid()
    WHERE currency = v_currency
      AND is_default = true
      AND (p_account_id IS NULL OR id <> p_account_id);
  END IF;

  IF p_account_id IS NULL THEN
    INSERT INTO public.payment_accounts (
      label,
      currency,
      bank_name,
      account_name,
      account_number,
      routing_or_swift,
      instructions,
      is_active,
      is_default,
      updated_by
    )
    VALUES (
      trim(p_label),
      v_currency,
      trim(p_bank_name),
      trim(p_account_name),
      trim(p_account_number),
      NULLIF(trim(COALESCE(p_routing_or_swift, '')), ''),
      COALESCE(trim(p_instructions), ''),
      p_is_active,
      p_is_default,
      auth.uid()
    )
    RETURNING id INTO v_saved_id;
  ELSE
    UPDATE public.payment_accounts
    SET label = trim(p_label),
        currency = v_currency,
        bank_name = trim(p_bank_name),
        account_name = trim(p_account_name),
        account_number = trim(p_account_number),
        routing_or_swift = NULLIF(trim(COALESCE(p_routing_or_swift, '')), ''),
        instructions = COALESCE(trim(p_instructions), ''),
        is_active = p_is_active,
        is_default = p_is_default,
        updated_by = auth.uid()
    WHERE id = p_account_id
    RETURNING id INTO v_saved_id;
  END IF;

  PERFORM public.write_audit_log(
    'upsert_payment_account',
    'payment_accounts',
    v_saved_id,
    CASE WHEN v_existing.id IS NOT NULL THEN
      jsonb_build_object(
        'bank_name', v_existing.bank_name,
        'account_name', v_existing.account_name,
        'account_number', v_existing.account_number,
        'is_active', v_existing.is_active,
        'is_default', v_existing.is_default
      )
    ELSE NULL END,
    jsonb_build_object(
      'bank_name', trim(p_bank_name),
      'account_name', trim(p_account_name),
      'account_number', trim(p_account_number),
      'currency', v_currency,
      'is_active', p_is_active,
      'is_default', p_is_default
    )
  );

  RETURN v_saved_id;
END;
$$;

-- Issue an official invoice snapshotting the current active settlement bank account from Postgres
CREATE OR REPLACE FUNCTION public.issue_order_invoice(
  p_order_id uuid,
  p_payment_account_id uuid DEFAULT NULL,
  p_due_hours integer DEFAULT 72
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_acct public.payment_accounts%ROWTYPE;
  v_invoice_id uuid;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'finance']) THEN
    RAISE EXCEPTION 'Only finance, admin, or owner staff can issue invoices';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF p_payment_account_id IS NOT NULL THEN
    SELECT * INTO v_acct
    FROM public.payment_accounts
    WHERE id = p_payment_account_id
      AND is_active = true
      AND currency = v_order.currency;
  ELSE
    SELECT * INTO v_acct
    FROM public.payment_accounts
    WHERE currency = v_order.currency
      AND is_active = true
      AND is_default = true
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active settlement bank account configured for currency %', v_order.currency;
  END IF;

  -- Void any prior unpaid invoices on this order when re-issuing with updated bank details
  UPDATE public.invoices
  SET status = 'void'
  WHERE order_id = v_order.id
    AND status = 'issued';

  INSERT INTO public.invoices (
    order_id,
    currency,
    total_minor,
    bank_name,
    account_name,
    account_number,
    payment_reference,
    due_at,
    status,
    issued_by
  )
  VALUES (
    v_order.id,
    v_order.currency,
    v_order.snapshot_total_minor,
    v_acct.bank_name,
    v_acct.account_name,
    v_acct.account_number,
    v_order.reference,
    timezone('utc', now()) + make_interval(hours => GREATEST(1, COALESCE(p_due_hours, 72))),
    'issued',
    auth.uid()
  )
  RETURNING id INTO v_invoice_id;

  PERFORM public.write_audit_log(
    'issue_order_invoice',
    'invoices',
    v_invoice_id,
    NULL,
    jsonb_build_object(
      'order_id', v_order.id,
      'payment_account_id', v_acct.id,
      'currency', v_order.currency,
      'total_minor', v_order.snapshot_total_minor
    )
  );

  RETURN v_invoice_id;
END;
$$;

-- Update accept_quote so it also snapshots the active default settlement account onto an official invoice automatically when configured
CREATE OR REPLACE FUNCTION public.accept_quote(
  p_quote_id uuid,
  p_option_id uuid
)
RETURNS TABLE (order_id uuid, order_reference text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quote public.quotes%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_option public.quote_options%ROWTYPE;
  v_acct public.payment_accounts%ROWTYPE;
  v_lines jsonb;
  v_order_id uuid;
  v_order_ref text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_quote
  FROM public.quotes
  WHERE id = p_quote_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quote not found';
  END IF;

  SELECT * INTO v_request
  FROM public.requests
  WHERE id = v_quote.request_id
  FOR UPDATE;

  IF NOT (
    v_request.user_id = auth.uid()
    OR (v_request.organization_id IS NOT NULL AND public.is_org_member(v_request.organization_id))
  ) THEN
    RAISE EXCEPTION 'You are not authorised to accept this quote';
  END IF;

  IF v_quote.status <> 'sent' THEN
    RAISE EXCEPTION 'Only sent quotes can be accepted (current status: %)', v_quote.status;
  END IF;

  IF v_quote.valid_until <= timezone('utc', now()) THEN
    PERFORM set_config('app.allow_quote_status_transition', 'on', true);
    UPDATE public.quotes SET status = 'expired' WHERE id = v_quote.id;
    RAISE EXCEPTION 'This quote has expired and can no longer be accepted';
  END IF;

  SELECT * INTO v_option
  FROM public.quote_options
  WHERE id = p_option_id
    AND quote_id = v_quote.id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected option does not belong to this quote';
  END IF;

  IF EXISTS (SELECT 1 FROM public.orders o WHERE o.quote_id = v_quote.id OR o.request_id = v_request.id) THEN
    RAISE EXCEPTION 'An order already exists for this request or quote';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'label', ql.label,
        'line_type', ql.line_type,
        'amount_minor', ql.amount_minor,
        'currency', ql.currency,
        'pricing_kind', ql.pricing_kind,
        'notes', ql.notes
      )
      ORDER BY ql.sort_order ASC, ql.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_lines
  FROM public.quote_lines ql
  WHERE ql.quote_option_id = v_option.id;

  PERFORM set_config('app.allow_quote_status_transition', 'on', true);

  UPDATE public.quotes
  SET status = 'accepted',
      accepted_at = timezone('utc', now())
  WHERE id = v_quote.id;

  UPDATE public.quote_options
  SET is_selected = (id = v_option.id)
  WHERE quote_id = v_quote.id;

  UPDATE public.requests
  SET status = 'accepted'
  WHERE id = v_request.id;

  INSERT INTO public.orders (
    request_id,
    quote_id,
    quote_option_id,
    user_id,
    organization_id,
    currency,
    snapshot_total_minor,
    snapshot_lines,
    shipping_mode,
    delivery_city,
    delivery_address,
    status,
    assigned_staff_id
  )
  VALUES (
    v_request.id,
    v_quote.id,
    v_option.id,
    v_request.user_id,
    v_request.organization_id,
    v_option.currency,
    v_option.total_minor,
    v_lines,
    v_option.shipping_mode,
    v_request.delivery_city,
    v_request.delivery_address,
    'awaiting_payment',
    v_request.assigned_staff_id
  )
  RETURNING id, reference INTO v_order_id, v_order_ref;

  -- Automatically snapshot the live default settlement bank account onto an official invoice if configured
  SELECT * INTO v_acct
  FROM public.payment_accounts
  WHERE currency = v_option.currency
    AND is_active = true
    AND is_default = true
  LIMIT 1;

  IF FOUND THEN
    INSERT INTO public.invoices (
      order_id,
      currency,
      total_minor,
      bank_name,
      account_name,
      account_number,
      payment_reference,
      due_at,
      status
    )
    VALUES (
      v_order_id,
      v_option.currency,
      v_option.total_minor,
      v_acct.bank_name,
      v_acct.account_name,
      v_acct.account_number,
      v_order_ref,
      timezone('utc', now()) + interval '72 hours',
      'issued'
    );
  END IF;

  INSERT INTO public.order_milestones (order_id, stage, title, summary, created_by)
  VALUES (
    v_order_id,
    'awaiting_payment',
    'Quote accepted',
    'Order created and awaiting payment confirmation against an official BesideShop invoice.',
    auth.uid()
  );

  PERFORM public.write_audit_log(
    'accept_quote',
    'orders',
    v_order_id,
    jsonb_build_object('quote_id', v_quote.id, 'quote_status', 'sent'),
    jsonb_build_object('order_id', v_order_id, 'order_reference', v_order_ref, 'status', 'awaiting_payment')
  );

  RETURN QUERY SELECT v_order_id, v_order_ref;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_payment_account(uuid, text, char(3), text, text, text, text, text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_payment_account(uuid, text, char(3), text, text, text, text, text, boolean, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.issue_order_invoice(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_order_invoice(uuid, uuid, integer) TO authenticated;
