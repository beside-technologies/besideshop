-- BesideShop Phase 4: Row-Level Security, Staff RBAC, Immutability Triggers, and Transactional RPCs

-- ---------------------------------------------------------------------------
-- 1. Enable Row-Level Security on every table
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyb_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.request_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_quote_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sample_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 2. RBAC & Ownership Helper Functions (SECURITY DEFINER, locked search_path)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.role
  FROM public.staff s
  WHERE s.user_id = auth.uid()
    AND s.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.staff_role() IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.has_staff_role(p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.staff_role() = ANY(p_roles), false);
$$;

CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_org_id IS NULL OR auth.uid() IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.organizations o
      WHERE o.id = p_org_id
        AND o.owner_user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.organization_members om
      WHERE om.organization_id = p_org_id
        AND om.user_id = auth.uid()
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.can_access_request(p_request_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    WHEN public.is_active_staff() THEN true
    ELSE EXISTS (
      SELECT 1
      FROM public.requests r
      WHERE r.id = p_request_id
        AND (
          r.user_id = auth.uid()
          OR (r.organization_id IS NOT NULL AND public.is_org_member(r.organization_id))
        )
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.can_access_order(p_order_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    WHEN public.is_active_staff() THEN true
    ELSE EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = p_order_id
        AND (
          o.user_id = auth.uid()
          OR (o.organization_id IS NOT NULL AND public.is_org_member(o.organization_id))
        )
    )
  END;
$$;

-- Append-only audit log helper (callable only by SECURITY DEFINER functions)
CREATE OR REPLACE FUNCTION public.write_audit_log(
  p_action text,
  p_entity_table text,
  p_entity_id uuid,
  p_before jsonb DEFAULT NULL,
  p_after jsonb DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
BEGIN
  v_role := COALESCE(public.staff_role(), CASE WHEN auth.uid() IS NOT NULL THEN 'customer' ELSE 'system' END);
  INSERT INTO public.audit_log (
    actor_user_id,
    actor_role,
    action,
    entity_table,
    entity_id,
    before_state,
    after_state,
    metadata
  )
  VALUES (
    auth.uid(),
    v_role,
    p_action,
    p_entity_table,
    p_entity_id,
    p_before,
    p_after,
    COALESCE(p_metadata, '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.write_audit_log(text, text, uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Automatic Profile Creation & Security Guard Triggers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Ensure organization creator is always added as owner member
CREATE OR REPLACE FUNCTION public.handle_new_organization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.organization_members (organization_id, user_id, role)
  VALUES (NEW.id, NEW.owner_user_id, 'owner')
  ON CONFLICT (organization_id, user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_organizations_add_owner
  AFTER INSERT ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_organization();

-- Prevent customers from directly mutating kyb_status on organizations
CREATE OR REPLACE FUNCTION public.guard_organization_kyb_status()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NOT public.has_staff_role(ARRAY['owner', 'admin', 'compliance']) THEN
    NEW.kyb_status := 'unverified';
  ELSIF TG_OP = 'UPDATE'
    AND NEW.kyb_status IS DISTINCT FROM OLD.kyb_status
    AND current_setting('app.allow_kyb_status_update', true) IS DISTINCT FROM 'on'
    AND NOT public.has_staff_role(ARRAY['owner', 'admin', 'compliance'])
  THEN
    RAISE EXCEPTION 'Only authorised compliance staff can change organization KYB status';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_organizations_guard_kyb
  BEFORE INSERT OR UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.guard_organization_kyb_status();

-- Prevent sent quotes (and their options/lines) from being edited or deleted
CREATE OR REPLACE FUNCTION public.prevent_sent_quote_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_status text;
BEGIN
  IF TG_TABLE_NAME = 'quotes' THEN
    IF OLD.status <> 'draft' AND current_setting('app.allow_quote_status_transition', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'Sent quotes are immutable. Create a new quote version instead.';
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_TABLE_NAME = 'quote_options' THEN
    SELECT q.status INTO v_status
    FROM public.quotes q
    WHERE q.id = COALESCE(NEW.quote_id, OLD.quote_id);
  ELSIF TG_TABLE_NAME = 'quote_lines' THEN
    SELECT q.status INTO v_status
    FROM public.quote_options qo
    JOIN public.quotes q ON q.id = qo.quote_id
    WHERE qo.id = COALESCE(NEW.quote_option_id, OLD.quote_option_id);
  END IF;

  IF v_status IS NOT NULL
    AND v_status <> 'draft'
    AND current_setting('app.allow_quote_status_transition', true) IS DISTINCT FROM 'on'
  THEN
    RAISE EXCEPTION 'Quote options and lines are immutable once a quote has been sent.';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_quotes_immutable
  BEFORE UPDATE OR DELETE ON public.quotes
  FOR EACH ROW EXECUTE FUNCTION public.prevent_sent_quote_mutation();

CREATE TRIGGER trg_quote_options_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON public.quote_options
  FOR EACH ROW EXECUTE FUNCTION public.prevent_sent_quote_mutation();

CREATE TRIGGER trg_quote_lines_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON public.quote_lines
  FOR EACH ROW EXECUTE FUNCTION public.prevent_sent_quote_mutation();

-- Prevent any UPDATE or DELETE on audit_log
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is strictly append-only and cannot be modified or deleted';
END;
$$;

CREATE TRIGGER trg_audit_log_append_only
  BEFORE UPDATE OR DELETE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- ---------------------------------------------------------------------------
-- 4. Row-Level Security Policies (Customer isolation + Staff RBAC)
-- ---------------------------------------------------------------------------

-- profiles
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_active_staff());

CREATE POLICY profiles_insert ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- organizations
CREATE POLICY organizations_select ON public.organizations
  FOR SELECT TO authenticated
  USING (public.is_org_member(id) OR public.is_active_staff());

CREATE POLICY organizations_insert ON public.organizations
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = auth.uid());

CREATE POLICY organizations_update ON public.organizations
  FOR UPDATE TO authenticated
  USING (owner_user_id = auth.uid() OR public.has_staff_role(ARRAY['owner', 'admin', 'compliance']))
  WITH CHECK (owner_user_id = auth.uid() OR public.has_staff_role(ARRAY['owner', 'admin', 'compliance']));

-- organization_members
CREATE POLICY org_members_select ON public.organization_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_org_member(organization_id) OR public.is_active_staff());

CREATE POLICY org_members_insert ON public.organization_members
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.organizations o
      WHERE o.id = organization_id AND o.owner_user_id = auth.uid()
    )
    OR public.has_staff_role(ARRAY['owner', 'admin'])
  );

CREATE POLICY org_members_delete ON public.organization_members
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.organizations o
      WHERE o.id = organization_id AND o.owner_user_id = auth.uid()
    )
    OR public.has_staff_role(ARRAY['owner', 'admin'])
  );

