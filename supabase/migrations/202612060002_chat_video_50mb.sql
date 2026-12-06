-- BesideShop: Allow 50 MB private video attachments in Request & Order Chat
-- Strictly additive/safe constraint update on public.attachments (zero data modified).
-- public.attachments already permits cloudinary_resource_type IN ('image', 'raw', 'video');
-- this raises the byte_size ceiling from 20 MB (20,971,520) to 50 MB (52,428,800) to match
-- inspection_evidence, while non-video chat files stay capped at 10 MB in storage validation.

DO $$
DECLARE
  v_constraint_name text;
BEGIN
  FOR v_constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'attachments'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) LIKE '%byte_size%'
  LOOP
    EXECUTE format('ALTER TABLE public.attachments DROP CONSTRAINT IF EXISTS %I', v_constraint_name);
  END LOOP;
END;
$$;

ALTER TABLE public.attachments
  ADD CONSTRAINT attachments_byte_size_max_50mb_check
  CHECK (byte_size > 0 AND byte_size <= 52428800);
