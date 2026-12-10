import React, { useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Loader2,
  MapPin,
  PackageCheck,
  RotateCcw,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { Button } from '../ui/Button.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { getSignedDownloadUrl } from '../../lib/storage.ts';
import { formatFileSize } from '../../lib/requestValidation.ts';
import { ORDER_STATUS_META } from '../../lib/quoteValidation.ts';
import {
  EVIDENCE_KIND_LABELS,
  SAMPLE_STATUS_META,
  computeOrderTimelineProgress,
  reorderFormSchema,
  sampleDecisionSchema,
} from '../../lib/fulfilmentValidation.ts';
import { buildCarrierTrackingLink } from '../../lib/carrierTracking.ts';
import type {
  EvidenceRow,
  OrderMilestoneRow,
  OrderRow,
  SampleApprovalRow,
} from '../../lib/database.types.ts';

interface OrderTimelinePanelProps {
  order: OrderRow;
  milestones: OrderMilestoneRow[];
  evidence: EvidenceRow[];
  sampleApprovals: SampleApprovalRow[];
  canActAsCustomer?: boolean;
  onOrderMutated: () => Promise<void> | void;
  onReorderCreated?: (newRequestReference: string) => void;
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

function describeCargoLocation(order: OrderRow): string {
  const originLabel = order.origin_warehouse_location
    ? `${order.origin_warehouse_location}${order.origin_country ? ` (${order.origin_country})` : ''}`
    : order.origin_country
      ? `${order.origin_country} consolidation warehouse`
      : 'overseas origin warehouse';

  switch (order.status) {
    case 'awaiting_payment':
    case 'payment_review':
      return 'Order awaiting cleared bank transfer confirmation before supplier purchase starts.';
    case 'paid':
    case 'purchasing':
      return `Supplier purchase confirmed${order.origin_country ? ` in ${order.origin_country}` : ''}; goods are not yet at the origin warehouse.`;
    case 'sample_approval':
    case 'production':
      return `Goods are with the factory${order.origin_country ? ` in ${order.origin_country}` : ''} prior to consolidation warehouse drop-off.`;
    case 'origin_warehouse':
      return `Cargo has been received at ${originLabel} and is being prepared for pre-shipment inspection and dispatch to Nigeria.`;
    case 'inspection':
      return `Cargo is at ${originLabel} undergoing pre-shipment quantity and quality inspection before departure.`;
    case 'shipping':
      return `Cargo has departed ${order.origin_country || 'origin'} and is currently in transit to Nigeria${order.carrier_name ? ` via ${order.carrier_name}` : ''}.`;
    case 'customs':
      return 'Cargo has arrived in Nigeria and is undergoing port and tariff-code customs clearing.';
    case 'out_for_delivery':
      return `Cargo cleared Nigerian customs and is out for final delivery to ${order.delivery_city}.`;
    case 'delivered':
      return `Order delivered to ${order.delivery_city}.`;
    case 'cancelled':
      return 'Order cancelled.';
    case 'disputed':
      return 'Order flagged for resolution review with the BesideShop team.';
  }
}

export const OrderTimelinePanel: React.FC<OrderTimelinePanelProps> = ({
  order,
  milestones,
  evidence,
  sampleApprovals,
  canActAsCustomer = true,
  onOrderMutated,
  onReorderCreated,
}) => {
  const [busyEvidenceId, setBusyEvidenceId] = useState<string | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  // Sample approval decision state
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);
  const [sampleMode, setSampleMode] = useState<'approved' | 'changes_requested' | null>(null);
  const [sampleNotes, setSampleNotes] = useState('');
  const [sampleSubmitting, setSampleSubmitting] = useState(false);
  const [sampleFeedback, setSampleFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // One-tap reorder modal state
  const [reorderOpen, setReorderOpen] = useState(false);
  const [reorderQty, setReorderQty] = useState('');
  const [reorderCity, setReorderCity] = useState(order.delivery_city);
  const [reorderNotes, setReorderNotes] = useState('');
  const [reordering, setReordering] = useState(false);
  const [reorderError, setReorderError] = useState<string | null>(null);

  const progress = computeOrderTimelineProgress(order.status, order.is_custom_production);
  const currentMeta = ORDER_STATUS_META[order.status];
  const carrierLink = buildCarrierTrackingLink(order.carrier_name, order.tracking_number);
  const sortedSamples = [...sampleApprovals].sort((a, b) => b.round_number - a.round_number);
  const sortedMilestones = [...milestones].sort(
    (a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at)
  );

  const handleOpenEvidence = async (item: EvidenceRow, asAttachment: boolean) => {
    setEvidenceError(null);
    setBusyEvidenceId(item.id);
    try {
      const { url } = await getSignedDownloadUrl({
        table: 'evidence',
        recordId: item.id,
        asAttachment,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setEvidenceError(
        err instanceof Error ? err.message : 'Unable to generate temporary evidence link.'
      );
    } finally {
      setBusyEvidenceId(null);
    }
  };

  const handleSampleDecision = async (
    sampleId: string,
    decision: 'approved' | 'changes_requested'
  ) => {
    setSampleFeedback(null);
    const parsed = sampleDecisionSchema.safeParse({
      decision,
      notes: sampleNotes,
    });
    if (!parsed.success) {
      setSampleFeedback({
        type: 'error',
        message: parsed.error.issues[0]?.message ?? 'Please check your sample response.',
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setSampleFeedback({ type: 'error', message: 'Supabase connection is not configured.' });
      return;
    }

    setSampleSubmitting(true);
    try {
      const { error } = await supabase.rpc('respond_to_sample_approval', {
        p_sample_approval_id: sampleId,
        p_decision: parsed.data.decision,
        p_notes: parsed.data.notes,
      });
      if (error) {
        setSampleFeedback({ type: 'error', message: error.message });
        return;
      }

      setActiveSampleId(null);
      setSampleMode(null);
      setSampleNotes('');
      setSampleFeedback({
        type: 'success',
        message:
          parsed.data.decision === 'approved'
            ? 'Sample approved. Your order has been cleared to proceed to bulk production.'
            : 'Adjustment notes sent to your sourcing officer.',
      });
      await onOrderMutated();
    } catch (err) {
      setSampleFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to submit sample decision.',
      });
    } finally {
      setSampleSubmitting(false);
    }
  };

  const handleConfirmReorder = async (e: React.FormEvent) => {
    e.preventDefault();
    setReorderError(null);

    const trimmedQty = reorderQty.trim();
    const numericQty = trimmedQty ? Number(trimmedQty) : null;
    const parsed = reorderFormSchema.safeParse({
      quantity: numericQty,
      deliveryCity: reorderCity,
      notes: reorderNotes,
    });

    if (!parsed.success) {
      setReorderError(parsed.error.issues[0]?.message ?? 'Please review your reorder details.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setReorderError('Supabase connection is not configured.');
      return;
    }

    setReordering(true);
    try {
      const { data, error } = await supabase.rpc('reorder_from_order', {
        p_order_id: order.id,
        p_quantity: parsed.data.quantity ?? null,
        p_delivery_city: parsed.data.deliveryCity,
        p_notes: parsed.data.notes,
      });

      if (error) {
        setReorderError(error.message);
        return;
      }

      const row = Array.isArray(data) ? data[0] : data;
      const newRef = row?.reference as string | undefined;
      if (!newRef) {
        setReorderError('Reorder request was created, but no reference was returned.');
        return;
      }

      setReorderOpen(false);
      await onOrderMutated();
      onReorderCreated?.(newRef);
    } catch (err) {
      setReorderError(err instanceof Error ? err.message : 'Unable to place reorder request.');
    } finally {
      setReordering(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Visual Progress Tracker */}
      <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-ink">Order progress</h2>
            <p className="text-xs text-ink-muted">
              Current stage:{' '}
              <strong className="text-ink">{currentMeta.label}</strong>
              {' | '}
              {order.is_custom_production
                ? 'Custom production path (includes sample approval and factory run)'
                : 'Off-the-shelf path (skips custom production steps)'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge tone={currentMeta.tone} label={currentMeta.label} />
            {onReorderCreated && (
              <Button
                type="button"
                variant={order.status === 'delivered' ? 'primary' : 'secondary'}
                onClick={() => {
                  setReorderCity(order.delivery_city);
                  setReorderError(null);
                  setReorderOpen(true);
                }}
                className="min-h-[36px] text-xs px-3 py-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>One-tap reorder</span>
              </Button>
            )}
          </div>
        </div>

        {progress.isExceptionStatus ? (
          <div className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
            This order is currently marked as <strong>{currentMeta.label}</strong>. See the milestone log or order chat below for full details.
          </div>
        ) : (
          <>
            {/* Desktop horizontal connector */}
            <div className="hidden md:block pt-2 pb-1">
              <div className="relative">
                <div
                  className="absolute top-3.5 left-4 right-4 h-1 rounded-full bg-surface-subtle"
                  aria-hidden="true"
                />
                <div
                  className="absolute top-3.5 left-4 h-1 rounded-full bg-brand transition-[width] duration-200 motion-reduce:transition-none"
                  style={{
                    width: `calc((100% - 2rem) * ${progress.progressPercent / 100})`,
                  }}
                  aria-hidden="true"
                />
                <ol
                  className="relative grid gap-2"
                  style={{
                    gridTemplateColumns: `repeat(${progress.stages.length}, minmax(0, 1fr))`,
                  }}
                >
                  {progress.stages.map((st, idx) => {
                    const isCompleted = idx < progress.currentIndex;
                    const isCurrent = idx === progress.currentIndex;
                    return (
                      <li
                        key={st.stage}
                        className="flex flex-col items-center text-center gap-2"
                        aria-current={isCurrent ? 'step' : undefined}
                      >
                        <span
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-colors ${
                            isCompleted
                              ? 'bg-brand border-brand text-brand-ink'
                              : isCurrent
                                ? 'bg-surface border-brand text-accent'
                                : 'bg-surface border-line-strong text-ink-muted'
                          }`}
                        >
                          {isCompleted ? <Check className="w-4 h-4" /> : idx + 1}
                        </span>
                        <span
                          className={`text-[11px] leading-tight px-0.5 ${
                            isCurrent
                              ? 'font-bold text-ink'
                              : isCompleted
                                ? 'font-semibold text-ink'
                                : 'text-ink-muted'
                          }`}
                        >
                          {st.shortLabel}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>

            {/* Mobile vertical step list (zero horizontal overflow at 360px) */}
            <ol className="md:hidden space-y-2.5">
              {progress.stages.map((st, idx) => {
                const isCompleted = idx < progress.currentIndex;
                const isCurrent = idx === progress.currentIndex;
                return (
                  <li
                    key={st.stage}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={`flex items-start gap-3 p-3 rounded-xl border ${
                      isCurrent
                        ? 'bg-tint/40 border-brand'
                        : 'bg-surface-soft border-line'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0 mt-0.5 border ${
                        isCompleted
                          ? 'bg-brand border-brand text-brand-ink'
                          : isCurrent
                            ? 'bg-surface border-brand text-accent'
                            : 'bg-surface border-line-strong text-ink-muted'
                      }`}
                    >
                      {isCompleted ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-xs font-bold ${
                            isCompleted || isCurrent ? 'text-ink' : 'text-ink-muted'
                          }`}
                        >
                          {st.label}
                        </span>
                        {isCurrent && <StatusBadge tone="info" label="Current" />}
                      </div>
                      <p className="text-[11px] text-ink-muted mt-0.5">{st.description}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>

      {/* Live Logistics & Origin Warehouse Tracker Card */}
      <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">
              Shipment & warehouse status
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {order.tracking_number && (
              <span className="font-mono text-xs font-bold text-ink bg-surface-soft border border-line px-2.5 py-1 rounded-lg">
                Tracking: {order.tracking_number}
              </span>
            )}
            {carrierLink && (
              <a
                href={carrierLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[32px] px-3 py-1 rounded-lg bg-brand text-brand-ink text-xs font-bold hover:opacity-95 transition-opacity"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>
                  {carrierLink.isUniversalFallback
                    ? 'Check via 17TRACK'
                    : `Track live on ${carrierLink.carrierLabel}`}
                </span>
              </a>
            )}
          </div>
        </div>

        <p className="text-xs sm:text-sm text-ink bg-surface-soft border border-line rounded-xl px-4 py-3 leading-relaxed">
          {describeCargoLocation(order)}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-surface-soft border border-line space-y-1">
            <div className="inline-flex items-center gap-1 text-ink-muted font-semibold">
              <Globe className="w-3.5 h-3.5" />
              <span>Origin & Warehouse</span>
            </div>
            <div className="font-bold text-ink">
              {order.origin_warehouse_location || order.origin_country || 'Assigned upon dispatch'}
            </div>
            {order.origin_warehouse_location && order.origin_country && (
              <div className="text-[11px] text-ink-muted">{order.origin_country}</div>
            )}
          </div>

          <div className="p-3 rounded-xl bg-surface-soft border border-line space-y-1">
            <div className="inline-flex items-center gap-1 text-ink-muted font-semibold">
              <Truck className="w-3.5 h-3.5" />
              <span>Carrier / Line</span>
            </div>
            <div className="font-bold text-ink">
              {order.carrier_name || 'Confirmed at booking'}
            </div>
            {order.estimated_arrival_date && (
              <div className="text-[11px] text-ink-muted">
                ETA Nigeria: {order.estimated_arrival_date}
              </div>
            )}
          </div>

          <div className="p-3 rounded-xl bg-surface-soft border border-line space-y-1">
            <div className="inline-flex items-center gap-1 text-ink-muted font-semibold">
              <PackageCheck className="w-3.5 h-3.5" />
              <span>Warehouse / Export</span>
            </div>
            <div className="text-[11px] text-ink">
              Received:{' '}
              <strong>
                {order.warehouse_received_at ? formatDateTime(order.warehouse_received_at) : 'Pending'}
              </strong>
            </div>
            <div className="text-[11px] text-ink">
              Departed:{' '}
              <strong>
                {order.departed_origin_at ? formatDateTime(order.departed_origin_at) : 'Pending'}
              </strong>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-surface-soft border border-line space-y-1">
            <div className="inline-flex items-center gap-1 text-ink-muted font-semibold">
              <MapPin className="w-3.5 h-3.5" />
              <span>Nigeria Destination</span>
            </div>
            <div className="font-bold text-ink">{order.delivery_city}</div>
            <div className="text-[11px] text-ink-muted">
              Arrived NG:{' '}
              {order.arrived_nigeria_at ? formatDateTime(order.arrived_nigeria_at) : 'In progress'}
            </div>
          </div>
        </div>
      </div>

      {/* Sample Approval Rounds (shown when custom order has any sample rounds) */}
      {sortedSamples.length > 0 && (
        <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">
              Sample approval ({sortedSamples.length})
            </h2>
          </div>

          {sampleFeedback && (
            <div
              role={sampleFeedback.type === 'error' ? 'alert' : 'status'}
              className={`${
                sampleFeedback.type === 'error' ? 'status-danger' : 'status-success'
              } rounded-xl border px-4 py-3 text-xs sm:text-sm`}
            >
              {sampleFeedback.message}
            </div>
          )}

          <div className="space-y-3">
            {sortedSamples.map((sample) => {
              const sMeta = SAMPLE_STATUS_META[sample.status];
              const isExpanded = activeSampleId === sample.id;

              return (
                <div
                  key={sample.id}
                  className="p-4 rounded-xl bg-surface-soft border border-line space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">
                        Sample round {sample.round_number}
                      </span>
                      <StatusBadge tone={sMeta.tone} label={sMeta.label} />
                    </div>
                    <span className="text-xs text-ink-muted">
                      Opened {formatDateTime(sample.created_at)}
                    </span>
                  </div>

                  {sample.status === 'pending' && canActAsCustomer ? (
                    <div className="space-y-3">
                      <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                        Review the dated sample photos or videos below. Bulk production starts only after you explicitly approve the sample.
                      </p>

                      {!isExpanded ? (
                        <div className="flex flex-wrap items-center gap-2.5">
                          <Button
                            type="button"
                            variant="primary"
                            onClick={() => {
                              setActiveSampleId(sample.id);
                              setSampleMode('approved');
                              setSampleNotes('');
                              setSampleFeedback(null);
                            }}
                            className="min-h-[40px] text-xs sm:text-sm px-4 py-2"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Approve sample</span>
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              setActiveSampleId(sample.id);
                              setSampleMode('changes_requested');
                              setSampleNotes('');
                              setSampleFeedback(null);
                            }}
                            className="min-h-[40px] text-xs sm:text-sm px-4 py-2"
                          >
                            <span>Request sample changes</span>
                          </Button>
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl bg-surface border border-line space-y-3">
                          <div className="text-xs font-bold text-ink">
                            {sampleMode === 'approved'
                              ? 'Confirm sample approval'
                              : 'Describe the changes needed on this sample'}
                          </div>
                          <textarea
                            rows={3}
                            value={sampleNotes}
                            onChange={(e) => setSampleNotes(e.target.value)}
                            disabled={sampleSubmitting}
                            placeholder={
                              sampleMode === 'approved'
                                ? 'Optional confirmation note (e.g., colour and stitching look accurate, proceed with bulk production).'
                                : 'Be specific about measurements, finish, logo placement, or packaging adjustments required.'
                            }
                            className="w-full px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                          />
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <Button
                              type="button"
                              variant="secondary"
                              disabled={sampleSubmitting}
                              onClick={() => {
                                setActiveSampleId(null);
                                setSampleMode(null);
                                setSampleNotes('');
                              }}
                              className="min-h-[38px] text-xs px-3 py-1.5"
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              variant="primary"
                              disabled={sampleSubmitting}
                              onClick={() =>
                                sampleMode && void handleSampleDecision(sample.id, sampleMode)
                              }
                              className="min-h-[38px] text-xs px-4 py-1.5"
                            >
                              {sampleSubmitting ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Submitting...</span>
                                </>
                              ) : (
                                <span>
                                  {sampleMode === 'approved'
                                    ? 'Confirm approval'
                                    : 'Send change request'}
                                </span>
                              )}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1 text-xs text-ink-muted">
                      {sample.decided_at && (
                        <div>Decision recorded {formatDateTime(sample.decided_at)}</div>
                      )}
                      {sample.customer_notes && (
                        <p className="text-ink whitespace-pre-wrap pt-1">
                          Notes: {sample.customer_notes}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Dated Inspection, Sample & Delivery Evidence Gallery */}
      <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">
              Dated photos, videos & delivery proof ({evidence.length})
            </h2>
          </div>
        </div>

        {evidenceError && (
          <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs">
            {evidenceError}
          </div>
        )}

        {evidence.length === 0 ? (
          <p className="text-sm text-ink-muted leading-relaxed">
            No inspection photos, sample videos, or delivery proof have been uploaded yet. Every evidence file uploaded by BesideShop is dated and stored with private signed access.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {evidence.map((ev) => {
              const isBusy = busyEvidenceId === ev.id;
              const isVideo = ev.cloudinary_resource_type === 'video';
              const isRaw = ev.cloudinary_resource_type === 'raw';

              return (
                <div
                  key={ev.id}
                  className="p-4 rounded-xl bg-surface-soft border border-line flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <StatusBadge
                        tone={ev.kind === 'delivery_proof' ? 'success' : 'info'}
                        label={EVIDENCE_KIND_LABELS[ev.kind]}
                      />
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted">
                        {isVideo ? (
                          <Film className="w-3.5 h-3.5" />
                        ) : isRaw ? (
                          <FileText className="w-3.5 h-3.5" />
                        ) : (
                          <Camera className="w-3.5 h-3.5" />
                        )}
                        <span>{formatFileSize(ev.byte_size)}</span>
                      </span>
                    </div>

                    <div className="text-sm font-bold text-ink break-words">
                      {ev.caption || ev.original_filename}
                    </div>

                    <div className="text-xs text-ink-muted space-y-0.5">
                      <div>Captured {formatDateTime(ev.captured_at)}</div>
                      <div className="truncate font-mono text-[11px]" title={ev.original_filename}>
                        {ev.original_filename}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-line">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() => void handleOpenEvidence(ev, false)}
                      className="flex-1 min-h-[36px] text-xs px-3 py-1.5"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ExternalLink className="w-3.5 h-3.5" />
                      )}
                      <span>View {isVideo ? 'video' : isRaw ? 'file' : 'photo'}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() => void handleOpenEvidence(ev, true)}
                      aria-label={`Download ${ev.original_filename}`}
                      className="min-h-[36px] text-xs px-3 py-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recorded Milestone Log */}
      <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-accent" />
          <h2 className="text-base font-bold text-ink">
            Milestone log ({sortedMilestones.length})
          </h2>
        </div>

        {sortedMilestones.length === 0 ? (
          <p className="text-sm text-ink-muted">No milestones recorded yet.</p>
        ) : (
          <ol className="space-y-3">
            {sortedMilestones.map((m) => {
              const stageMeta = ORDER_STATUS_META[m.stage];
              return (
                <li
                  key={m.id}
                  className="p-4 rounded-xl bg-surface-soft border border-line flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={stageMeta.tone} label={stageMeta.label} />
                      <span className="text-sm font-bold text-ink">{m.title}</span>
                    </div>
                    {m.summary && (
                      <p className="text-xs sm:text-sm text-ink-muted leading-relaxed whitespace-pre-wrap">
                        {m.summary}
                      </p>
                    )}
                  </div>
                  <span className="text-xs text-ink-muted flex-shrink-0">
                    {formatDateTime(m.occurred_at)}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* One-Tap Reorder Dialog */}
      {reorderOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reorder-modal-title"
        >
          <div className="bg-surface rounded-2xl border border-line max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="reorder-modal-title" className="text-lg font-bold text-ink">
                  Reorder from {order.reference}
                </h3>
                <p className="text-xs sm:text-sm text-ink-muted mt-1">
                  Copies your original product brief and item specs into a fresh sourcing request so our team can confirm current pricing and freight.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReorderOpen(false)}
                aria-label="Close reorder dialog"
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmReorder} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="reorder-qty" className="text-xs font-semibold text-ink block">
                    Updated quantity (optional)
                  </label>
                  <input
                    id="reorder-qty"
                    type="number"
                    min={1}
                    step={1}
                    value={reorderQty}
                    onChange={(e) => setReorderQty(e.target.value)}
                    disabled={reordering}
                    placeholder="Same as previous order"
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="reorder-city" className="text-xs font-semibold text-ink block">
                    Delivery city
                  </label>
                  <input
                    id="reorder-city"
                    type="text"
                    value={reorderCity}
                    onChange={(e) => setReorderCity(e.target.value)}
                    disabled={reordering}
                    required
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reorder-notes" className="text-xs font-semibold text-ink block">
                  Any updates for this repeat order (optional)
                </label>
                <textarea
                  id="reorder-notes"
                  rows={3}
                  value={reorderNotes}
                  onChange={(e) => setReorderNotes(e.target.value)}
                  disabled={reordering}
                  placeholder="Optional changes to colour, voltage, shipping speed, or target delivery date."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>

              {reorderError && (
                <div role="alert" className="status-danger rounded-xl border px-3.5 py-2.5 text-xs">
                  {reorderError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={reordering}
                  onClick={() => setReorderOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={reordering}>
                  {reordering ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating request...</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw className="w-4 h-4" />
                      <span>Create reorder request</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
