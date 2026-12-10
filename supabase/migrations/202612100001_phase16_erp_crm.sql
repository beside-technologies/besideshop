-- BesideShop Phase 16: ERP Command Overview & B2B CRM Pipeline (Additive Migration)
-- Rules enforced:
-- 1. Strictly additive (zero destructive changes to existing portal or admin tables).
-- 2. All monetary amounts stored as integer bigint minor units (kobo / cents) with explicit currency char(3). Never floats.
-- 3. Strict staff-only RLS on every CRM table using cached (SELECT public.is_active_staff()) / (SELECT public.has_staff_role(...)).
--    Customers logged into Supabase Auth NEVER have access to internal CRM leads, activities, or tasks.
-- 4. Every foreign key column and hot filter column is indexed.
-- 5. Atomic SECURITY DEFINER RPCs for stage transitions, bulk CSV upsert imports, and live portal/inquiry sync with audit logging.

-- ---------------------------------------------------------------------------
-- 1. public.crm_leads
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key text NOT NULL UNIQUE,
  company_name text NOT NULL CHECK (char_length(trim(company_name)) >= 1),
  contact_name text NOT NULL DEFAULT '',
  job_title text NOT NULL DEFAULT '',
  email text,
  additional_emails text NOT NULL DEFAULT '',
  phone text,
  whatsapp_phone text,
  website text,
  domain text,
  category text NOT NULL DEFAULT 'General B2B Procurement',
  state text NOT NULL DEFAULT '',
  hub_city text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  linkedin_url text,
  maps_url text,
  stage text NOT NULL DEFAULT 'new_lead'
    CHECK (stage IN (
      'new_lead',
      'contacted',
      'scoping',
      'quote_sent',
      'awaiting_deposit',
      'active_client',
      'repeat_buyer',
      'lost'
    )),
  priority_tier text NOT NULL DEFAULT 'Standard'
    CHECK (priority_tier IN ('Hot', 'Warm', 'Standard')),
  lead_score integer NOT NULL DEFAULT 0
    CHECK (lead_score >= 0 AND lead_score <= 100),
  estimated_value_minor bigint NOT NULL DEFAULT 0
    CHECK (estimated_value_minor >= 0),
  currency char(3) NOT NULL DEFAULT 'NGN'
    CHECK (currency ~ '^[A-Z]{3}$'),
  source text NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual', 'csv_import', 'public_inquiry', 'portal_sync', 'referral')),
  source_batch text,
  consent_basis text NOT NULL DEFAULT 'corporate_role_inbox'
    CHECK (consent_basis IN (
      'portal_customer',
      'public_inquiry',
      'opt_in_form',
      'corporate_role_inbox',
      'referral'
    )),
  email_opt_out boolean NOT NULL DEFAULT false,
  assigned_staff_id uuid REFERENCES public.staff (id) ON DELETE SET NULL,
  linked_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  linked_organization_id uuid REFERENCES public.organizations (id) ON DELETE SET NULL,
  linked_request_id uuid REFERENCES public.requests (id) ON DELETE SET NULL,
  linked_inquiry_id uuid REFERENCES public.public_inquiries (id) ON DELETE SET NULL,
  last_contacted_at timestamptz,
  next_follow_up_at timestamptz,
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- ---------------------------------------------------------------------------
-- 2. public.crm_activities (calls, WhatsApp handoffs, emails, notes, stage changes)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.crm_leads (id) ON DELETE CASCADE,
  activity_type text NOT NULL
    CHECK (activity_type IN ('note', 'call', 'whatsapp', 'email', 'meeting', 'stage_change', 'system')),
  outcome text NOT NULL DEFAULT '',
  summary text NOT NULL CHECK (char_length(trim(summary)) >= 1),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- ---------------------------------------------------------------------------
