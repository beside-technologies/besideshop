import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Check,
  Clock,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  MapPin,
  PackageCheck,
  Search,
  Truck,
} from 'lucide-react';
import { Button, LinkButton } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { ORDER_STATUS_META, SHIPPING_MODE_LABELS } from '../../lib/quoteValidation.ts';
import { computeOrderTimelineProgress } from '../../lib/fulfilmentValidation.ts';
import { buildCarrierTrackingLink } from '../../lib/carrierTracking.ts';
import type { OrderStatus, ShippingMode } from '../../lib/database.types.ts';

interface PublicShipmentData {
  reference: string;
  status: OrderStatus;
  is_custom_production: boolean;
  shipping_mode: ShippingMode;
  delivery_city: string;
  origin_country: string | null;
  origin_warehouse_location: string | null;
  carrier_name: string | null;
  tracking_number: string | null;
  estimated_arrival_date: string | null;
  warehouse_received_at: string | null;
  departed_origin_at: string | null;
  arrived_nigeria_at: string | null;
  created_at: string;
  updated_at: string;
}

interface PublicMilestone {
  id: string;
  stage: OrderStatus;
  title: string;
  summary: string;
  occurred_at: string;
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

function describePublicCargoStatus(s: PublicShipmentData): string {
  const hub = s.origin_warehouse_location
    ? `${s.origin_warehouse_location}${s.origin_country ? ` (${s.origin_country})` : ''}`
    : s.origin_country
      ? `${s.origin_country} consolidation warehouse`
      : 'overseas consolidation warehouse';

  switch (s.status) {
    case 'awaiting_payment':
    case 'payment_review':
      return 'Order is awaiting cleared payment confirmation before supplier purchasing starts.';
    case 'paid':
    case 'purchasing':
      return `Supplier purchase confirmed${s.origin_country ? ` in ${s.origin_country}` : ''}. Goods have not yet arrived at the origin consolidation warehouse.`;
    case 'sample_approval':
    case 'production':
      return `Goods are in custom production${s.origin_country ? ` in ${s.origin_country}` : ''} ahead of origin warehouse check-in.`;
    case 'origin_warehouse':
      return `Cargo is currently at ${hub} awaiting pre-shipment inspection and export departure to Nigeria.`;
    case 'inspection':
      return `Cargo is at ${hub} undergoing pre-shipment inspection and packing checks.`;
    case 'shipping':
      return `Cargo has departed ${s.origin_country || 'origin'} and is currently in transit to Nigeria${s.carrier_name ? ` via ${s.carrier_name}` : ''}.`;
    case 'customs':
      return 'Cargo has arrived in Nigeria and is undergoing port and tariff-code customs clearing.';
    case 'out_for_delivery':
      return `Cargo cleared Nigerian customs and is out for local delivery to ${s.delivery_city}.`;
    case 'delivered':
      return `Shipment delivered to ${s.delivery_city}.`;
    case 'cancelled':
      return 'This order has been cancelled.';
    case 'disputed':
      return 'This shipment is currently under review with our operations team.';
  }
}

export const TrackShipmentPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [orderReference, setOrderReference] = useState(
    () => (searchParams.get('ref') ?? '').trim().toUpperCase()
  );
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<{
    shipment: PublicShipmentData;
    milestones: PublicMilestone[];
  } | null>(null);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const ref = orderReference.trim().toUpperCase();
    const cleanEmail = email.trim().toLowerCase();