-- staff (RBAC: active staff can view roster; ONLY active owners can modify)
CREATE POLICY staff_select ON public.staff
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_active_staff());

CREATE POLICY staff_insert_owner_only ON public.staff
  FOR INSERT TO authenticated
  WITH CHECK (public.has_staff_role(ARRAY['owner']));

CREATE POLICY staff_update_owner_only ON public.staff
  FOR UPDATE TO authenticated
  USING (public.has_staff_role(ARRAY['owner']))
  WITH CHECK (public.has_staff_role(ARRAY['owner']));

CREATE POLICY staff_delete_owner_only ON public.staff
  FOR DELETE TO authenticated
  USING (public.has_staff_role(ARRAY['owner']));

-- kyb_submissions (Compliance / Admin / Owner review)
CREATE POLICY kyb_select ON public.kyb_submissions
  FOR SELECT TO authenticated
  USING (
    public.is_org_member(organization_id)
    OR public.has_staff_role(ARRAY['owner', 'admin', 'compliance', 'finance'])
  );

CREATE POLICY kyb_insert_customer ON public.kyb_submissions
  FOR INSERT TO authenticated
  WITH CHECK (
    submitted_by = auth.uid()
    AND public.is_org_member(organization_id)
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

-- requests
CREATE POLICY requests_select ON public.requests
  FOR SELECT TO authenticated
  USING (public.can_access_request(id));

CREATE POLICY requests_insert_customer ON public.requests
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND status = 'submitted'
    AND assigned_staff_id IS NULL
    AND (organization_id IS NULL OR public.is_org_member(organization_id))
  );

CREATE POLICY requests_update_staff ON public.requests
  FOR UPDATE TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']));

