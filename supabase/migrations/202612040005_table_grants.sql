-- BesideShop Phase 4: Explicit least-privilege schema, table, and sequence GRANTs
-- Defense in depth: combines SQL table-level privileges with Row-Level Security (RLS) and SECURITY DEFINER RPCs.

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Clean baseline: revoke default table grants from PUBLIC, anon, and authenticated
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- 1. Unauthenticated (anon) role: ONLY public read of active pricing_tiers (0 access to all other 25 tables)
GRANT SELECT ON public.pricing_tiers TO anon;

-- 2. Authenticated role: sequence usage for human-readable references
GRANT USAGE, SELECT ON SEQUENCE
  public.request_ref_seq,
  public.order_ref_seq,
  public.invoice_ref_seq,
  public.receipt_ref_seq
TO authenticated;

-- 3. Authenticated role: customer + staff tables (every row strictly filtered by RLS & RBAC policies)
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.organizations TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.organization_members TO authenticated;
GRANT SELECT, INSERT ON public.kyb_submissions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.requests TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.request_items TO authenticated;
GRANT SELECT, INSERT ON public.attachments TO authenticated;
GRANT SELECT, INSERT ON public.messages TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.notifications TO authenticated;
GRANT SELECT, INSERT ON public.sample_approvals TO authenticated;

-- 4. Staff-managed operational tables (RLS restricts all writes to authorized staff roles)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quotes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quote_options TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quote_lines TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.supplier_quote_costs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.order_milestones TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.evidence TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pricing_tiers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.payment_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.invoices TO authenticated;
GRANT SELECT, INSERT ON public.receipts TO authenticated;

-- 5. RPC-controlled tables: zero direct client INSERT/DELETE on orders, payments, payment_events, and audit_log
GRANT SELECT, UPDATE ON public.orders TO authenticated;
GRANT SELECT ON public.payments TO authenticated;
GRANT SELECT ON public.payment_events TO authenticated;
GRANT SELECT ON public.audit_log TO authenticated;
