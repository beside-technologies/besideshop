import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Inbox, Loader2, X } from 'lucide-react';
import { Button } from '../ui/Button.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import type { ClaimablePublicInquiryRow } from '../../lib/database.types.ts';

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const ClaimableInquiriesBanner: React.FC = () => {
  const { user, refreshAccountData } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'claim' | 'dismiss' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [importedResult, setImportedResult] = useState<{
    inquiryRef: string;
    requestRef: string;
    productName: string;
  } | null>(null);

  const claimableQuery = useQuery<ClaimablePublicInquiryRow[]>({
    queryKey: ['claimable-public-inquiries', user?.id],
    enabled: Boolean(user?.id),
    staleTime: 60_000,
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) return [];

      const { data, error } = await supabase.rpc('list_claimable_public_inquiries');
      if (error) {
        // Fail gracefully if RPC is not deployed yet so Dashboard/Requests never break
        return [];
      }
      return (data as ClaimablePublicInquiryRow[]) ?? [];
    },
  });

  const claimable = claimableQuery.data ?? [];

  if (!user || (claimable.length === 0 && !importedResult)) {
    return null;
  }

  const handleImport = async (inq: ClaimablePublicInquiryRow) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setErrorMessage(null);
    setBusyId(inq.id);
    setBusyAction('claim');
    try {
      const { data, error } = await supabase.rpc('claim_public_inquiry', {
        p_inquiry_id: inq.id,
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      const row = Array.isArray(data) ? data[0] : data;
      const requestRef = row?.reference as string | undefined;

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['claimable-public-inquiries'] }),
        queryClient.invalidateQueries({ queryKey: ['customer-requests'] }),
        queryClient.invalidateQueries({ queryKey: ['customer-dashboard-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['customer-notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-requests'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-public-inquiries'] }),
        refreshAccountData(),
      ]);

      if (requestRef) {
        setImportedResult({
          inquiryRef: inq.reference,
          requestRef,
          productName: inq.product_name,
        });
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to import this website inquiry right now.'
      );
    } finally {
      setBusyId(null);
      setBusyAction(null);
    }
  };

  const handleDismiss = async (inq: ClaimablePublicInquiryRow) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setErrorMessage(null);
    setBusyId(inq.id);
    setBusyAction('dismiss');
    try {
      const { error } = await supabase.rpc('dismiss_public_inquiry', {
        p_inquiry_id: inq.id,
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['claimable-public-inquiries'] });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to dismiss this prompt right now.'
      );
    } finally {
      setBusyId(null);
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-3" aria-live="polite">
      {importedResult && (
        <div
          role="status"
          className="status-success rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <div className="space-y-0.5 text-xs sm:text-sm">
              <div className="font-bold text-ink">
                Imported {importedResult.inquiryRef} as {importedResult.requestRef}
              </div>
              <p className="text-ink-muted">
                Your earlier brief for <strong className="text-ink">{importedResult.productName}</strong> is now in your Requests list so you can attach files and review written quotes.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <Button
              type="button"
              variant="primary"
              className="min-h-[38px] text-xs px-3.5 py-2"
              onClick={() =>
                navigate(`/app/requests/${encodeURIComponent(importedResult.requestRef)}`)
              }
            >
              <span>Open {importedResult.requestRef}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
            <button
              type="button"
              onClick={() => setImportedResult(null)}
              className="p-2 rounded-lg text-ink-muted hover:text-ink"
              aria-label="Close import confirmation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {claimable.length > 0 && (
        <section
          aria-label="Earlier website inquiries matching your email"
          className="bg-surface rounded-xl border-2 border-brand p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-tint text-accent flex items-center justify-center flex-shrink-0 mt-0.5">
              <Inbox className="w-4 h-4" />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-sm sm:text-base font-bold text-ink">
                {claimable.length === 1
                  ? 'We found an earlier website sourcing inquiry from your email'
                  : `We found ${claimable.length} earlier website sourcing inquiries from your email`}
              </h2>
              <p className="text-xs text-ink-muted leading-relaxed">
                Submitted with <span className="font-mono text-ink">{user.email}</span> before signing in. Import it to attach Excel/CSV files or photos, chat with our sourcing team, and track written quotes.
              </p>
            </div>
          </div>

          {errorMessage && (
            <div role="alert" className="status-danger rounded-xl border px-3.5 py-2.5 text-xs">
              {errorMessage}
            </div>
          )}

          <div className="space-y-2.5">
            {claimable.map((inq) => {
              const isRowBusy = busyId === inq.id;
              return (
                <div
                  key={inq.id}
                  className="p-3.5 rounded-xl bg-surface-soft border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-accent">{inq.reference}</span>
                      <span className="text-ink-muted">| {inq.category}</span>
                      <span className="text-ink-muted">| {formatShortDate(inq.created_at)}</span>
                    </div>
                    <div className="text-sm font-bold text-ink truncate">{inq.product_name}</div>
                    {(inq.quantity_text || inq.delivery_city) && (
                      <div className="text-xs text-ink-muted">
                        {inq.quantity_text && <span>Qty: {inq.quantity_text}</span>}
                        {inq.quantity_text && inq.delivery_city && <span> | </span>}
                        {inq.delivery_city && <span>Delivery: {inq.delivery_city}</span>}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busyId !== null}
                      onClick={() => void handleImport(inq)}
                      className="min-h-[38px] text-xs px-3.5 py-2"
                    >
                      {isRowBusy && busyAction === 'claim' ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Importing...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Import to my requests</span>
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={busyId !== null}
                      onClick={() => void handleDismiss(inq)}
                      className="min-h-[38px] text-xs px-3 py-2"
                    >
                      {isRowBusy && busyAction === 'dismiss' ? 'Dismissing...' : 'Dismiss'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
