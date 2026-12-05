-- BesideShop Phase 6: Customer Sourcing Requests RPC, Public Inquiries Intake, Staff Triage, and Supplier CRUD
-- Rules enforced:
-- 1. All request creations are atomic (requests + request_items + notification + audit_log in one transaction).
-- 2. Public website inquiries (unauthenticated) live in public.public_inquiries with zero anon table grants;
--    writes happen exclusively through the submit-inquiry Edge Function (service_role) with bot and rate-limit checks.
-- 3. Customers can NEVER read public_inquiries or suppliers, and NEVER change request statuses directly.
-- 4. Staff triage, inquiry updates, and supplier upserts enforce RBAC and write append-only audit_log entries.

CREATE SEQUENCE IF NOT EXISTS public.inquiry_ref_seq START 100001;

-- ---------------------------------------------------------------------------
-- 1. public_inquiries (unauthenticated Quick Inquiry Modal & /contact submissions)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.public_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE DEFAULT ('BS-INQ-' || nextval('public.inquiry_ref_seq')::text),
  source text NOT NULL DEFAULT 'quick_modal'
    CHECK (source IN ('quick_modal', 'contact_page')),
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email text NOT NULL CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text,
  category text NOT NULL DEFAULT 'General',
  product_name text NOT NULL CHECK (char_length(trim(product_name)) >= 2),
  quantity_text text NOT NULL DEFAULT '',
  delivery_city text NOT NULL DEFAULT '',
  preferred_country text,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'contacted', 'converted', 'closed')),
  assigned_staff_id uuid REFERENCES public.staff (id) ON DELETE SET NULL,
  internal_notes text NOT NULL DEFAULT '',
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_public_inquiries_status
  ON public.public_inquiries (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_public_inquiries_ip_recent
  ON public.public_inquiries (ip_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_public_inquiries_email_recent
  ON public.public_inquiries (lower(email), created_at DESC);

DROP TRIGGER IF EXISTS trg_public_inquiries_updated_at ON public.public_inquiries;
CREATE TRIGGER trg_public_inquiries_updated_at
  BEFORE UPDATE ON public.public_inquiries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.public_inquiries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS public_inquiries_select_staff ON public.public_inquiries;
CREATE POLICY public_inquiries_select_staff ON public.public_inquiries
  FOR SELECT TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS public_inquiries_update_staff ON public.public_inquiries;
CREATE POLICY public_inquiries_update_staff ON public.public_inquiries
  FOR UPDATE TO authenticated
  USING (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'support']))
  WITH CHECK (public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'support']));

-- Least-privilege table and sequence GRANTs
REVOKE ALL ON public.public_inquiries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.inquiry_ref_seq FROM PUBLIC, anon, authenticated;