-- 3. public.crm_tasks (staff follow-up queue & reminders)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid REFERENCES public.crm_leads (id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) >= 2),
  notes text NOT NULL DEFAULT '',
  due_at timestamptz NOT NULL,
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'done', 'cancelled')),
  assigned_staff_id uuid REFERENCES public.staff (id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- ---------------------------------------------------------------------------
-- 4. Updated-at Triggers
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_crm_leads_updated_at ON public.crm_leads;
CREATE TRIGGER trg_crm_leads_updated_at
  BEFORE UPDATE ON public.crm_leads
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_crm_activities_updated_at ON public.crm_activities;
CREATE TRIGGER trg_crm_activities_updated_at
  BEFORE UPDATE ON public.crm_activities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_crm_tasks_updated_at ON public.crm_tasks;
CREATE TRIGGER trg_crm_tasks_updated_at
  BEFORE UPDATE ON public.crm_tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Indexes (all FK columns + hot CRM filter/sort paths)
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_crm_leads_stage_score
  ON public.crm_leads (stage, lead_score DESC, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_crm_leads_priority_score
  ON public.crm_leads (priority_tier, lead_score DESC);

CREATE INDEX IF NOT EXISTS idx_crm_leads_category_state
  ON public.crm_leads (category, state);

CREATE INDEX IF NOT EXISTS idx_crm_leads_email_lower
  ON public.crm_leads (lower(email))
  WHERE email IS NOT NULL AND email <> '';

CREATE INDEX IF NOT EXISTS idx_crm_leads_domain_lower
  ON public.crm_leads (lower(domain))
  WHERE domain IS NOT NULL AND domain <> '';

CREATE INDEX IF NOT EXISTS idx_crm_leads_assigned_staff
  ON public.crm_leads (assigned_staff_id);

CREATE INDEX IF NOT EXISTS idx_crm_leads_linked_user
  ON public.crm_leads (linked_user_id)
  WHERE linked_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_crm_leads_linked_org
  ON public.crm_leads (linked_organization_id)
  WHERE linked_organization_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_crm_leads_linked_request
  ON public.crm_leads (linked_request_id)
  WHERE linked_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_crm_leads_linked_inquiry
  ON public.crm_leads (linked_inquiry_id)
  WHERE linked_inquiry_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_crm_leads_created_by
  ON public.crm_leads (created_by)
  WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_crm_activities_lead_created
  ON public.crm_activities (lead_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_crm_activities_actor
  ON public.crm_activities (actor_user_id)
  WHERE actor_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_crm_tasks_lead
  ON public.crm_tasks (lead_id)
  WHERE lead_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_crm_tasks_assigned_open
  ON public.crm_tasks (assigned_staff_id, status, due_at ASC);

CREATE INDEX IF NOT EXISTS idx_crm_tasks_open_due
  ON public.crm_tasks (due_at ASC)
  WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_crm_tasks_created_by
  ON public.crm_tasks (created_by)
  WHERE created_by IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 6. Strict Staff-Only Row-Level Security (zero customer access)
-- ---------------------------------------------------------------------------
ALTER TABLE public.crm_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS crm_leads_staff_select ON public.crm_leads;
CREATE POLICY crm_leads_staff_select ON public.crm_leads
  FOR SELECT TO authenticated
  USING ((SELECT public.is_active_staff()));

DROP POLICY IF EXISTS crm_leads_staff_insert ON public.crm_leads;
CREATE POLICY crm_leads_staff_insert ON public.crm_leads
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'support'])));

DROP POLICY IF EXISTS crm_leads_staff_update ON public.crm_leads;
CREATE POLICY crm_leads_staff_update ON public.crm_leads
  FOR UPDATE TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'support'])))
  WITH CHECK ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'support'])));

DROP POLICY IF EXISTS crm_leads_owner_admin_delete ON public.crm_leads;
CREATE POLICY crm_leads_owner_admin_delete ON public.crm_leads
  FOR DELETE TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin'])));

DROP POLICY IF EXISTS crm_activities_staff_select ON public.crm_activities;
CREATE POLICY crm_activities_staff_select ON public.crm_activities
  FOR SELECT TO authenticated
  USING ((SELECT public.is_active_staff()));

DROP POLICY IF EXISTS crm_activities_staff_insert ON public.crm_activities;
CREATE POLICY crm_activities_staff_insert ON public.crm_activities
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'support'])));

DROP POLICY IF EXISTS crm_activities_owner_admin_delete ON public.crm_activities;
CREATE POLICY crm_activities_owner_admin_delete ON public.crm_activities
  FOR DELETE TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin'])));

