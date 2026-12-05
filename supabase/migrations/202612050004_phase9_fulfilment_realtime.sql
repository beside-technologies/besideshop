-- BesideShop Phase 9: Fulfilment Milestones, Dated Evidence, Sample Approvals, Realtime Chat & Notifications, One-Tap Reorder
-- Rules enforced:
-- 1. Unpaid orders ('awaiting_payment', 'payment_review') can NEVER be pushed into purchasing/production/shipping/delivered via milestone RPCs.
-- 2. Off-the-shelf orders (is_custom_production = false) skip sample_approval and production cleanly.
-- 3. Sample approval decisions and one-tap reorders enforce strict customer/organisation ownership.
-- 4. Realtime publication covers messages, notifications, order_milestones, evidence, sample_approvals, and orders (RLS still applies to every subscriber).

-- ---------------------------------------------------------------------------
-- 1. Enable Supabase Realtime Postgres Changes idempotently
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  tbl text;
  rt_tables text[] := ARRAY[
    'messages',
    'notifications',
    'order_milestones',
    'evidence',
    'sample_approvals',
    'orders'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY rt_tables LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
      END IF;
    END LOOP;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Staff Order Fulfilment & Milestone RPC (RBAC: owner, admin, sourcing_agent)
-- ---------------------------------------------------------------------------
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
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agent can record fulfilment milestones';
  END IF;

  IF p_stage NOT IN (
    'purchasing',
    'sample_approval',
    'production',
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

  -- Strictly block fulfilment advancement before cleared payment confirmation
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

-- ---------------------------------------------------------------------------
-- 3. Staff Open Sample Approval Round RPC (RBAC: owner, admin, sourcing_agent)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.open_sample_approval_round(
  p_order_id uuid,
  p_summary text DEFAULT ''
)
RETURNS TABLE (sample_approval_id uuid, round_number integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_next_round integer;
  v_approval_id uuid;
  v_clean_summary text := trim(COALESCE(p_summary, ''));
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agent can open sample approval rounds';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_order.status IN ('awaiting_payment', 'payment_review', 'cancelled', 'delivered') THEN
    RAISE EXCEPTION 'Cannot open sample approval while order status is %', v_order.status;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.sample_approvals sa
    WHERE sa.order_id = v_order.id AND sa.status = 'pending'
  ) THEN
    RAISE EXCEPTION 'A sample approval round is already pending customer review on this order';
  END IF;

  SELECT COALESCE(MAX(sa.round_number), 0) + 1
  INTO v_next_round
  FROM public.sample_approvals sa
  WHERE sa.order_id = v_order.id;

  INSERT INTO public.sample_approvals (order_id, round_number, status)
  VALUES (v_order.id, v_next_round, 'pending')
  RETURNING id INTO v_approval_id;

  UPDATE public.orders
  SET
    is_custom_production = true,
    status = 'sample_approval'
  WHERE id = v_order.id;

  INSERT INTO public.order_milestones (order_id, stage, title, summary, is_customer_visible, created_by)
  VALUES (
    v_order.id,
    'sample_approval',
    'Sample round ' || v_next_round || ' ready for approval',
    COALESCE(NULLIF(v_clean_summary, ''), 'Review the dated sample photos or video in your order timeline and approve before bulk production begins.'),
    true,
    auth.uid()
  );

  INSERT INTO public.notifications (user_id, kind, title, body, link_path)
  VALUES (
    v_order.user_id,
    'sample_approval_ready',
    'Sample round ' || v_next_round || ' ready on ' || v_order.reference,
    'Please review the sample evidence and approve or request adjustments before production proceeds.',
    '/app/orders/' || v_order.reference
  );

  PERFORM public.write_audit_log(
    'open_sample_approval_round',
    'sample_approvals',
    v_approval_id,
    NULL,
    jsonb_build_object(
      'order_id', v_order.id,
      'order_reference', v_order.reference,
      'round_number', v_next_round
    )
  );

  RETURN QUERY SELECT v_approval_id, v_next_round;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Upgrade Customer Sample Approval Decision RPC (strict customer/org ownership)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.respond_to_sample_approval(
  p_sample_approval_id uuid,
  p_decision text,
  p_notes text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sample public.sample_approvals%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_clean_notes text := trim(COALESCE(p_notes, ''));
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_decision NOT IN ('approved', 'changes_requested') THEN
    RAISE EXCEPTION 'Decision must be approved or changes_requested';
  END IF;

  IF p_decision = 'changes_requested' AND char_length(v_clean_notes) < 3 THEN
    RAISE EXCEPTION 'Please describe the adjustments needed on the sample';
  END IF;

  SELECT * INTO v_sample FROM public.sample_approvals WHERE id = p_sample_approval_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sample approval record not found';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_sample.order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent order not found';
  END IF;

  IF NOT (
    v_order.user_id = auth.uid()
    OR (v_order.organization_id IS NOT NULL AND public.is_org_member(v_order.organization_id))
  ) THEN
    RAISE EXCEPTION 'Not authorised to decide this sample approval';
  END IF;

  IF v_sample.status <> 'pending' THEN
    RAISE EXCEPTION 'This sample approval round has already been decided';
  END IF;

  UPDATE public.sample_approvals
  SET status = p_decision,
      customer_notes = v_clean_notes,
      decided_by = auth.uid(),
      decided_at = timezone('utc', now())
  WHERE id = v_sample.id;

  IF p_decision = 'approved' THEN
    UPDATE public.orders
    SET status = 'production'
    WHERE id = v_order.id AND status = 'sample_approval';

    INSERT INTO public.order_milestones (order_id, stage, title, summary, is_customer_visible, created_by)
    VALUES (
      v_order.id,
      'production',
      'Sample round ' || v_sample.round_number || ' approved',
      COALESCE(NULLIF(v_clean_notes, ''), 'Customer approved sample. Order cleared to proceed to bulk production.'),
      true,
      auth.uid()
    );
  ELSE
    INSERT INTO public.order_milestones (order_id, stage, title, summary, is_customer_visible, created_by)
    VALUES (
      v_order.id,
      'sample_approval',
      'Sample round ' || v_sample.round_number || ' changes requested',
      v_clean_notes,
      true,
      auth.uid()
    );

    INSERT INTO public.messages (order_id, sender_user_id, sender_is_staff, body)
    VALUES (
      v_order.id,
      auth.uid(),
      false,
      'Sample round ' || v_sample.round_number || ' adjustments requested: ' || v_clean_notes
    );
  END IF;

  PERFORM public.write_audit_log(
    'respond_to_sample_approval',
    'sample_approvals',
    v_sample.id,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object(
      'status', p_decision,
      'order_reference', v_order.reference,
      'round_number', v_sample.round_number,
      'notes', v_clean_notes
    )
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. One-Tap Reorder RPC (clones original request & items into a fresh request)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reorder_from_order(
  p_order_id uuid,
  p_quantity integer DEFAULT NULL,
  p_delivery_city text DEFAULT NULL,
  p_notes text DEFAULT ''
)
RETURNS TABLE (request_id uuid, reference text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_orig_req public.requests%ROWTYPE;
  v_new_req_id uuid;
  v_new_ref text;
  v_city text;
  v_extra_notes text := trim(COALESCE(p_notes, ''));
  v_desc text;
  v_first_copied boolean := false;
  v_item record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF NOT (
    v_order.user_id = auth.uid()
    OR (v_order.organization_id IS NOT NULL AND public.is_org_member(v_order.organization_id))
  ) THEN
    RAISE EXCEPTION 'Not authorised to reorder from this order';
  END IF;

  IF p_quantity IS NOT NULL AND (p_quantity < 1 OR p_quantity > 100000000) THEN
    RAISE EXCEPTION 'Reorder quantity must be a positive whole number';
  END IF;

  SELECT * INTO v_orig_req FROM public.requests WHERE id = v_order.request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original request record could not be located';
  END IF;

  v_city := COALESCE(NULLIF(trim(COALESCE(p_delivery_city, '')), ''), v_order.delivery_city);
  v_desc := 'Reorder based on previous order ' || v_order.reference || ' (original request ' || v_orig_req.reference || ').'
    || CASE WHEN char_length(v_orig_req.description) > 0 THEN E'\n\nOriginal notes: ' || v_orig_req.description ELSE '' END
    || CASE WHEN char_length(v_extra_notes) > 0 THEN E'\n\nReorder updates: ' || v_extra_notes ELSE '' END;

  INSERT INTO public.requests (
    user_id,
    organization_id,
    category,
    title,
    description,
    delivery_city,
    delivery_address,
    target_date,
    status,
    assigned_staff_id,
    source
  )
  VALUES (
    auth.uid(),
    v_order.organization_id,
    v_orig_req.category,
    v_orig_req.title,
    v_desc,
    v_city,
    v_order.delivery_address,
    NULL,
    'submitted',
    NULL,
    'portal'
  )
  RETURNING id, public.requests.reference INTO v_new_req_id, v_new_ref;

  FOR v_item IN
    SELECT * FROM public.request_items
    WHERE request_id = v_orig_req.id
    ORDER BY created_at ASC
  LOOP
    INSERT INTO public.request_items (
      request_id,
      item_name,
      quantity,
      unit,
      specifications,
      target_unit_price_minor,
      currency
    )
    VALUES (
      v_new_req_id,
      v_item.item_name,
      CASE WHEN NOT v_first_copied AND p_quantity IS NOT NULL THEN p_quantity ELSE v_item.quantity END,
      v_item.unit,
      COALESCE(v_item.specifications, '{}'::jsonb) || jsonb_build_object('reorder_from_order', v_order.reference),
      v_item.target_unit_price_minor,
      v_item.currency
    );
    v_first_copied := true;
  END LOOP;

  -- Fallback item if original request had no items rows
  IF NOT v_first_copied THEN
    INSERT INTO public.request_items (request_id, item_name, quantity, unit, specifications, currency)
    VALUES (
      v_new_req_id,
      v_orig_req.title,
      COALESCE(p_quantity, 1),
      'units',
      jsonb_build_object('reorder_from_order', v_order.reference),
      v_order.currency
    );
  END IF;

  INSERT INTO public.notifications (user_id, kind, title, body, link_path)
  VALUES (
    auth.uid(),
    'request_submitted',
    'Reorder request ' || v_new_ref || ' created',
    'Created from ' || v_order.reference || '. Our team will confirm updated pricing and freight in a fresh written quote.',
    '/app/requests/' || v_new_ref
  );

  PERFORM public.write_audit_log(
    'reorder_from_order',
    'requests',
    v_new_req_id,
    jsonb_build_object('source_order_id', v_order.id, 'source_order_reference', v_order.reference),
    jsonb_build_object('new_request_id', v_new_req_id, 'new_reference', v_new_ref, 'delivery_city', v_city)
  );

  RETURN QUERY SELECT v_new_req_id, v_new_ref;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Automatic Customer Notification Trigger on Staff Chat Reply
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_staff_message_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_ref text;
  v_link text;
BEGIN
  IF NEW.sender_is_staff IS DISTINCT FROM true THEN
    RETURN NEW;
  END IF;

  IF NEW.order_id IS NOT NULL THEN
    SELECT o.user_id, o.reference INTO v_user_id, v_ref
    FROM public.orders o WHERE o.id = NEW.order_id;
    v_link := '/app/orders/' || v_ref;
  ELSIF NEW.request_id IS NOT NULL THEN
    SELECT r.user_id, r.reference INTO v_user_id, v_ref
    FROM public.requests r WHERE r.id = NEW.request_id;
    v_link := '/app/requests/' || v_ref;
  END IF;

  IF v_user_id IS NOT NULL AND v_user_id <> NEW.sender_user_id THEN
    INSERT INTO public.notifications (user_id, kind, title, body, link_path)
    VALUES (
      v_user_id,
      'new_message',
      'New message on ' || COALESCE(v_ref, 'BesideShop'),
      left(trim(NEW.body), 160),
      v_link
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_notify_customer ON public.messages;
CREATE TRIGGER trg_messages_notify_customer
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_staff_message_notification();

-- Lock all Phase 9 RPC grants strictly to authenticated callers only
REVOKE ALL ON FUNCTION public.record_order_milestone(uuid, text, text, text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_order_milestone(uuid, text, text, text, boolean, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.open_sample_approval_round(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.open_sample_approval_round(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.respond_to_sample_approval(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_sample_approval(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.reorder_from_order(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_from_order(uuid, integer, text, text) TO authenticated;
