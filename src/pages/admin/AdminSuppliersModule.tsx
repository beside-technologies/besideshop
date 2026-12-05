import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  Edit3,
  Globe,
  Loader2,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { SOURCING_CATEGORIES, SOURCING_COUNTRIES } from '../../lib/sourcing.ts';
import { supplierFormSchema } from '../../lib/requestValidation.ts';
import type { SupplierRow } from '../../lib/database.types.ts';

export const AdminSuppliersPage: React.FC = () => {
  const { staffRole } = useAuth();
  const queryClient = useQueryClient();
  const canManage = hasAdminPermission(staffRole, 'suppliers:manage');

  const [searchTerm, setSearchTerm] = useState('');
  const [countryFilter, setCountryFilter] = useState<string>('all');

  // Form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [country, setCountry] = useState<string>(SOURCING_COUNTRIES[0]);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [internalNotes, setInternalNotes] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const suppliersQuery = useQuery<SupplierRow[]>({
    queryKey: ['admin-suppliers'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const { data, error } = await supabase
        .from('suppliers')
        .select('*')
        .order('is_active', { ascending: false })
        .order('name', { ascending: true });

      if (error) throw new Error(error.message);
      return (data as SupplierRow[]) ?? [];
    },
  });

  const suppliers = suppliersQuery.data ?? [];

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCountry(SOURCING_COUNTRIES[0]);
    setContactName('');
    setContactEmail('');
    setContactPhone('');
    setCategories([]);
    setInternalNotes('');
    setIsActive(true);
    setFormError(null);
  };

  const openNewForm = () => {
    resetForm();
    setFormSuccess(null);
    setFormOpen(true);
  };

  const openEditForm = (sup: SupplierRow) => {
    setEditingId(sup.id);
    setName(sup.name);
    setCountry(sup.country || SOURCING_COUNTRIES[0]);
    setContactName(sup.contact_name ?? '');
    setContactEmail(sup.contact_email ?? '');
    setContactPhone(sup.contact_phone ?? '');
    setCategories(sup.categories ?? []);
    setInternalNotes(sup.internal_notes ?? '');
    setIsActive(sup.is_active);
    setFormError(null);
    setFormSuccess(null);
    setFormOpen(true);
  };

  const toggleCategory = (cat: string) => {
    setCategories((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const parsed = supplierFormSchema.safeParse({
      name,
      country,
      contactName,
      contactEmail,
      contactPhone,
      categories,
      internalNotes,
      isActive,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please check the supplier details.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setFormError('Supabase connection is not configured.');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.rpc('upsert_supplier', {
        p_supplier_id: editingId,
        p_name: parsed.data.name,
        p_country: parsed.data.country,
        p_contact_name: parsed.data.contactName || null,
        p_contact_email: parsed.data.contactEmail || null,
        p_contact_phone: parsed.data.contactPhone || null,
        p_categories: parsed.data.categories,
        p_internal_notes: parsed.data.internalNotes || '',
        p_is_active: parsed.data.isActive,
      });

      if (error) {
        setFormError(error.message);
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-suppliers'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      setFormSuccess(
        editingId
          ? 'Supplier updated and recorded in the audit log.'
          : 'New supplier added to the staff-only directory.'
      );
      setFormOpen(false);
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save supplier.');
    } finally {
      setSaving(false);
    }
  };

  const q = searchTerm.trim().toLowerCase();
  const filtered = suppliers.filter((sup) => {
    const matchesQ =
      !q ||
      sup.name.toLowerCase().includes(q) ||
      sup.country.toLowerCase().includes(q) ||
      (sup.contact_name ?? '').toLowerCase().includes(q) ||
      (sup.contact_email ?? '').toLowerCase().includes(q) ||
      (sup.categories ?? []).some((c) => c.toLowerCase().includes(q));
    const matchesCountry =
      countryFilter === 'all' || sup.country.toLowerCase() === countryFilter.toLowerCase();
    return matchesQ && matchesCountry;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            Suppliers (Staff only)
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Internal partner directory across China, India, Vietnam, Indonesia, Turkey, and Bangladesh. Protected by strict staff-only Postgres RLS.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button variant="secondary" onClick={() => void suppliersQuery.refetch()}>
            <RefreshCw className="w-4 h-4" />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          {canManage && (
            <Button variant="primary" onClick={openNewForm}>
              <Plus className="w-4 h-4" />
              <span>Add supplier</span>
            </Button>
          )}
        </div>
      </div>

      {formSuccess && (
        <div role="status" className="status-success rounded-xl border px-4 py-3 text-xs sm:text-sm">
          {formSuccess}
        </div>
      )}

      {canManage && formOpen && (
        <form
          onSubmit={handleSave}
          className="bg-surface rounded-xl border border-line-strong p-5 sm:p-6 space-y-4"
          noValidate
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">
              {editingId ? 'Edit supplier' : 'Add international supplier'}
            </h2>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sup-name" className="text-xs font-semibold text-ink block mb-1">
                Supplier name
              </label>
              <input
                id="sup-name"
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Official factory or trading partner name"
                disabled={saving}
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>

            <div>
              <label htmlFor="sup-country" className="text-xs font-semibold text-ink block mb-1">
                Country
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

            <div>
              <label htmlFor="sup-contact" className="text-xs font-semibold text-ink block mb-1">
                Contact person (optional)
              </label>
              <input
                id="sup-contact"
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Account manager name"
                disabled={saving}
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>

            <div>
              <label htmlFor="sup-email" className="text-xs font-semibold text-ink block mb-1">
                Contact email (optional)
              </label>
              <input
                id="sup-email"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="sales@supplier.example"
                disabled={saving}
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>

            <div>
              <label htmlFor="sup-phone" className="text-xs font-semibold text-ink block mb-1">
                Phone / WhatsApp / WeChat (optional)
              </label>
              <input
                id="sup-phone"
                type="text"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+86 ... or handle"
                disabled={saving}
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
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
                <span>Active supplier</span>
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
            <label htmlFor="sup-notes" className="text-xs font-semibold text-ink block mb-1">
              Internal sourcing notes (staff only; never exposed to customers)
            </label>
            <textarea
              id="sup-notes"
              rows={3}
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              disabled={saving}
              placeholder="MOQ, lead time, quality inspection history, payment terms..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
            />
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
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingId ? 'Save supplier changes' : 'Create supplier'}</span>
                </>
              )}
            </Button>
          </div>
        </form>
      )}

      {/* Search & Country Filter */}
      <div className="bg-surface rounded-xl border border-line p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search supplier name, contact, or category..."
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

      {suppliersQuery.isLoading ? (
        <LoadingState label="Loading staff supplier directory..." />
      ) : suppliersQuery.isError ? (
        <ErrorState
          title="Unable to load suppliers"
          description={
            suppliersQuery.error instanceof Error
              ? suppliersQuery.error.message
              : 'Please try again.'
          }
          onRetry={() => void suppliersQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={suppliers.length === 0 ? 'No suppliers saved yet' : 'No suppliers match your search'}
          description={
            suppliers.length === 0
              ? 'Add verified international suppliers here so your sourcing team can link supplier costs privately inside the Quote Builder.'
              : 'Clear your search term or select All countries.'
          }
          actionLabel={suppliers.length === 0 && canManage ? 'Add first supplier' : undefined}
          onAction={suppliers.length === 0 && canManage ? openNewForm : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((sup) => (
            <div
              key={sup.id}
              className="bg-surface rounded-xl border border-line p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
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

                {(sup.contact_name || sup.contact_email || sup.contact_phone) && (
                  <div className="space-y-1 text-xs text-ink-muted">
                    {sup.contact_name && <div>Contact: {sup.contact_name}</div>}
                    {sup.contact_email && (
                      <div className="inline-flex items-center gap-1.5 mr-3">
                        <Mail className="w-3.5 h-3.5" />
                        <span className="font-mono">{sup.contact_email}</span>
                      </div>
                    )}
                    {sup.contact_phone && (
                      <div className="inline-flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5" />
                        <span>{sup.contact_phone}</span>
                      </div>
                    )}
                  </div>
                )}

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
              </div>

              {canManage && (
                <div className="pt-3 border-t border-line flex justify-end">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => openEditForm(sup)}
                    className="min-h-[36px] text-xs px-3 py-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit supplier</span>
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