DROP POLICY IF EXISTS crm_tasks_staff_select ON public.crm_tasks;
CREATE POLICY crm_tasks_staff_select ON public.crm_tasks
  FOR SELECT TO authenticated
  USING ((SELECT public.is_active_staff()));

DROP POLICY IF EXISTS crm_tasks_staff_insert ON public.crm_tasks;
CREATE POLICY crm_tasks_staff_insert ON public.crm_tasks
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'support'])));

DROP POLICY IF EXISTS crm_tasks_staff_update ON public.crm_tasks;
CREATE POLICY crm_tasks_staff_update ON public.crm_tasks
  FOR UPDATE TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'support'])))
  WITH CHECK ((SELECT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'support'])));

DROP POLICY IF EXISTS crm_tasks_owner_admin_delete ON public.crm_tasks;
CREATE POLICY crm_tasks_owner_admin_delete ON public.crm_tasks
  FOR DELETE TO authenticated
  USING ((SELECT public.has_staff_role(ARRAY['owner', 'admin'])));

-- ---------------------------------------------------------------------------
-- 7. Least-Privilege SQL Table Grants
-- ---------------------------------------------------------------------------
REVOKE ALL ON public.crm_leads, public.crm_activities, public.crm_tasks FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_leads TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.crm_activities TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_tasks TO authenticated;
GRANT ALL ON public.crm_leads, public.crm_activities, public.crm_tasks TO service_role;