-- request_items
CREATE POLICY request_items_select ON public.request_items
  FOR SELECT TO authenticated
  USING (public.can_access_request(request_id));

CREATE POLICY request_items_insert ON public.request_items
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.requests r
      WHERE r.id = request_id
        AND r.user_id = auth.uid()
        AND r.status = 'submitted'
    )
    OR public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent'])
  );

CREATE POLICY request_items_update_staff ON public.request_items
  FOR UPDATE TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']));

-- suppliers (Strictly staff-only: zero customer visibility)
CREATE POLICY suppliers_select_staff ON public.suppliers
  FOR SELECT TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'finance']));

CREATE POLICY suppliers_write_staff ON public.suppliers
  FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']));

-- supplier_quote_costs (Strictly staff-only: hides supplier costs and internal notes from customers)
CREATE POLICY supplier_costs_select_staff ON public.supplier_quote_costs
  FOR SELECT TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'finance']));

CREATE POLICY supplier_costs_write_staff ON public.supplier_quote_costs
  FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']));

-- quotes (Customers see non-draft quotes for their requests only)
CREATE POLICY quotes_select ON public.quotes
  FOR SELECT TO authenticated
  USING (
    public.is_active_staff()
    OR (status <> 'draft' AND public.can_access_request(request_id))
  );

CREATE POLICY quotes_write_staff ON public.quotes
  FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']));

-- quote_options
CREATE POLICY quote_options_select ON public.quote_options
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.quotes q
      WHERE q.id = quote_id
        AND (
          public.is_active_staff()
          OR (q.status <> 'draft' AND public.can_access_request(q.request_id))
        )
    )
  );

CREATE POLICY quote_options_write_staff ON public.quote_options
  FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']));

-- quote_lines
CREATE POLICY quote_lines_select ON public.quote_lines
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.quote_options qo
      JOIN public.quotes q ON q.id = qo.quote_id
      WHERE qo.id = quote_option_id
        AND (
          public.is_active_staff()
          OR (q.status <> 'draft' AND public.can_access_request(q.request_id))
        )
    )
  );

CREATE POLICY quote_lines_write_staff ON public.quote_lines
  FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']));

-- orders (Customers read own/org orders only; creation only through accept_quote RPC)
CREATE POLICY orders_select ON public.orders
  FOR SELECT TO authenticated
  USING (public.can_access_order(id));

CREATE POLICY orders_update_staff ON public.orders
  FOR UPDATE TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'finance']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'finance']));

-- order_milestones
CREATE POLICY order_milestones_select ON public.order_milestones
  FOR SELECT TO authenticated
  USING (
    public.is_active_staff()
    OR (is_customer_visible = true AND public.can_access_order(order_id))
  );

CREATE POLICY order_milestones_write_staff ON public.order_milestones
  FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']));

-- evidence
CREATE POLICY evidence_select ON public.evidence
  FOR SELECT TO authenticated
  USING (public.can_access_order(order_id));

CREATE POLICY evidence_write_staff ON public.evidence
  FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']));

-- sample_approvals
CREATE POLICY sample_approvals_select ON public.sample_approvals
  FOR SELECT TO authenticated
  USING (public.can_access_order(order_id));

CREATE POLICY sample_approvals_insert_staff ON public.sample_approvals
  FOR INSERT TO authenticated
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']));

-- payments (Customers read own/org payments; proof submitted via submit_payment_proof RPC; confirmation via confirm_payment RPC)
CREATE POLICY payments_select ON public.payments
  FOR SELECT TO authenticated
  USING (public.can_access_order(order_id));

-- payment_events (Strictly Finance / Admin / Owner read-only; written by RPC or service-role webhook)
CREATE POLICY payment_events_select_staff ON public.payment_events
  FOR SELECT TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'finance']));

-- invoices
CREATE POLICY invoices_select ON public.invoices
  FOR SELECT TO authenticated
  USING (public.can_access_order(order_id));

CREATE POLICY invoices_write_finance ON public.invoices
  FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'finance']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'finance']));

-- receipts
CREATE POLICY receipts_select ON public.receipts
  FOR SELECT TO authenticated
  USING (public.can_access_order(order_id));

CREATE POLICY receipts_write_finance ON public.receipts
  FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'finance']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'finance']));

