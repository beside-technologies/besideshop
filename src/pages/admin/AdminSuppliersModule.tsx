import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { AdminSupplierBidsPanel } from './AdminSupplierBidsPanel.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { SOURCING_CATEGORIES, SOURCING_COUNTRIES } from '../../lib/sourcing.ts';
import {
  GRANT_DURATION_OPTIONS,
  grantSupplierAccessSchema,
  isGrantActive,
  maskContactPreview,
  revealSupplierContactSchema,
  supplierVaultFormSchema,
} from '../../lib/supplierVaultValidation.ts';
import type {
  RevealedSupplierContact,
  StaffRow,
  SupplierAccessGrantRow,
  SupplierContactVaultRow,
  SupplierRevealLogRow,
  SupplierRow,
} from '../../lib/database.types.ts';

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const AdminSuppliersPage: React.FC = () => {
  const { user, staffRole } = useAuth();
  const queryClient = useQueryClient();
  const isVaultOwner = hasAdminPermission(staffRole, 'suppliers:vault');

  const [searchTerm, setSearchTerm] = useState('');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [activeSupplierTab, setActiveSupplierTab] = useState<'directory' | 'bids'>('directory');

  // Owner Vault Add/Edit Form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [aliasName, setAliasName] = useState('');
  const [country, setCountry] = useState<string>(SOURCING_COUNTRIES[0]);
  const [categories, setCategories] = useState<string[]>([]);
  const [operationalNotes, setOperationalNotes] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [realLegalName, setRealLegalName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [factoryAddress, setFactoryAddress] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Owner on-screen vault visibility toggles (shoulder-surf protection)
  const [ownerVisibleVaultIds, setOwnerVisibleVaultIds] = useState<Record<string, boolean>>({});

  // Owner Temporary Access Grant drawer state
  const [grantDrawerSupplierId, setGrantDrawerSupplierId] = useState<string | null>(null);
  const [grantStaffUserId, setGrantStaffUserId] = useState('');
  const [grantHours, setGrantHours] = useState<number>(24);
  const [grantMaxReveals, setGrantMaxReveals] = useState<number>(3);
  const [grantPurpose, setGrantPurpose] = useState('');
  const [grantBusy, setGrantBusy] = useState(false);
  const [revokingGrantId, setRevokingGrantId] = useState<string | null>(null);

  // Non-owner audited reveal state
  const [revealPromptSupplierId, setRevealPromptSupplierId] = useState<string | null>(null);
  const [revealReason, setRevealReason] = useState('');
  const [revealBusyId, setRevealBusyId] = useState<string | null>(null);
  const [revealedBySupplierId, setRevealedBySupplierId] = useState<
    Record<string, RevealedSupplierContact>
  >({});

  const directoryQuery = useQuery({
    queryKey: ['admin-suppliers-vault', isVaultOwner],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const [
        { data: supplierRows, error: supErr },
        { data: grantRows, error: grantErr },
        vaultResult,
        logsResult,
        staffResult,
      ] = await Promise.all([
        supabase
          .from('suppliers')
          .select('*')
          .order('is_active', { ascending: false })
          .order('supplier_code', { ascending: true }),
        supabase
          .from('supplier_access_grants')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
        isVaultOwner
          ? supabase.from('supplier_contacts_vault').select('*')
          : Promise.resolve({ data: [], error: null }),
        isVaultOwner
          ? supabase
              .from('supplier_reveal_logs')
              .select('*')
              .order('created_at', { ascending: false })
              .limit(50)
          : Promise.resolve({ data: [], error: null }),
        isVaultOwner
          ? supabase.from('staff').select('*').order('full_name', { ascending: true })
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (supErr) throw new Error(supErr.message);
      if (grantErr) throw new Error(grantErr.message);
      if (vaultResult.error) throw new Error(vaultResult.error.message);
      if (logsResult.error) throw new Error(logsResult.error.message);
      if (staffResult.error) throw new Error(staffResult.error.message);

      return {
        suppliers: (supplierRows as SupplierRow[]) ?? [],
        grants: (grantRows as SupplierAccessGrantRow[]) ?? [],
        vaultRows: (vaultResult.data as SupplierContactVaultRow[]) ?? [],
        revealLogs: (logsResult.data as SupplierRevealLogRow[]) ?? [],
        staffMembers: (staffResult.data as StaffRow[]) ?? [],
      };
    },
  });

  const suppliers = directoryQuery.data?.suppliers ?? [];
  const grants = directoryQuery.data?.grants ?? [];
  const vaultRows = directoryQuery.data?.vaultRows ?? [];
  const revealLogs = directoryQuery.data?.revealLogs ?? [];
  const staffMembers = directoryQuery.data?.staffMembers ?? [];

  const supplierById = useMemo(() => {
    const map = new Map<string, SupplierRow>();
    for (const s of suppliers) map.set(s.id, s);
    return map;
  }, [suppliers]);

  const vaultBySupplierId = useMemo(() => {
    const map = new Map<string, SupplierContactVaultRow>();
    for (const v of vaultRows) map.set(v.supplier_id, v);
    return map;
  }, [vaultRows]);

  const staffByUserId = useMemo(() => {
    const map = new Map<string, StaffRow>();
    for (const st of staffMembers) map.set(st.user_id, st);
    return map;
  }, [staffMembers]);

  const eligibleGrantees = useMemo(
    () => staffMembers.filter((st) => st.is_active && st.role !== 'owner'),
    [staffMembers]
  );

  const activeGrantsBySupplierId = useMemo(() => {
    const map = new Map<string, SupplierAccessGrantRow[]>();
    const nowMs = Date.now();
    for (const g of grants) {
      if (!isGrantActive(g, nowMs)) continue;
      const list = map.get(g.supplier_id) ?? [];
      list.push(g);
      map.set(g.supplier_id, list);
    }
    return map;
  }, [grants]);

  const resetForm = () => {
    setEditingId(null);
    setAliasName('');
    setCountry(SOURCING_COUNTRIES[0]);
    setCategories([]);
    setOperationalNotes('');
    setIsActive(true);
    setRealLegalName('');
    setContactName('');
    setContactEmail('');
    setContactPhone('');
    setFactoryAddress('');
    setPrivateNotes('');
    setFormError(null);
  };

  const openNewForm = () => {
    resetForm();
    setActionSuccess(null);
    setActionError(null);
    setFormOpen(true);
  };

  const openEditForm = (sup: SupplierRow) => {
    const vault = vaultBySupplierId.get(sup.id);
    setEditingId(sup.id);
    setAliasName(sup.name);
    setCountry(sup.country || SOURCING_COUNTRIES[0]);
    setCategories(sup.categories ?? []);
    setOperationalNotes(sup.internal_notes ?? '');
    setIsActive(sup.is_active);

    setRealLegalName(vault?.real_legal_name ?? sup.name);
    setContactName(vault?.contact_name ?? '');
    setContactEmail(vault?.contact_email ?? '');
    setContactPhone(vault?.contact_phone ?? '');
    setFactoryAddress(vault?.factory_address ?? '');
    setPrivateNotes(vault?.private_notes ?? '');

    setFormError(null);
    setActionSuccess(null);
    setActionError(null);
    setFormOpen(true);
  };

  const toggleCategory = (cat: string) => {
    setCategories((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat]
    );
  };

  const handleSaveVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setActionSuccess(null);

    const parsed = supplierVaultFormSchema.safeParse({
      aliasName,
      country,
      categories,
      operationalNotes,
      isActive,
      realLegalName,
      contactName,
      contactEmail,
      contactPhone,
      factoryAddress,
      privateNotes,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please check the supplier vault details.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setFormError('Supabase connection is not configured.');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.rpc('upsert_supplier_vault', {
        p_supplier_id: editingId,
        p_alias_name: parsed.data.aliasName,
        p_country: parsed.data.country,
        p_categories: parsed.data.categories,
        p_operational_notes: parsed.data.operationalNotes,
        p_is_active: parsed.data.isActive,
        p_real_legal_name: parsed.data.realLegalName,
        p_contact_name: parsed.data.contactName || null,
        p_contact_email: parsed.data.contactEmail || null,
        p_contact_phone: parsed.data.contactPhone || null,
        p_factory_address: parsed.data.factoryAddress || null,
        p_private_notes: parsed.data.privateNotes,
      });

      if (error) {
        setFormError(error.message);
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-suppliers-vault'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);

      setActionSuccess(
        editingId
          ? 'Supplier profile and locked Owner Contact Vault updated.'
          : 'New supplier added. Staff see only the code and operational alias; contact details are locked in your Owner Vault.'
      );
      setFormOpen(false);
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save supplier vault record.');
    } finally {
      setSaving(false);
    }
  };

  const openGrantDrawer = (supplierId: string) => {
    setActionError(null);
    setActionSuccess(null);
    if (grantDrawerSupplierId === supplierId) {
      setGrantDrawerSupplierId(null);
      return;
    }
    setGrantDrawerSupplierId(supplierId);
    setGrantStaffUserId(eligibleGrantees[0]?.user_id ?? '');
    setGrantHours(24);
    setGrantMaxReveals(3);
    setGrantPurpose('');
  };

  const handleGrantAccess = async (e: React.FormEvent, supplierId: string) => {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const parsed = grantSupplierAccessSchema.safeParse({
      granteeUserId: grantStaffUserId,
      hours: grantHours,
      maxReveals: grantMaxReveals,
      purposeReason: grantPurpose,
    });

    if (!parsed.success) {
      setActionError(parsed.error.issues[0]?.message ?? 'Please review the temporary access details.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setGrantBusy(true);
    try {
      const { error } = await supabase.rpc('grant_supplier_access', {
        p_supplier_id: supplierId,
        p_grantee_user_id: parsed.data.granteeUserId,
        p_hours: parsed.data.hours,
        p_purpose_reason: parsed.data.purposeReason,
        p_max_reveals: parsed.data.maxReveals,
      });

      if (error) {
        setActionError(error.message);
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-suppliers-vault'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);

      const targetStaff = staffByUserId.get(parsed.data.granteeUserId);
      const sup = supplierById.get(supplierId);
      setActionSuccess(
        `Temporary access granted to ${targetStaff?.full_name || targetStaff?.email || 'staff member'} for ${sup?.supplier_code || 'supplier'} (${parsed.data.hours}h, max ${parsed.data.maxReveals} reveals).`
      );
      setGrantPurpose('');
    } finally {
      setGrantBusy(false);
    }
  };

  const handleRevokeGrant = async (grantId: string) => {
    setActionError(null);
    setActionSuccess(null);
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setRevokingGrantId(grantId);
    try {
      const { error } = await supabase.rpc('revoke_supplier_access', {
        p_grant_id: grantId,
      });
      if (error) {
        setActionError(error.message);
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-suppliers-vault'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      setActionSuccess('Temporary supplier access revoked immediately.');
    } finally {
      setRevokingGrantId(null);
    }
  };

  const handleAuditedReveal = async (e: React.FormEvent, supplierId: string) => {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const parsed = revealSupplierContactSchema.safeParse({ reason: revealReason });
    if (!parsed.success) {
      setActionError(parsed.error.issues[0]?.message ?? 'Enter a valid business reason.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setRevealBusyId(supplierId);
    try {
      const { data, error } = await supabase.rpc('reveal_supplier_contact', {
        p_supplier_id: supplierId,
        p_reason: parsed.data.reason,
      });

      if (error) {
        setActionError(error.message);
        return;
      }

      const row = (Array.isArray(data) ? data[0] : data) as RevealedSupplierContact | undefined;
      if (!row) {
        setActionError('No vault contact data was returned for this supplier.');
        return;
      }

      setRevealedBySupplierId((prev) => ({ ...prev, [supplierId]: row }));
      setRevealPromptSupplierId(null);
      setRevealReason('');
      await queryClient.invalidateQueries({ queryKey: ['admin-suppliers-vault'] });
    } finally {
      setRevealBusyId(null);
    }
  };

  const hideRevealedContact = (supplierId: string) => {
    setRevealedBySupplierId((prev) => {
      const next = { ...prev };
      delete next[supplierId];
      return next;
    });
  };

  const q = searchTerm.trim().toLowerCase();
  const filtered = suppliers.filter((sup) => {
    const vault = isVaultOwner ? vaultBySupplierId.get(sup.id) : undefined;
    const matchesQ =
      !q ||
      (sup.supplier_code ?? '').toLowerCase().includes(q) ||
      sup.name.toLowerCase().includes(q) ||
      sup.country.toLowerCase().includes(q) ||
      (sup.categories ?? []).some((c) => c.toLowerCase().includes(q)) ||
      (vault?.real_legal_name ?? '').toLowerCase().includes(q) ||
      (vault?.contact_name ?? '').toLowerCase().includes(q);
    const matchesCountry =
      countryFilter === 'all' || sup.country.toLowerCase() === countryFilter.toLowerCase();
    return matchesQ && matchesCountry;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
              Supplier Directory & Contact Vault
            </h1>
            <StatusBadge
              tone={isVaultOwner ? 'success' : 'info'}
              label={isVaultOwner ? 'Owner Vault Unlocked' : 'Anonymized Staff View'}
            />
          </div>
          <p className="text-sm text-ink-muted mt-1">
            {isVaultOwner
              ? 'Manage international partners by code (BS-SUP-...) while real factory names, emails, WhatsApp/WeChat numbers, and addresses stay isolated in the Owner-only Vault.'
              : 'Work with anonymized supplier codes (BS-SUP-...) and operational notes across China, India, Vietnam, Indonesia, Turkey, and Bangladesh. Real contacts stay locked in the Owner Vault.'}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button variant="secondary" onClick={() => void directoryQuery.refetch()}>
            <RefreshCw className="w-4 h-4" />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          {isVaultOwner && (
            <Button variant="primary" onClick={openNewForm}>
              <Plus className="w-4 h-4" />
              <span>Add supplier to vault</span>
            </Button>
          )}
        </div>
      </div>

      {/* Directory vs Bid Comparison Matrix Switcher */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-2">
        <button
          type="button"
          onClick={() => setActiveSupplierTab('directory')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeSupplierTab === 'directory'
              ? 'bg-brand text-brand-ink'
              : 'bg-surface text-ink-muted border border-line hover:text-ink'
          }`}
        >
          Supplier Directory & Owner Vault ({suppliers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSupplierTab('bids')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeSupplierTab === 'bids'
              ? 'bg-brand text-brand-ink'
              : 'bg-surface text-ink-muted border border-line hover:text-ink'
          }`}
        >
          Supplier Bid Comparison Matrix
        </button>
      </div>

      {activeSupplierTab === 'bids' ? (
        <AdminSupplierBidsPanel suppliers={suppliers} />
      ) : (
      <>
      {/* Security Architecture Callout */}
      <div className="bg-surface rounded-xl border border-line p-4 flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-surface-soft border border-line flex items-center justify-center flex-shrink-0">
          {isVaultOwner ? (
            <ShieldCheck className="w-4 h-4 text-accent" />
          ) : (
            <Lock className="w-4 h-4 text-accent" />
          )}
        </div>
        <div className="text-xs sm:text-sm text-ink-muted space-y-1">
          {isVaultOwner ? (
            <>
              <div className="font-bold text-ink">
                Anti-Disintermediation Protection Active (Owner-Only Vault)
              </div>
              <p>
                Non-owner roles (Operations Admin, Sourcing Agent, Finance) can never query{' '}
                <code className="font-mono text-xs text-ink">supplier_contacts_vault</code> or export
                the directory. When you grant temporary access to a staff member, every contact view
                requires a business reason, is capped at 5 total reveals per 24 hours, writes to the
                immutable reveal log below, and sends you an instant security alert.
              </p>
            </>
          ) : (
            <>
              <div className="font-bold text-ink">Protected Supplier Directory (Staff Mode)</div>
              <p>
                Supplier contact details are protected in the Owner Vault. Reference partners by their
                code (e.g. <span className="font-mono text-ink">BS-SUP-1001</span>) inside Quote
                Builder. If you need direct contact for an active order, ask the Owner to grant
                temporary audited access.
              </p>
            </>
          )}
        </div>
      </div>

      {actionSuccess && (
        <div role="status" className="status-success rounded-xl border px-4 py-3 text-xs sm:text-sm">
          {actionSuccess}
        </div>
      )}

      {actionError && (
        <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
          {actionError}
        </div>
      )}

      {/* Owner-Only Add / Edit Vault Form */}
      {isVaultOwner && formOpen && (
        <form
          onSubmit={handleSaveVault}
          className="bg-surface rounded-xl border border-line-strong p-5 sm:p-6 space-y-5"
          noValidate
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
            <div>
              <h2 className="text-base font-bold text-ink">
                {editingId ? 'Edit supplier profile & locked vault' : 'Add supplier to Owner Vault'}
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Keep real factory names, emails, and phone numbers strictly in Section 2 so sourcing staff only see the alias and code.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              className="text-xs font-semibold text-ink-muted hover:text-ink"
            >
              Cancel
            </button>
          </div>

          {/* Section 1: Anonymized Operational Profile */}
          <div className="space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-accent">
              1. Operational profile (visible to staff by code & alias)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-1">
                <label htmlFor="sup-alias" className="text-xs font-semibold text-ink block mb-1">
                  Operational alias name
                </label>
                <input
                  id="sup-alias"
                  required
                  type="text"
                  value={aliasName}
                  onChange={(e) => setAliasName(e.target.value)}
                  placeholder="e.g. China Packaging Partner A"
                  disabled={saving}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>

              <div>
                <label htmlFor="sup-country" className="text-xs font-semibold text-ink block mb-1">
                  Sourcing country
                </label>
                <select
                  id="sup-country"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  disabled={saving}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                >
                  {SOURCING_COUNTRIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    disabled={saving}
                    className="w-4 h-4 rounded accent-[#2A238C]"
                  />
                  <span>Active in directory</span>
                </label>
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-ink">Categories supplied</legend>
              <div className="flex flex-wrap gap-2">
                {SOURCING_CATEGORIES.map((cat) => {
                  const selected = categories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      aria-pressed={selected}
                      disabled={saving}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                        selected
                          ? 'bg-brand text-brand-ink border-brand'
                          : 'bg-surface-soft text-ink border-line hover:bg-surface-subtle'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <label htmlFor="sup-op-notes" className="text-xs font-semibold text-ink block mb-1">
                Operational notes (visible to staff; do not include phone, email, or real factory name)
              </label>
              <textarea
                id="sup-op-notes"
                rows={2}
                value={operationalNotes}
                onChange={(e) => setOperationalNotes(e.target.value)}
                disabled={saving}
                placeholder="MOQ, lead time, quality tier, packaging options..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>
          </div>

          {/* Section 2: Locked Owner Contact Vault */}
          <div className="p-4 sm:p-5 rounded-xl bg-surface-soft border border-line-strong space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink">
              <Lock className="w-3.5 h-3.5 text-accent" />
              <span>2. Locked Contact Vault (Owner-only under Postgres RLS)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="vault-real-name" className="text-xs font-semibold text-ink block mb-1">
                  Real legal or factory name
                </label>
                <input
                  id="vault-real-name"
                  required
                  type="text"
                  value={realLegalName}
                  onChange={(e) => setRealLegalName(e.target.value)}
                  placeholder="Official factory or export company name"
                  disabled={saving}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>

              <div>
                <label htmlFor="vault-contact" className="text-xs font-semibold text-ink block mb-1">
                  Primary contact person (optional)
                </label>
                <input
                  id="vault-contact"
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Factory manager or export rep"
                  disabled={saving}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>

              <div>
                <label htmlFor="vault-email" className="text-xs font-semibold text-ink block mb-1">
                  Contact email (optional)
                </label>
                <input
                  id="vault-email"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="export@factory.example"
                  disabled={saving}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>

              <div>
                <label htmlFor="vault-phone" className="text-xs font-semibold text-ink block mb-1">
                  Phone / WhatsApp / WeChat ID (optional)
                </label>
                <input
                  id="vault-phone"
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+86 ... or WeChat handle"
                  disabled={saving}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="vault-address" className="text-xs font-semibold text-ink block mb-1">
                  Factory or warehouse address (optional)
                </label>
                <input
                  id="vault-address"
                  type="text"
                  value={factoryAddress}
                  onChange={(e) => setFactoryAddress(e.target.value)}
                  placeholder="Full industrial park address, city, postal code"
                  disabled={saving}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="vault-private-notes" className="text-xs font-semibold text-ink block mb-1">
                  Private Owner notes (bank wire instructions, rebate terms, direct owner line)
                </label>
                <textarea
                  id="vault-private-notes"
                  rows={2}
                  value={privateNotes}
                  onChange={(e) => setPrivateNotes(e.target.value)}
                  disabled={saving}
                  placeholder="Strictly confidential commercial details..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>
            </div>
          </div>

          {formError && (
            <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving to vault...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingId ? 'Save vault changes' : 'Create protected supplier'}</span>
                </>
              )}
            </Button>
          </div>
        </form>
      )}

      {/* Search & Country Filter (No bulk export button by design) */}
      <div className="bg-surface rounded-xl border border-line p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              isVaultOwner
                ? 'Search BS-SUP code, alias, real factory name, or category...'
                : 'Search BS-SUP code, operational alias, or category...'
            }
            className="w-full min-h-[40px] pl-9 pr-3.5 py-2 text-sm bg-bg border border-line-strong rounded-xl text-ink placeholder:text-ink-muted/70"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setCountryFilter('all')}
            aria-pressed={countryFilter === 'all'}
            className={`px-3 py-1.5 min-h-[34px] rounded-xl font-semibold border transition-colors ${
              countryFilter === 'all'
                ? 'bg-brand text-brand-ink border-brand'
                : 'bg-surface-soft text-ink border-line hover:bg-surface-subtle'
            }`}
          >
            All ({suppliers.length})
          </button>
          {SOURCING_COUNTRIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCountryFilter(c)}
              aria-pressed={countryFilter === c}
              className={`px-3 py-1.5 min-h-[34px] rounded-xl font-semibold border transition-colors ${
                countryFilter === c
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-surface-soft text-ink border-line hover:bg-surface-subtle'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Suppliers Grid */}
      {directoryQuery.isLoading ? (
        <LoadingState label="Loading protected supplier directory..." />
      ) : directoryQuery.isError ? (
        <ErrorState
          title="Unable to load suppliers"
          description={
            directoryQuery.error instanceof Error
              ? directoryQuery.error.message
              : 'Please try again.'
          }
          onRetry={() => void directoryQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={suppliers.length === 0 ? 'No suppliers saved yet' : 'No suppliers match your search'}
          description={
            suppliers.length === 0
              ? isVaultOwner
                ? 'Add verified international suppliers into the Owner Vault so staff can link anonymized supplier codes inside Quote Builder.'
                : 'No active suppliers are available in the directory yet. Ask the Owner to add verified partners.'
              : 'Clear your search term or select All countries.'
          }
          actionLabel={suppliers.length === 0 && isVaultOwner ? 'Add first supplier' : undefined}
          onAction={suppliers.length === 0 && isVaultOwner ? openNewForm : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((sup) => {
            const vault = isVaultOwner ? vaultBySupplierId.get(sup.id) : undefined;
            const ownerVaultShown = Boolean(ownerVisibleVaultIds[sup.id]);
            const activeGrants = activeGrantsBySupplierId.get(sup.id) ?? [];
            const myActiveGrant = !isVaultOwner
              ? activeGrants.find((g) => g.grantee_user_id === user?.id) ?? null
              : null;
            const revealed = revealedBySupplierId[sup.id];

            return (
              <div
                key={sup.id}
                className="bg-surface rounded-xl border border-line p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {sup.supplier_code && (
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-surface-soft border border-line text-accent">
                            {sup.supplier_code}
                          </span>
                        )}
                        <Building2 className="w-4 h-4 text-accent flex-shrink-0" />
                        <h2 className="text-base font-bold text-ink truncate">{sup.name}</h2>
                      </div>
                      <div className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                        <Globe className="w-3.5 h-3.5" />
                        <span>{sup.country}</span>
                      </div>
                    </div>
                    <StatusBadge
                      tone={sup.is_active ? 'success' : 'neutral'}
                      label={sup.is_active ? 'Active' : 'Inactive'}
                    />
                  </div>

                  {sup.categories.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {sup.categories.map((cat) => (
                        <span
                          key={cat}
                          className="px-2.5 py-1 rounded-lg bg-surface-soft border border-line text-[11px] font-semibold text-ink-muted"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>
                  )}

                  {sup.internal_notes && (
                    <p className="text-xs text-ink-muted bg-surface-soft rounded-xl border border-line p-3 whitespace-pre-wrap">
                      {sup.internal_notes}
                    </p>
                  )}

                  {/* OWNER VAULT PANEL (Masked by default for shoulder-surf protection) */}
                  {isVaultOwner && (
                    <div className="rounded-xl border border-line-strong bg-surface-soft p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                          <Lock className="w-3.5 h-3.5 text-accent" />
                          <span>Owner Contact Vault</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setOwnerVisibleVaultIds((prev) => ({
                              ...prev,
                              [sup.id]: !prev[sup.id],
                            }))
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                        >
                          {ownerVaultShown ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>Mask details</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>View vault details</span>
                            </>
                          )}
                        </button>
                      </div>

                      {!vault ? (
                        <p className="text-xs text-ink-muted">
                          No vault record stored yet. Click Edit vault to save private contacts.
                        </p>
                      ) : !ownerVaultShown ? (
                        <div className="text-xs text-ink-muted space-y-1">
                          <div>
                            Real name:{' '}
                            <span className="font-mono text-ink">
                              {maskContactPreview(vault.real_legal_name)}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            <span>Email: {maskContactPreview(vault.contact_email)}</span>
                            <span>Phone: {maskContactPreview(vault.contact_phone)}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1.5 text-xs text-ink">
                          <div className="font-bold text-sm">{vault.real_legal_name}</div>
                          {vault.contact_name && (
                            <div className="text-ink-muted">
                              Contact person: <span className="text-ink">{vault.contact_name}</span>
                            </div>
                          )}
                          {vault.contact_email && (
                            <div className="flex items-center gap-1.5">
                              <Mail className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                              <span className="font-mono break-all">{vault.contact_email}</span>
                            </div>
                          )}
                          {vault.contact_phone && (
                            <div className="flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                              <span className="font-mono">{vault.contact_phone}</span>
                            </div>
                          )}
                          {vault.factory_address && (
                            <div className="flex items-start gap-1.5 text-ink-muted">
                              <MapPin className="w-3.5 h-3.5 text-accent flex-shrink-0 mt-0.5" />
                              <span>{vault.factory_address}</span>
                            </div>
                          )}
                          {vault.private_notes && (
                            <div className="pt-1.5 border-t border-line text-ink-muted whitespace-pre-wrap">
                              <strong className="text-ink">Private Owner notes:</strong>{' '}
                              {vault.private_notes}
                            </div>
                          )}
                        </div>
                      )}

                      {activeGrants.length > 0 && (
                        <div className="pt-2 border-t border-line space-y-1.5">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-accent">
                            Active temporary staff grants ({activeGrants.length})
                          </div>
                          {activeGrants.map((g) => {
                            const staffInfo = staffByUserId.get(g.grantee_user_id);
                            return (
                              <div
                                key={g.id}
                                className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-surface rounded-lg border border-line px-2.5 py-2"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-ink">
                                    {staffInfo?.full_name || staffInfo?.email || g.grantee_user_id}
                                  </div>
                                  <div className="text-ink-muted">
                                    Expires {formatDateTime(g.expires_at)} | Used {g.reveal_count}/
                                    {g.max_reveals} | {g.purpose_reason}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={revokingGrantId === g.id}
                                  onClick={() => void handleRevokeGrant(g.id)}
                                  className="inline-flex items-center gap-1 text-red-600 font-semibold hover:underline disabled:opacity-50"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>{revokingGrantId === g.id ? 'Revoking...' : 'Revoke'}</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* OWNER GRANT ACCESS DRAWER */}
                  {isVaultOwner && grantDrawerSupplierId === sup.id && (
                    <form
                      onSubmit={(e) => void handleGrantAccess(e, sup.id)}
                      className="rounded-xl border border-brand bg-bg p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                          <KeyRound className="w-3.5 h-3.5 text-accent" />
                          <span>Grant temporary audited contact access</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setGrantDrawerSupplierId(null)}
                          className="text-xs font-semibold text-ink-muted hover:text-ink"
                        >
                          Close
                        </button>
                      </div>

                      {eligibleGrantees.length === 0 ? (
                        <p className="text-xs text-ink-muted">
                          No active non-owner staff accounts found. Add team members under Staff first.
                        </p>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="sm:col-span-2">
                              <label className="text-[11px] font-semibold text-ink block mb-1">
                                Staff member
                              </label>
                              <select
                                value={grantStaffUserId}
                                onChange={(e) => setGrantStaffUserId(e.target.value)}
                                disabled={grantBusy}
                                className="w-full min-h-[38px] px-3 py-1.5 text-xs rounded-lg border border-line-strong bg-surface text-ink"
                              >
                                {eligibleGrantees.map((st) => (
                                  <option key={st.user_id} value={st.user_id}>
                                    {st.full_name || st.email} ({st.role})
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="text-[11px] font-semibold text-ink block mb-1">
                                Access window
                              </label>
                              <select
                                value={grantHours}
                                onChange={(e) => setGrantHours(Number(e.target.value))}
                                disabled={grantBusy}
                                className="w-full min-h-[38px] px-3 py-1.5 text-xs rounded-lg border border-line-strong bg-surface text-ink"
                              >
                                {GRANT_DURATION_OPTIONS.map((opt) => (
                                  <option key={opt.hours} value={opt.hours}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="text-[11px] font-semibold text-ink block mb-1">
                                Max contact reveals
                              </label>
                              <select
                                value={grantMaxReveals}
                                onChange={(e) => setGrantMaxReveals(Number(e.target.value))}
                                disabled={grantBusy}
                                className="w-full min-h-[38px] px-3 py-1.5 text-xs rounded-lg border border-line-strong bg-surface text-ink"
                              >
                                {[1, 2, 3, 5].map((n) => (
                                  <option key={n} value={n}>
                                    {n} reveal{n === 1 ? '' : 's'}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-2">
                              <label className="text-[11px] font-semibold text-ink block mb-1">
                                Purpose / order reference
                              </label>
                              <input
                                type="text"
                                value={grantPurpose}
                                onChange={(e) => setGrantPurpose(e.target.value)}
                                placeholder="e.g. Confirm production swatch for BS-ORD-100014"
                                disabled={grantBusy}
                                className="w-full min-h-[38px] px-3 py-1.5 text-xs rounded-lg border border-line-strong bg-surface text-ink"
                              />
                            </div>
                          </div>

                          <div className="flex justify-end">
                            <Button
                              type="submit"
                              variant="primary"
                              disabled={grantBusy}
                              className="min-h-[36px] text-xs px-3 py-1.5"
                            >
                              {grantBusy ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Granting...</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  <span>Approve temporary access</span>
                                </>
                              )}
                            </Button>
                          </div>
                        </>
                      )}
                    </form>
                  )}

                  {/* NON-OWNER STAFF CONTACT STATUS / AUDITED REVEAL PANEL */}
                  {!isVaultOwner && (
                    <div className="rounded-xl border border-line bg-surface-soft p-3.5 space-y-2.5">
                      {revealed ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line">
                            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>
                                Confidential | Logged to Owner ({user?.email}) |{' '}
                                {revealed.reveals_remaining} reveal
                                {revealed.reveals_remaining === 1 ? '' : 's'} left
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => hideRevealedContact(sup.id)}
                              className="text-xs font-semibold text-accent hover:underline"
                            >
                              Hide contact
                            </button>
                          </div>
                          <div className="space-y-1 text-xs text-ink">
                            <div className="font-bold text-sm">{revealed.real_legal_name}</div>
                            {revealed.contact_name && (
                              <div className="text-ink-muted">
                                Contact: <span className="text-ink">{revealed.contact_name}</span>
                              </div>
                            )}
                            {revealed.contact_email && (
                              <div className="flex items-center gap-1.5">
                                <Mail className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                                <span className="font-mono break-all">{revealed.contact_email}</span>
                              </div>
                            )}
                            {revealed.contact_phone && (
                              <div className="flex items-center gap-1.5">
                                <Phone className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                                <span className="font-mono">{revealed.contact_phone}</span>
                              </div>
                            )}
                            {revealed.factory_address && (
                              <div className="flex items-start gap-1.5 text-ink-muted">
                                <MapPin className="w-3.5 h-3.5 text-accent flex-shrink-0 mt-0.5" />
                                <span>{revealed.factory_address}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : myActiveGrant ? (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                              <Clock className="w-3.5 h-3.5 text-accent" />
                              <span>Temporary Owner access active</span>
                            </div>
                            <span className="text-[11px] font-semibold text-ink-muted">
                              {myActiveGrant.max_reveals - myActiveGrant.reveal_count} reveal
                              {myActiveGrant.max_reveals - myActiveGrant.reveal_count === 1
                                ? ''
                                : 's'}{' '}
                              left | Expires {formatDateTime(myActiveGrant.expires_at)}
                            </span>
                          </div>
                          <p className="text-[11px] text-ink-muted">
                            Approved purpose: {myActiveGrant.purpose_reason}
                          </p>

                          {revealPromptSupplierId === sup.id ? (
                            <form
                              onSubmit={(e) => void handleAuditedReveal(e, sup.id)}
                              className="space-y-2 pt-1"
                            >
                              <input
                                type="text"
                                required
                                value={revealReason}
                                onChange={(e) => setRevealReason(e.target.value)}
                                placeholder="Enter business reason (e.g. Order BS-ORD-100014 packing check)"
                                disabled={revealBusyId === sup.id}
                                className="w-full min-h-[38px] px-3 py-1.5 text-xs rounded-lg border border-line-strong bg-bg text-ink"
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRevealPromptSupplierId(null);
                                    setRevealReason('');
                                  }}
                                  className="text-xs font-semibold text-ink-muted hover:text-ink"
                                >
                                  Cancel
                                </button>
                                <Button
                                  type="submit"
                                  variant="primary"
                                  disabled={revealBusyId === sup.id}
                                  className="min-h-[34px] text-xs px-3 py-1.5"
                                >
                                  {revealBusyId === sup.id ? (
                                    <>
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      <span>Unlocking...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>Confirm audited reveal</span>
                                    </>
                                  )}
                                </Button>
                              </div>
                            </form>
                          ) : (
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => {
                                setActionError(null);
                                setRevealPromptSupplierId(sup.id);
                                setRevealReason('');
                              }}
                              className="min-h-[34px] text-xs px-3 py-1.5"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Reveal contact (Audited & logged to Owner)</span>
                            </Button>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-xs text-ink-muted">
                          <Lock className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                          <span>
                            Contact locked in Owner Vault. Reference{' '}
                            <strong className="font-mono text-ink">
                              {sup.supplier_code || sup.name}
                            </strong>{' '}
                            in Quote Builder.
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {isVaultOwner && (
                  <div className="pt-3 border-t border-line flex flex-wrap items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => openGrantDrawer(sup.id)}
                      className="min-h-[36px] text-xs px-3 py-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Temporary access</span>
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => openEditForm(sup)}
                      className="min-h-[36px] text-xs px-3 py-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit vault</span>
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Owner-Only Supplier Vault Reveal Audit Ledger */}
      {isVaultOwner && (
        <div className="bg-surface rounded-xl border border-line overflow-hidden">
          <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold text-ink">
                Supplier Vault Reveal Log ({revealLogs.length})
              </h2>
            </div>
            <span className="text-xs text-ink-muted">
              Immutable ledger of every contact reveal (Owner-only visibility)
            </span>
          </div>

          {revealLogs.length === 0 ? (
            <div className="p-5 text-xs sm:text-sm text-ink-muted">
              No supplier contact reveals have been recorded yet. Every temporary staff reveal triggers
              a log entry here and an instant notification in your bell inbox.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-surface-soft border-b border-line text-xs text-ink-muted">
                    <th className="py-3 px-4 font-semibold">Timestamp</th>
                    <th className="py-3 px-4 font-semibold">Staff member</th>
                    <th className="py-3 px-4 font-semibold">Role</th>
                    <th className="py-3 px-4 font-semibold">Supplier</th>
                    <th className="py-3 px-4 font-semibold">Stated business reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {revealLogs.map((log) => {
                    const actor = staffByUserId.get(log.actor_user_id);
                    const sup = supplierById.get(log.supplier_id);
                    return (
                      <tr key={log.id} className="hover:bg-surface-soft">
                        <td className="py-3 px-4 text-xs text-ink-muted whitespace-nowrap">
                          {formatDateTime(log.created_at)}
                        </td>
                        <td className="py-3 px-4 font-semibold text-ink">
                          {actor?.full_name || actor?.email || log.actor_user_id}
                        </td>
                        <td className="py-3 px-4 text-xs text-ink-muted">{log.actor_role}</td>
                        <td className="py-3 px-4 font-mono text-xs font-bold text-accent">
                          {sup?.supplier_code || sup?.name || log.supplier_id}
                        </td>
                        <td className="py-3 px-4 text-xs text-ink-muted">{log.reason}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      </>
      )}
    </div>
  );
};
