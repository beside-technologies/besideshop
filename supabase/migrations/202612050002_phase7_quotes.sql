-- BesideShop Phase 7: Versioned Quotes, Staff-Only Supplier Costs, Immutability, and Atomic Acceptance
-- Rules enforced:
-- 1. All line amounts are integer minor units (kobo / cents) in one currency per quote option; never add mixed currencies.
-- 2. Every quote line is explicitly marked 'fixed' or 'estimate'.
-- 3. Supplier costs and internal margin notes live strictly in public.supplier_quote_costs (staff-only RLS).
-- 4. Sent quotes are immutable; revisions create a new version_number and expire older sent versions.
-- 5. Expired quotes or another customer's quotes can NEVER be accepted, declined, or changed.
-- 6. Accepting a quote atomically creates one order in 'awaiting_payment' status (never 'paid') and snapshots an invoice if a settlement account is active.

-- ---------------------------------------------------------------------------
-- 1. Save Draft Quote RPC (RBAC: owner, admin, sourcing_agent)
-- ---------------------------------------------------------------------------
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
    RAISE EXCEPTION 'A quote must include at least one shipping option';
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

    -- Remove previous draft supplier costs attached to this draft's options before replacing options
    DELETE FROM public.supplier_quote_costs sqc
    WHERE sqc.request_id = v_request.id
      AND sqc.quote_option_id IN (
        SELECT qo.id FROM public.quote_options qo WHERE qo.quote_id = v_quote_id
      );

    DELETE FROM public.quote_options
    WHERE quote_id = v_quote_id;
  END IF;

  -- Insert validated options and lines with server-calculated integer totals
  FOR v_opt IN SELECT value FROM jsonb_array_elements(p_options)
  LOOP
    v_opt_label := trim(COALESCE(v_opt ->> 'label', ''));
    v_opt_mode := trim(COALESCE(v_opt ->> 'shipping_mode', ''));
    v_opt_currency := upper(trim(COALESCE(v_opt ->> 'currency', 'NGN')));
    v_opt_window := trim(COALESCE(v_opt ->> 'delivery_window_note', ''));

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
      is_selected
    )
    VALUES (
      v_quote_id,
      v_opt_label,
      v_opt_mode,
      v_opt_currency,
      0,
      v_opt_window,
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

  -- Save optional staff-only supplier cost notes (never readable by customers under RLS)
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
-- 2. Send Draft Quote RPC (locks quote permanently, expires prior sent versions)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.send_quote(
  p_quote_id uuid
)
RETURNS public.quotes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quote public.quotes%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_sent public.quotes%ROWTYPE;
  v_option_count integer;
  v_empty_option_count integer;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agent can send quotes';
  END IF;

  SELECT * INTO v_quote
  FROM public.quotes
  WHERE id = p_quote_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quote not found';
  END IF;

  IF v_quote.status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft quotes can be sent (current status: %)', v_quote.status;
  END IF;

  IF v_quote.valid_until <= timezone('utc', now()) THEN
    RAISE EXCEPTION 'Quote valid_until must be in the future before sending';
  END IF;

  SELECT * INTO v_request
  FROM public.requests
  WHERE id = v_quote.request_id
  FOR UPDATE;

  IF v_request.status IN ('accepted', 'closed') THEN
    RAISE EXCEPTION 'Cannot send a quote on a request with status %', v_request.status;
  END IF;

  IF EXISTS (SELECT 1 FROM public.orders o WHERE o.request_id = v_request.id) THEN
    RAISE EXCEPTION 'An order already exists for this request';
  END IF;

  SELECT count(*) INTO v_option_count
  FROM public.quote_options qo
  WHERE qo.quote_id = v_quote.id;

  IF v_option_count < 1 THEN
    RAISE EXCEPTION 'Cannot send a quote without at least one shipping option';
  END IF;

  SELECT count(*) INTO v_empty_option_count
  FROM public.quote_options qo
  WHERE qo.quote_id = v_quote.id
    AND NOT EXISTS (
      SELECT 1 FROM public.quote_lines ql WHERE ql.quote_option_id = qo.id
    );

  IF v_empty_option_count > 0 THEN
    RAISE EXCEPTION 'Every quote option must contain at least one cost line item';
  END IF;

  PERFORM set_config('app.allow_quote_status_transition', 'on', true);

  -- Expire any earlier sent or changes_requested versions so only one version is active
  UPDATE public.quotes
  SET status = 'expired'
  WHERE request_id = v_request.id
    AND id <> v_quote.id
    AND status IN ('sent', 'changes_requested');

  UPDATE public.quotes
  SET
    status = 'sent',
    sent_at = timezone('utc', now())
  WHERE id = v_quote.id
  RETURNING * INTO v_sent;

  UPDATE public.requests
  SET status = 'quoted'
  WHERE id = v_request.id;

  INSERT INTO public.notifications (
    user_id,
    kind,
    title,
    body,
    link_path
  )
  VALUES (
    v_request.user_id,
    'quote_ready',
    'Quote v' || v_sent.version_number || ' ready for ' || v_request.reference,
    'Your written quotation for ' || v_request.title || ' is ready to review. Compare shipping options and check fixed vs estimated line items before deciding.',
    '/app/requests/' || v_request.reference
  );

  PERFORM public.write_audit_log(
    'send_quote',
    'quotes',
    v_sent.id,
    jsonb_build_object('status', 'draft'),
    jsonb_build_object(
      'status', 'sent',
      'version_number', v_sent.version_number,
      'valid_until', v_sent.valid_until,
      'request_reference', v_request.reference
    )
  );

  RETURN v_sent;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Customer Request Changes RPC (strict owner/org check, works for self-testing owners)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_quote_changes(
  p_quote_id uuid,
  p_notes text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quote public.quotes%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_clean_notes text := trim(COALESCE(p_notes, ''));
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF char_length(v_clean_notes) < 3 THEN
    RAISE EXCEPTION 'Please explain the changes you would like on this quote';
  END IF;

  SELECT * INTO v_quote FROM public.quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quote not found';
  END IF;

  SELECT * INTO v_request FROM public.requests WHERE id = v_quote.request_id FOR UPDATE;

  IF NOT (
    v_request.user_id = auth.uid()
    OR (v_request.organization_id IS NOT NULL AND public.is_org_member(v_request.organization_id))
  ) THEN
    RAISE EXCEPTION 'Not authorised to request changes on this quote';
  END IF;

  IF v_quote.status <> 'sent' THEN
    RAISE EXCEPTION 'Changes can only be requested on a sent quote';
  END IF;

  IF v_quote.valid_until <= timezone('utc', now()) THEN
    RAISE EXCEPTION 'This quote has expired. Ask our team to issue a fresh quotation version.';
  END IF;

  PERFORM set_config('app.allow_quote_status_transition', 'on', true);
  UPDATE public.quotes SET status = 'changes_requested' WHERE id = v_quote.id;

  INSERT INTO public.messages (request_id, sender_user_id, sender_is_staff, body)
  VALUES (v_quote.request_id, auth.uid(), false, 'Quote v' || v_quote.version_number || ' revision request: ' || v_clean_notes);

  PERFORM public.write_audit_log(
    'request_quote_changes',
    'quotes',
    v_quote.id,
    jsonb_build_object('status', 'sent'),
    jsonb_build_object('status', 'changes_requested', 'notes', v_clean_notes)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Customer Decline Quote RPC
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.decline_quote(
  p_quote_id uuid,
  p_reason text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quote public.quotes%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_clean_reason text := trim(COALESCE(p_reason, ''));
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_quote FROM public.quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quote not found';
  END IF;

  SELECT * INTO v_request FROM public.requests WHERE id = v_quote.request_id FOR UPDATE;

  IF NOT (
    v_request.user_id = auth.uid()
    OR (v_request.organization_id IS NOT NULL AND public.is_org_member(v_request.organization_id))
  ) THEN
    RAISE EXCEPTION 'Not authorised to decline this quote';
  END IF;

  IF v_quote.status <> 'sent' THEN
    RAISE EXCEPTION 'Only sent quotes can be declined';
  END IF;

  PERFORM set_config('app.allow_quote_status_transition', 'on', true);
  UPDATE public.quotes SET status = 'declined' WHERE id = v_quote.id;

  IF char_length(v_clean_reason) > 0 THEN
    INSERT INTO public.messages (request_id, sender_user_id, sender_is_staff, body)
    VALUES (v_quote.request_id, auth.uid(), false, 'Quote v' || v_quote.version_number || ' declined: ' || v_clean_reason);
  END IF;

  PERFORM public.write_audit_log(
    'decline_quote',
    'quotes',
    v_quote.id,
    jsonb_build_object('status', 'sent'),
    jsonb_build_object('status', 'declined', 'reason', v_clean_reason)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Atomic Quote Acceptance RPC (with notification & currency-sum verification)
-- ---------------------------------------------------------------------------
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
  v_lines_sum bigint;
  v_line_count integer;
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

  IF EXISTS (
    SELECT 1 FROM public.quote_lines ql
    WHERE ql.quote_option_id = v_option.id
      AND ql.currency <> v_option.currency
  ) THEN
    RAISE EXCEPTION 'Quote option contains mismatched line currencies and cannot be accepted';
  END IF;

  SELECT
    count(*),
    COALESCE(SUM(ql.amount_minor), 0),
    COALESCE(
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
  INTO v_line_count, v_lines_sum, v_lines
  FROM public.quote_lines ql
  WHERE ql.quote_option_id = v_option.id;

  IF v_line_count < 1 THEN
    RAISE EXCEPTION 'Quote option has no line items and cannot be accepted';
  END IF;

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
    v_lines_sum,
    v_lines,
    v_option.shipping_mode,
    v_request.delivery_city,
    v_request.delivery_address,
    'awaiting_payment',
    v_request.assigned_staff_id
  )
  RETURNING id, reference INTO v_order_id, v_order_ref;

  -- Snapshot live default settlement bank account onto official invoice if configured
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
      v_lines_sum,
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

  INSERT INTO public.notifications (
    user_id,
    kind,
    title,
    body,
    link_path
  )
  VALUES (
    v_request.user_id,
    'order_created',
    'Order ' || v_order_ref || ' created (Awaiting payment)',
    'You accepted Quote v' || v_quote.version_number || ' (' || v_option.label || '). Review your order invoice and payment details to proceed.',
    '/app/orders/' || v_order_ref
  );

  PERFORM public.write_audit_log(
    'accept_quote',
    'orders',
    v_order_id,
    jsonb_build_object('quote_id', v_quote.id, 'quote_status', 'sent'),
    jsonb_build_object(
      'order_id', v_order_id,
      'order_reference', v_order_ref,
      'status', 'awaiting_payment',
      'snapshot_total_minor', v_lines_sum,
      'currency', v_option.currency
    )
  );

  RETURN QUERY SELECT v_order_id, v_order_ref;
END;
$$;

-- Lock all Phase 7 RPC execution grants to authenticated callers only
REVOKE ALL ON FUNCTION public.save_quote_draft(uuid, uuid, timestamptz, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_quote_draft(uuid, uuid, timestamptz, text, jsonb, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.send_quote(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_quote(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.request_quote_changes(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_quote_changes(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.decline_quote(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decline_quote(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.accept_quote(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_quote(uuid, uuid) TO authenticated;
