-- BesideShop Phase 4: Fix Postgres INSERT ... RETURNING snapshot visibility on self-table RLS policies
-- Evaluating row columns directly (instead of a STABLE helper re-querying the same table)
-- avoids snapshot lag during INSERT ... RETURNING and speeds up index scans.

GRANT EXECUTE ON FUNCTION
  public.staff_role(),
  public.is_active_staff(),
  public.has_staff_role(text[]),
  public.is_org_member(uuid),
  public.can_access_request(uuid),
  public.can_access_order(uuid)
TO authenticated;

DROP POLICY IF EXISTS requests_select ON public.requests;
CREATE POLICY requests_select ON public.requests
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR (organization_id IS NOT NULL AND public.is_org_member(organization_id))
    OR public.is_active_staff()
  );

DROP POLICY IF EXISTS orders_select ON public.orders;
CREATE POLICY orders_select ON public.orders
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR (organization_id IS NOT NULL AND public.is_org_member(organization_id))
    OR public.is_active_staff()
  );

DROP POLICY IF EXISTS organizations_select ON public.organizations;
CREATE POLICY organizations_select ON public.organizations
  FOR SELECT TO authenticated
  USING (
    owner_user_id = auth.uid()
    OR public.is_org_member(id)
    OR public.is_active_staff()
  );
