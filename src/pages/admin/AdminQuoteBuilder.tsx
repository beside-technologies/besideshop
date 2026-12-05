import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  CheckCircle2,
  Copy,
  FileText,
  Loader2,
  Lock,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { mapPricingTierRowsToTiers, SERVICE_FEE_TIERS } from '../../lib/pricing.ts';
import {
  formatMinorMoney,
  parseMajorCurrencyToMinor,
} from '../../lib/requestValidation.ts';
import { formatSupplierDisplayLabel } from '../../lib/supplierVaultValidation.ts';
import {
  defaultValidUntilInputValue,
  formatMinorToEditableMajor,
  FullQuote,
  getEffectiveQuoteStatus,
  isoToDatetimeLocalValue,
  PRICING_KIND_LABELS,
  QUOTE_LINE_TYPE_LABELS,
  QUOTE_STATUS_META,
  quoteDraftPayloadSchema,
  SHIPPING_MODE_LABELS,
  suggestServiceFeeMinor,
} from '../../lib/quoteValidation.ts';
import type {
  MessageRow,
  PricingTierRow,
  QuoteLineRow,
  QuoteLineType,
  QuoteOptionRow,
  QuotePricingKind,
  QuoteRow,
  RequestRow,
  ShippingMode,
  SupplierQuoteCostRow,
  SupplierRow,
} from '../../lib/database.types.ts';

interface DraftLine {
  uid: string;
  label: string;
  lineType: QuoteLineType;
  amountText: string;
  pricingKind: QuotePricingKind;
  notes: string;
}

interface DraftOption {
  uid: string;
  label: string;
  shippingMode: ShippingMode;
  currency: 'NGN' | 'USD';
  deliveryWindowNote: string;
  comparisonRationale: string;
  qualityTier: string;
  warrantyNote: string;
  isRecommended: boolean;
  lines: DraftLine[];
}

interface DraftSupplierCost {
  uid: string;
  supplierId: string;
  amountText: string;
  currency: 'USD' | 'NGN' | 'CNY' | 'EUR';
  internalNotes: string;
}

function makeUid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function createDefaultOptions(defaultCurrency: 'NGN' | 'USD'): DraftOption[] {
  return [
    {
      uid: makeUid(),
      label: 'Supplier Option A - Air Freight',
      shippingMode: 'air',
      currency: defaultCurrency,
      deliveryWindowNote: 'Confirmed with freight partner at booking',
      comparisonRationale: '',
      qualityTier: '',
      warrantyNote: '',
      isRecommended: true,
      lines: [
        {
          uid: makeUid(),
          label: 'Product purchase cost',
          lineType: 'product',
          amountText: '',
          pricingKind: 'fixed',
          notes: '',
        },
        {
          uid: makeUid(),
          label: 'BesideShop sourcing service fee',
          lineType: 'service_fee',
          amountText: '',
          pricingKind: 'fixed',
          notes: 'Matches published service fee schedule',
        },
        {
          uid: makeUid(),
          label: 'International air freight (weight/volume rate)',
          lineType: 'freight',
          amountText: '',
          pricingKind: 'estimate',
          notes: 'Confirmed on packed weight & CBM before dispatch',
        },
        {
          uid: makeUid(),
          label: 'Nigerian customs duty & clearing',
          lineType: 'duty_clearing',
          amountText: '',
          pricingKind: 'estimate',
          notes: 'Based on product tariff code with clearing partner',
        },
        {
          uid: makeUid(),
          label: 'Local Nigeria delivery',
          lineType: 'delivery',
          amountText: '',
          pricingKind: 'fixed',
          notes: '',
        },
      ],
    },
  ];
}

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

interface AdminQuoteBuilderProps {
  request: RequestRow;
  defaultCurrency: 'NGN' | 'USD';
  onQuoteMutated?: () => Promise<void> | void;
}

