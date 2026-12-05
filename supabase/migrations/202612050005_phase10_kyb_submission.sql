-- BesideShop Phase 10: Multi-Document Nigerian Business Verification (KYB)
-- Aligned with CAMA 2020 (CAC Certificate + CAC Electronic Status Report) and FIRS/JTB TIN requirements.
-- Rules enforced:
-- 1. Business verification remains completely optional for requesting quotes and placing bank-transfer orders.
-- 2. Required KYB documents (CAC Certificate, CAC Status Report, Director/Signatory Valid ID, Proof of Business Address,
--    plus FIRS/JTB TIN Certificate unless TIN is embedded on the CAC certificate) are stored with Cloudinary authenticated delivery.
-- 3. Only Owner, Operations Admin, or Compliance Officer staff can approve or reject KYB submissions.
-- 4. Rejections require clear review notes; approvals and rejections automatically notify the business account.

-- ---------------------------------------------------------------------------
-- 1. Extend kyb_submissions with Nigerian entity metadata (idempotent)
-- ---------------------------------------------------------------------------
ALTER TABLE public.kyb_submissions
  ADD COLUMN IF NOT EXISTS entity_type text NOT NULL DEFAULT 'rc_company'
    CHECK (entity_type IN ('bn_business_name', 'rc_company', 'it_trustees')),
  ADD COLUMN IF NOT EXISTS tin_on_cac_certificate boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS signatory_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS signatory_role text NOT NULL DEFAULT '';

