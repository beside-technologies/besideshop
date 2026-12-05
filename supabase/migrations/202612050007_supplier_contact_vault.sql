-- BesideShop Phase 13: Anti-Disintermediation Supplier Contact Vault & Audited Temporary Reveal
-- Protects real overseas supplier identities, emails, WhatsApp/WeChat numbers, and factory addresses from internal staff extraction.
-- Rules enforced at Postgres RLS + SECURITY DEFINER level:
-- 1. public.suppliers becomes a pseudonymized operational catalog (BS-SUP-1001+, alias name, country, categories, operational notes; zero contact info).
-- 2. public.supplier_contacts_vault stores real factory names and contacts, strictly readable by Owner ONLY under Postgres RLS.
-- 3. Non-owner staff can view a single supplier contact ONLY when granted time-limited access by the Owner via grant_supplier_access,
--    capped by grant max_reveals and a global 5 reveals / 24h anti-harvesting limit, with mandatory reason, immutable audit trail, and instant Owner alert.

-- ---------------------------------------------------------------------------
-- 1. Pseudonymized supplier_code sequence and column on public.suppliers
-- ---------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.supplier_code_seq START WITH 1001;

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS supplier_code text;

UPDATE public.suppliers
SET supplier_code = 'BS-SUP-' || nextval('public.supplier_code_seq')::text
WHERE supplier_code IS NULL OR trim(supplier_code) = '';

ALTER TABLE public.suppliers
  ALTER COLUMN supplier_code SET DEFAULT ('BS-SUP-' || nextval('public.supplier_code_seq')::text),
  ALTER COLUMN supplier_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_suppliers_supplier_code_unique ON public.suppliers (supplier_code);