export const AdminQuoteBuilder: React.FC<AdminQuoteBuilderProps> = ({
  request,
  defaultCurrency,
  onQuoteMutated,
}) => {
  const { staffRole } = useAuth();
  const queryClient = useQueryClient();
  const canManageQuotes = hasAdminPermission(staffRole, 'quotes:manage');
  const canReadSuppliers = hasAdminPermission(staffRole, 'suppliers:read');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [validUntilLocal, setValidUntilLocal] = useState(defaultValidUntilInputValue(5));
  const [customerNotes, setCustomerNotes] = useState('');
  const [draftOptions, setDraftOptions] = useState<DraftOption[]>(() =>
    createDefaultOptions(defaultCurrency)
  );
  const [draftSupplierCosts, setDraftSupplierCosts] = useState<DraftSupplierCost[]>([]);

  const [busyAction, setBusyAction] = useState<'save' | 'send' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const quotesQuery = useQuery({
    queryKey: ['admin-request-quotes', request.id],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const [
        { data: quoteRows, error: qErr },
        { data: tierRows },
        { data: supplierRows },
        { data: supplierCostRows },
        { data: messageRows },
      ] = await Promise.all([
        supabase
          .from('quotes')
          .select('*')
          .eq('request_id', request.id)
          .order('version_number', { ascending: false }),
        supabase.from('pricing_tiers').select('*').eq('is_active', true).order('sort_order'),
        canReadSuppliers
          ? supabase.from('suppliers').select('*').eq('is_active', true).order('name')
          : Promise.resolve({ data: [] }),
        canReadSuppliers
          ? supabase
              .from('supplier_quote_costs')
              .select('*')
              .eq('request_id', request.id)
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [] }),
        supabase
          .from('messages')
          .select('*')
          .eq('request_id', request.id)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);

      if (qErr) throw new Error(qErr.message);

      const quotes = (quoteRows as QuoteRow[]) ?? [];
      const quoteIds = quotes.map((q) => q.id);

      let options: QuoteOptionRow[] = [];
      let lines: QuoteLineRow[] = [];

      if (quoteIds.length > 0) {
        const { data: optRows, error: optErr } = await supabase
          .from('quote_options')
          .select('*')
          .in('quote_id', quoteIds)
          .order('created_at', { ascending: true });
        if (optErr) throw new Error(optErr.message);
        options = (optRows as QuoteOptionRow[]) ?? [];

        const optIds = options.map((o) => o.id);
        if (optIds.length > 0) {
          const { data: lineRows, error: lineErr } = await supabase
            .from('quote_lines')
            .select('*')
            .in('quote_option_id', optIds)
            .order('sort_order', { ascending: true });
          if (lineErr) throw new Error(lineErr.message);
          lines = (lineRows as QuoteLineRow[]) ?? [];
        }
      }

      const linesByOption = new Map<string, QuoteLineRow[]>();
      for (const l of lines) {
        const list = linesByOption.get(l.quote_option_id) ?? [];
        list.push(l);
        linesByOption.set(l.quote_option_id, list);
      }

      const fullQuotes: FullQuote[] = quotes.map((q) => ({
        ...q,
        options: options
          .filter((o) => o.quote_id === q.id)
          .map((o) => ({
            ...o,
            lines: linesByOption.get(o.id) ?? [],
          })),
      }));

      return {
        quotes: fullQuotes,
        tiers:
          tierRows && tierRows.length > 0
            ? mapPricingTierRowsToTiers(tierRows as PricingTierRow[])
            : SERVICE_FEE_TIERS,
        suppliers: (supplierRows as SupplierRow[]) ?? [],
        supplierCosts: (supplierCostRows as SupplierQuoteCostRow[]) ?? [],
        messages: (messageRows as MessageRow[]) ?? [],
      };
    },
  });

  const quotes = quotesQuery.data?.quotes ?? [];
  const tiers = quotesQuery.data?.tiers ?? SERVICE_FEE_TIERS;
  const suppliers = quotesQuery.data?.suppliers ?? [];
  const supplierCosts = quotesQuery.data?.supplierCosts ?? [];
  const messages = quotesQuery.data?.messages ?? [];

  const supplierById = useMemo(() => {
    const map = new Map<string, SupplierRow>();
    for (const s of suppliers) map.set(s.id, s);
    return map;
  }, [suppliers]);

  const requestLocked = request.status === 'accepted' || request.status === 'closed';

  const openBlankDraft = () => {
    setEditingQuoteId(null);
    setValidUntilLocal(defaultValidUntilInputValue(5));
    setCustomerNotes('');
    setDraftOptions(createDefaultOptions(defaultCurrency));
    setDraftSupplierCosts([]);
    setFeedback(null);
    setEditorOpen(true);
  };

  const loadQuoteIntoEditor = (quote: FullQuote, asNewRevision: boolean) => {
    setEditingQuoteId(asNewRevision ? null : quote.id);
    setValidUntilLocal(
      asNewRevision ? defaultValidUntilInputValue(5) : isoToDatetimeLocalValue(quote.valid_until)
    );
    setCustomerNotes(quote.customer_notes ?? '');
    setDraftOptions(
      quote.options.map((opt) => ({
        uid: makeUid(),
        label: opt.label,
        shippingMode: opt.shipping_mode,
        currency: opt.currency === 'USD' ? 'USD' : 'NGN',
        deliveryWindowNote: opt.delivery_window_note ?? '',
        comparisonRationale: opt.comparison_rationale ?? '',
        qualityTier: opt.quality_tier ?? '',
        warrantyNote: opt.warranty_note ?? '',
        isRecommended: Boolean(opt.is_recommended),
        lines: opt.lines.map((line) => ({
          uid: makeUid(),
          label: line.label,
          lineType: line.line_type,
          amountText: formatMinorToEditableMajor(line.amount_minor),
          pricingKind: line.pricing_kind,
          notes: line.notes ?? '',
        })),
      }))
    );

    const optIds = new Set(quote.options.map((o) => o.id));
    const matchedCosts = supplierCosts.filter(
      (c) => c.quote_option_id && optIds.has(c.quote_option_id)
    );
    setDraftSupplierCosts(
      matchedCosts.map((c) => ({
        uid: makeUid(),
        supplierId: c.supplier_id ?? '',
        amountText: formatMinorToEditableMajor(c.supplier_cost_minor),
        currency:
          c.currency === 'NGN' || c.currency === 'CNY' || c.currency === 'EUR' ? c.currency : 'USD',
        internalNotes: c.internal_notes ?? '',
      }))
    );
    setFeedback(null);
    setEditorOpen(true);
  };

  const addOption = (mode: ShippingMode) => {
    const label =
      mode === 'sea'
        ? 'Sea Freight Option'
        : mode === 'air'
        ? 'Air Freight Option'
        : mode === 'courier'
        ? 'Express Courier Option'
        : 'Local Delivery Option';

    setDraftOptions((prev) => [
      ...prev,
      {
        uid: makeUid(),
        label,
        shippingMode: mode,
        currency: defaultCurrency,
        deliveryWindowNote: 'Confirmed with freight partner at booking',
        comparisonRationale: '',
        qualityTier: '',
        warrantyNote: '',
        isRecommended: false,
        lines: [
          {
            uid: makeUid(),
            label: 'Product purchase cost',
            lineType: 'product',
            amountText: '',
            pricingKind: 'fixed',
            notes: '',
          },
          {
            uid: makeUid(),
            label: 'BesideShop sourcing service fee',
            lineType: 'service_fee',
            amountText: '',
            pricingKind: 'fixed',
            notes: '',
          },
          {
            uid: makeUid(),
            label: `${SHIPPING_MODE_LABELS[mode]}`,
            lineType: 'freight',
            amountText: '',
            pricingKind: 'estimate',
            notes: '',
          },
          {
            uid: makeUid(),
            label: 'Nigerian customs duty & clearing',
            lineType: 'duty_clearing',
            amountText: '',
            pricingKind: 'estimate',
            notes: '',
          },
        ],
      },
    ]);
  };

  const removeOption = (optUid: string) => {
    setDraftOptions((prev) => (prev.length <= 1 ? prev : prev.filter((o) => o.uid !== optUid)));
  };

  const updateOption = (optUid: string, patch: Partial<DraftOption>) => {
    setDraftOptions((prev) => prev.map((o) => (o.uid === optUid ? { ...o, ...patch } : o)));
  };

  const addLine = (optUid: string) => {
    setDraftOptions((prev) =>
      prev.map((o) =>
        o.uid === optUid
          ? {
              ...o,
              lines: [
                ...o.lines,
                {
                  uid: makeUid(),
                  label: '',
                  lineType: 'other',
                  amountText: '',
                  pricingKind: 'estimate',
                  notes: '',
                },
              ],
            }
          : o
      )
    );
  };

  const updateLine = (optUid: string, lineUid: string, patch: Partial<DraftLine>) => {
    setDraftOptions((prev) =>
      prev.map((o) =>
        o.uid === optUid
          ? {
              ...o,
              lines: o.lines.map((l) => (l.uid === lineUid ? { ...l, ...patch } : l)),
            }
          : o
      )
    );
  };

  const removeLine = (optUid: string, lineUid: string) => {
    setDraftOptions((prev) =>
      prev.map((o) =>
        o.uid === optUid
          ? {
              ...o,
              lines: o.lines.length <= 1 ? o.lines : o.lines.filter((l) => l.uid !== lineUid),
            }
          : o
      )
    );
  };

  const handleAutoFillServiceFee = (opt: DraftOption) => {
    if (opt.currency !== 'NGN') {
      setFeedback({
        type: 'error',
        message: 'Published service fee auto-fill applies to NGN quotes. For USD quotes, enter the agreed fee.',
      });
      return;
    }

    let productMinor = 0;
    for (const line of opt.lines) {
      if (line.lineType === 'product') {
        const parsed = parseMajorCurrencyToMinor(line.amountText);
        if (parsed !== null && !Number.isNaN(parsed)) {
          productMinor += parsed;
        }
      }
    }

    if (productMinor <= 0) {
      setFeedback({
        type: 'error',
        message: 'Enter a Product cost amount first so we can match the published NGN service fee tier.',
      });
      return;
    }

    const suggestion = suggestServiceFeeMinor(productMinor, 'NGN', tiers);
    if (!suggestion) return;
    if (suggestion.kind === 'custom') {
      setFeedback({
        type: 'error',
        message: `Product value falls in "${suggestion.tierLabel}" (custom pricing). Enter the agreed service fee manually.`,
      });
      return;
    }

    const feeText = formatMinorToEditableMajor(suggestion.feeMinor);
    setDraftOptions((prev) =>
      prev.map((o) => {
        if (o.uid !== opt.uid) return o;
        const hasFeeLine = o.lines.some((l) => l.lineType === 'service_fee');
        if (hasFeeLine) {
          return {
            ...o,
            lines: o.lines.map((l) =>
              l.lineType === 'service_fee'
                ? { ...l, amountText: feeText, pricingKind: 'fixed', notes: suggestion.tierLabel }
                : l
            ),
          };
        }
        return {
          ...o,
          lines: [
            ...o.lines,
            {
              uid: makeUid(),
              label: 'BesideShop sourcing service fee',
              lineType: 'service_fee',
              amountText: feeText,
              pricingKind: 'fixed',
              notes: suggestion.tierLabel,
            },
          ],
        };
      })
    );
    setFeedback({
      type: 'success',
      message: `Applied ${formatMinorMoney(suggestion.feeMinor, 'NGN')} (${suggestion.tierLabel}).`,
    });
  };

  const buildRpcPayload = () => {
    const validUntilIso = new Date(validUntilLocal).toISOString();
    const mappedOptions = draftOptions.map((opt) => {
      const mappedLines = opt.lines.map((line) => {
        const parsedMinor = parseMajorCurrencyToMinor(line.amountText);
        if (parsedMinor === null || Number.isNaN(parsedMinor)) {
          throw new Error(
            `Enter a valid non-negative amount for "${line.label || 'Unnamed line'}" in ${opt.label}.`
          );
        }
        return {
          label: line.label.trim(),
          line_type: line.lineType,
          amount_minor: parsedMinor,
          currency: opt.currency,
          pricing_kind: line.pricingKind,
          notes: line.notes.trim(),
        };
      });

      return {
        label: opt.label.trim(),
        shipping_mode: opt.shippingMode,
        currency: opt.currency,
        delivery_window_note: opt.deliveryWindowNote.trim(),
        comparison_rationale: opt.comparisonRationale.trim(),
        quality_tier: opt.qualityTier.trim(),
        warranty_note: opt.warrantyNote.trim(),
        is_recommended: opt.isRecommended,
        lines: mappedLines,
      };
    });

    const mappedSupplierCosts = draftSupplierCosts
      .filter((c) => c.amountText.trim() || c.internalNotes.trim() || c.supplierId)
      .map((c) => {
        const parsedMinor = parseMajorCurrencyToMinor(c.amountText || '0');
        if (parsedMinor === null || Number.isNaN(parsedMinor)) {
          throw new Error('Enter a valid non-negative number for every supplier cost row.');
        }
        return {
          supplier_id: c.supplierId || null,
          supplier_cost_minor: parsedMinor,
          currency: c.currency,
          internal_notes: c.internalNotes.trim(),
        };
      });

    const validated = quoteDraftPayloadSchema.safeParse({
      validUntilIso,
      customerNotes,
      options: mappedOptions,
      supplierCosts: mappedSupplierCosts,
    });

    if (!validated.success) {
      throw new Error(validated.error.issues[0]?.message ?? 'Please check the quotation fields.');
    }

    return validated.data;
  };

  const saveDraftAndOptionallySend = async (sendImmediately: boolean) => {
    setFeedback(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setFeedback({ type: 'error', message: 'Supabase connection is not configured.' });
      return;
    }

    let payload;
    try {
      payload = buildRpcPayload();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Please check your quotation inputs.',
      });
      return;
    }

    setBusyAction(sendImmediately ? 'send' : 'save');
    try {
      const { data: savedRows, error: saveErr } = await supabase.rpc('save_quote_draft', {
        p_request_id: request.id,
        p_quote_id: editingQuoteId,
        p_valid_until: payload.validUntilIso,
        p_customer_notes: payload.customerNotes,
        p_options: payload.options,
        p_supplier_costs: payload.supplierCosts,
      });

      if (saveErr) {
        setFeedback({ type: 'error', message: saveErr.message });
        return;
      }

      const saved = Array.isArray(savedRows) ? savedRows[0] : savedRows;
      const savedQuoteId = saved?.quote_id as string | undefined;
      const savedVersion = saved?.version_number as number | undefined;

      if (!savedQuoteId) {
        setFeedback({ type: 'error', message: 'Draft saved without returning a quote ID.' });
        return;
      }

      if (sendImmediately) {
        const { error: sendErr } = await supabase.rpc('send_quote', {
          p_quote_id: savedQuoteId,
        });

        if (sendErr) {
          setFeedback({ type: 'error', message: sendErr.message });
          return;
        }

        // Send Resend email alert to customer (non-blocking)
        try {
          await supabase.functions.invoke('notify-quote-sent', {
            body: { quoteId: savedQuoteId },
          });
        } catch {
          // Quote is already sent and locked in Postgres
        }
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-request-quotes', request.id] }),
        queryClient.invalidateQueries({ queryKey: ['admin-request-detail', request.reference] }),
        queryClient.invalidateQueries({ queryKey: ['admin-requests'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      await onQuoteMutated?.();

      setEditorOpen(false);
      setEditingQuoteId(null);
      setFeedback({
        type: 'success',
        message: sendImmediately
          ? `Quote v${savedVersion ?? ''} sent to the customer and permanently locked against edits.`
          : `Draft quote v${savedVersion ?? ''} saved. Only staff can view draft quotes until sent.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save quote.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendExistingDraft = async (quote: FullQuote) => {
    setFeedback(null);
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setBusyAction('send');
    try {
      const { error } = await supabase.rpc('send_quote', { p_quote_id: quote.id });
      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }
      try {
        await supabase.functions.invoke('notify-quote-sent', {
          body: { quoteId: quote.id },
        });
      } catch {
        // Non-blocking email notification
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-request-quotes', request.id] }),
        queryClient.invalidateQueries({ queryKey: ['admin-request-detail', request.reference] }),
        queryClient.invalidateQueries({ queryKey: ['admin-requests'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      await onQuoteMutated?.();

      setFeedback({
        type: 'success',
        message: `Quote v${quote.version_number} sent to customer and locked.`,
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-accent" />
            <h2 className="text-lg font-bold text-ink">Quotations & Quote Builder</h2>
          </div>
          <p className="text-xs sm:text-sm text-ink-muted">
            Build versioned quotes with shipping options, exact fixed vs estimate labels, and staff-only supplier costs. Sent quotes are immutable; create a new version for revisions.
          </p>
        </div>

        {canManageQuotes && !requestLocked && !editorOpen && (
          <Button type="button" variant="primary" onClick={openBlankDraft}>
            <Plus className="w-4 h-4" />
            <span>New quote draft</span>
          </Button>
        )}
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

      {/* Customer revision / decline notes from messages */}
      {messages.length > 0 && (
        <div className="p-4 rounded-xl bg-surface-soft border border-line space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-accent">
            Customer quote feedback & notes
          </div>
          <ul className="space-y-2">
            {messages.map((msg) => (
              <li key={msg.id} className="text-xs sm:text-sm text-ink space-y-0.5">
                <p className="whitespace-pre-wrap">{msg.body}</p>
                <div className="text-[11px] text-ink-muted">{formatDateTime(msg.created_at)}</div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Quote Draft Editor */}
      {canManageQuotes && editorOpen && (
        <div className="rounded-xl border border-line-strong bg-surface-soft p-5 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
            <div>
              <h3 className="text-base font-bold text-ink">
                {editingQuoteId ? 'Edit draft quotation' : 'New quotation draft'}
              </h3>
              <p className="text-xs text-ink-muted">
                Every line inside an option uses the option currency. Totals are verified server-side in integer kobo/cents.
              </p>
            </div>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                setEditorOpen(false);
                setEditingQuoteId(null);
              }}
              className="text-xs font-semibold text-ink-muted hover:text-ink"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="qb-valid-until" className="text-xs font-bold text-ink block mb-1.5">
                Quote valid until
              </label>
              <input
                id="qb-valid-until"
                type="datetime-local"
                value={validUntilLocal}
                onChange={(e) => setValidUntilLocal(e.target.value)}
                disabled={busyAction !== null}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
              />
            </div>

            <div>
              <label htmlFor="qb-customer-notes" className="text-xs font-bold text-ink block mb-1.5">
                Customer-facing notes (optional)
              </label>
              <input
                id="qb-customer-notes"
                type="text"
                value={customerNotes}
                onChange={(e) => setCustomerNotes(e.target.value)}
                placeholder="Lead time, sample check notes, tariff assumptions..."
                disabled={busyAction !== null}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>
          </div>

          {/* Shipping Options Builder */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-ink">
                Competitive supplier & shipping options ({draftOptions.length})
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busyAction !== null || draftOptions.length >= 6}
                  onClick={() => addOption('sea')}
                  className="min-h-[34px] text-xs px-3 py-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Sea option</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busyAction !== null || draftOptions.length >= 6}
                  onClick={() => addOption('air')}
                  className="min-h-[34px] text-xs px-3 py-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Air option</span>
                </Button>
              </div>
            </div>

            {draftOptions.map((opt, optIdx) => {
              let optionTotalMinor = 0;
              for (const line of opt.lines) {
                const parsed = parseMajorCurrencyToMinor(line.amountText);
                if (parsed !== null && !Number.isNaN(parsed)) {
                  optionTotalMinor += parsed;
                }
              }

              return (
                <div
                  key={opt.uid}
                  className="bg-surface rounded-xl border border-line p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
                    <span className="text-xs font-bold uppercase tracking-wider text-accent">
                      Option {optIdx + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      {opt.currency === 'NGN' && (
                        <button
                          type="button"
                          onClick={() => handleAutoFillServiceFee(opt)}
                          disabled={busyAction !== null}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                          <span>Auto-fill NGN service fee</span>
                        </button>
                      )}
                      {draftOptions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeOption(opt.uid)}
                          disabled={busyAction !== null}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove option</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-ink block mb-1">
                        Option label
                      </label>
                      <input
                        type="text"
                        value={opt.label}
                        onChange={(e) => updateOption(opt.uid, { label: e.target.value })}
                        placeholder="e.g. Air Freight Option"
                        disabled={busyAction !== null}
                        className="w-full min-h-[40px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-ink block mb-1">
                        Shipping mode
                      </label>
                      <select
                        value={opt.shippingMode}
                        onChange={(e) =>
                          updateOption(opt.uid, { shippingMode: e.target.value as ShippingMode })
                        }
                        disabled={busyAction !== null}
                        className="w-full min-h-[40px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                      >
                        <option value="air">Air freight</option>
                        <option value="sea">Sea freight</option>
                        <option value="courier">Express courier</option>
                        <option value="local">Local delivery</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-ink block mb-1">Currency</label>
                      <select
                        value={opt.currency}
                        onChange={(e) =>
                          updateOption(opt.uid, { currency: e.target.value as 'NGN' | 'USD' })
                        }
                        disabled={busyAction !== null}
                        className="w-full min-h-[40px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                      >
                        <option value="NGN">NGN</option>
                        <option value="USD">USD</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-ink block mb-1">
                        Delivery window note
                      </label>
                      <input
                        type="text"
                        value={opt.deliveryWindowNote}
                        onChange={(e) =>
                          updateOption(opt.uid, { deliveryWindowNote: e.target.value })
                        }
                        placeholder="Confirmed partner transit note"
                        disabled={busyAction !== null}
                        className="w-full min-h-[40px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                      />
                    </div>
                  </div>

                  {/* Competitive Option Comparison Metadata (shown to customer, never reveals supplier contact) */}
                  <div className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">
                        Supplier comparison rationale (helps buyer compare multiple quotes)
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink cursor-pointer">
                        <input
                          type="checkbox"
                          checked={opt.isRecommended}
                          onChange={(e) =>
                            updateOption(opt.uid, { isRecommended: e.target.checked })
                          }
                          disabled={busyAction !== null}
                          className="rounded border-line-strong"
                        />
                        <span>Mark as recommended option</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-semibold text-ink-muted block mb-1">
                          Quality / spec grade (optional)
                        </label>
                        <input
                          type="text"
                          value={opt.qualityTier}
                          onChange={(e) => updateOption(opt.uid, { qualityTier: e.target.value })}
                          placeholder="e.g. OEM Factory Grade, CE Certified, Standard"
                          disabled={busyAction !== null}
                          className="w-full min-h-[38px] px-3 py-1.5 text-xs sm:text-sm rounded-lg border border-line-strong bg-bg text-ink"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-ink-muted block mb-1">
                          Warranty / after-sales note (optional)
                        </label>
                        <input
                          type="text"
                          value={opt.warrantyNote}
                          onChange={(e) => updateOption(opt.uid, { warrantyNote: e.target.value })}
                          placeholder="e.g. 12-month factory replacement warranty"
                          disabled={busyAction !== null}
                          className="w-full min-h-[38px] px-3 py-1.5 text-xs sm:text-sm rounded-lg border border-line-strong bg-bg text-ink"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-ink-muted block mb-1">
                        Why this option differs from alternatives (visible to customer)
                      </label>
                      <textarea
                        rows={2}
                        value={opt.comparisonRationale}
                        onChange={(e) =>
                          updateOption(opt.uid, { comparisonRationale: e.target.value })
                        }
                        placeholder="Explain key differences in build quality, lead time, warranty, or freight speed without sharing private supplier contacts."
                        disabled={busyAction !== null}
                        className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                      />
                    </div>
                  </div>

                  {/* Itemized cost lines */}
                  <div className="space-y-2.5">
                    <div className="text-xs font-bold text-ink">
                      Itemised cost lines ({opt.currency})
                    </div>
                    {opt.lines.map((line) => (
                      <div
                        key={line.uid}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-xl bg-surface-soft border border-line items-start"
                      >
                        <div className="sm:col-span-3">
                          <input
                            type="text"
                            value={line.label}
                            onChange={(e) =>
                              updateLine(opt.uid, line.uid, { label: e.target.value })
                            }
                            placeholder="Line description"
                            disabled={busyAction !== null}
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs rounded-lg border border-line-strong bg-bg text-ink"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <select
                            value={line.lineType}
                            onChange={(e) =>
                              updateLine(opt.uid, line.uid, {
                                lineType: e.target.value as QuoteLineType,
                              })
                            }
                            disabled={busyAction !== null}
                            className="w-full min-h-[38px] px-2 py-1.5 text-xs rounded-lg border border-line-strong bg-bg text-ink"
                          >
                            {(Object.keys(QUOTE_LINE_TYPE_LABELS) as QuoteLineType[]).map((t) => (
                              <option key={t} value={t}>
                                {QUOTE_LINE_TYPE_LABELS[t]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={line.amountText}
                            onChange={(e) =>
                              updateLine(opt.uid, line.uid, { amountText: e.target.value })
                            }
                            placeholder={`Amount (${opt.currency})`}
                            disabled={busyAction !== null}
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-mono rounded-lg border border-line-strong bg-bg text-ink"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <select
                            value={line.pricingKind}
                            onChange={(e) =>
                              updateLine(opt.uid, line.uid, {
                                pricingKind: e.target.value as QuotePricingKind,
                              })
                            }
                            disabled={busyAction !== null}
                            className="w-full min-h-[38px] px-2 py-1.5 text-xs rounded-lg border border-line-strong bg-bg text-ink"
                          >
                            <option value="fixed">Fixed</option>
                            <option value="estimate">Estimate</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <input
                            type="text"
                            value={line.notes}
                            onChange={(e) =>
                              updateLine(opt.uid, line.uid, { notes: e.target.value })
                            }
                            placeholder="Note (optional)"
                            disabled={busyAction !== null}
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs rounded-lg border border-line-strong bg-bg text-ink"
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            disabled={busyAction !== null || opt.lines.length <= 1}
                            onClick={() => removeLine(opt.uid, line.uid)}
                            className="p-2 text-ink-muted hover:text-red-600 disabled:opacity-40"
                            aria-label="Remove line"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => addLine(opt.uid)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add cost line</span>
                      </button>

                      <div className="text-sm font-bold text-ink">
                        Option total:{' '}
                        <span className="font-mono text-accent">
                          {formatMinorMoney(optionTotalMinor, opt.currency)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Staff-only Supplier Costs Section */}
          <div className="bg-surface rounded-xl border border-line p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink">
                  <Lock className="w-3.5 h-3.5 text-accent" />
                  <span>Staff-only supplier costs & internal notes</span>
                </div>
                <p className="text-xs text-ink-muted">
                  Saved in public.supplier_quote_costs. Protected by Postgres RLS so customers never see supplier prices or margins.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                disabled={busyAction !== null}
                onClick={() =>
                  setDraftSupplierCosts((prev) => [
                    ...prev,
                    {
                      uid: makeUid(),
                      supplierId: '',
                      amountText: '',
                      currency: 'USD',
                      internalNotes: '',
                    },
                  ])
                }
                className="min-h-[34px] text-xs px-3 py-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add supplier cost</span>
              </Button>
            </div>

            {draftSupplierCosts.length > 0 && (
              <div className="space-y-2.5">
                {draftSupplierCosts.map((row) => (
                  <div
                    key={row.uid}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-xl bg-surface-soft border border-line items-start"
                  >
                    <div className="sm:col-span-4">
                      <select
                        value={row.supplierId}
                        onChange={(e) =>
                          setDraftSupplierCosts((prev) =>
                            prev.map((c) =>
                              c.uid === row.uid ? { ...c, supplierId: e.target.value } : c
                            )
                          )
                        }
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs rounded-lg border border-line-strong bg-bg text-ink"
                      >
                        <option value="">Unlinked / ad-hoc supplier</option>
                        {suppliers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {formatSupplierDisplayLabel(s)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <select
                        value={row.currency}
                        onChange={(e) =>
                          setDraftSupplierCosts((prev) =>
                            prev.map((c) =>
                              c.uid === row.uid
                                ? {
                                    ...c,
                                    currency: e.target.value as 'USD' | 'NGN' | 'CNY' | 'EUR',
                                  }
                                : c
                            )
                          )
                        }
                        className="w-full min-h-[38px] px-2 py-1.5 text-xs rounded-lg border border-line-strong bg-bg text-ink"
                      >
                        <option value="USD">USD</option>
                        <option value="NGN">NGN</option>
                        <option value="CNY">CNY</option>
                        <option value="EUR">EUR</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.amountText}
                        onChange={(e) =>
                          setDraftSupplierCosts((prev) =>
                            prev.map((c) =>
                              c.uid === row.uid ? { ...c, amountText: e.target.value } : c
                            )
                          )
                        }
                        placeholder="Factory cost"
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-mono rounded-lg border border-line-strong bg-bg text-ink"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        value={row.internalNotes}
                        onChange={(e) =>
                          setDraftSupplierCosts((prev) =>
                            prev.map((c) =>
                              c.uid === row.uid ? { ...c, internalNotes: e.target.value } : c
                            )
                          )
                        }
                        placeholder="MOQ, lead time, internal margin note"
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs rounded-lg border border-line-strong bg-bg text-ink"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setDraftSupplierCosts((prev) => prev.filter((c) => c.uid !== row.uid))
                        }
                        className="p-2 text-ink-muted hover:text-red-600"
                        aria-label="Remove supplier cost"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-line">
            <Button
              type="button"
              variant="secondary"
              disabled={busyAction !== null}
              onClick={() => void saveDraftAndOptionallySend(false)}
            >
              {busyAction === 'save' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving draft...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Save as draft</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="primary"
              disabled={busyAction !== null}
              onClick={() => void saveDraftAndOptionallySend(true)}
            >
              {busyAction === 'send' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sending quote...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Save & send quote to customer</span>
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* Existing Quote Versions List */}
      {quotesQuery.isLoading ? (
        <LoadingState label="Loading quotations..." />
      ) : quotesQuery.isError ? (
        <ErrorState
          title="Unable to load quotations"
          description={
            quotesQuery.error instanceof Error ? quotesQuery.error.message : 'Please try again.'
          }
          onRetry={() => void quotesQuery.refetch()}
        />
      ) : quotes.length === 0 ? (
        <div className="p-5 rounded-xl bg-surface-soft border border-line text-sm text-ink-muted">
          No quotation drafts or sent versions exist for {request.reference} yet.
        </div>
      ) : (
        <div className="space-y-4">
          {quotes.map((quote) => {
            const effStatus = getEffectiveQuoteStatus(quote);
            const meta = QUOTE_STATUS_META[effStatus];
            const optIds = new Set(quote.options.map((o) => o.id));
            const linkedSupplierCosts = supplierCosts.filter(
              (c) => c.quote_option_id && optIds.has(c.quote_option_id)
            );

            return (
              <div
                key={quote.id}
                className="rounded-xl border border-line bg-surface-soft p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-line">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-ink">
                        Version {quote.version_number}
                      </span>
                      <StatusBadge tone={meta.tone} label={meta.label} />
                    </div>
                    <div className="text-xs text-ink-muted">
                      Valid until {formatDateTime(quote.valid_until)}
                      {quote.sent_at ? ` | Sent ${formatDateTime(quote.sent_at)}` : ''}
                      {quote.accepted_at ? ` | Accepted ${formatDateTime(quote.accepted_at)}` : ''}
                    </div>
                  </div>

                  {canManageQuotes && !requestLocked && !editorOpen && (
                    <div className="flex flex-wrap items-center gap-2">
                      {quote.status === 'draft' ? (
                        <>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => loadQuoteIntoEditor(quote, false)}
                            className="min-h-[36px] text-xs px-3 py-1.5"
                          >
                            Edit draft
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            disabled={busyAction !== null}
                            onClick={() => void handleSendExistingDraft(quote)}
                            className="min-h-[36px] text-xs px-3 py-1.5"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Send to customer</span>
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => loadQuoteIntoEditor(quote, true)}
                          className="min-h-[36px] text-xs px-3 py-1.5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Create revision v{quotes[0].version_number + 1}</span>
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {quote.customer_notes && (
                  <p className="text-xs sm:text-sm text-ink-muted">
                    <strong className="text-ink">Customer notes:</strong> {quote.customer_notes}
                  </p>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {quote.options.map((opt) => (
                    <div
                      key={opt.id}
                      className={`bg-surface rounded-xl border p-4 space-y-3 ${
                        opt.is_selected ? 'border-brand' : 'border-line'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-ink">{opt.label}</div>
                          <div className="text-xs text-ink-muted">
                            {SHIPPING_MODE_LABELS[opt.shipping_mode]}
                            {opt.delivery_window_note ? ` | ${opt.delivery_window_note}` : ''}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono text-sm font-bold text-ink">
                            {formatMinorMoney(opt.total_minor, opt.currency)}
                          </div>
                          {opt.is_selected && (
                            <span className="text-[11px] font-bold text-accent">
                              Selected option
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="divide-y divide-line text-xs">
                        {opt.lines.map((line) => {
                          const kindMeta = PRICING_KIND_LABELS[line.pricing_kind];
                          return (
                            <div
                              key={line.id}
                              className="py-2 flex items-start justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-ink">{line.label}</div>
                                <div className="text-[11px] text-ink-muted">
                                  {QUOTE_LINE_TYPE_LABELS[line.line_type]}
                                  {line.notes ? ` | ${line.notes}` : ''}
                                </div>
                              </div>
                              <div className="text-right flex-shrink-0 space-y-1">
                                <div className="font-mono font-bold text-ink">
                                  {formatMinorMoney(line.amount_minor, line.currency)}
                                </div>
                                <StatusBadge tone={kindMeta.tone} label={kindMeta.label} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {canReadSuppliers && linkedSupplierCosts.length > 0 && (
                  <div className="bg-surface rounded-xl border border-line p-3.5 space-y-2 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-ink">
                      <Lock className="w-3.5 h-3.5 text-accent" />
                      <span>Internal supplier cost records (hidden from customer)</span>
                    </div>
                    <ul className="space-y-1.5">
                      {linkedSupplierCosts.map((c) => {
                        const sup = c.supplier_id ? supplierById.get(c.supplier_id) : null;
                        return (
                          <li key={c.id} className="flex flex-wrap justify-between gap-2 text-ink-muted">
                            <span>
                              <strong className="text-ink">
                                {sup ? formatSupplierDisplayLabel(sup) : 'Unlinked supplier'}
                              </strong>
                              {c.internal_notes ? ` | ${c.internal_notes}` : ''}
                            </span>
                            <span className="font-mono font-bold text-ink">
                              {formatMinorMoney(c.supplier_cost_minor, c.currency)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