    if (!/^BS-ORD-\d{3,12}$/.test(ref)) {
      setErrorMessage('Enter a valid BesideShop order reference (for example, BS-ORD-100001).');
      return;
    }

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMessage('Enter the email address registered on your BesideShop account.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMessage('Tracking service is temporarily unavailable.');
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('track-shipment', {
        body: { orderReference: ref, email: cleanEmail },
      });

      if (error || !data || !data.shipment) {
        const msg =
          (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
            ? data.error
            : null) || 'No shipment matched that order reference and email address.';
        setResult(null);
        setErrorMessage(msg);
        return;
      }

      setResult({
        shipment: data.shipment as PublicShipmentData,
        milestones: Array.isArray(data.milestones) ? (data.milestones as PublicMilestone[]) : [],
      });
    } catch (err) {
      setResult(null);
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to retrieve shipment details right now.'
      );
    } finally {
      setLoading(false);
    }
  };

  const shipment = result?.shipment ?? null;
  const milestones = result?.milestones ?? [];
  const progress = shipment
    ? computeOrderTimelineProgress(shipment.status, shipment.is_custom_production)
    : null;
  const carrierLink = shipment
    ? buildCarrierTrackingLink(shipment.carrier_name, shipment.tracking_number)
    : null;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
      <div className="space-y-2.5 text-center max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-accent">
          <Truck className="w-4 h-4" />
          <span>Shipment & Warehouse Tracker</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">
          Track your BesideShop shipment
        </h1>
        <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
          Check whether your cargo is at our overseas consolidation warehouse, departed for Nigeria, in customs clearing, or out for local delivery.
        </p>
      </div>

      {/* Lookup Form */}
      <form
        onSubmit={handleTrack}
        className="bg-surface rounded-2xl border border-line p-5 sm:p-7 space-y-4"
        noValidate
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="track-ref" className="text-xs font-bold text-ink block">
              BesideShop Order Reference *
            </label>
            <input
              id="track-ref"
              type="text"
              value={orderReference}
              onChange={(e) => setOrderReference(e.target.value)}
              disabled={loading}
              placeholder="BS-ORD-100001"
              required
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm font-mono uppercase rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="track-email" className="text-xs font-bold text-ink block">
              Account Email Address *
            </label>
            <input
              id="track-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loading}
              placeholder="name@company.com"
              required
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
            />
          </div>
        </div>

        {errorMessage && (
          <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
            {errorMessage}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
            <Lock className="w-3.5 h-3.5" />
            <span>Protected by email match. Invoices and dated photos stay private inside your portal.</span>
          </span>
          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Checking shipment...</span>
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                <span>Track shipment</span>
              </>
            )}
          </Button>
        </div>
      </form>

      {/* Live Result */}
      {shipment && progress && (
        <div className="space-y-6">
          <div className="bg-surface rounded-2xl border border-line p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-line">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-ink">{shipment.reference}</span>
                  <StatusBadge
                    tone={ORDER_STATUS_META[shipment.status].tone}
                    label={ORDER_STATUS_META[shipment.status].label}
                  />
                </div>
                <div className="text-xs text-ink-muted">
                  {SHIPPING_MODE_LABELS[shipment.shipping_mode]} | Destination:{' '}
                  <strong className="text-ink">{shipment.delivery_city}</strong> | Last updated{' '}
                  {formatDateTime(shipment.updated_at)}
                </div>
              </div>

              {carrierLink && (
                <a
                  href={carrierLink.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-brand text-brand-ink text-xs font-bold hover:opacity-95 transition-opacity"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {carrierLink.isUniversalFallback
                      ? 'Check carrier via 17TRACK'
                      : `Track live on ${carrierLink.carrierLabel}`}
                  </span>
                </a>
              )}
            </div>

            <p className="text-sm text-ink bg-surface-soft border border-line rounded-xl px-4 py-3 leading-relaxed">
              {describePublicCargoStatus(shipment)}
            </p>

            {/* Visual Progress Tracker */}
            {!progress.isExceptionStatus && (
              <>
                <div className="hidden md:block pt-2 pb-1">
                  <div className="relative">
                    <div className="absolute top-3.5 left-4 right-4 h-1 rounded-full bg-surface-subtle" />
                    <div
                      className="absolute top-3.5 left-4 h-1 rounded-full bg-brand transition-[width] duration-200 motion-reduce:transition-none"
                      style={{
                        width: `calc((100% - 2rem) * ${progress.progressPercent / 100})`,
                      }}
                    />
                    <ol
                      className="relative grid gap-2"
                      style={{
                        gridTemplateColumns: `repeat(${progress.stages.length}, minmax(0, 1fr))`,
                      }}
                    >
                      {progress.stages.map((st, idx) => {
                        const done = idx < progress.currentIndex;
                        const current = idx === progress.currentIndex;
                        return (
                          <li
                            key={st.stage}
                            className="flex flex-col items-center text-center gap-1.5"
                            aria-current={current ? 'step' : undefined}
                          >
                            <span
                              className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 ${
                                done
                                  ? 'bg-brand border-brand text-brand-ink'
                                  : current
                                    ? 'bg-surface border-brand text-accent'
                                    : 'bg-surface border-line-strong text-ink-muted'
                              }`}
                            >
                              {done ? <Check className="w-4 h-4" /> : idx + 1}
                            </span>
                            <span
                              className={`text-[11px] leading-tight ${
                                current || done ? 'font-bold text-ink' : 'text-ink-muted'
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

                <ol className="md:hidden space-y-2">
                  {progress.stages.map((st, idx) => {
                    const done = idx < progress.currentIndex;
                    const current = idx === progress.currentIndex;
                    return (
                      <li
                        key={st.stage}
                        className={`flex items-center gap-3 p-2.5 rounded-xl border text-xs ${
                          current ? 'bg-tint/40 border-brand font-bold text-ink' : 'bg-surface-soft border-line text-ink-muted'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0 border ${
                            done
                              ? 'bg-brand border-brand text-brand-ink'
                              : current
                                ? 'bg-surface border-brand text-accent'
                                : 'bg-surface border-line-strong text-ink-muted'
                          }`}
                        >
                          {done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                        </span>
                        <span>{st.label}</span>
                      </li>
                    );
                  })}
                </ol>
              </>
            )}

            {/* Logistics Summary Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-1">
              <div className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-1">
                <div className="inline-flex items-center gap-1 text-ink-muted font-semibold">
                  <Globe className="w-3.5 h-3.5" />
                  <span>Origin & Warehouse</span>
                </div>
                <div className="font-bold text-ink">
                  {shipment.origin_warehouse_location || shipment.origin_country || 'Assigned on dispatch'}
                </div>
                {shipment.origin_warehouse_location && shipment.origin_country && (
                  <div className="text-[11px] text-ink-muted">{shipment.origin_country}</div>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-1">
                <div className="inline-flex items-center gap-1 text-ink-muted font-semibold">
                  <Truck className="w-3.5 h-3.5" />
                  <span>Carrier & Waybill</span>
                </div>
                <div className="font-bold text-ink">{shipment.carrier_name || 'Pending booking'}</div>
                {shipment.tracking_number && (
                  <div className="font-mono text-[11px] text-accent break-all">
                    {shipment.tracking_number}
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-1">
                <div className="inline-flex items-center gap-1 text-ink-muted font-semibold">
                  <PackageCheck className="w-3.5 h-3.5" />
                  <span>Warehouse / Transit</span>
                </div>
                <div className="text-[11px] text-ink">
                  Received:{' '}
                  <strong>
                    {shipment.warehouse_received_at
                      ? formatDateTime(shipment.warehouse_received_at)
                      : 'Pending'}
                  </strong>
                </div>
                <div className="text-[11px] text-ink">
                  Departed:{' '}
                  <strong>
                    {shipment.departed_origin_at
                      ? formatDateTime(shipment.departed_origin_at)
                      : 'Pending'}
                  </strong>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-1">
                <div className="inline-flex items-center gap-1 text-ink-muted font-semibold">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Nigeria Arrival & ETA</span>
                </div>
                <div className="font-bold text-ink">
                  {shipment.estimated_arrival_date
                    ? `ETA: ${shipment.estimated_arrival_date}`
                    : shipment.delivery_city}
                </div>
                <div className="text-[11px] text-ink-muted">
                  Arrived NG:{' '}
                  {shipment.arrived_nigeria_at
                    ? formatDateTime(shipment.arrived_nigeria_at)
                    : 'In progress'}
                </div>
              </div>
            </div>
          </div>

          {/* Recorded Milestones */}
          <div className="bg-surface rounded-2xl border border-line p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold text-ink">
                Tracking checkpoints ({milestones.length})
              </h2>
            </div>
            {milestones.length === 0 ? (
              <p className="text-sm text-ink-muted">No tracking checkpoints recorded yet.</p>
            ) : (
              <ol className="space-y-3">
                {milestones.map((m) => (
                  <li
                    key={m.id}
                    className="p-4 rounded-xl bg-surface-soft border border-line flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          tone={ORDER_STATUS_META[m.stage].tone}
                          label={ORDER_STATUS_META[m.stage].label}
                        />
                        <span className="text-sm font-bold text-ink">{m.title}</span>
                      </div>
                      {m.summary && (
                        <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                          {m.summary}
                        </p>
                      )}
                    </div>
                    <span className="text-xs text-ink-muted flex-shrink-0">
                      {formatDateTime(m.occurred_at)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* Portal CTA for private photos & invoices */}
          <div className="bg-surface rounded-2xl border border-line p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-sm font-bold text-ink">
                Need dated inspection photos, Tax Invoice PDF, or order chat?
              </div>
              <p className="text-xs text-ink-muted">
                Sign in to your BesideShop portal to view private documents and message your sourcing officer directly.
              </p>
            </div>
            <LinkButton
              to={`/app/orders/${encodeURIComponent(shipment.reference)}`}
              variant="secondary"
              className="min-h-[40px] text-xs px-4 py-2"
            >
              Open full order in portal
            </LinkButton>
          </div>
        </div>
      )}

      <div className="text-center text-xs text-ink-muted">
        Questions about a shipment? Email{' '}
        <a href="mailto:sales@besideshop.org" className="font-semibold text-accent hover:underline">
          sales@besideshop.org
        </a>{' '}
        or{' '}
        <Link to="/app/sign-in" className="font-semibold text-accent hover:underline">
          sign in to your account
        </Link>
        .
      </div>
    </div>
  );
};