REVOKE ALL ON SEQUENCE public.supplier_code_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.supplier_code_seq TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Owner-Only Locked Contact Vault table (public.supplier_contacts_vault)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.supplier_contacts_vault (
  supplier_id uuid PRIMARY KEY REFERENCES public.suppliers (id) ON DELETE CASCADE,
  real_legal_name text NOT NULL,
  contact_name text,
  contact_email text,
  contact_phone text,
  factory_address text,
  private_notes text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_supplier_contacts_vault_updated_at ON public.supplier_contacts_vault;
CREATE TRIGGER trg_supplier_contacts_vault_updated_at
  BEFORE UPDATE ON public.supplier_contacts_vault
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.supplier_contacts_vault ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.supplier_contacts_vault FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.supplier_contacts_vault TO authenticated;
GRANT ALL ON TABLE public.supplier_contacts_vault TO service_role;

DROP POLICY IF EXISTS supplier_vault_owner_only ON public.supplier_contacts_vault;
CREATE POLICY supplier_vault_owner_only ON public.supplier_contacts_vault
  FOR SELECT TO authenticated
  USING (public.has_staff_role(ARRAY['owner']));

-- Migrate any existing plaintext supplier contact details into the locked vault and scrub public.suppliers
INSERT INTO public.supplier_contacts_vault (
  supplier_id,
  real_legal_name,
  contact_name,
  contact_email,
  contact_phone,
  private_notes,
  updated_by
)
SELECT
  s.id,
  s.name,
  s.contact_name,
  s.contact_email,
  s.contact_phone,
  '',
  s.created_by
FROM public.suppliers s
WHERE NOT EXISTS (
  SELECT 1 FROM public.supplier_contacts_vault v WHERE v.supplier_id = s.id
);

UPDATE public.suppliers
SET
  contact_name = NULL,
  contact_email = NULL,
  contact_phone = NULL
WHERE contact_name IS NOT NULL
   OR contact_email IS NOT NULL
   OR contact_phone IS NOT NULL;

-- Remove direct write policy and table write grants on public.suppliers so all writes must go through owner-controlled RPCs
DROP POLICY IF EXISTS suppliers_write_staff ON public.suppliers;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.suppliers FROM authenticated;

-- ---------------------------------------------------------------------------
-- 3. Time-Limited Per-Supplier Access Grants (public.supplier_access_grants)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.supplier_access_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers (id) ON DELETE CASCADE,
  grantee_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  granted_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  purpose_reason text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  max_reveals integer NOT NULL DEFAULT 3 CHECK (max_reveals BETWEEN 1 AND 10),
  reveal_count integer NOT NULL DEFAULT 0 CHECK (reveal_count >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_supplier_grants_lookup
  ON public.supplier_access_grants (supplier_id, grantee_user_id, expires_at);

DROP TRIGGER IF EXISTS trg_supplier_access_grants_updated_at ON public.supplier_access_grants;
CREATE TRIGGER trg_supplier_access_grants_updated_at
  BEFORE UPDATE ON public.supplier_access_grants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.supplier_access_grants ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.supplier_access_grants FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.supplier_access_grants TO authenticated;
GRANT ALL ON TABLE public.supplier_access_grants TO service_role;

DROP POLICY IF EXISTS supplier_grants_select ON public.supplier_access_grants;
CREATE POLICY supplier_grants_select ON public.supplier_access_grants
  FOR SELECT TO authenticated
  USING (
    public.has_staff_role(ARRAY['owner'])
    OR grantee_user_id = auth.uid()
  );

-- ---------------------------------------------------------------------------
-- 4. Immutable Supplier Reveal Audit Ledger (public.supplier_reveal_logs)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.supplier_reveal_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers (id) ON DELETE CASCADE,
  grant_id uuid REFERENCES public.supplier_access_grants (id) ON DELETE SET NULL,
  actor_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  actor_role text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_supplier_reveal_logs_actor_time
  ON public.supplier_reveal_logs (actor_user_id, created_at DESC);

ALTER TABLE public.supplier_reveal_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.supplier_reveal_logs FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.supplier_reveal_logs TO authenticated;
GRANT ALL ON TABLE public.supplier_reveal_logs TO service_role;

DROP POLICY IF EXISTS supplier_reveal_logs_owner_only ON public.supplier_reveal_logs;
CREATE POLICY supplier_reveal_logs_owner_only ON public.supplier_reveal_logs
  FOR SELECT TO authenticated
  USING (public.has_staff_role(ARRAY['owner']));

-- ---------------------------------------------------------------------------
-- 5. Owner-Only Supplier Vault Upsert RPC
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_supplier_vault(
  p_supplier_id uuid DEFAULT NULL,
  p_alias_name text DEFAULT '',
  p_country text DEFAULT 'China',
  p_categories text[] DEFAULT '{}'::text[],
  p_operational_notes text DEFAULT '',
  p_is_active boolean DEFAULT true,
  p_real_legal_name text DEFAULT '',
  p_contact_name text DEFAULT NULL,
  p_contact_email text DEFAULT NULL,
  p_contact_phone text DEFAULT NULL,
  p_factory_address text DEFAULT NULL,
  p_private_notes text DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_alias text := trim(COALESCE(p_alias_name, ''));
  v_clean_country text := trim(COALESCE(p_country, ''));
  v_clean_real text := trim(COALESCE(p_real_legal_name, ''));
  v_supplier_id uuid;
  v_code text;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only the Owner can add or edit Supplier Contact Vault records';
  END IF;

  IF char_length(v_clean_alias) < 2 OR char_length(v_clean_alias) > 120 THEN
    RAISE EXCEPTION 'Enter an anonymized operational alias name (2 to 120 characters)';
  END IF;

  IF char_length(v_clean_real) < 2 OR char_length(v_clean_real) > 160 THEN
    RAISE EXCEPTION 'Enter the real supplier legal or factory name for the Owner Vault';
  END IF;

  IF char_length(v_clean_country) < 2 OR char_length(v_clean_country) > 80 THEN
    RAISE EXCEPTION 'Select a valid sourcing country';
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
      v_clean_alias,
      v_clean_country,
      NULL,
      NULL,
      NULL,
      COALESCE(p_categories, '{}'::text[]),
      trim(COALESCE(p_operational_notes, '')),
      COALESCE(p_is_active, true),
      auth.uid()
    )
    RETURNING id, supplier_code INTO v_supplier_id, v_code;
  ELSE
    UPDATE public.suppliers
    SET
      name = v_clean_alias,
      country = v_clean_country,
      contact_name = NULL,
      contact_email = NULL,
      contact_phone = NULL,
      categories = COALESCE(p_categories, '{}'::text[]),
      internal_notes = trim(COALESCE(p_operational_notes, '')),
      is_active = COALESCE(p_is_active, true)
    WHERE id = p_supplier_id
    RETURNING id, supplier_code INTO v_supplier_id, v_code;

    IF v_supplier_id IS NULL THEN
      RAISE EXCEPTION 'Supplier record not found';
    END IF;
  END IF;

  INSERT INTO public.supplier_contacts_vault (
    supplier_id,
    real_legal_name,
    contact_name,
    contact_email,
    contact_phone,
    factory_address,
    private_notes,
    updated_by
  )
  VALUES (
    v_supplier_id,
    v_clean_real,
    NULLIF(trim(COALESCE(p_contact_name, '')), ''),
    NULLIF(lower(trim(COALESCE(p_contact_email, ''))), ''),
    NULLIF(trim(COALESCE(p_contact_phone, '')), ''),
    NULLIF(trim(COALESCE(p_factory_address, '')), ''),
    trim(COALESCE(p_private_notes, '')),
    auth.uid()
  )
  ON CONFLICT (supplier_id) DO UPDATE SET
    real_legal_name = EXCLUDED.real_legal_name,
    contact_name = EXCLUDED.contact_name,
    contact_email = EXCLUDED.contact_email,
    contact_phone = EXCLUDED.contact_phone,
    factory_address = EXCLUDED.factory_address,
    private_notes = EXCLUDED.private_notes,
    updated_by = auth.uid();

  PERFORM public.write_audit_log(
    'upsert_supplier_vault',
    'suppliers',
    v_supplier_id,
    NULL,
    jsonb_build_object(
      'supplier_code', v_code,
      'alias_name', v_clean_alias,
      'country', v_clean_country,
      'is_active', COALESCE(p_is_active, true)
    )
  );

  RETURN v_supplier_id;
END;
$$;

-- Harden legacy upsert_supplier RPC strictly to Owner-only and route contacts into the vault (preserves original RETURNS public.suppliers signature)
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
  v_supplier_id uuid;
  v_saved public.suppliers%ROWTYPE;
BEGIN
  v_supplier_id := public.upsert_supplier_vault(
    p_supplier_id => p_supplier_id,
    p_alias_name => p_name,
    p_country => p_country,
    p_categories => p_categories,
    p_operational_notes => p_internal_notes,
    p_is_active => p_is_active,
    p_real_legal_name => p_name,
    p_contact_name => p_contact_name,
    p_contact_email => p_contact_email,
    p_contact_phone => p_contact_phone,
    p_factory_address => NULL,
    p_private_notes => ''
  );

  SELECT s.* INTO v_saved
  FROM public.suppliers s
  WHERE s.id = v_supplier_id;

  RETURN v_saved;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Owner-Only Grant & Revoke Temporary Supplier Access RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grant_supplier_access(
  p_supplier_id uuid,
  p_grantee_user_id uuid,
  p_hours integer DEFAULT 24,
  p_purpose_reason text DEFAULT '',
  p_max_reveals integer DEFAULT 3
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sup public.suppliers%ROWTYPE;
  v_staff public.staff%ROWTYPE;
  v_clean_reason text := trim(COALESCE(p_purpose_reason, ''));
  v_hours integer := COALESCE(p_hours, 24);
  v_max integer := COALESCE(p_max_reveals, 3);
  v_grant_id uuid;
  v_expires_at timestamptz;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only the Owner can grant temporary supplier vault access';
  END IF;

  IF v_hours < 1 OR v_hours > 168 THEN
    RAISE EXCEPTION 'Access duration must be between 1 hour and 168 hours (7 days)';
  END IF;

  IF v_max < 1 OR v_max > 10 THEN
    RAISE EXCEPTION 'Maximum reveals per grant must be between 1 and 10';
  END IF;

  IF char_length(v_clean_reason) < 3 OR char_length(v_clean_reason) > 300 THEN
    RAISE EXCEPTION 'Enter a clear purpose for granting temporary supplier access';
  END IF;

  SELECT * INTO v_sup FROM public.suppliers WHERE id = p_supplier_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Supplier not found';
  END IF;

  SELECT * INTO v_staff
  FROM public.staff
  WHERE user_id = p_grantee_user_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected staff member is not active';
  END IF;

  IF v_staff.role = 'owner' THEN
    RAISE EXCEPTION 'Owner accounts already have direct vault access';
  END IF;

  -- Revoke prior active grants for the same pair before issuing a clean new window
  UPDATE public.supplier_access_grants
  SET revoked_at = timezone('utc', now())
  WHERE supplier_id = p_supplier_id
    AND grantee_user_id = p_grantee_user_id
    AND revoked_at IS NULL
    AND expires_at > timezone('utc', now());

  v_expires_at := timezone('utc', now()) + make_interval(hours => v_hours);

  INSERT INTO public.supplier_access_grants (
    supplier_id,
    grantee_user_id,
    granted_by,
    purpose_reason,
    expires_at,
    max_reveals
  )
  VALUES (
    p_supplier_id,
    p_grantee_user_id,
    auth.uid(),
    v_clean_reason,
    v_expires_at,
    v_max
  )
  RETURNING id INTO v_grant_id;

  INSERT INTO public.notifications (user_id, kind, title, body, link_path)
  VALUES (
    p_grantee_user_id,
    'supplier_access_granted',
    'Temporary contact access granted for ' || v_sup.supplier_code,
    'Owner granted audited access (' || v_hours || 'h, max ' || v_max || ' reveals) for: ' || v_clean_reason,
    '/admin/suppliers'
  );

  PERFORM public.write_audit_log(
    'grant_supplier_access',
    'supplier_access_grants',
    v_grant_id,
    NULL,
    jsonb_build_object(
      'supplier_code', v_sup.supplier_code,
      'grantee_email', v_staff.email,
      'hours', v_hours,
      'max_reveals', v_max,
      'reason', v_clean_reason
    )
  );

  RETURN v_grant_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_supplier_access(
  p_grant_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_grant public.supplier_access_grants%ROWTYPE;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only the Owner can revoke supplier vault access';
  END IF;

  SELECT * INTO v_grant FROM public.supplier_access_grants WHERE id = p_grant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Access grant not found';
  END IF;

  UPDATE public.supplier_access_grants
  SET revoked_at = timezone('utc', now())
  WHERE id = v_grant.id;

  PERFORM public.write_audit_log(
    'revoke_supplier_access',
    'supplier_access_grants',
    v_grant.id,
    jsonb_build_object('revoked_at', v_grant.revoked_at),
    jsonb_build_object('supplier_id', v_grant.supplier_id, 'grantee_user_id', v_grant.grantee_user_id)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Audited, Rate-Limited Reveal RPC (logs every view & alerts Owner live)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reveal_supplier_contact(
  p_supplier_id uuid,
  p_reason text DEFAULT ''
)
RETURNS TABLE (
  supplier_code text,
  alias_name text,
  real_legal_name text,
  contact_name text,
  contact_email text,
  contact_phone text,
  factory_address text,
  private_notes text,
  expires_at timestamptz,
  reveals_remaining integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_staff public.staff%ROWTYPE;
  v_sup public.suppliers%ROWTYPE;
  v_vault public.supplier_contacts_vault%ROWTYPE;
  v_grant public.supplier_access_grants%ROWTYPE;
  v_clean_reason text := trim(COALESCE(p_reason, ''));
  v_daily_reveals integer;
  v_owner record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT st.* INTO v_staff
  FROM public.staff st
  WHERE st.user_id = auth.uid() AND st.is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active staff account required';
  END IF;

  SELECT sup.* INTO v_sup
  FROM public.suppliers sup
  WHERE sup.id = p_supplier_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Supplier not found';
  END IF;

  SELECT v.* INTO v_vault
  FROM public.supplier_contacts_vault v
  WHERE v.supplier_id = p_supplier_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No vault contact details are stored for this supplier yet';
  END IF;

  -- Direct Owner reveal
  IF v_staff.role = 'owner' THEN
    INSERT INTO public.supplier_reveal_logs (supplier_id, grant_id, actor_user_id, actor_role, reason)
    VALUES (
      v_sup.id,
      NULL,
      auth.uid(),
      v_staff.role,
      COALESCE(NULLIF(v_clean_reason, ''), 'Owner vault view')
    );

    RETURN QUERY SELECT
      v_sup.supplier_code,
      v_sup.name,
      v_vault.real_legal_name,
      v_vault.contact_name,
      v_vault.contact_email,
      v_vault.contact_phone,
      v_vault.factory_address,
      v_vault.private_notes,
      NULL::timestamptz,
      999;
    RETURN;
  END IF;

  -- Non-owner audited JIT reveal
  IF char_length(v_clean_reason) < 5 OR char_length(v_clean_reason) > 300 THEN
    RAISE EXCEPTION 'Enter a brief business reason (at least 5 characters) before revealing a supplier contact';
  END IF;

  -- Global anti-harvesting rate limit: max 5 reveals per staff member across ALL suppliers in 24 hours
  SELECT count(*) INTO v_daily_reveals
  FROM public.supplier_reveal_logs l
  WHERE l.actor_user_id = auth.uid()
    AND l.created_at > timezone('utc', now()) - interval '24 hours';

  IF v_daily_reveals >= 5 THEN
    RAISE EXCEPTION 'Daily supplier contact reveal limit reached (5 per 24 hours). Contact the Owner if additional access is required.';
  END IF;

  SELECT g.* INTO v_grant
  FROM public.supplier_access_grants g
  WHERE g.supplier_id = p_supplier_id
    AND g.grantee_user_id = auth.uid()
    AND g.revoked_at IS NULL
    AND g.expires_at > timezone('utc', now())
  ORDER BY g.expires_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You do not have active Owner-approved access to view this supplier contact';
  END IF;

  IF v_grant.reveal_count >= v_grant.max_reveals THEN
    RAISE EXCEPTION 'Maximum reveal count reached for this temporary access grant. Request renewal from the Owner.';
  END IF;

  UPDATE public.supplier_access_grants g
  SET reveal_count = g.reveal_count + 1
  WHERE g.id = v_grant.id;

  INSERT INTO public.supplier_reveal_logs (supplier_id, grant_id, actor_user_id, actor_role, reason)
  VALUES (v_sup.id, v_grant.id, auth.uid(), v_staff.role, v_clean_reason);

  PERFORM public.write_audit_log(
    'reveal_supplier_contact',
    'supplier_contacts_vault',
    v_sup.id,
    NULL,
    jsonb_build_object(
      'supplier_code', v_sup.supplier_code,
      'actor_email', v_staff.email,
      'actor_role', v_staff.role,
      'reason', v_clean_reason,
      'grant_id', v_grant.id,
      'reveal_number', v_grant.reveal_count + 1
    )
  );

  -- Instant security alert to every active Owner
  FOR v_owner IN
    SELECT st.user_id FROM public.staff st WHERE st.role = 'owner' AND st.is_active = true
  LOOP
    INSERT INTO public.notifications (user_id, kind, title, body, link_path)
    VALUES (
      v_owner.user_id,
      'supplier_vault_reveal',
      'Security alert: ' || COALESCE(NULLIF(v_staff.full_name, ''), v_staff.email) || ' viewed ' || v_sup.supplier_code,
      'Reason: ' || v_clean_reason || ' (Reveal ' || (v_grant.reveal_count + 1) || ' of ' || v_grant.max_reveals || ').',
      '/admin/suppliers'
    );
  END LOOP;

  RETURN QUERY SELECT
    v_sup.supplier_code,
    v_sup.name,
    v_vault.real_legal_name,
    v_vault.contact_name,
    v_vault.contact_email,
    v_vault.contact_phone,
    v_vault.factory_address,
    v_vault.private_notes,
    v_grant.expires_at,
    GREATEST(0, v_grant.max_reveals - (v_grant.reveal_count + 1));
END;
$$;

-- Lock execution privileges strictly to authenticated callers
REVOKE ALL ON FUNCTION public.upsert_supplier_vault(uuid, text, text, text[], text, boolean, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_supplier_vault(uuid, text, text, text[], text, boolean, text, text, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.upsert_supplier(uuid, text, text, text, text, text, text[], text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_supplier(uuid, text, text, text, text, text, text[], text, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.grant_supplier_access(uuid, uuid, integer, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.grant_supplier_access(uuid, uuid, integer, text, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.revoke_supplier_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_supplier_access(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.reveal_supplier_contact(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reveal_supplier_contact(uuid, text) TO authenticated;
