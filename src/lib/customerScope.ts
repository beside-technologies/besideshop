/**
 * Strict Customer Portal (/app/*) ownership helpers.
 *
 * Even when a signed-in user is an active BesideShop staff member (whose Postgres RLS
 * grants SELECT access to all client rows for the /admin console), the Customer Portal
 * MUST ONLY display records owned by the signed-in user (or their own business org),
 * and customer actions (Accept/Decline Quote, Approve Sample, Upload Payment Proof)
 * MUST ONLY be available when the signed-in user owns that record.
 */

export function buildCustomerOwnershipOrFilter(
  userId: string,
  organizationId?: string | null
): string {
  if (organizationId) {
    return `user_id.eq.${userId},organization_id.eq.${organizationId}`;
  }
  return `user_id.eq.${userId}`;
}

export function isOwnCustomerRecord(
  record: { user_id: string; organization_id?: string | null } | null | undefined,
  currentUserId: string | null | undefined,
  currentOrganizationId?: string | null
): boolean {
  if (!record || !currentUserId) return false;
  if (record.user_id === currentUserId) return true;
  if (
    currentOrganizationId &&
    record.organization_id &&
    record.organization_id === currentOrganizationId
  ) {
    return true;
  }
  return false;
}