GRANT SELECT, UPDATE ON public.public_inquiries TO authenticated;
GRANT ALL ON public.public_inquiries TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.inquiry_ref_seq TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Atomic Customer Request Creation RPC
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_customer_request(
  p_category text,
  p_title text,
  p_description text DEFAULT '',
  p_delivery_city text DEFAULT '',
  p_delivery_address text DEFAULT NULL,
  p_target_date date DEFAULT NULL,
  p_organization_id uuid DEFAULT NULL,
  p_item_name text DEFAULT NULL,
  p_quantity integer DEFAULT 1,
  p_unit text DEFAULT 'units',
  p_currency char(3) DEFAULT 'NGN',
  p_target_unit_price_minor bigint DEFAULT NULL,
  p_specifications jsonb DEFAULT '{}'::jsonb
)
RETURNS TABLE (request_id uuid, reference text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_category text := trim(COALESCE(p_category, ''));
  v_title text := trim(COALESCE(p_title, ''));
  v_description text := trim(COALESCE(p_description, ''));
  v_city text := trim(COALESCE(p_delivery_city, ''));
  v_address text := NULLIF(trim(COALESCE(p_delivery_address, '')), '');
  v_item_name text := COALESCE(NULLIF(trim(COALESCE(p_item_name, '')), ''), v_title);
  v_unit text := COALESCE(NULLIF(trim(COALESCE(p_unit, '')), ''), 'units');
  v_currency char(3) := upper(trim(COALESCE(p_currency, 'NGN')));
  v_specs jsonb := COALESCE(p_specifications, '{}'::jsonb);
  v_request_id uuid;
  v_reference text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to submit a sourcing request';
  END IF;

  IF char_length(v_category) < 2 OR char_length(v_category) > 100 THEN
    RAISE EXCEPTION 'Please choose a valid sourcing category';
  END IF;

  IF char_length(v_title) < 3 OR char_length(v_title) > 180 THEN
    RAISE EXCEPTION 'Product name must be between 3 and 180 characters';
  END IF;

  IF char_length(v_city) < 2 OR char_length(v_city) > 120 THEN
    RAISE EXCEPTION 'Please provide a Nigerian delivery city';
  END IF;

  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 100000000 THEN
    RAISE EXCEPTION 'Quantity must be a positive whole number';
  END IF;

  IF v_currency !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'Currency must be a 3-letter ISO code such as NGN or USD';
  END IF;

  IF p_target_unit_price_minor IS NOT NULL AND p_target_unit_price_minor < 0 THEN
    RAISE EXCEPTION 'Target unit budget cannot be negative';
  END IF;

  IF p_organization_id IS NOT NULL AND NOT public.is_org_member(p_organization_id) THEN
    RAISE EXCEPTION 'You are not a member of the selected organisation';
  END IF;

  IF jsonb_typeof(v_specs) <> 'object' THEN
    RAISE EXCEPTION 'Specifications payload must be a JSON object';
  END IF;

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
    v_user_id,
    p_organization_id,
    v_category,
    v_title,
    v_description,
    v_city,
    v_address,
    p_target_date,
    'submitted',
    NULL,
    'portal'
  )
  RETURNING id, public.requests.reference INTO v_request_id, v_reference;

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
    v_request_id,
    v_item_name,
    p_quantity,
    v_unit,
    v_specs,
    p_target_unit_price_minor,
    v_currency
  );

  INSERT INTO public.notifications (
    user_id,
    kind,
    title,
    body,
    link_path
  )
  VALUES (
    v_user_id,
    'request_submitted',
    'Request ' || v_reference || ' received',
    'Your sourcing request for ' || v_title || ' (' || p_quantity || ' ' || v_unit || ') has been received by the BesideShop team.',
    '/app/requests/' || v_reference
  );

  PERFORM public.write_audit_log(
    'request_created',
    'requests',
    v_request_id,
    NULL,
    jsonb_build_object(
      'reference', v_reference,
      'category', v_category,
      'title', v_title,
      'delivery_city', v_city,
      'quantity', p_quantity,
      'unit', v_unit,
      'currency', v_currency,
      'organization_id', p_organization_id
    ),
    jsonb_build_object('source', 'portal')
  );

  RETURN QUERY SELECT v_request_id, v_reference;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Staff Request Triage & Assignment RPC (RBAC: owner, admin, sourcing_agent)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_request_triage(
  p_request_id uuid,
  p_status text DEFAULT NULL,
  p_assigned_staff_id uuid DEFAULT NULL,
  p_clear_assignee boolean DEFAULT false
)
RETURNS public.requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.requests%ROWTYPE;
  v_updated public.requests%ROWTYPE;
  v_next_status text;
  v_next_assignee uuid;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agent can triage requests';
  END IF;

  SELECT * INTO v_existing
  FROM public.requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found';
  END IF;

  v_next_status := COALESCE(NULLIF(trim(COALESCE(p_status, '')), ''), v_existing.status);

  IF v_next_status <> v_existing.status THEN
    IF v_existing.status = 'accepted' THEN
      RAISE EXCEPTION 'Accepted requests cannot be reverted via triage';
    END IF;
    IF v_next_status NOT IN ('submitted', 'sourcing', 'closed') THEN
      RAISE EXCEPTION 'Triage can only set status to submitted, sourcing, or closed';
    END IF;
  END IF;

  IF p_clear_assignee THEN
    v_next_assignee := NULL;
  ELSIF p_assigned_staff_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.staff s
      WHERE s.id = p_assigned_staff_id AND s.is_active = true
    ) THEN
      RAISE EXCEPTION 'Assigned staff member must be an active staff account';
    END IF;
    v_next_assignee := p_assigned_staff_id;
  ELSE
    v_next_assignee := v_existing.assigned_staff_id;
  END IF;

  UPDATE public.requests
  SET
    status = v_next_status,
    assigned_staff_id = v_next_assignee
  WHERE id = p_request_id
  RETURNING * INTO v_updated;

  IF v_next_status <> v_existing.status AND v_next_status IN ('sourcing', 'closed') THEN
    INSERT INTO public.notifications (
      user_id,
      kind,
      title,
      body,
      link_path
    )
    VALUES (
      v_existing.user_id,
      'request_status_updated',
      CASE
        WHEN v_next_status = 'sourcing' THEN 'Sourcing started for ' || v_existing.reference
        ELSE 'Request ' || v_existing.reference || ' closed'
      END,
      CASE
        WHEN v_next_status = 'sourcing' THEN 'Our sourcing team is now checking suppliers and freight options for ' || v_existing.title || '.'
        ELSE 'Your sourcing request ' || v_existing.reference || ' has been marked closed.'
      END,
      '/app/requests/' || v_existing.reference
    );
  END IF;

  PERFORM public.write_audit_log(
    'request_triaged',
    'requests',
    p_request_id,
    jsonb_build_object(
      'status', v_existing.status,
      'assigned_staff_id', v_existing.assigned_staff_id
    ),
    jsonb_build_object(
      'status', v_updated.status,
      'assigned_staff_id', v_updated.assigned_staff_id
    ),
    jsonb_build_object('reference', v_existing.reference)
  );

  RETURN v_updated;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Staff Public Inquiry Update RPC (RBAC: owner, admin, sourcing_agent, support)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_public_inquiry(
  p_inquiry_id uuid,
  p_status text,
  p_assigned_staff_id uuid DEFAULT NULL,
  p_clear_assignee boolean DEFAULT false,
  p_internal_notes text DEFAULT NULL
)
RETURNS public.public_inquiries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.public_inquiries%ROWTYPE;
  v_updated public.public_inquiries%ROWTYPE;
  v_next_assignee uuid;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'support']) THEN
    RAISE EXCEPTION 'Your staff role cannot update website inquiries';
  END IF;

  IF p_status NOT IN ('new', 'contacted', 'converted', 'closed') THEN
    RAISE EXCEPTION 'Invalid inquiry status';
  END IF;

  SELECT * INTO v_existing
  FROM public.public_inquiries
  WHERE id = p_inquiry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inquiry not found';
  END IF;

  IF p_clear_assignee THEN
    v_next_assignee := NULL;
  ELSIF p_assigned_staff_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.staff s
      WHERE s.id = p_assigned_staff_id AND s.is_active = true
    ) THEN
      RAISE EXCEPTION 'Assigned staff member must be an active staff account';
    END IF;
    v_next_assignee := p_assigned_staff_id;
  ELSE
    v_next_assignee := v_existing.assigned_staff_id;
  END IF;

  UPDATE public.public_inquiries
  SET
    status = p_status,
    assigned_staff_id = v_next_assignee,
    internal_notes = COALESCE(p_internal_notes, v_existing.internal_notes)
  WHERE id = p_inquiry_id
  RETURNING * INTO v_updated;

  PERFORM public.write_audit_log(
    'public_inquiry_updated',
    'public_inquiries',
    p_inquiry_id,
    jsonb_build_object(
      'status', v_existing.status,
      'assigned_staff_id', v_existing.assigned_staff_id
    ),
    jsonb_build_object(
      'status', v_updated.status,
      'assigned_staff_id', v_updated.assigned_staff_id
    ),
    jsonb_build_object('reference', v_existing.reference)
  );

  RETURN v_updated;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Staff-Only Supplier Directory Upsert RPC (RBAC: owner, admin, sourcing_agent)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_supplier(
  p_supplier_id uuid DEFAULT NULL,
  p_name text DEFAULT '',
  p_country text DEFAULT '',
  p_contact_name text DEFAULT NULL,
  p_contact_email text DEFAULT NULL,
  p_contact_phone text DEFAULT NULL,
  p_categories text[] DEFAULT '{}'::text[],
  p_internal_notes text DEFAULT '',
  p_is_active boolean DEFAULT true
)
RETURNS public.suppliers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := trim(COALESCE(p_name, ''));
  v_country text := trim(COALESCE(p_country, ''));
  v_existing public.suppliers%ROWTYPE;
  v_saved public.suppliers%ROWTYPE;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agent can manage suppliers';
  END IF;

  IF char_length(v_name) < 2 OR char_length(v_name) > 160 THEN
    RAISE EXCEPTION 'Supplier name must be between 2 and 160 characters';
  END IF;

  IF char_length(v_country) < 2 OR char_length(v_country) > 80 THEN
    RAISE EXCEPTION 'Supplier country is required';
  END IF;

  IF p_supplier_id IS NULL THEN
    INSERT INTO public.suppliers (
      name,
      country,
      contact_name,
      contact_email,
      contact_phone,
      categories,
      internal_notes,
      is_active,
      created_by
    )
    VALUES (
      v_name,
      v_country,
      NULLIF(trim(COALESCE(p_contact_name, '')), ''),
      NULLIF(trim(COALESCE(p_contact_email, '')), ''),
      NULLIF(trim(COALESCE(p_contact_phone, '')), ''),
      COALESCE(p_categories, '{}'::text[]),
      COALESCE(p_internal_notes, ''),
      COALESCE(p_is_active, true),
      auth.uid()
    )
    RETURNING * INTO v_saved;

    PERFORM public.write_audit_log(
      'supplier_created',
      'suppliers',
      v_saved.id,
      NULL,
      jsonb_build_object(
        'name', v_saved.name,
        'country', v_saved.country,
        'categories', v_saved.categories,
        'is_active', v_saved.is_active
      )
    );
  ELSE
    SELECT * INTO v_existing
    FROM public.suppliers
    WHERE id = p_supplier_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Supplier not found';
    END IF;

    UPDATE public.suppliers
    SET
      name = v_name,
      country = v_country,
      contact_name = NULLIF(trim(COALESCE(p_contact_name, '')), ''),
      contact_email = NULLIF(trim(COALESCE(p_contact_email, '')), ''),
      contact_phone = NULLIF(trim(COALESCE(p_contact_phone, '')), ''),
      categories = COALESCE(p_categories, '{}'::text[]),
      internal_notes = COALESCE(p_internal_notes, ''),
      is_active = COALESCE(p_is_active, true)
    WHERE id = p_supplier_id
    RETURNING * INTO v_saved;

    PERFORM public.write_audit_log(
      'supplier_updated',
      'suppliers',
      v_saved.id,
      jsonb_build_object(
        'name', v_existing.name,
        'country', v_existing.country,
        'is_active', v_existing.is_active
      ),
      jsonb_build_object(
        'name', v_saved.name,
        'country', v_saved.country,
        'is_active', v_saved.is_active
      )
    );
  END IF;

  RETURN v_saved;
END;
$$;

-- Lock function execution privileges to authenticated callers only (zero anon RPC access)
REVOKE ALL ON FUNCTION public.create_customer_request(
  text, text, text, text, text, date, uuid, text, integer, text, char, bigint, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_customer_request(
  text, text, text, text, text, date, uuid, text, integer, text, char, bigint, jsonb
) TO authenticated;

REVOKE ALL ON FUNCTION public.update_request_triage(uuid, text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_request_triage(uuid, text, uuid, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.update_public_inquiry(uuid, text, uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_public_inquiry(uuid, text, uuid, boolean, text) TO authenticated;

REVOKE ALL ON FUNCTION public.upsert_supplier(
  uuid, text, text, text, text, text, text[], text, boolean
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_supplier(
  uuid, text, text, text, text, text, text[], text, boolean
) TO authenticated;
