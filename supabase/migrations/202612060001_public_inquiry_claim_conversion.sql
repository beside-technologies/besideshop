-- BesideShop: Safe Customer Claim & Staff Conversion for Public Website Inquiries
-- Strictly additive migration (zero destructive changes to existing data).
-- Rules enforced:
-- 1. Customers NEVER get direct SELECT or UPDATE grants on public.public_inquiries (internal_notes and ip_hash stay strictly staff-only).
-- 2. Customers can only view, import (claim), or dismiss their own quick_modal sourcing inquiries via SECURITY DEFINER RPCs
--    after verifying email ownership (auth.users.email_confirmed_at IS NOT NULL and lower(email) match).
-- 3. Staff (owner, admin, sourcing_agent) can convert any unlinked public inquiry into a linked portal request once the buyer has an account.
-- 4. Row locking (FOR UPDATE) and converted_request_id prevent duplicate conversions under concurrent clicks.

ALTER TABLE public.public_inquiries
  ADD COLUMN IF NOT EXISTS converted_request_id uuid REFERENCES public.requests (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS converted_by_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS converted_at timestamptz,
  ADD COLUMN IF NOT EXISTS dismissed_by_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS dismissed_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_public_inquiries_claimable
  ON public.public_inquiries (lower(email), created_at DESC)
  WHERE converted_request_id IS NULL AND dismissed_by_user_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_public_inquiries_converted_request
  ON public.public_inquiries (converted_request_id)
  WHERE converted_request_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Internal helper: parse free-text quantity ("500 units", "2 machines", "1,200 pcs")
-- into safe integer quantity + normalized unit while keeping raw text in specs.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.parse_inquiry_quantity_and_unit(p_raw text)
RETURNS TABLE (parsed_quantity integer, parsed_unit text)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_clean text := lower(trim(COALESCE(p_raw, '')));
  v_digits text[];
  v_qty bigint := 1;
  v_unit text := 'units';
BEGIN
  IF v_clean <> '' THEN
    v_digits := regexp_match(replace(v_clean, ',', ''), '([0-9]+)');
    IF v_digits IS NOT NULL AND array_length(v_digits, 1) >= 1 THEN
      BEGIN
        v_qty := v_digits[1]::bigint;
      EXCEPTION WHEN OTHERS THEN
        v_qty := 1;
      END;
    END IF;
  END IF;

  IF v_qty < 1 THEN
    v_qty := 1;
  ELSIF v_qty > 100000000 THEN
    v_qty := 100000000;
  END IF;

  IF v_clean ~ '(machine|machines)' THEN
    v_unit := 'machines';
  ELSIF v_clean ~ '(carton|cartons|ctn|ctns|box|boxes|case|cases)' THEN
    v_unit := 'cartons';
  ELSIF v_clean ~ '(piece|pieces|pcs|pc\b)' THEN
    v_unit := 'pieces';
  ELSIF v_clean ~ '(set|sets|pack|packs)' THEN
    v_unit := 'sets';
  ELSIF v_clean ~ '(\bkg\b|\bkgs\b|kilogram|kilograms)' THEN
    v_unit := 'kg';
  ELSE
    v_unit := 'units';
  END IF;

  RETURN QUERY SELECT v_qty::integer, v_unit;
END;
$$;

REVOKE ALL ON FUNCTION public.parse_inquiry_quantity_and_unit(text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Customer RPC: list unlinked, non-dismissed quick-modal inquiries for caller's verified email
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_claimable_public_inquiries()
RETURNS TABLE (
  id uuid,
  reference text,
  source text,
  category text,
  product_name text,
  quantity_text text,
  delivery_city text,
  preferred_country text,
  notes text,
  status text,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_user_email text;
  v_confirmed_at timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN;
  END IF;

  SELECT u.email, u.email_confirmed_at
  INTO v_user_email, v_confirmed_at
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF v_confirmed_at IS NULL OR trim(COALESCE(v_user_email, '')) = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    i.id,
    i.reference,
    i.source,
    i.category,
    i.product_name,
    i.quantity_text,
    i.delivery_city,
    i.preferred_country,
    i.notes,
    i.status,
    i.created_at
  FROM public.public_inquiries i
  WHERE lower(i.email) = lower(v_user_email)
    AND i.source = 'quick_modal'
    AND i.status IN ('new', 'contacted')
    AND i.converted_request_id IS NULL
    AND i.dismissed_by_user_id IS NULL
  ORDER BY i.created_at DESC
  LIMIT 10;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Customer RPC: atomically claim (import) a verified-email public inquiry into requests
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_public_inquiry(p_inquiry_id uuid)
RETURNS TABLE (request_id uuid, reference text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_user_email text;
  v_confirmed_at timestamptz;
  v_inq public.public_inquiries%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_org_id uuid := NULL;
  v_existing_ref text;
  v_title text;
  v_city text;
  v_category text;
  v_qty integer := 1;
  v_unit text := 'units';
  v_specs jsonb := '{}'::jsonb;
  v_request_id uuid;
  v_reference text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to import a website inquiry';
  END IF;

  SELECT u.email, u.email_confirmed_at
  INTO v_user_email, v_confirmed_at
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF v_confirmed_at IS NULL OR trim(COALESCE(v_user_email, '')) = '' THEN
    RAISE EXCEPTION 'Please verify your email address before importing website inquiries';
  END IF;

  SELECT * INTO v_inq
  FROM public.public_inquiries
  WHERE id = p_inquiry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Website inquiry not found';
  END IF;

  IF lower(v_inq.email) <> lower(v_user_email) THEN
    RAISE EXCEPTION 'You can only import website inquiries submitted with your own verified email address';
  END IF;

  IF v_inq.source <> 'quick_modal' THEN
    RAISE EXCEPTION 'Only sourcing inquiries can be imported as portal requests';
  END IF;

  -- Idempotent return if this user already claimed it
  IF v_inq.converted_request_id IS NOT NULL THEN
    SELECT r.reference INTO v_existing_ref
    FROM public.requests r
    WHERE r.id = v_inq.converted_request_id
      AND r.user_id = v_user_id;

    IF FOUND THEN
      RETURN QUERY SELECT v_inq.converted_request_id, v_existing_ref;
      RETURN;
    END IF;

    RAISE EXCEPTION 'This website inquiry has already been linked to a sourcing request';
  END IF;

  IF v_inq.status NOT IN ('new', 'contacted') THEN
    RAISE EXCEPTION 'Closed or already converted inquiries cannot be imported';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id;

  IF v_profile.account_type = 'business' THEN
    SELECT om.organization_id INTO v_org_id
    FROM public.organization_members om
    WHERE om.user_id = v_user_id
    ORDER BY om.created_at ASC
    LIMIT 1;
  END IF;

  v_title := left(trim(COALESCE(v_inq.product_name, '')), 180);
  IF char_length(v_title) < 3 THEN
    v_title := v_title || ' sourcing request';
  END IF;

  v_city := COALESCE(
    NULLIF(trim(COALESCE(v_inq.delivery_city, '')), ''),
    NULLIF(trim(COALESCE(v_profile.default_city, '')), ''),
    'Lagos'
  );
  v_category := COALESCE(NULLIF(trim(COALESCE(v_inq.category, '')), ''), 'General');

  SELECT parsed_quantity, parsed_unit
  INTO v_qty, v_unit
  FROM public.parse_inquiry_quantity_and_unit(v_inq.quantity_text);

  v_specs := jsonb_build_object('converted_from_inquiry', v_inq.reference);
  IF NULLIF(trim(COALESCE(v_inq.preferred_country, '')), '') IS NOT NULL THEN
    v_specs := v_specs || jsonb_build_object('preferred_country', trim(v_inq.preferred_country));
  END IF;
  IF NULLIF(trim(COALESCE(v_inq.quantity_text, '')), '') IS NOT NULL THEN
    v_specs := v_specs || jsonb_build_object('original_quantity_text', trim(v_inq.quantity_text));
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
    v_org_id,
    v_category,
    v_title,
    trim(COALESCE(v_inq.notes, '')),
    v_city,
    NULLIF(trim(COALESCE(v_profile.default_address, '')), ''),
    NULL,
    'submitted',
    v_inq.assigned_staff_id,
    'public_inquiry'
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
    v_title,
    v_qty,
    v_unit,
    v_specs,
    NULL,
    'NGN'
  );

  UPDATE public.public_inquiries
  SET
    status = 'converted',
    converted_request_id = v_request_id,
    converted_by_user_id = v_user_id,
    converted_at = timezone('utc', now()),
    dismissed_by_user_id = NULL,
    dismissed_at = NULL
  WHERE id = v_inq.id;

  -- Backfill empty profile contact fields from the inquiry without overwriting existing values
  UPDATE public.profiles
  SET
    full_name = CASE
      WHEN trim(COALESCE(full_name, '')) = '' AND trim(COALESCE(v_inq.full_name, '')) <> ''
      THEN trim(v_inq.full_name)
      ELSE full_name
    END,
    phone = CASE
      WHEN trim(COALESCE(phone, '')) = '' AND NULLIF(trim(COALESCE(v_inq.phone, '')), '') IS NOT NULL
      THEN trim(v_inq.phone)
      ELSE phone
    END,
    default_city = CASE
      WHEN trim(COALESCE(default_city, '')) = '' AND NULLIF(trim(COALESCE(v_inq.delivery_city, '')), '') IS NOT NULL
      THEN trim(v_inq.delivery_city)
      ELSE default_city
    END
  WHERE id = v_user_id;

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
    'Website inquiry ' || v_inq.reference || ' imported as ' || v_reference,
    'Your earlier inquiry for ' || v_title || ' is now linked to your account so you can attach files, message our team, and review written quotes.',
    '/app/requests/' || v_reference
  );

  PERFORM public.write_audit_log(
    'public_inquiry_claimed',
    'public_inquiries',
    v_inq.id,
    jsonb_build_object('status', v_inq.status, 'converted_request_id', v_inq.converted_request_id),
    jsonb_build_object('status', 'converted', 'converted_request_id', v_request_id),
    jsonb_build_object(
      'inquiry_reference', v_inq.reference,
      'request_reference', v_reference,
      'claimed_by', 'customer'
    )
  );

  RETURN QUERY SELECT v_request_id, v_reference;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Customer RPC: dismiss a claimable inquiry banner item without altering staff records
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dismiss_public_inquiry(p_inquiry_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_user_email text;
  v_confirmed_at timestamptz;
  v_inq public.public_inquiries%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT u.email, u.email_confirmed_at
  INTO v_user_email, v_confirmed_at
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF v_confirmed_at IS NULL OR trim(COALESCE(v_user_email, '')) = '' THEN
    RAISE EXCEPTION 'Verified email required';
  END IF;

  SELECT * INTO v_inq
  FROM public.public_inquiries
  WHERE id = p_inquiry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Website inquiry not found';
  END IF;

  IF lower(v_inq.email) <> lower(v_user_email) THEN
    RAISE EXCEPTION 'Not authorised to dismiss this inquiry';
  END IF;

  IF v_inq.converted_request_id IS NOT NULL THEN
    RETURN true;
  END IF;

  UPDATE public.public_inquiries
  SET
    dismissed_by_user_id = v_user_id,
    dismissed_at = timezone('utc', now())
  WHERE id = v_inq.id;

  PERFORM public.write_audit_log(
    'public_inquiry_dismissed',
    'public_inquiries',
    v_inq.id,
    jsonb_build_object('dismissed_by_user_id', v_inq.dismissed_by_user_id),
    jsonb_build_object('dismissed_by_user_id', v_user_id),
    jsonb_build_object('inquiry_reference', v_inq.reference)
  );

  RETURN true;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Staff RPC: 1-click convert any unlinked public inquiry to a customer portal request
--    RBAC: owner, admin, sourcing_agent
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.convert_public_inquiry_to_request(p_inquiry_id uuid)
RETURNS TABLE (request_id uuid, reference text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_inq public.public_inquiries%ROWTYPE;
  v_target_profile public.profiles%ROWTYPE;
  v_org_id uuid := NULL;
  v_existing_ref text;
  v_title text;
  v_city text;
  v_category text;
  v_qty integer := 1;
  v_unit text := 'units';
  v_specs jsonb := '{}'::jsonb;
  v_request_id uuid;
  v_reference text;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agent can convert website inquiries into requests';
  END IF;

  SELECT * INTO v_inq
  FROM public.public_inquiries
  WHERE id = p_inquiry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Website inquiry not found';
  END IF;

  IF v_inq.converted_request_id IS NOT NULL THEN
    SELECT r.reference INTO v_existing_ref
    FROM public.requests r
    WHERE r.id = v_inq.converted_request_id;

    IF FOUND THEN
      RETURN QUERY SELECT v_inq.converted_request_id, v_existing_ref;
      RETURN;
    END IF;
  END IF;

  -- Locate matching portal user by email (preferring email-verified account)
  SELECT p.* INTO v_target_profile
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE lower(p.email) = lower(v_inq.email)
  ORDER BY (u.email_confirmed_at IS NOT NULL) DESC, p.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No portal account exists for % yet. Once they sign in with this email, they will see a one-click banner to import this inquiry (or you can convert it here afterward).', v_inq.email;
  END IF;

  IF v_target_profile.account_type = 'business' THEN
    SELECT om.organization_id INTO v_org_id
    FROM public.organization_members om
    WHERE om.user_id = v_target_profile.id
    ORDER BY om.created_at ASC
    LIMIT 1;
  END IF;

  v_title := left(trim(COALESCE(v_inq.product_name, '')), 180);
  IF char_length(v_title) < 3 THEN
    v_title := v_title || ' sourcing request';
  END IF;

  v_city := COALESCE(
    NULLIF(trim(COALESCE(v_inq.delivery_city, '')), ''),
    NULLIF(trim(COALESCE(v_target_profile.default_city, '')), ''),
    'Lagos'
  );
  v_category := COALESCE(NULLIF(trim(COALESCE(v_inq.category, '')), ''), 'General');

  SELECT parsed_quantity, parsed_unit
  INTO v_qty, v_unit
  FROM public.parse_inquiry_quantity_and_unit(v_inq.quantity_text);

  v_specs := jsonb_build_object('converted_from_inquiry', v_inq.reference);
  IF NULLIF(trim(COALESCE(v_inq.preferred_country, '')), '') IS NOT NULL THEN
    v_specs := v_specs || jsonb_build_object('preferred_country', trim(v_inq.preferred_country));
  END IF;
  IF NULLIF(trim(COALESCE(v_inq.quantity_text, '')), '') IS NOT NULL THEN
    v_specs := v_specs || jsonb_build_object('original_quantity_text', trim(v_inq.quantity_text));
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
    v_target_profile.id,
    v_org_id,
    v_category,
    v_title,
    trim(COALESCE(v_inq.notes, '')),
    v_city,
    NULLIF(trim(COALESCE(v_target_profile.default_address, '')), ''),
    NULL,
    'submitted',
    v_inq.assigned_staff_id,
    'public_inquiry'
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
    v_title,
    v_qty,
    v_unit,
    v_specs,
    NULL,
    'NGN'
  );

  UPDATE public.public_inquiries
  SET
    status = 'converted',
    converted_request_id = v_request_id,
    converted_by_user_id = v_actor_id,
    converted_at = timezone('utc', now()),
    dismissed_by_user_id = NULL,
    dismissed_at = NULL
  WHERE id = v_inq.id;

  INSERT INTO public.notifications (
    user_id,
    kind,
    title,
    body,
    link_path
  )
  VALUES (
    v_target_profile.id,
    'request_submitted',
    'Website inquiry ' || v_inq.reference || ' linked as ' || v_reference,
    'Our sourcing team linked your website inquiry for ' || v_title || ' to your portal account so you can track progress and review quotes.',
    '/app/requests/' || v_reference
  );

  PERFORM public.write_audit_log(
    'public_inquiry_converted_by_staff',
    'public_inquiries',
    v_inq.id,
    jsonb_build_object('status', v_inq.status, 'converted_request_id', v_inq.converted_request_id),
    jsonb_build_object('status', 'converted', 'converted_request_id', v_request_id),
    jsonb_build_object(
      'inquiry_reference', v_inq.reference,
      'request_reference', v_reference,
      'target_user_id', v_target_profile.id
    )
  );

  RETURN QUERY SELECT v_request_id, v_reference;
END;
$$;

REVOKE ALL ON FUNCTION public.list_claimable_public_inquiries() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_public_inquiry(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dismiss_public_inquiry(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.convert_public_inquiry_to_request(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.list_claimable_public_inquiries() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_public_inquiry(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dismiss_public_inquiry(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.convert_public_inquiry_to_request(uuid) TO authenticated;