-- messages
CREATE POLICY messages_select ON public.messages
  FOR SELECT TO authenticated
  USING (
    public.is_active_staff()
    OR (request_id IS NOT NULL AND public.can_access_request(request_id))
    OR (order_id IS NOT NULL AND public.can_access_order(order_id))
  );

CREATE POLICY messages_insert ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_user_id = auth.uid()
    AND (
      (sender_is_staff = true AND public.is_active_staff())
      OR (
        sender_is_staff = false
        AND (
          (request_id IS NOT NULL AND public.can_access_request(request_id))
          OR (order_id IS NOT NULL AND public.can_access_order(order_id))
        )
      )
    )
  );

-- attachments
CREATE POLICY attachments_select ON public.attachments
  FOR SELECT TO authenticated
  USING (
    public.is_active_staff()
    OR owner_user_id = auth.uid()
    OR (organization_id IS NOT NULL AND public.is_org_member(organization_id))
    OR (request_id IS NOT NULL AND public.can_access_request(request_id))
    OR (order_id IS NOT NULL AND public.can_access_order(order_id))
  );

CREATE POLICY attachments_insert ON public.attachments
  FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND storage_provider = 'cloudinary'
    AND cloudinary_delivery_type = 'authenticated'
    AND (
      public.is_active_staff()
      OR (
        owner_user_id = auth.uid()
        AND (
          (request_id IS NOT NULL AND public.can_access_request(request_id))
          OR (order_id IS NOT NULL AND public.can_access_order(order_id))
        )
      )
    )
  );

-- notifications
CREATE POLICY notifications_select ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_staff_role(ARRAY['owner', 'admin']));

CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY notifications_insert_staff ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_staff());

-- pricing_tiers (Public read of active tiers; ONLY owner or admin can modify)
CREATE POLICY pricing_tiers_public_select ON public.pricing_tiers
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_active_staff());

CREATE POLICY pricing_tiers_write_admin ON public.pricing_tiers
  FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin']));

-- audit_log (Read-only for Owner / Admin / Finance / Compliance; zero customer access; append-only)
CREATE POLICY audit_log_select_staff ON public.audit_log
  FOR SELECT TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'finance', 'compliance']));

-- ---------------------------------------------------------------------------
-- 5. Transactional Server RPC Functions (State Transitions + Audit Trail)
-- ---------------------------------------------------------------------------

-- Atomic Quote Acceptance: checks caller, ownership, not expired, option belongs to quote, one order only.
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

-- Customer requests quote changes (cannot edit sent quote directly)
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
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_quote FROM public.quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quote not found';
  END IF;

  IF NOT public.can_access_request(v_quote.request_id) OR public.is_active_staff() THEN
    RAISE EXCEPTION 'Not authorised to request changes on this quote';
  END IF;

  IF v_quote.status <> 'sent' THEN
    RAISE EXCEPTION 'Changes can only be requested on a sent quote';
  END IF;

  PERFORM set_config('app.allow_quote_status_transition', 'on', true);
  UPDATE public.quotes SET status = 'changes_requested' WHERE id = v_quote.id;

  IF char_length(trim(COALESCE(p_notes, ''))) > 0 THEN
    INSERT INTO public.messages (request_id, sender_user_id, sender_is_staff, body)
    VALUES (v_quote.request_id, auth.uid(), false, trim(p_notes));
  END IF;

  PERFORM public.write_audit_log(
    'request_quote_changes',
    'quotes',
    v_quote.id,
    jsonb_build_object('status', 'sent'),
    jsonb_build_object('status', 'changes_requested')
  );
END;
$$;

-- Customer submits manual bank transfer proof (moves order to payment_review, NEVER paid)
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

  IF p_submitted_amount_minor <= 0 THEN
    RAISE EXCEPTION 'Submitted amount must be positive';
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
    v_order.snapshot_total_minor,
    p_submitted_amount_minor,
    'under_review',
    p_transfer_reference,
    'cloudinary',
    p_cloudinary_public_id,
    p_cloudinary_resource_type,
    'authenticated',
    p_original_filename,
    p_mime_type,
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
    'Bank transfer proof received and queued for verification against the bank statement.',
    auth.uid()
  );

  PERFORM public.write_audit_log(
    'submit_payment_proof',
    'payments',
    v_payment_id,
    NULL,
    jsonb_build_object('order_id', v_order.id, 'status', 'under_review', 'submitted_amount_minor', p_submitted_amount_minor)
  );

  RETURN v_payment_id;