-- ---------------------------------------------------------------------------
-- 8. Atomic RPC: Move Lead Stage (updates stage + logs activity + audit log)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_move_lead_stage(
  p_lead_id uuid,
  p_new_stage text,
  p_note text DEFAULT ''
)
RETURNS public.crm_leads
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_existing public.crm_leads;
  v_updated public.crm_leads;
  v_clean_note text := trim(COALESCE(p_note, ''));
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent', 'support']) THEN
    RAISE EXCEPTION 'Only authorised CRM staff can move pipeline stages.' USING ERRCODE = '42501';
  END IF;

  IF p_new_stage NOT IN (
    'new_lead', 'contacted', 'scoping', 'quote_sent',
    'awaiting_deposit', 'active_client', 'repeat_buyer', 'lost'
  ) THEN
    RAISE EXCEPTION 'Invalid CRM stage: %', p_new_stage USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM public.crm_leads
  WHERE id = p_lead_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CRM lead not found.' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.crm_leads
  SET
    stage = p_new_stage,
    last_contacted_at = CASE
      WHEN p_new_stage IN ('contacted', 'scoping', 'quote_sent', 'awaiting_deposit')
      THEN timezone('utc', now())
      ELSE last_contacted_at
    END
  WHERE id = p_lead_id
  RETURNING * INTO v_updated;

  IF v_existing.stage IS DISTINCT FROM p_new_stage OR v_clean_note <> '' THEN
    INSERT INTO public.crm_activities (
      lead_id,
      activity_type,
      outcome,
      summary,
      metadata,
      actor_user_id
    )
    VALUES (
      p_lead_id,
      'stage_change',
      p_new_stage,
      CASE
        WHEN v_clean_note <> '' THEN format('Moved stage from %s to %s: %s', v_existing.stage, p_new_stage, v_clean_note)
        ELSE format('Moved stage from %s to %s', v_existing.stage, p_new_stage)
      END,
      jsonb_build_object('from_stage', v_existing.stage, 'to_stage', p_new_stage),
      v_actor
    );

    PERFORM public.write_audit_log(
      'crm_lead_stage_moved',
      'crm_leads',
      p_lead_id,
      jsonb_build_object('stage', v_existing.stage),
      jsonb_build_object('stage', p_new_stage),
      jsonb_build_object('note', v_clean_note)
    );
  END IF;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.crm_move_lead_stage(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_move_lead_stage(uuid, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. Atomic RPC: Bulk CSV Lead Upsert (chunked up to 500 leads per call)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_bulk_import_leads(
  p_rows jsonb,
  p_source_batch text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_item jsonb;
  v_company text;
  v_dedupe text;
  v_email text;
  v_phone text;
  v_wa text;
  v_stage text;
  v_tier text;
  v_score integer;
  v_est_minor bigint;
  v_currency char(3);
  v_consent text;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
  v_exists boolean;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agents can bulk import CRM leads.' USING ERRCODE = '42501';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'p_rows must be a JSON array.' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_rows) > 500 THEN
    RAISE EXCEPTION 'Maximum 500 leads per import batch.' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    v_company := trim(COALESCE(v_item->>'company_name', ''));
    v_dedupe := lower(trim(COALESCE(v_item->>'dedupe_key', '')));

    IF v_company = '' OR v_dedupe = '' THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    v_email := NULLIF(lower(trim(COALESCE(v_item->>'email', ''))), '');
    v_phone := NULLIF(trim(COALESCE(v_item->>'phone', '')), '');
    v_wa := NULLIF(trim(COALESCE(v_item->>'whatsapp_phone', v_phone, '')), '');
    v_stage := COALESCE(NULLIF(trim(COALESCE(v_item->>'stage', '')), ''), 'new_lead');
    IF v_stage NOT IN ('new_lead','contacted','scoping','quote_sent','awaiting_deposit','active_client','repeat_buyer','lost') THEN
      v_stage := 'new_lead';
    END IF;

    v_tier := COALESCE(NULLIF(trim(COALESCE(v_item->>'priority_tier', '')), ''), 'Standard');
    IF v_tier NOT IN ('Hot', 'Warm', 'Standard') THEN
      v_tier := 'Standard';
    END IF;

    v_score := LEAST(100, GREATEST(0, COALESCE((v_item->>'lead_score')::integer, 0)));
    v_est_minor := GREATEST(0, COALESCE((v_item->>'estimated_value_minor')::bigint, 0));
    v_currency := UPPER(LEFT(COALESCE(NULLIF(trim(COALESCE(v_item->>'currency', '')), ''), 'NGN'), 3));
    IF v_currency !~ '^[A-Z]{3}$' THEN
      v_currency := 'NGN';
    END IF;

    v_consent := COALESCE(NULLIF(trim(COALESCE(v_item->>'consent_basis', '')), ''), 'corporate_role_inbox');
    IF v_consent NOT IN ('portal_customer','public_inquiry','opt_in_form','corporate_role_inbox','referral') THEN
      v_consent := 'corporate_role_inbox';
    END IF;

    SELECT EXISTS (SELECT 1 FROM public.crm_leads WHERE dedupe_key = v_dedupe) INTO v_exists;

    INSERT INTO public.crm_leads (
      dedupe_key,
      company_name,
      contact_name,
      job_title,
      email,
      additional_emails,
      phone,
      whatsapp_phone,
      website,
      domain,
      category,
      state,
      hub_city,
      address,
      linkedin_url,
      maps_url,
      stage,
      priority_tier,
      lead_score,
      estimated_value_minor,
      currency,
      source,
      source_batch,
      consent_basis,
      created_by
    )
    VALUES (
      v_dedupe,
      v_company,
      trim(COALESCE(v_item->>'contact_name', '')),
      trim(COALESCE(v_item->>'job_title', '')),
      v_email,
      trim(COALESCE(v_item->>'additional_emails', '')),
      v_phone,
      v_wa,
      NULLIF(trim(COALESCE(v_item->>'website', '')), ''),
      NULLIF(lower(trim(COALESCE(v_item->>'domain', ''))), ''),
      COALESCE(NULLIF(trim(COALESCE(v_item->>'category', '')), ''), 'General B2B Procurement'),
      trim(COALESCE(v_item->>'state', '')),
      trim(COALESCE(v_item->>'hub_city', '')),
      trim(COALESCE(v_item->>'address', '')),
      NULLIF(trim(COALESCE(v_item->>'linkedin_url', '')), ''),
      NULLIF(trim(COALESCE(v_item->>'maps_url', '')), ''),
      v_stage,
      v_tier,
      v_score,
      v_est_minor,
      v_currency,
      'csv_import',
      NULLIF(trim(COALESCE(p_source_batch, '')), ''),
      v_consent,
      v_actor
    )
    ON CONFLICT (dedupe_key) DO UPDATE SET
      company_name = CASE WHEN public.crm_leads.company_name = '' THEN EXCLUDED.company_name ELSE public.crm_leads.company_name END,
      contact_name = CASE WHEN public.crm_leads.contact_name = '' THEN EXCLUDED.contact_name ELSE public.crm_leads.contact_name END,
      job_title = CASE WHEN public.crm_leads.job_title = '' THEN EXCLUDED.job_title ELSE public.crm_leads.job_title END,
      email = COALESCE(public.crm_leads.email, EXCLUDED.email),
      additional_emails = CASE WHEN public.crm_leads.additional_emails = '' THEN EXCLUDED.additional_emails ELSE public.crm_leads.additional_emails END,
      phone = COALESCE(public.crm_leads.phone, EXCLUDED.phone),
      whatsapp_phone = COALESCE(public.crm_leads.whatsapp_phone, EXCLUDED.whatsapp_phone),
      website = COALESCE(public.crm_leads.website, EXCLUDED.website),
      domain = COALESCE(public.crm_leads.domain, EXCLUDED.domain),
      category = CASE WHEN public.crm_leads.category = 'General B2B Procurement' THEN EXCLUDED.category ELSE public.crm_leads.category END,
      state = CASE WHEN public.crm_leads.state = '' THEN EXCLUDED.state ELSE public.crm_leads.state END,
      hub_city = CASE WHEN public.crm_leads.hub_city = '' THEN EXCLUDED.hub_city ELSE public.crm_leads.hub_city END,
      address = CASE WHEN public.crm_leads.address = '' THEN EXCLUDED.address ELSE public.crm_leads.address END,
      linkedin_url = COALESCE(public.crm_leads.linkedin_url, EXCLUDED.linkedin_url),
      maps_url = COALESCE(public.crm_leads.maps_url, EXCLUDED.maps_url),
      lead_score = GREATEST(public.crm_leads.lead_score, EXCLUDED.lead_score),
      priority_tier = CASE
        WHEN GREATEST(public.crm_leads.lead_score, EXCLUDED.lead_score) >= 65 THEN 'Hot'
        WHEN GREATEST(public.crm_leads.lead_score, EXCLUDED.lead_score) >= 40 THEN 'Warm'
        ELSE 'Standard'
      END,
      source_batch = COALESCE(EXCLUDED.source_batch, public.crm_leads.source_batch);

    IF v_exists THEN
      v_updated := v_updated + 1;
    ELSE
      v_inserted := v_inserted + 1;
    END IF;
  END LOOP;

  PERFORM public.write_audit_log(
    'crm_bulk_import_leads',
    'crm_leads',
    NULL,
    NULL,
    jsonb_build_object('inserted', v_inserted, 'updated', v_updated, 'skipped', v_skipped),
    jsonb_build_object('source_batch', COALESCE(p_source_batch, 'csv_upload'))
  );

  RETURN jsonb_build_object(
    'inserted', v_inserted,
    'updated', v_updated,
    'skipped', v_skipped,
    'total', v_inserted + v_updated
  );
END;
$$;

REVOKE ALL ON FUNCTION public.crm_bulk_import_leads(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_bulk_import_leads(jsonb, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 10. Atomic RPC: Sync Live BesideShop Portal Buyers & Website Inquiries into CRM
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_sync_portal_records()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_rec RECORD;
  v_dedupe text;
  v_stage text;
  v_score integer;
  v_tier text;
  v_synced_buyers integer := 0;
  v_synced_inquiries integer := 0;
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'sourcing_agent']) THEN
    RAISE EXCEPTION 'Only Owner, Operations Admin, or Sourcing Agents can sync portal records into CRM.' USING ERRCODE = '42501';
  END IF;

  -- A. Sync registered non-staff buyers with their organization + live non-cancelled order totals
  FOR v_rec IN
    SELECT
      p.id AS user_id,
      lower(trim(p.email)) AS email,
      COALESCE(NULLIF(trim(p.full_name), ''), split_part(p.email, '@', 1)) AS contact_name,
      p.phone,
      p.whatsapp_phone,
      p.default_city,
      p.default_address,
      o.id AS org_id,
      COALESCE(NULLIF(trim(o.legal_name), ''), NULLIF(trim(p.full_name), ''), split_part(p.email, '@', 1)) AS company_name,
      (
        SELECT r.id FROM public.requests r
        WHERE r.user_id = p.id
        ORDER BY r.created_at DESC
        LIMIT 1
      ) AS latest_request_id,
      (
        SELECT r.category FROM public.requests r
        WHERE r.user_id = p.id
        ORDER BY r.created_at DESC
        LIMIT 1
      ) AS latest_category,
      (
        SELECT count(*)::integer FROM public.orders ord
        WHERE ord.user_id = p.id
          AND ord.status NOT IN ('cancelled', 'disputed')
      ) AS active_order_count,
      (
        SELECT COALESCE(sum(ord.snapshot_total_minor), 0)::bigint FROM public.orders ord
        WHERE ord.user_id = p.id
          AND ord.status NOT IN ('cancelled', 'disputed')
          AND ord.currency = 'NGN'
      ) AS ngn_order_total_minor,
      (
        SELECT count(*)::integer FROM public.requests r
        WHERE r.user_id = p.id
      ) AS request_count
    FROM public.profiles p
    LEFT JOIN LATERAL (
      SELECT org.id, org.legal_name
      FROM public.organizations org
      WHERE org.owner_user_id = p.id
      ORDER BY org.created_at DESC
      LIMIT 1
    ) o ON true
    WHERE NOT EXISTS (
      SELECT 1 FROM public.staff s WHERE s.user_id = p.id
    )
      AND trim(COALESCE(p.email, '')) <> ''
  LOOP
    v_dedupe := 'email:' || v_rec.email;

    IF v_rec.active_order_count >= 2 THEN
      v_stage := 'repeat_buyer';
      v_score := 95;
    ELSIF v_rec.active_order_count = 1 THEN
      v_stage := 'active_client';
      v_score := 85;
    ELSIF v_rec.request_count >= 1 THEN
      v_stage := 'scoping';
      v_score := 72;
    ELSE
      v_stage := 'contacted';
      v_score := 55;
    END IF;

    v_tier := CASE WHEN v_score >= 65 THEN 'Hot' WHEN v_score >= 40 THEN 'Warm' ELSE 'Standard' END;

    INSERT INTO public.crm_leads (
      dedupe_key,
      company_name,
      contact_name,
      email,
      phone,
      whatsapp_phone,
      category,
      hub_city,
      address,
      stage,
      priority_tier,
      lead_score,
      estimated_value_minor,
      currency,
      source,
      consent_basis,
      linked_user_id,
      linked_organization_id,
      linked_request_id,
      created_by
    )
    VALUES (
      v_dedupe,
      v_rec.company_name,
      v_rec.contact_name,
      v_rec.email,
      v_rec.phone,
      COALESCE(v_rec.whatsapp_phone, v_rec.phone),
      COALESCE(v_rec.latest_category, 'General B2B Procurement'),
      COALESCE(v_rec.default_city, ''),
      COALESCE(v_rec.default_address, ''),
      v_stage,
      v_tier,
      v_score,
      v_rec.ngn_order_total_minor,
      'NGN',
      'portal_sync',
      'portal_customer',
      v_rec.user_id,
      v_rec.org_id,
      v_rec.latest_request_id,
      v_actor
    )
    ON CONFLICT (dedupe_key) DO UPDATE SET
      linked_user_id = COALESCE(public.crm_leads.linked_user_id, EXCLUDED.linked_user_id),
      linked_organization_id = COALESCE(public.crm_leads.linked_organization_id, EXCLUDED.linked_organization_id),
      linked_request_id = COALESCE(EXCLUDED.linked_request_id, public.crm_leads.linked_request_id),
      consent_basis = 'portal_customer',
      phone = COALESCE(public.crm_leads.phone, EXCLUDED.phone),
      whatsapp_phone = COALESCE(public.crm_leads.whatsapp_phone, EXCLUDED.whatsapp_phone),
      estimated_value_minor = GREATEST(public.crm_leads.estimated_value_minor, EXCLUDED.estimated_value_minor),
      lead_score = GREATEST(public.crm_leads.lead_score, EXCLUDED.lead_score),
      priority_tier = CASE
        WHEN GREATEST(public.crm_leads.lead_score, EXCLUDED.lead_score) >= 65 THEN 'Hot'
        WHEN GREATEST(public.crm_leads.lead_score, EXCLUDED.lead_score) >= 40 THEN 'Warm'
        ELSE 'Standard'
      END,
      stage = CASE
        WHEN EXCLUDED.stage IN ('repeat_buyer', 'active_client') THEN EXCLUDED.stage
        WHEN public.crm_leads.stage = 'new_lead' THEN EXCLUDED.stage
        ELSE public.crm_leads.stage
      END;

    v_synced_buyers := v_synced_buyers + 1;
  END LOOP;

  -- B. Sync public website inquiries not yet dismissed/closed
  FOR v_rec IN
    SELECT
      pi.id AS inquiry_id,
      lower(trim(pi.email)) AS email,
      trim(pi.full_name) AS full_name,
      pi.phone,
      pi.category,
      pi.product_name,
      pi.delivery_city,
      pi.status,
      pi.converted_request_id
    FROM public.public_inquiries pi
    WHERE trim(COALESCE(pi.email, '')) <> ''
      AND pi.status <> 'closed'
  LOOP
    v_dedupe := 'email:' || v_rec.email;
    v_stage := CASE
      WHEN v_rec.converted_request_id IS NOT NULL OR v_rec.status = 'converted' THEN 'scoping'
      WHEN v_rec.status = 'contacted' THEN 'contacted'
      ELSE 'new_lead'
    END;

    INSERT INTO public.crm_leads (
      dedupe_key,
      company_name,
      contact_name,
      email,
      phone,
      whatsapp_phone,
      category,
      hub_city,
      stage,
      priority_tier,
      lead_score,
      source,
      consent_basis,
      linked_inquiry_id,
      linked_request_id,
      notes,
      created_by
    )
    VALUES (
      v_dedupe,
      COALESCE(NULLIF(v_rec.full_name, ''), split_part(v_rec.email, '@', 1)),
      COALESCE(v_rec.full_name, ''),
      v_rec.email,
      v_rec.phone,
      v_rec.phone,
      COALESCE(NULLIF(v_rec.category, ''), 'General B2B Procurement'),
      COALESCE(v_rec.delivery_city, ''),
      v_stage,
      'Hot',
      75,
      'public_inquiry',
      'public_inquiry',
      v_rec.inquiry_id,
      v_rec.converted_request_id,
      'Website inquiry: ' || COALESCE(v_rec.product_name, ''),
      v_actor
    )
    ON CONFLICT (dedupe_key) DO UPDATE SET
      linked_inquiry_id = COALESCE(public.crm_leads.linked_inquiry_id, EXCLUDED.linked_inquiry_id),
      linked_request_id = COALESCE(public.crm_leads.linked_request_id, EXCLUDED.linked_request_id),
      phone = COALESCE(public.crm_leads.phone, EXCLUDED.phone),
      whatsapp_phone = COALESCE(public.crm_leads.whatsapp_phone, EXCLUDED.whatsapp_phone),
      lead_score = GREATEST(public.crm_leads.lead_score, EXCLUDED.lead_score),
      priority_tier = CASE
        WHEN GREATEST(public.crm_leads.lead_score, EXCLUDED.lead_score) >= 65 THEN 'Hot'
        WHEN GREATEST(public.crm_leads.lead_score, EXCLUDED.lead_score) >= 40 THEN 'Warm'
        ELSE 'Standard'
      END;

    v_synced_inquiries := v_synced_inquiries + 1;
  END LOOP;

  PERFORM public.write_audit_log(
    'crm_sync_portal_records',
    'crm_leads',
    NULL,
    NULL,
    jsonb_build_object('synced_buyers', v_synced_buyers, 'synced_inquiries', v_synced_inquiries),
    '{}'::jsonb
  );

  RETURN jsonb_build_object(
    'synced_buyers', v_synced_buyers,
    'synced_inquiries', v_synced_inquiries
  );
END;
$$;

REVOKE ALL ON FUNCTION public.crm_sync_portal_records() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_sync_portal_records() TO authenticated;