-- ---------------------------------------------------------------------------
-- 2. Multi-document kyb_documents table (private Cloudinary authenticated files)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.kyb_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.kyb_submissions (id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations (id) ON DELETE CASCADE,
  doc_kind text NOT NULL
    CHECK (doc_kind IN (
      'cac_certificate',
      'cac_status_report',
      'tin_certificate',
      'director_id',
      'address_proof',
      'supporting_doc'
    )),
  storage_provider text NOT NULL DEFAULT 'cloudinary'
    CHECK (storage_provider = 'cloudinary'),
  cloudinary_public_id text NOT NULL,
  cloudinary_resource_type text NOT NULL DEFAULT 'image'
    CHECK (cloudinary_resource_type IN ('image', 'raw')),
  cloudinary_delivery_type text NOT NULL DEFAULT 'authenticated'
    CHECK (cloudinary_delivery_type = 'authenticated'),
  original_filename text NOT NULL,
  mime_type text NOT NULL,
  byte_size bigint NOT NULL CHECK (byte_size > 0 AND byte_size <= 10485760),
  uploaded_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_kyb_documents_submission_id ON public.kyb_documents (submission_id);
CREATE INDEX IF NOT EXISTS idx_kyb_documents_org_id ON public.kyb_documents (organization_id);

DROP TRIGGER IF EXISTS trg_kyb_documents_updated_at ON public.kyb_documents;
CREATE TRIGGER trg_kyb_documents_updated_at
  BEFORE UPDATE ON public.kyb_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.kyb_documents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.kyb_documents FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.kyb_documents TO authenticated;
GRANT ALL ON TABLE public.kyb_documents TO service_role;

DROP POLICY IF EXISTS kyb_documents_select ON public.kyb_documents;
CREATE POLICY kyb_documents_select ON public.kyb_documents
  FOR SELECT TO authenticated
  USING (
    public.is_org_member(organization_id)
    OR public.has_staff_role(ARRAY['owner', 'admin', 'compliance', 'finance'])
  );

-- ---------------------------------------------------------------------------
-- 3. Add kyb_submissions to supabase_realtime publication idempotently
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'kyb_submissions'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.kyb_submissions;
    END IF;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Atomic Customer Business Verification Submission RPC
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_kyb_submission(
  p_organization_id uuid,
  p_entity_type text,
  p_cac_number text,
  p_tin text DEFAULT '',
  p_tin_on_cac_certificate boolean DEFAULT false,
  p_signatory_name text DEFAULT '',
  p_signatory_role text DEFAULT '',
  p_documents jsonb DEFAULT '[]'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org public.organizations%ROWTYPE;
  v_clean_cac text := upper(trim(COALESCE(p_cac_number, '')));
  v_clean_tin text := trim(COALESCE(p_tin, ''));
  v_clean_sig_name text := trim(COALESCE(p_signatory_name, ''));
  v_clean_sig_role text := trim(COALESCE(p_signatory_role, ''));
  v_tin_on_cac boolean := COALESCE(p_tin_on_cac_certificate, false);
  v_doc jsonb;
  v_cac_doc jsonb := NULL;
  v_has_status_report boolean := false;
  v_has_director_id boolean := false;
  v_has_address_proof boolean := false;
  v_has_tin_doc boolean := false;
  v_doc_kind text;
  v_pub_id text;
  v_res_type text;
  v_filename text;
  v_mime text;
  v_bytes bigint;
  v_submission_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_org
  FROM public.organizations
  WHERE id = p_organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business organisation record not found';
  END IF;

  IF NOT public.is_org_member(v_org.id) THEN
    RAISE EXCEPTION 'Not authorised to submit verification for this organisation';
  END IF;

  IF v_org.kyb_status = 'verified' THEN
    RAISE EXCEPTION 'This organisation is already verified';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.kyb_submissions ks
    WHERE ks.organization_id = v_org.id AND ks.status = 'pending'
  ) THEN
    RAISE EXCEPTION 'A verification submission is already under compliance review for this organisation';
  END IF;

  IF p_entity_type NOT IN ('bn_business_name', 'rc_company', 'it_trustees') THEN
    RAISE EXCEPTION 'Invalid Nigerian entity type';
  END IF;

  IF char_length(v_clean_cac) < 3 OR char_length(v_clean_cac) > 60 THEN
    RAISE EXCEPTION 'Enter a valid CAC registration number (RC, BN, or IT number)';
  END IF;

  IF char_length(v_clean_tin) > 60 THEN
    RAISE EXCEPTION 'TIN cannot exceed 60 characters';
  END IF;

  IF char_length(v_clean_sig_name) < 2 OR char_length(v_clean_sig_name) > 120 THEN
    RAISE EXCEPTION 'Enter the full name of the Director, Proprietor, or Authorised Signatory';
  END IF;

  IF p_documents IS NULL OR jsonb_typeof(p_documents) <> 'array' OR jsonb_array_length(p_documents) < 4 THEN
    RAISE EXCEPTION 'Please upload all required KYB documents before submitting';
  END IF;

  IF jsonb_array_length(p_documents) > 10 THEN
    RAISE EXCEPTION 'Too many KYB documents in a single submission';
  END IF;

  FOR v_doc IN SELECT * FROM jsonb_array_elements(p_documents)
  LOOP
    v_doc_kind := COALESCE(v_doc->>'doc_kind', '');
    v_pub_id := trim(COALESCE(v_doc->>'cloudinary_public_id', ''));
    v_res_type := COALESCE(v_doc->>'cloudinary_resource_type', '');
    v_filename := trim(COALESCE(v_doc->>'original_filename', ''));
    v_mime := trim(COALESCE(v_doc->>'mime_type', ''));
    v_bytes := COALESCE((v_doc->>'byte_size')::bigint, 0);

    IF v_doc_kind NOT IN (
      'cac_certificate',
      'cac_status_report',
      'tin_certificate',
      'director_id',
      'address_proof',
      'supporting_doc'
    ) THEN
      RAISE EXCEPTION 'Unsupported KYB document kind: %', v_doc_kind;
    END IF;

    IF v_pub_id = '' OR v_filename = '' OR v_mime = '' THEN
      RAISE EXCEPTION 'Each KYB document must include valid storage metadata';
    END IF;

    IF v_res_type NOT IN ('image', 'raw') THEN
      RAISE EXCEPTION 'KYB documents must be private image or PDF uploads';
    END IF;

    IF v_bytes <= 0 OR v_bytes > 10485760 THEN
      RAISE EXCEPTION 'Each KYB document must be 10 MB or smaller';
    END IF;

    IF v_doc_kind = 'cac_certificate' AND v_cac_doc IS NULL THEN
      v_cac_doc := v_doc;
    ELSIF v_doc_kind = 'cac_status_report' THEN
      v_has_status_report := true;
    ELSIF v_doc_kind = 'director_id' THEN
      v_has_director_id := true;
    ELSIF v_doc_kind = 'address_proof' THEN
      v_has_address_proof := true;
    ELSIF v_doc_kind = 'tin_certificate' THEN
      v_has_tin_doc := true;
    END IF;
  END LOOP;

  IF v_cac_doc IS NULL THEN
    RAISE EXCEPTION 'CAC Certificate of Incorporation or Business Name Registration is required';
  END IF;

  IF NOT v_has_status_report THEN
    RAISE EXCEPTION 'CAC Electronic Status Report is required under CAMA 2020';
  END IF;

  IF NOT v_has_director_id THEN
    RAISE EXCEPTION 'Valid Government ID of a Director, Proprietor, or Authorised Signatory is required';
  END IF;

  IF NOT v_has_address_proof THEN
    RAISE EXCEPTION 'Proof of Business Address (recent utility bill or lease document) is required';
  END IF;

  IF char_length(v_clean_tin) > 0 AND NOT v_tin_on_cac AND NOT v_has_tin_doc THEN
    RAISE EXCEPTION 'Upload your FIRS/JTB TIN Certificate or confirm your TIN is printed on your CAC certificate';
  END IF;

  INSERT INTO public.kyb_submissions (
    organization_id,
    submitted_by,
    entity_type,
    cac_number,
    tin,
    tin_on_cac_certificate,
    signatory_name,
    signatory_role,
    storage_provider,
    cloudinary_public_id,
    cloudinary_resource_type,
    cloudinary_delivery_type,
    original_filename,
    mime_type,
    byte_size,
    status
  )
  VALUES (
    v_org.id,
    auth.uid(),
    p_entity_type,
    v_clean_cac,
    NULLIF(v_clean_tin, ''),
    v_tin_on_cac,
    v_clean_sig_name,
    v_clean_sig_role,
    'cloudinary',
    trim(v_cac_doc->>'cloudinary_public_id'),
    v_cac_doc->>'cloudinary_resource_type',
    'authenticated',
    trim(v_cac_doc->>'original_filename'),
    trim(v_cac_doc->>'mime_type'),
    (v_cac_doc->>'byte_size')::bigint,
    'pending'
  )
  RETURNING id INTO v_submission_id;

  FOR v_doc IN SELECT * FROM jsonb_array_elements(p_documents)
  LOOP
    INSERT INTO public.kyb_documents (
      submission_id,
      organization_id,
      doc_kind,
      storage_provider,
      cloudinary_public_id,
      cloudinary_resource_type,
      cloudinary_delivery_type,
      original_filename,
      mime_type,
      byte_size,
      uploaded_by
    )
    VALUES (
      v_submission_id,
      v_org.id,
      v_doc->>'doc_kind',
      'cloudinary',
      trim(v_doc->>'cloudinary_public_id'),
      v_doc->>'cloudinary_resource_type',
      'authenticated',
      trim(v_doc->>'original_filename'),
      trim(v_doc->>'mime_type'),
      (v_doc->>'byte_size')::bigint,
      auth.uid()
    );
  END LOOP;

  PERFORM set_config('app.allow_kyb_status_update', 'on', true);
  UPDATE public.organizations
  SET
    kyb_status = 'pending',
    cac_number = v_clean_cac,
    tin = COALESCE(NULLIF(v_clean_tin, ''), tin)
  WHERE id = v_org.id;

  INSERT INTO public.notifications (user_id, kind, title, body, link_path)
  VALUES (
    auth.uid(),
    'kyb_submitted',
    'Business verification submitted',
    'Your CAC, TIN, and compliance documents for ' || v_org.legal_name || ' are now under review.',
    '/app/verification'
  );

  PERFORM public.write_audit_log(
    'submit_kyb_submission',
    'kyb_submissions',
    v_submission_id,
    jsonb_build_object('kyb_status', v_org.kyb_status),
    jsonb_build_object(
      'organization_id', v_org.id,
      'entity_type', p_entity_type,
      'cac_number', v_clean_cac,
      'document_count', jsonb_array_length(p_documents)
    )
  );

  RETURN v_submission_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Upgrade Compliance Review RPC (strict RBAC + required rejection notes + notification)
-- ---------------------------------------------------------------------------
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
  v_org public.organizations%ROWTYPE;
  v_org_status text;
  v_clean_notes text := trim(COALESCE(p_notes, ''));
BEGIN
  IF NOT public.has_staff_role(ARRAY['owner', 'admin', 'compliance']) THEN
    RAISE EXCEPTION 'Only Compliance Officer, Operations Admin, or Owner can review KYB submissions';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be approved or rejected';
  END IF;

  IF p_decision = 'rejected' AND char_length(v_clean_notes) < 3 THEN
    RAISE EXCEPTION 'Please explain what needs to be corrected before rejecting a KYB submission';
  END IF;

  SELECT * INTO v_sub FROM public.kyb_submissions WHERE id = p_submission_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'KYB submission not found';
  END IF;

  IF v_sub.status <> 'pending' THEN
    RAISE EXCEPTION 'This KYB submission has already been reviewed';
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE id = v_sub.organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent organisation not found';
  END IF;

  v_org_status := CASE WHEN p_decision = 'approved' THEN 'verified' ELSE 'rejected' END;

  UPDATE public.kyb_submissions
  SET status = p_decision,
      reviewed_by = auth.uid(),
      reviewed_at = timezone('utc', now()),
      review_notes = v_clean_notes
  WHERE id = v_sub.id;

  PERFORM set_config('app.allow_kyb_status_update', 'on', true);
  UPDATE public.organizations
  SET kyb_status = v_org_status,
      cac_number = COALESCE(NULLIF(v_sub.cac_number, ''), cac_number),
      tin = COALESCE(NULLIF(v_sub.tin, ''), tin)
  WHERE id = v_sub.organization_id;

  INSERT INTO public.notifications (user_id, kind, title, body, link_path)
  VALUES (
    v_org.owner_user_id,
    CASE WHEN p_decision = 'approved' THEN 'kyb_approved' ELSE 'kyb_rejected' END,
    CASE
      WHEN p_decision = 'approved' THEN 'Business verification approved'
      ELSE 'Business verification needs updates'
    END,
    CASE
      WHEN p_decision = 'approved' THEN v_org.legal_name || ' is now verified for corporate tax invoicing.'
      ELSE 'Compliance feedback for ' || v_org.legal_name || ': ' || v_clean_notes
    END,
    '/app/verification'
  );

  IF v_sub.submitted_by IS DISTINCT FROM v_org.owner_user_id THEN
    INSERT INTO public.notifications (user_id, kind, title, body, link_path)
    VALUES (
      v_sub.submitted_by,
      CASE WHEN p_decision = 'approved' THEN 'kyb_approved' ELSE 'kyb_rejected' END,
      CASE
        WHEN p_decision = 'approved' THEN 'Business verification approved'
        ELSE 'Business verification needs updates'
      END,
      CASE
        WHEN p_decision = 'approved' THEN v_org.legal_name || ' is now verified for corporate tax invoicing.'
        ELSE 'Compliance feedback for ' || v_org.legal_name || ': ' || v_clean_notes
      END,
      '/app/verification'
    );
  END IF;

  PERFORM public.write_audit_log(
    'review_kyb_submission',
    'kyb_submissions',
    v_sub.id,
    jsonb_build_object('status', v_sub.status),
    jsonb_build_object(
      'status', p_decision,
      'organization_kyb_status', v_org_status,
      'notes', v_clean_notes
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_kyb_submission(uuid, text, text, text, boolean, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_kyb_submission(uuid, text, text, text, boolean, text, text, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.review_kyb_submission(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_kyb_submission(uuid, text, text) TO authenticated;