END;
$$;

-- Staff RBAC (owner, admin, finance only): confirm or reject payment against bank statement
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
  v_next_payment_status text;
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

  IF v_payment.status NOT IN ('under_review', 'part_paid') THEN
    RAISE EXCEPTION 'Payment cannot be reviewed from status %', v_payment.status;
  END IF;

  IF p_decision = 'rejected' THEN
    UPDATE public.payments
    SET status = 'rejected',
        reviewed_by = auth.uid(),
        reviewed_at = timezone('utc', now()),
        review_notes = COALESCE(p_notes, '')
    WHERE id = v_payment.id;

    UPDATE public.orders
    SET status = 'awaiting_payment'
    WHERE id = v_payment.order_id AND status = 'payment_review';

    PERFORM public.write_audit_log(
      'reject_payment',
      'payments',
      v_payment.id,
      jsonb_build_object('status', v_payment.status),
      jsonb_build_object('status', 'rejected', 'notes', p_notes)
    );
    RETURN;
  END IF;

  IF p_confirmed_amount_minor IS NULL OR p_confirmed_amount_minor <= 0 THEN
    RAISE EXCEPTION 'Confirmed amount must be greater than zero';
  END IF;

  IF p_confirmed_amount_minor < v_payment.expected_amount_minor THEN
    v_next_payment_status := 'part_paid';
  ELSIF p_confirmed_amount_minor > v_payment.expected_amount_minor THEN
    v_next_payment_status := 'overpaid';
  ELSE
    v_next_payment_status := 'confirmed';
  END IF;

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
    p_provider_event_id,
    v_next_payment_status,
    p_confirmed_amount_minor,
    v_payment.currency,
    jsonb_build_object('notes', COALESCE(p_notes, ''), 'reviewed_by', auth.uid())
  );

  UPDATE public.payments
  SET status = v_next_payment_status,
      confirmed_amount_minor = p_confirmed_amount_minor,
      reviewed_by = auth.uid(),
      reviewed_at = timezone('utc', now()),
      review_notes = COALESCE(p_notes, '')
  WHERE id = v_payment.id;

  IF v_next_payment_status IN ('confirmed', 'overpaid') THEN
    UPDATE public.orders
    SET status = 'paid'
    WHERE id = v_payment.order_id;

    INSERT INTO public.receipts (
      order_id,
      payment_id,
      currency,
      amount_minor,
      issued_by
    )
    VALUES (
      v_payment.order_id,
      v_payment.id,
      v_payment.currency,
      p_confirmed_amount_minor,
      auth.uid()
    );

    INSERT INTO public.order_milestones (order_id, stage, title, summary, created_by)
    VALUES (
      v_payment.order_id,
      'paid',
      'Payment confirmed',
      'Cleared payment verified against bank records. Order is ready for supplier purchasing.',
      auth.uid()
    );
  END IF;

  PERFORM public.write_audit_log(
    'confirm_payment',
    'payments',
    v_payment.id,
    jsonb_build_object('status', v_payment.status),
    jsonb_build_object('status', v_next_payment_status, 'confirmed_amount_minor', p_confirmed_amount_minor)
  );
END;
$$;

-- Staff RBAC (owner, admin, compliance only): approve or reject business KYB
CREATE OR REPLACE FUNCTION public.review_kyb_submission(
  p_submission_id uuid,
  p_decision text,
  p_notes text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub public.kyb_submissions%ROWTYPE;
  v_org_status text;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'compliance']) THEN
    RAISE EXCEPTION 'Only compliance, admin, or owner staff can review KYB submissions';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be approved or rejected';
  END IF;

  SELECT * INTO v_sub FROM public.kyb_submissions WHERE id = p_submission_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'KYB submission not found';
  END IF;

  v_org_status := CASE WHEN p_decision = 'approved' THEN 'verified' ELSE 'rejected' END;

  UPDATE public.kyb_submissions
  SET status = p_decision,
      reviewed_by = auth.uid(),
      reviewed_at = timezone('utc', now()),
      review_notes = COALESCE(p_notes, '')
  WHERE id = v_sub.id;

  PERFORM set_config('app.allow_kyb_status_update', 'on', true);
  UPDATE public.organizations
  SET kyb_status = v_org_status,
      cac_number = COALESCE(NULLIF(v_sub.cac_number, ''), cac_number),
      tin = COALESCE(NULLIF(v_sub.tin, ''), tin)
  WHERE id = v_sub.organization_id;

  PERFORM public.write_audit_log(
    'review_kyb_submission',
    'kyb_submissions',
    v_sub.id,
    jsonb_build_object('status', v_sub.status),
    jsonb_build_object('status', p_decision, 'organization_kyb_status', v_org_status)
  );
