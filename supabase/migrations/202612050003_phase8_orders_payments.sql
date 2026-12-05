-- BesideShop Phase 8: Orders, Manual Bank Transfer Proofs, Finance Verification, Invoices & Official Receipts
-- Rules enforced:
-- 1. No order can EVER move to 'paid' without Finance/Admin/Owner confirming cleared funds via confirm_payment().
-- 2. Submitting bank transfer proof moves an order strictly to 'payment_review' and payment to 'under_review'.
-- 3. Partial payments keep the order in 'awaiting_payment' (never 'paid') until cumulative cleared funds >= order total.
-- 4. Duplicate bank references are rejected by the unique constraint on public.payment_events(provider, provider_event_id).
-- 5. Official receipts are issued strictly inside confirm_payment() after cleared bank verification.

-- ---------------------------------------------------------------------------
-- 1. Upgrade submit_payment_proof RPC (requires active issued invoice; never marks paid)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_payment_proof(
  p_order_id uuid,
  p_submitted_amount_minor bigint,
  p_transfer_reference text,
  p_cloudinary_public_id text,
  p_cloudinary_resource_type text,
  p_original_filename text,
  p_mime_type text,
  p_byte_size bigint
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_invoice public.invoices%ROWTYPE;
  v_prior_confirmed bigint := 0;
  v_expected_balance bigint;
  v_clean_ref text := trim(COALESCE(p_transfer_reference, ''));
  v_clean_pub_id text := trim(COALESCE(p_cloudinary_public_id, ''));
  v_clean_filename text := trim(COALESCE(p_original_filename, ''));
  v_clean_mime text := trim(COALESCE(p_mime_type, ''));
  v_payment_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF NOT (
    v_order.user_id = auth.uid()
    OR (v_order.organization_id IS NOT NULL AND public.is_org_member(v_order.organization_id))
  ) THEN
    RAISE EXCEPTION 'Not authorised to submit payment proof for this order';
  END IF;

  IF v_order.status NOT IN ('awaiting_payment', 'payment_review') THEN
    RAISE EXCEPTION 'Payment proof cannot be submitted when order status is %', v_order.status;
  END IF;

  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE order_id = v_order.id
    AND status = 'issued'
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'An official BesideShop invoice must be issued before uploading payment proof';
  END IF;

  IF p_submitted_amount_minor IS NULL OR p_submitted_amount_minor <= 0 THEN
    RAISE EXCEPTION 'Submitted transfer amount must be greater than zero';
  END IF;

  IF char_length(v_clean_ref) < 3 OR char_length(v_clean_ref) > 120 THEN
    RAISE EXCEPTION 'Please enter the bank transfer narration or session reference (3 to 120 characters)';
  END IF;

  IF char_length(v_clean_pub_id) < 3 THEN
    RAISE EXCEPTION 'Missing uploaded proof asset reference';
  END IF;

  IF p_cloudinary_resource_type NOT IN ('image', 'raw') THEN
    RAISE EXCEPTION 'Payment proof must be an image or PDF document';
  END IF;

  IF p_byte_size IS NULL OR p_byte_size <= 0 OR p_byte_size > 10485760 THEN
    RAISE EXCEPTION 'Payment proof file size must be between 1 byte and 10 MB';
  END IF;

  SELECT COALESCE(SUM(p.confirmed_amount_minor), 0)
  INTO v_prior_confirmed
  FROM public.payments p
  WHERE p.order_id = v_order.id
    AND p.status IN ('confirmed', 'part_paid', 'overpaid');

  v_expected_balance := GREATEST(0, v_order.snapshot_total_minor - v_prior_confirmed);
  IF v_expected_balance <= 0 THEN
    RAISE EXCEPTION 'This order balance has already been fully settled';
  END IF;

  INSERT INTO public.payments (
    order_id,
    user_id,
    organization_id,
    method,
    currency,
    expected_amount_minor,
    submitted_amount_minor,
    status,
    transfer_reference,
    storage_provider,
    proof_cloudinary_public_id,
    proof_cloudinary_resource_type,
    proof_cloudinary_delivery_type,
    proof_original_filename,
    proof_mime_type,
    proof_byte_size
  )
  VALUES (
    v_order.id,
    v_order.user_id,
    v_order.organization_id,
    'bank_transfer',
    v_order.currency,
    v_expected_balance,
    p_submitted_amount_minor,
    'under_review',
    v_clean_ref,
    'cloudinary',
    v_clean_pub_id,
    p_cloudinary_resource_type,
    'authenticated',
    COALESCE(NULLIF(v_clean_filename, ''), 'payment-proof'),
    COALESCE(NULLIF(v_clean_mime, ''), 'application/octet-stream'),
    p_byte_size
  )
  RETURNING id INTO v_payment_id;

  UPDATE public.orders
  SET status = 'payment_review'
  WHERE id = v_order.id;

  INSERT INTO public.order_milestones (order_id, stage, title, summary, created_by)
  VALUES (
    v_order.id,
    'payment_review',
    'Payment proof uploaded',
    'Bank transfer proof (' || v_clean_ref || ') received and queued for Finance verification against the bank statement.',
    auth.uid()
  );

  INSERT INTO public.notifications (user_id, kind, title, body, link_path)
  VALUES (
    v_order.user_id,
    'payment_proof_uploaded',
    'Payment proof received for ' || v_order.reference,
    'Your bank transfer proof (' || v_clean_ref || ') is now under review. Purchasing begins only once Finance confirms cleared funds.',
    '/app/orders/' || v_order.reference
  );

  PERFORM public.write_audit_log(
    'submit_payment_proof',
    'payments',
    v_payment_id,
    NULL,
    jsonb_build_object(
      'order_id', v_order.id,
      'order_reference', v_order.reference,
      'status', 'under_review',
      'submitted_amount_minor', p_submitted_amount_minor,
      'expected_balance_minor', v_expected_balance,
      'transfer_reference', v_clean_ref
    )
  );

  RETURN v_payment_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Upgrade confirm_payment RPC (RBAC: owner, admin, finance only; cumulative settlement + receipts)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_payment(
  p_payment_id uuid,
  p_decision text,
  p_confirmed_amount_minor bigint,
  p_provider_event_id text,
  p_notes text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_clean_event_id text := trim(COALESCE(p_provider_event_id, ''));
  v_clean_notes text := trim(COALESCE(p_notes, ''));
  v_prior_confirmed bigint := 0;
  v_new_total_confirmed bigint;
  v_remaining_after bigint;
  v_other_under_review integer := 0;
  v_next_payment_status text;
  v_next_order_status text;
  v_receipt_id uuid;
  v_receipt_number text;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'finance']) THEN
    RAISE EXCEPTION 'Only finance, admin, or owner staff can review payments';
  END IF;

  IF p_decision NOT IN ('confirmed', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be confirmed or rejected';
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_payment.order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent order not found';
  END IF;

  IF v_payment.status <> 'under_review' THEN
    RAISE EXCEPTION 'Only payments under review can be decided (current status: %)', v_payment.status;
  END IF;

  IF p_decision = 'rejected' THEN
    IF char_length(v_clean_notes) < 3 THEN
      RAISE EXCEPTION 'Please provide a clear reason when rejecting a payment proof';
    END IF;

    UPDATE public.payments
    SET status = 'rejected',
        reviewed_by = auth.uid(),
        reviewed_at = timezone('utc', now()),
        review_notes = v_clean_notes
    WHERE id = v_payment.id;

    SELECT count(*) INTO v_other_under_review
    FROM public.payments p
    WHERE p.order_id = v_order.id
      AND p.id <> v_payment.id
      AND p.status = 'under_review';

    IF v_order.status = 'payment_review' AND v_other_under_review = 0 THEN
      UPDATE public.orders
      SET status = 'awaiting_payment'
      WHERE id = v_order.id;
    END IF;

    INSERT INTO public.order_milestones (order_id, stage, title, summary, created_by)
    VALUES (
      v_order.id,
      'awaiting_payment',
      'Payment proof needs attention',
      'Finance could not verify the uploaded bank transfer proof: ' || v_clean_notes,
      auth.uid()
    );

    INSERT INTO public.notifications (user_id, kind, title, body, link_path)
    VALUES (
      v_order.user_id,
      'payment_rejected',
      'Payment proof rejected for ' || v_order.reference,
      'Finance could not verify your transfer proof (' || v_clean_notes || '). Please review and upload an updated bank transfer slip.',
      '/app/orders/' || v_order.reference
    );

    PERFORM public.write_audit_log(
      'reject_payment',
      'payments',
      v_payment.id,
      jsonb_build_object('status', v_payment.status),
      jsonb_build_object('status', 'rejected', 'order_reference', v_order.reference, 'notes', v_clean_notes)
    );
    RETURN;
  END IF;

  -- Confirmed decision
  IF p_confirmed_amount_minor IS NULL OR p_confirmed_amount_minor <= 0 THEN
    RAISE EXCEPTION 'Confirmed cleared amount must be greater than zero';
  END IF;

  IF char_length(v_clean_event_id) < 3 OR char_length(v_clean_event_id) > 160 THEN
    RAISE EXCEPTION 'Enter the unique bank statement or NIP reference (3 to 160 characters) to prevent duplicate confirmations';
  END IF;

  SELECT COALESCE(SUM(p.confirmed_amount_minor), 0)
  INTO v_prior_confirmed
  FROM public.payments p
  WHERE p.order_id = v_order.id
    AND p.id <> v_payment.id
    AND p.status IN ('confirmed', 'part_paid', 'overpaid');

  v_new_total_confirmed := v_prior_confirmed + p_confirmed_amount_minor;
  v_remaining_after := GREATEST(0, v_order.snapshot_total_minor - v_new_total_confirmed);

  IF v_new_total_confirmed < v_order.snapshot_total_minor THEN
    v_next_payment_status := 'part_paid';
  ELSIF v_new_total_confirmed > v_order.snapshot_total_minor THEN
    v_next_payment_status := 'overpaid';
  ELSE
    v_next_payment_status := 'confirmed';
  END IF;

  -- Unique (provider, provider_event_id) constraint guarantees duplicate bank references fail atomically
  INSERT INTO public.payment_events (
    payment_id,
    provider,
    provider_event_id,
    event_type,
    amount_minor,
    currency,
    payload
  )
  VALUES (
    v_payment.id,
    'manual_bank',
    v_clean_event_id,
    v_next_payment_status,
    p_confirmed_amount_minor,
    v_payment.currency,
    jsonb_build_object(
      'notes', v_clean_notes,
      'reviewed_by', auth.uid(),
      'cumulative_confirmed_minor', v_new_total_confirmed,
      'order_total_minor', v_order.snapshot_total_minor
    )
  );

  UPDATE public.payments
  SET status = v_next_payment_status,
      confirmed_amount_minor = p_confirmed_amount_minor,
      reviewed_by = auth.uid(),
      reviewed_at = timezone('utc', now()),
      review_notes = v_clean_notes
  WHERE id = v_payment.id;

  -- Issue official receipt strictly for confirmed cleared funds
  INSERT INTO public.receipts (
    order_id,
    payment_id,
    currency,
    amount_minor,
    issued_by
  )
  VALUES (
    v_order.id,
    v_payment.id,
    v_payment.currency,
    p_confirmed_amount_minor,
    auth.uid()
  )
  RETURNING id, receipt_number INTO v_receipt_id, v_receipt_number;

  IF v_new_total_confirmed >= v_order.snapshot_total_minor THEN
    v_next_order_status := 'paid';

    UPDATE public.orders
    SET status = 'paid'
    WHERE id = v_order.id;

    UPDATE public.invoices
    SET status = 'paid'
    WHERE order_id = v_order.id
      AND status = 'issued';

    INSERT INTO public.order_milestones (order_id, stage, title, summary, created_by)
    VALUES (
      v_order.id,
      'paid',
      'Payment confirmed (' || v_receipt_number || ')',
      CASE
        WHEN v_next_payment_status = 'overpaid' THEN 'Cleared bank transfer verified (overpayment noted for Finance adjustment). Official receipt ' || v_receipt_number || ' issued.'
        ELSE 'Cleared payment verified against bank records. Official receipt ' || v_receipt_number || ' issued and order is ready for supplier purchasing.'
      END,
      auth.uid()
    );

    INSERT INTO public.notifications (user_id, kind, title, body, link_path)
    VALUES (
      v_order.user_id,
      'payment_confirmed',
      'Payment confirmed for ' || v_order.reference,
      'Cleared bank transfer confirmed and official receipt ' || v_receipt_number || ' has been issued.',
      '/app/orders/' || v_order.reference
    );
  ELSE
    SELECT count(*) INTO v_other_under_review
    FROM public.payments p
    WHERE p.order_id = v_order.id
      AND p.id <> v_payment.id
      AND p.status = 'under_review';

    v_next_order_status := CASE WHEN v_other_under_review > 0 THEN 'payment_review' ELSE 'awaiting_payment' END;

    UPDATE public.orders
    SET status = v_next_order_status
    WHERE id = v_order.id;

    INSERT INTO public.order_milestones (order_id, stage, title, summary, created_by)
    VALUES (
      v_order.id,
      'awaiting_payment',
      'Part payment confirmed (' || v_receipt_number || ')',
      'Cleared partial transfer verified and receipt ' || v_receipt_number || ' issued. Remaining balance must clear before supplier purchasing starts.',
      auth.uid()
    );

    INSERT INTO public.notifications (user_id, kind, title, body, link_path)
    VALUES (
      v_order.user_id,
      'payment_part_paid',
      'Part payment confirmed for ' || v_order.reference,
      'Receipt ' || v_receipt_number || ' has been issued for your partial transfer. Upload proof for the remaining balance to complete payment.',
      '/app/orders/' || v_order.reference
    );
  END IF;

  PERFORM public.write_audit_log(
    'confirm_payment',
    'payments',
    v_payment.id,
    jsonb_build_object('status', v_payment.status, 'order_status', v_order.status),
    jsonb_build_object(
      'status', v_next_payment_status,
      'order_status', v_next_order_status,
      'confirmed_amount_minor', p_confirmed_amount_minor,
      'cumulative_confirmed_minor', v_new_total_confirmed,
      'remaining_balance_minor', v_remaining_after,
      'receipt_id', v_receipt_id,
      'receipt_number', v_receipt_number,
      'provider_event_id', v_clean_event_id
    )
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Upgrade issue_order_invoice RPC to also notify the customer
-- ---------------------------------------------------------------------------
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
  v_invoice_number text;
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
  RETURNING id, invoice_number INTO v_invoice_id, v_invoice_number;

  INSERT INTO public.notifications (user_id, kind, title, body, link_path)
  VALUES (
    v_order.user_id,
    'invoice_issued',
    'Official invoice ' || v_invoice_number || ' ready for ' || v_order.reference,
    'Bank transfer payment instructions are now ready on your order page.',
    '/app/orders/' || v_order.reference
  );

  PERFORM public.write_audit_log(
    'issue_order_invoice',
    'invoices',
    v_invoice_id,
    NULL,
    jsonb_build_object(
      'order_id', v_order.id,
      'order_reference', v_order.reference,
      'invoice_number', v_invoice_number,
      'payment_account_id', v_acct.id,
      'currency', v_order.currency,
      'total_minor', v_order.snapshot_total_minor
    )
  );

  RETURN v_invoice_id;
END;
$$;

-- Lock RPC execution privileges to authenticated callers only
REVOKE ALL ON FUNCTION public.submit_payment_proof(uuid, bigint, text, text, text, text, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_payment_proof(uuid, bigint, text, text, text, text, text, bigint) TO authenticated;

REVOKE ALL ON FUNCTION public.confirm_payment(uuid, text, bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_payment(uuid, text, bigint, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.issue_order_invoice(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_order_invoice(uuid, uuid, integer) TO authenticated;
