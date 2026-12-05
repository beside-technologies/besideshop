import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileCheck2, Loader2 } from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { companyTaxProfileSchema } from '../../lib/nrsInvoice.ts';
import type { CompanyTaxProfileRow } from '../../lib/database.types.ts';

export const AdminNrsTaxProfileCard: React.FC = () => {
  const { staffRole } = useAuth();
  const queryClient = useQueryClient();
  const canEdit = staffRole === 'owner' || staffRole === 'admin';

  const [legalName, setLegalName] = useState('BesideShop (BesideBanq Group)');
  const [tradingName, setTradingName] = useState('BesideShop');
  const [nrsTaxId, setNrsTaxId] = useState('');
  const [cacRcNumber, setCacRcNumber] = useState('');
  const [registeredAddress, setRegisteredAddress] = useState('Lagos, Nigeria');
  const [contactEmail, setContactEmail] = useState('sales@besideshop.org');
  const [vatRegistered, setVatRegistered] = useState(false);
  const [vatRateText, setVatRateText] = useState('7.5');
  const [vatCategoryCode, setVatCategoryCode] = useState<'S' | 'Z' | 'E'>('E');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const profileQuery = useQuery<CompanyTaxProfileRow | null>({
    queryKey: ['company-tax-profile'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) return null;
      const { data, error } = await supabase
        .from('company_tax_profiles')
        .select('*')
        .eq('is_active', true)
        .limit(1)
        .maybeSingle();
      if (error) return null;
      return (data as CompanyTaxProfileRow | null) ?? null;
    },
  });

  useEffect(() => {
    const p = profileQuery.data;
    if (!p) return;
    setLegalName(p.legal_name);
    setTradingName(p.trading_name);
    setNrsTaxId(p.nrs_tax_id);
    setCacRcNumber(p.cac_rc_number);
    setRegisteredAddress(p.registered_address);
    setContactEmail(p.contact_email);
    setVatRegistered(p.vat_registered);
    setVatRateText(p.default_vat_rate_bps > 0 ? String(p.default_vat_rate_bps / 100) : '7.5');
    setVatCategoryCode(p.vat_category_code);
  }, [profileQuery.data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsedRate = vatRegistered ? Number(vatRateText) : 0;
    const parsed = companyTaxProfileSchema.safeParse({
      legalName,
      tradingName,
      nrsTaxId,
      cacRcNumber,
      registeredAddress,
      contactEmail,
      vatRegistered,
      defaultVatRatePercent: Number.isFinite(parsedRate) ? parsedRate : 0,
      vatCategoryCode: vatRegistered ? vatCategoryCode : 'E',
    });

    if (!parsed.success) {
      setFeedback({
        type: 'error',
        message: parsed.error.issues[0]?.message ?? 'Please review the NRS tax profile fields.',
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSaving(true);
    try {
      const bps = parsed.data.vatRegistered
        ? Math.round(parsed.data.defaultVatRatePercent * 100)
        : 0;
      const { error } = await supabase.rpc('upsert_company_tax_profile', {
        p_legal_name: parsed.data.legalName,
        p_trading_name: parsed.data.tradingName,
        p_nrs_tax_id: parsed.data.nrsTaxId,
        p_cac_rc_number: parsed.data.cacRcNumber,
        p_registered_address: parsed.data.registeredAddress,
        p_contact_email: parsed.data.contactEmail,
        p_vat_registered: parsed.data.vatRegistered,
        p_default_vat_rate_bps: bps,
        p_vat_category_code: parsed.data.vatRegistered ? parsed.data.vatCategoryCode : 'E',
      });

      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['company-tax-profile'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      setFeedback({
        type: 'success',
        message:
          'NRS Company Tax Profile saved. Newly issued official invoices and NRS JSON exports will automatically snapshot these tax details.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save tax profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">
              Nigeria Revenue Service (NRS) Tax Invoice Profile
            </h2>
          </div>
          <p className="text-xs text-ink-muted max-w-2xl">
            Supplies your registered legal entity name, NRS Tax ID, CAC RC number, office address, and VAT category automatically onto every official Tax Invoice PDF and NRS / UBL 2.1 JSON export.
          </p>
        </div>
        <StatusBadge
          tone={nrsTaxId.trim() ? 'success' : 'warning'}
          label={nrsTaxId.trim() ? 'NRS Tax ID configured' : 'Tax ID not set yet'}
        />
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`${
            feedback.type === 'error' ? 'status-danger' : 'status-success'
          } rounded-xl border px-4 py-3 text-xs sm:text-sm`}
        >
          {feedback.message}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <div className="space-y-1">
            <label htmlFor="nrs-legal" className="text-xs font-semibold text-ink block">
              Registered legal entity name *
            </label>
            <input
              id="nrs-legal"
              type="text"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              disabled={!canEdit || saving}
              className="w-full min-h-[40px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-line-strong bg-bg text-ink"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="nrs-tax-id" className="text-xs font-semibold text-ink block">
              NRS Tax ID (formerly FIRS TIN)
            </label>
            <input
              id="nrs-tax-id"
              type="text"
              value={nrsTaxId}
              onChange={(e) => setNrsTaxId(e.target.value)}
              disabled={!canEdit || saving}
              placeholder="e.g. 23456789-0001"
              className="w-full min-h-[40px] px-3 py-2 text-xs sm:text-sm font-mono rounded-xl border border-line-strong bg-bg text-ink"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="nrs-rc" className="text-xs font-semibold text-ink block">
              CAC RC number
            </label>
            <input
              id="nrs-rc"
              type="text"
              value={cacRcNumber}
              onChange={(e) => setCacRcNumber(e.target.value)}
              disabled={!canEdit || saving}
              placeholder="e.g. RC 1849201"
              className="w-full min-h-[40px] px-3 py-2 text-xs sm:text-sm font-mono rounded-xl border border-line-strong bg-bg text-ink"
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="nrs-addr" className="text-xs font-semibold text-ink block">
              Registered corporate address *
            </label>
            <input
              id="nrs-addr"
              type="text"
              value={registeredAddress}
              onChange={(e) => setRegisteredAddress(e.target.value)}
              disabled={!canEdit || saving}
              className="w-full min-h-[40px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-line-strong bg-bg text-ink"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="nrs-email" className="text-xs font-semibold text-ink block">
              Billing contact email *
            </label>
            <input
              id="nrs-email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              disabled={!canEdit || saving}
              className="w-full min-h-[40px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-line-strong bg-bg text-ink"
            />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-soft border border-line space-y-3">
          <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={vatRegistered}
              onChange={(e) => {
                const checked = e.target.checked;
                setVatRegistered(checked);
                setVatCategoryCode(checked ? 'S' : 'E');
              }}
              disabled={!canEdit || saving}
              className="rounded border-line-strong"
            />
            <span>Apply Nigeria VAT breakdown on official invoices (VAT-inclusive split)</span>
          </label>

          {vatRegistered && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label htmlFor="nrs-vat-rate" className="text-xs font-semibold text-ink block">
                  VAT rate (%)
                </label>
                <input
                  id="nrs-vat-rate"
                  type="number"
                  step="0.1"
                  min={0}
                  max={25}
                  value={vatRateText}
                  onChange={(e) => setVatRateText(e.target.value)}
                  disabled={!canEdit || saving}
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs sm:text-sm font-mono rounded-lg border border-line-strong bg-bg text-ink"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="nrs-vat-cat" className="text-xs font-semibold text-ink block">
                  NRS VAT category code
                </label>
                <select
                  id="nrs-vat-cat"
                  value={vatCategoryCode}
                  onChange={(e) => setVatCategoryCode(e.target.value as 'S' | 'Z' | 'E')}
                  disabled={!canEdit || saving}
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs sm:text-sm rounded-lg border border-line-strong bg-bg text-ink"
                >
                  <option value="S">S - Standard rated (7.5%)</option>
                  <option value="Z">Z - Zero-rated (0%)</option>
                  <option value="E">E - VAT Exempt (0%)</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {canEdit ? (
          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Save NRS tax profile</span>
                </>
              )}
            </Button>
          </div>
        ) : (
          <p className="text-xs text-ink-muted">
            Only Owner or Operations Admin can edit the company tax profile.
          </p>
        )}
      </form>
    </div>
  );
};