END;
$$;

-- Staff RBAC (owner only): create, update role, or deactivate staff member
CREATE OR REPLACE FUNCTION public.manage_staff_member(
  p_target_user_id uuid,
  p_email text,
  p_full_name text,
  p_role text,
  p_is_active boolean DEFAULT true
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.staff%ROWTYPE;
  v_active_owners integer;
  v_staff_id uuid;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only an active owner can manage staff roles';
  END IF;

  IF p_role NOT IN ('owner', 'admin', 'sourcing_agent', 'finance', 'compliance', 'support') THEN
    RAISE EXCEPTION 'Invalid staff role: %', p_role;
  END IF;

  SELECT * INTO v_existing FROM public.staff WHERE user_id = p_target_user_id FOR UPDATE;

  IF FOUND AND v_existing.role = 'owner' AND (p_role <> 'owner' OR p_is_active = false) THEN
    SELECT count(*) INTO v_active_owners
    FROM public.staff
    WHERE role = 'owner' AND is_active = true AND user_id <> p_target_user_id;

    IF v_active_owners < 1 THEN
      RAISE EXCEPTION 'Cannot demote or deactivate the last active owner';
    END IF;
  END IF;

  INSERT INTO public.staff (user_id, email, full_name, role, is_active, added_by)
  VALUES (p_target_user_id, lower(trim(p_email)), trim(p_full_name), p_role, p_is_active, auth.uid())
  ON CONFLICT (user_id) DO UPDATE
  SET email = EXCLUDED.email,
      full_name = EXCLUDED.full_name,
      role = EXCLUDED.role,
      is_active = EXCLUDED.is_active
  RETURNING id INTO v_staff_id;

  PERFORM public.write_audit_log(
    'manage_staff_member',
    'staff',
    v_staff_id,
    CASE WHEN v_existing.id IS NOT NULL THEN jsonb_build_object('role', v_existing.role, 'is_active', v_existing.is_active) ELSE NULL END,
    jsonb_build_object('role', p_role, 'is_active', p_is_active, 'target_user_id', p_target_user_id)
  );

  RETURN v_staff_id;
END;
$$;

-- Customer sample approval response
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
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_decision NOT IN ('approved', 'changes_requested') THEN
    RAISE EXCEPTION 'Decision must be approved or changes_requested';
  END IF;

  SELECT * INTO v_sample FROM public.sample_approvals WHERE id = p_sample_approval_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sample approval record not found';
  END IF;

  IF NOT public.can_access_order(v_sample.order_id) OR public.is_active_staff() THEN
    RAISE EXCEPTION 'Not authorised to decide this sample approval';
  END IF;

  IF v_sample.status <> 'pending' THEN
    RAISE EXCEPTION 'This sample approval round has already been decided';
  END IF;

  UPDATE public.sample_approvals
  SET status = p_decision,
      customer_notes = COALESCE(p_notes, ''),
      decided_by = auth.uid(),
      decided_at = timezone('utc', now())
  WHERE id = v_sample.id;

  PERFORM public.write_audit_log(
    'respond_to_sample_approval',
    'sample_approvals',
    v_sample.id,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', p_decision)
  );
END;
$$;

-- Explicit RPC execute grants (anon gets zero RPC execution rights)
REVOKE ALL ON FUNCTION public.accept_quote(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_quote(uuid, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.request_quote_changes(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_quote_changes(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.submit_payment_proof(uuid, bigint, text, text, text, text, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_payment_proof(uuid, bigint, text, text, text, text, text, bigint) TO authenticated;

REVOKE ALL ON FUNCTION public.confirm_payment(uuid, text, bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_payment(uuid, text, bigint, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.review_kyb_submission(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_kyb_submission(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.manage_staff_member(uuid, text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manage_staff_member(uuid, text, text, text, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.respond_to_sample_approval(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_sample_approval(uuid, text, text) TO authenticated;
