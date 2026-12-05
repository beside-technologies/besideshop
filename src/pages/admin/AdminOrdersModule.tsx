import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  Landmark,
  Loader2,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  Upload,
  User,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { Button, LinkButton } from '../../components/ui/Button.tsx';
import { OrderChatPanel } from '../../components/portal/OrderChatPanel.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import {
  getOfficialOrderDocumentUrl,
  getSignedDownloadUrl,
  uploadPrivateAsset,
  validateClientFile,
} from '../../lib/storage.ts';
import { formatFileSize, formatMinorMoney } from '../../lib/requestValidation.ts';
import {
  ORDER_STATUS_META,
  PRICING_KIND_LABELS,
  QUOTE_LINE_TYPE_LABELS,
  SHIPPING_MODE_LABELS,
} from '../../lib/quoteValidation.ts';
import {
  computeOrderPaymentSummary,
  INVOICE_STATUS_META,
  PAYMENT_STATUS_META,
} from '../../lib/paymentValidation.ts';
import {
  EVIDENCE_KIND_LABELS,
  FULFILMENT_RECORDABLE_STAGES,
  SAMPLE_STATUS_META,
  buildWhatsAppMilestoneMessage,
  evidenceMetaSchema,
  milestoneFormSchema,
} from '../../lib/fulfilmentValidation.ts';
import { SOURCING_COUNTRIES } from '../../lib/sourcing.ts';
import { POPULAR_CARRIERS } from '../../lib/carrierTracking.ts';
import {
  buildNrsUblJsonPayload,
  nrsClearanceSchema,
  orderLogisticsSchema,
} from '../../lib/nrsInvoice.ts';
import type {
  EvidenceKind,
  EvidenceRow,
  InvoiceRow,
  OrderMilestoneRow,
  OrderRow,
  OrderStatus,
  PaymentAccountRow,
  PaymentRow,
  ProfileRow,
  ReceiptRow,
  SampleApprovalRow,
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

function nowDatetimeLocalValue(): string {
  const dt = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export const AdminOrdersPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');

  const ordersQuery = useQuery({
    queryKey: ['admin-orders'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const [{ data: orders, error: ordErr }, { data: profiles }] = await Promise.all([
        supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('profiles').select('id, full_name, email'),
      ]);

      if (ordErr) throw new Error(ordErr.message);

      const profileById = new Map<string, Pick<ProfileRow, 'id' | 'full_name' | 'email'>>();
      for (const p of (profiles as ProfileRow[]) ?? []) {
        profileById.set(p.id, p);
      }

      return {
        orders: (orders as OrderRow[]) ?? [],
        profileById,
      };
    },
  });

  const orders = ordersQuery.data?.orders ?? [];
  const profileById = ordersQuery.data?.profileById ?? new Map();
  const q = searchTerm.trim().toLowerCase();

  const filtered = orders.filter((ord) => {
    const cust = profileById.get(ord.user_id);
    const matchesQ =
      !q ||
      ord.reference.toLowerCase().includes(q) ||
      ord.delivery_city.toLowerCase().includes(q) ||
      (cust?.full_name ?? '').toLowerCase().includes(q) ||
      (cust?.email ?? '').toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'all' || ord.status === statusFilter;
    return matchesQ && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">Orders</h1>
          <p className="text-sm text-ink-muted mt-1">
            Accepted customer quotes, invoice snapshots, payment verification status, and fulfilment milestones.
          </p>
        </div>

        <Button
          variant="secondary"
          onClick={() => void ordersQuery.refetch()}
          className="self-start sm:self-auto"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Refresh</span>
        </Button>
      </div>

      <div className="bg-surface rounded-xl border border-line p-4 space-y-3">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search order reference, customer, or delivery city..."
            className="w-full min-h-[40px] pl-9 pr-3.5 py-2 text-sm bg-bg border border-line-strong rounded-xl text-ink placeholder:text-ink-muted/70"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              'all',
              'awaiting_payment',
              'payment_review',
              'paid',
              'purchasing',
              'sample_approval',
              'production',
              'origin_warehouse',
              'inspection',
              'shipping',
              'customs',
              'out_for_delivery',
              'delivered',
            ] as const
          ).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              aria-pressed={statusFilter === st}
              className={`px-3 py-1.5 min-h-[34px] rounded-xl font-semibold border transition-colors ${
                statusFilter === st
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-surface-soft text-ink border-line hover:bg-surface-subtle'
              }`}
            >
              {st === 'all' ? `All (${orders.length})` : ORDER_STATUS_META[st].label}
            </button>
          ))}
        </div>
      </div>

      {ordersQuery.isLoading ? (
        <LoadingState label="Loading orders..." />
      ) : ordersQuery.isError ? (
        <ErrorState
          title="Unable to load orders"
          description={
            ordersQuery.error instanceof Error ? ordersQuery.error.message : 'Please try again.'
          }
          onRetry={() => void ordersQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={orders.length === 0 ? 'No customer orders yet' : 'No matching orders'}
          description={
            orders.length === 0
              ? 'Orders are created automatically when a customer accepts a sent quotation.'
              : 'Clear your search or choose All statuses.'
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((ord) => {
            const meta = ORDER_STATUS_META[ord.status];
            const cust = profileById.get(ord.user_id);
            return (
              <button
                key={ord.id}
                type="button"
                onClick={() => navigate(`/admin/orders/${encodeURIComponent(ord.reference)}`)}
                className="w-full text-left bg-surface rounded-xl border border-line p-4 sm:p-5 hover:border-line-strong transition-colors flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Package className="w-4 h-4 text-accent" />
                    <span className="font-mono text-sm font-bold text-ink">{ord.reference}</span>
                    <StatusBadge tone={meta.tone} label={meta.label} />
                  </div>
                  <div className="text-xs text-ink-muted">
                    Customer:{' '}
                    <strong className="text-ink">
                      {cust?.full_name?.trim() || cust?.email || 'Account'}
                    </strong>{' '}
                    | {SHIPPING_MODE_LABELS[ord.shipping_mode]} | {ord.delivery_city} |{' '}
                    {formatDateTime(ord.created_at)}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="font-mono text-sm sm:text-base font-bold text-ink">
                    {formatMinorMoney(ord.snapshot_total_minor, ord.currency)}
                  </div>
                  <ChevronRight className="w-4 h-4 text-accent" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AdminOrderDetailPage: React.FC = () => {
  const { reference } = useParams();
  const { user, staffRole } = useAuth();
  const queryClient = useQueryClient();
  const evidenceFileRef = useRef<HTMLInputElement>(null);

  const canIssueInvoice = hasAdminPermission(staffRole, 'invoices:issue');
  const canManageFulfilment = hasAdminPermission(staffRole, 'orders:manage_fulfilment');
  const canReplyMessages = hasAdminPermission(staffRole, 'messages:reply');

  const [selectedAcctId, setSelectedAcctId] = useState<string>('');
  const [issuing, setIssuing] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Fulfilment milestone form state
  const [stage, setStage] = useState<
    | 'purchasing'
    | 'sample_approval'
    | 'production'
    | 'origin_warehouse'
    | 'inspection'
    | 'shipping'
    | 'customs'
    | 'out_for_delivery'
    | 'delivered'
    | 'disputed'
    | 'cancelled'
  >('purchasing');
  const [milestoneTitle, setMilestoneTitle] = useState(
    FULFILMENT_RECORDABLE_STAGES[0].defaultTitle
  );
  const [milestoneSummary, setMilestoneSummary] = useState('');
  const [isCustomProduction, setIsCustomProduction] = useState(false);
  const [isCustomerVisible, setIsCustomerVisible] = useState(true);
  const [sendMilestoneEmail, setSendMilestoneEmail] = useState(true);
  const [savingMilestone, setSavingMilestone] = useState(false);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);

  // Origin warehouse & freight tracking state
  const [originCountry, setOriginCountry] = useState('');
  const [warehouseLocation, setWarehouseLocation] = useState('');
  const [carrierName, setCarrierName] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [estimatedArrivalDate, setEstimatedArrivalDate] = useState('');
  const [savingLogistics, setSavingLogistics] = useState(false);

  // NRS IRN clearance editor state
  const [nrsInvoiceId, setNrsInvoiceId] = useState<string | null>(null);
  const [nrsIrnInput, setNrsIrnInput] = useState('');
  const [nrsCsidInput, setNrsCsidInput] = useState('');
  const [savingNrs, setSavingNrs] = useState(false);

  // Sample approval round state
  const [sampleRoundSummary, setSampleRoundSummary] = useState('');
  const [openingSampleRound, setOpeningSampleRound] = useState(false);

  // Dated evidence upload state
  const [evidenceKind, setEvidenceKind] = useState<EvidenceKind>('inspection_photo');
  const [evidenceCaption, setEvidenceCaption] = useState('');
  const [evidenceCapturedAt, setEvidenceCapturedAt] = useState(nowDatetimeLocalValue);
  const [evidenceMilestoneId, setEvidenceMilestoneId] = useState('');
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [evidenceProgress, setEvidenceProgress] = useState(0);

  const detailQuery = useQuery({
    queryKey: ['admin-order-detail', reference],
    enabled: Boolean(reference),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const { data: orderRow, error: ordErr } = await supabase
        .from('orders')
        .select('*')
        .eq('reference', reference ?? '')
        .maybeSingle();

      if (ordErr) throw new Error(ordErr.message);
      if (!orderRow) return null;

      const typedOrder = orderRow as OrderRow;

      const [
        { data: customer },
        { data: invoices },
        { data: payments },
        { data: receipts },
        { data: milestones },
        { data: evidence },
        { data: sampleApprovals },
        { data: accounts },
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', typedOrder.user_id).maybeSingle(),
        supabase
          .from('invoices')
          .select('*')
          .eq('order_id', typedOrder.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('payments')
          .select('*')
          .eq('order_id', typedOrder.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('receipts')
          .select('*')
          .eq('order_id', typedOrder.id)
          .order('issued_at', { ascending: false }),
        supabase
          .from('order_milestones')
          .select('*')
          .eq('order_id', typedOrder.id)
          .order('occurred_at', { ascending: false }),
        supabase
          .from('evidence')
          .select('*')
          .eq('order_id', typedOrder.id)
          .order('captured_at', { ascending: false }),
        supabase
          .from('sample_approvals')
          .select('*')
          .eq('order_id', typedOrder.id)
          .order('round_number', { ascending: false }),
        canIssueInvoice
          ? supabase
              .from('payment_accounts')
              .select('*')
              .eq('currency', typedOrder.currency)
              .eq('is_active', true)
              .order('is_default', { ascending: false })
          : Promise.resolve({ data: [] }),
      ]);

      return {
        order: typedOrder,
        customer: (customer as ProfileRow | null) ?? null,
        invoices: (invoices as InvoiceRow[]) ?? [],
        payments: (payments as PaymentRow[]) ?? [],
        receipts: (receipts as ReceiptRow[]) ?? [],
        milestones: (milestones as OrderMilestoneRow[]) ?? [],
        evidence: (evidence as EvidenceRow[]) ?? [],
        sampleApprovals: (sampleApprovals as SampleApprovalRow[]) ?? [],
        accounts: (accounts as PaymentAccountRow[]) ?? [],
      };
    },
  });

  const liveOrderId = detailQuery.data?.order.id;

  useEffect(() => {
    if (detailQuery.data?.order) {
      const ord = detailQuery.data.order;
      setIsCustomProduction(ord.is_custom_production);
      setOriginCountry(ord.origin_country ?? '');
      setWarehouseLocation(ord.origin_warehouse_location ?? '');
      setCarrierName(ord.carrier_name ?? '');
      setTrackingNumber(ord.tracking_number ?? '');
      setEstimatedArrivalDate(ord.estimated_arrival_date ?? '');
    }
  }, [detailQuery.data?.order]);

  useEffect(() => {
    if (!liveOrderId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-order-detail', reference] });
    };

    const channel = supabase
      .channel(`admin-order-live-${liveOrderId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `id=eq.${liveOrderId}` },
        refresh
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'order_milestones',
          filter: `order_id=eq.${liveOrderId}`,
        },
        refresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'evidence', filter: `order_id=eq.${liveOrderId}` },
        refresh
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'sample_approvals',
          filter: `order_id=eq.${liveOrderId}`,
        },
        refresh
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [liveOrderId, reference, queryClient]);

  const invalidateOrderQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-order-detail', reference] }),
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
    ]);
  };

  const handleIssueInvoice = async () => {
    if (!detailQuery.data?.order) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setIssuing(true);
    setFeedback(null);
    try {
      const { error } = await supabase.rpc('issue_order_invoice', {
        p_order_id: detailQuery.data.order.id,
        p_payment_account_id: selectedAcctId || null,
        p_due_hours: 72,
      });

      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }

      await invalidateOrderQueries();
      setFeedback({
        type: 'success',
        message: 'Official invoice issued with current settlement bank details and customer notified.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to issue invoice.',
      });
    } finally {
      setIssuing(false);
    }
  };

  const handleRecordMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailQuery.data?.order) return;

    setFeedback(null);
    const parsed = milestoneFormSchema.safeParse({
      stage,
      title: milestoneTitle,
      summary: milestoneSummary,
      isCustomerVisible,
      isCustomProduction,
      sendEmail: sendMilestoneEmail,
    });

    if (!parsed.success) {
      setFeedback({
        type: 'error',
        message: parsed.error.issues[0]?.message ?? 'Please check the milestone fields.',
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingMilestone(true);
    try {
      const { error } = await supabase.rpc('record_order_milestone', {
        p_order_id: detailQuery.data.order.id,
        p_stage: parsed.data.stage,
        p_title: parsed.data.title,
        p_summary: parsed.data.summary,
        p_is_customer_visible: parsed.data.isCustomerVisible,
        p_is_custom_production: parsed.data.isCustomProduction,
      });

      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }

      let emailNote = '';
      if (parsed.data.isCustomerVisible && parsed.data.sendEmail) {
        const { error: mailErr } = await supabase.functions.invoke('notify-milestone-event', {
          body: {
            orderId: detailQuery.data.order.id,
            stage: parsed.data.stage,
            title: parsed.data.title,
            summary: parsed.data.summary,
          },
        });
        emailNote = mailErr
          ? ' Milestone saved, but customer email could not be sent.'
          : ' Customer portal notification and email sent.';
      }

      setMilestoneSummary('');
      await invalidateOrderQueries();
      setFeedback({
        type: 'success',
        message: `Order updated to ${ORDER_STATUS_META[parsed.data.stage].label} and logged.${emailNote}`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save milestone.',
      });
    } finally {
      setSavingMilestone(false);
    }
  };

  const handleCopyWhatsAppUpdate = async () => {
    if (!detailQuery.data?.order) return;
    const text = buildWhatsAppMilestoneMessage({
      orderReference: detailQuery.data.order.reference,
      stageLabel: ORDER_STATUS_META[stage].label,
      title: milestoneTitle.trim() || ORDER_STATUS_META[stage].label,
      summary: milestoneSummary,
      deliveryCity: detailQuery.data.order.delivery_city,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWhatsApp(true);
      window.setTimeout(() => setCopiedWhatsApp(false), 2500);
    } catch {
      setFeedback({
        type: 'error',
        message: 'Clipboard access blocked by browser. Copy directly from the milestone summary.',
      });
    }
  };

  const handleOpenSampleRound = async () => {
    if (!detailQuery.data?.order) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setOpeningSampleRound(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.rpc('open_sample_approval_round', {
        p_order_id: detailQuery.data.order.id,
        p_summary: sampleRoundSummary,
      });

      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }

      const row = Array.isArray(data) ? data[0] : data;
      const roundNum = (row?.round_number as number | undefined) ?? 1;

      await supabase.functions.invoke('notify-milestone-event', {
        body: {
          orderId: detailQuery.data.order.id,
          stage: 'sample_approval',
          title: `Sample round ${roundNum} ready for your approval`,
          summary:
            sampleRoundSummary.trim() ||
            'Dated sample photos or videos are ready for your review in the BesideShop portal.',
        },
      });

      setSampleRoundSummary('');
      await invalidateOrderQueries();
      setFeedback({
        type: 'success',
        message: `Sample round ${roundNum} opened and customer notified by portal and email.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to open sample approval round.',
      });
    } finally {
      setOpeningSampleRound(false);
    }
  };

  const handleUploadEvidenceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (evidenceFileRef.current) evidenceFileRef.current.value = '';
    if (!file || !detailQuery.data?.order || !user?.id) return;

    setFeedback(null);
    const parsedMeta = evidenceMetaSchema.safeParse({
      kind: evidenceKind,
      caption: evidenceCaption,
      capturedAtIso: new Date(evidenceCapturedAt).toISOString(),
      milestoneId: evidenceMilestoneId || null,
    });

    if (!parsedMeta.success) {
      setFeedback({
        type: 'error',
        message: parsedMeta.error.issues[0]?.message ?? 'Invalid evidence details.',
      });
      return;
    }

    try {
      validateClientFile(file, 'inspection_evidence');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unsupported evidence file.',
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setUploadingEvidence(true);
    setEvidenceProgress(8);
    try {
      const uploaded = await uploadPrivateAsset({
        file,
        purpose: 'inspection_evidence',
        recordId: detailQuery.data.order.id,
        onProgress: (pct) => setEvidenceProgress(pct),
      });

      const { error: insErr } = await supabase.from('evidence').insert({
        order_id: detailQuery.data.order.id,
        milestone_id: parsedMeta.data.milestoneId,
        kind: parsedMeta.data.kind,
        caption: parsedMeta.data.caption || file.name,
        captured_at: parsedMeta.data.capturedAtIso,
        storage_provider: uploaded.storageProvider,
        cloudinary_public_id: uploaded.cloudinaryPublicId,
        cloudinary_resource_type: uploaded.cloudinaryResourceType,
        cloudinary_delivery_type: uploaded.cloudinaryDeliveryType,
        original_filename: uploaded.originalFilename,
        mime_type: uploaded.mimeType,
        byte_size: uploaded.byteSize,
        uploaded_by: user.id,
      });

      if (insErr) {
        throw new Error(insErr.message);
      }

      setEvidenceCaption('');
      setEvidenceCapturedAt(nowDatetimeLocalValue());
      await invalidateOrderQueries();
      setFeedback({
        type: 'success',
        message: `Uploaded dated ${EVIDENCE_KIND_LABELS[parsedMeta.data.kind].toLowerCase()} (${file.name}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Evidence upload failed.',
      });
    } finally {
      setUploadingEvidence(false);
      setEvidenceProgress(0);
    }
  };

  const handleSaveLogistics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailQuery.data?.order) return;

    setFeedback(null);
    const parsed = orderLogisticsSchema.safeParse({
      originCountry,
      originWarehouseLocation: warehouseLocation,
      carrierName,
      trackingNumber,
      estimatedArrivalDate,
    });
    if (!parsed.success) {
      setFeedback({
        type: 'error',
        message: parsed.error.issues[0]?.message ?? 'Please check logistics fields.',
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingLogistics(true);
    try {
      const { error } = await supabase.rpc('update_order_logistics', {
        p_order_id: detailQuery.data.order.id,
        p_origin_country: parsed.data.originCountry || null,
        p_origin_warehouse_location: parsed.data.originWarehouseLocation || null,
        p_carrier_name: parsed.data.carrierName || null,
        p_tracking_number: parsed.data.trackingNumber || null,
        p_estimated_arrival_date: parsed.data.estimatedArrivalDate || null,
      });
      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }

      await invalidateOrderQueries();
      setFeedback({
        type: 'success',
        message: 'Shipment warehouse, carrier, tracking number, and ETA updated on customer order page.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save shipment details.',
      });
    } finally {
      setSavingLogistics(false);
    }
  };

  const handleDownloadNrsJson = (inv: InvoiceRow) => {
    if (!detailQuery.data?.order) return;
    const payload = buildNrsUblJsonPayload(inv, detailQuery.data.order);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inv.invoice_number}-NRS-UBL.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveNrsClearance = async (invoiceId: string) => {
    setFeedback(null);
    const parsed = nrsClearanceSchema.safeParse({
      nrsIrn: nrsIrnInput,
      nrsCsid: nrsCsidInput,
      status: 'cleared',
    });
    if (!parsed.success) {
      setFeedback({
        type: 'error',
        message: parsed.error.issues[0]?.message ?? 'Enter a valid NRS IRN.',
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingNrs(true);
    try {
      const { error } = await supabase.rpc('record_invoice_nrs_clearance', {
        p_invoice_id: invoiceId,
        p_nrs_irn: parsed.data.nrsIrn,
        p_nrs_csid: parsed.data.nrsCsid,
        p_status: 'cleared',
      });
      if (error) {
        setFeedback({ type: 'error', message: error.message });
        return;
      }

      setNrsInvoiceId(null);
      setNrsIrnInput('');
      setNrsCsidInput('');
      await invalidateOrderQueries();
      setFeedback({
        type: 'success',
        message: 'NRS IRN clearance recorded. Next PDF download will include the official NRS IRN stamp.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save NRS clearance.',
      });
    } finally {
      setSavingNrs(false);
    }
  };

  const handleOpenOfficialDoc = async (kind: 'invoice' | 'receipt', id: string) => {
    setFeedback(null);
    setBusyDocId(`${kind}-${id}`);
    try {
      const { url } = await getOfficialOrderDocumentUrl({ kind, recordId: id, asAttachment: true });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : `Unable to download ${kind} PDF.`,
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleOpenSignedRecord = async (
    table: 'payments' | 'evidence',
    recordId: string,
    asAttachment = false
  ) => {
    setFeedback(null);
    setBusyDocId(`${table}-${recordId}`);
    try {
      const { url } = await getSignedDownloadUrl({
        table,
        recordId,
        asAttachment,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to open private file.',
      });
    } finally {
      setBusyDocId(null);
    }
  };

  if (detailQuery.isLoading) {
    return <LoadingState label={`Loading order ${reference || ''}...`} />;
  }

  if (detailQuery.isError) {
    return (
      <ErrorState
        title="Unable to load order"
        description={
          detailQuery.error instanceof Error ? detailQuery.error.message : 'Please try again.'
        }
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }

  if (!detailQuery.data) {
    return (
      <EmptyState
        title="Order not found"
        description={`No order found with reference ${reference || 'unknown'}.`}
        actionNode={
          <LinkButton to="/admin/orders" variant="primary">
            Back to orders
          </LinkButton>
        }
      />
    );
  }

  const {
    order,
    customer,
    invoices,
    payments,
    receipts,
    milestones,
    evidence,
    sampleApprovals,
    accounts,
  } = detailQuery.data;
  const meta = ORDER_STATUS_META[order.status];
  const summary = computeOrderPaymentSummary(order.snapshot_total_minor, payments);
  const isUnpaid = order.status === 'awaiting_payment' || order.status === 'payment_review';
  const hasPendingSample = sampleApprovals.some((s) => s.status === 'pending');

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/admin/orders"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to orders</span>
        </Link>

        <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <span className="font-mono text-xs font-bold text-ink-muted">{order.reference}</span>
            <h1 className="text-2xl font-bold text-ink tracking-tight">
              {formatMinorMoney(order.snapshot_total_minor, order.currency)}
            </h1>
            <p className="text-xs sm:text-sm text-ink-muted">
              {SHIPPING_MODE_LABELS[order.shipping_mode]} | {order.delivery_city}
              {order.delivery_address ? ` (${order.delivery_address})` : ''} | Created{' '}
              {formatDateTime(order.created_at)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              tone="neutral"
              label={order.is_custom_production ? 'Custom production' : 'Off-the-shelf'}
            />
            <StatusBadge tone={meta.tone} label={meta.label} />
          </div>
        </div>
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

      {/* Settlement Summary + Customer Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-surface rounded-xl border border-line p-5 space-y-3 text-sm">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">Customer</h2>
          </div>
          <div className="flex justify-between gap-2 pb-2 border-b border-line">
            <span className="text-ink-muted">Name</span>
            <span className="font-semibold text-ink">{customer?.full_name || 'Not set'}</span>
          </div>
          <div className="flex justify-between gap-2 pb-2 border-b border-line">
            <span className="text-ink-muted">Email</span>
            <span className="font-mono text-xs text-ink">{customer?.email || 'Unknown'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Phone</span>
            <span className="text-ink">{customer?.phone || 'Not set'}</span>
          </div>
        </div>

        <div className="lg:col-span-7 bg-surface rounded-xl border border-line p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold text-ink">Invoices & Settlement</h2>
            </div>
            <Link to="/admin/payments" className="text-xs font-semibold text-accent hover:underline">
              Open Finance Queue
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-surface-soft border border-line">
              <div className="text-ink-muted">Confirmed cleared</div>
              <div className="font-mono text-sm font-bold text-ink mt-0.5">
                {formatMinorMoney(summary.confirmedMinor, order.currency)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-surface-soft border border-line">
              <div className="text-ink-muted">Pending review</div>
              <div className="font-mono text-sm font-bold text-ink mt-0.5">
                {formatMinorMoney(summary.underReviewMinor, order.currency)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-surface-soft border border-line">
              <div className="text-ink-muted">Remaining balance</div>
              <div className="font-mono text-sm font-bold text-accent mt-0.5">
                {formatMinorMoney(summary.remainingMinor, order.currency)}
              </div>
            </div>
          </div>

          {canIssueInvoice && isUnpaid && (
            <div className="p-3.5 rounded-xl bg-surface-soft border border-line flex flex-col sm:flex-row sm:items-center gap-2.5">
              <select
                value={selectedAcctId}
                onChange={(e) => setSelectedAcctId(e.target.value)}
                disabled={issuing}
                className="flex-1 min-h-[38px] px-3 py-1.5 text-xs rounded-lg border border-line-strong bg-bg text-ink"
              >
                <option value="">Default active {order.currency} settlement account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} ({a.bank_name} - {a.account_number})
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="primary"
                disabled={issuing}
                onClick={() => void handleIssueInvoice()}
                className="min-h-[38px] text-xs px-3.5 py-1.5"
              >
                {issuing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                <span>{invoices.length > 0 ? 'Re-issue Invoice' : 'Issue Official Invoice'}</span>
              </Button>
            </div>
          )}

          {invoices.length > 0 && (
            <ul className="space-y-2 text-xs">
              {invoices.map((inv) => (
                <li
                  key={inv.id}
                  className="p-3 rounded-xl bg-surface-soft border border-line flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-mono font-bold text-ink">{inv.invoice_number}</span>{' '}
                    <StatusBadge
                      tone={INVOICE_STATUS_META[inv.status].tone}
                      label={INVOICE_STATUS_META[inv.status].label}
                    />{' '}
                    {inv.nrs_irn && (
                      <StatusBadge tone="success" label={`NRS IRN: ${inv.nrs_irn}`} />
                    )}
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      {inv.bank_name} | {inv.account_number} | {formatDateTime(inv.created_at)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busyDocId === `invoice-${inv.id}`}
                      onClick={() => void handleOpenOfficialDoc('invoice', inv.id)}
                      className="min-h-[32px] text-xs px-2.5 py-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => handleDownloadNrsJson(inv)}
                      className="min-h-[32px] text-xs px-2.5 py-1"
                    >
                      <span>NRS JSON</span>
                    </Button>
                    {canIssueInvoice && (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setNrsInvoiceId((prev) => (prev === inv.id ? null : inv.id));
                          setNrsIrnInput(inv.nrs_irn ?? '');
                          setNrsCsidInput(inv.nrs_csid ?? '');
                        }}
                        className="min-h-[32px] text-xs px-2.5 py-1"
                      >
                        <span>{inv.nrs_irn ? 'Edit IRN' : 'Record NRS IRN'}</span>
                      </Button>
                    )}
                  </div>
                  {nrsInvoiceId === inv.id && canIssueInvoice && (
                    <div className="w-full mt-2 pt-2 border-t border-line flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={nrsIrnInput}
                        onChange={(e) => setNrsIrnInput(e.target.value)}
                        placeholder="NRS Invoice Reference Number (IRN)"
                        className="flex-1 min-h-[34px] px-2.5 py-1 text-xs font-mono rounded-lg border border-line-strong bg-bg text-ink"
                      />
                      <input
                        type="text"
                        value={nrsCsidInput}
                        onChange={(e) => setNrsCsidInput(e.target.value)}
                        placeholder="CSID (optional)"
                        className="flex-1 min-h-[34px] px-2.5 py-1 text-xs font-mono rounded-lg border border-line-strong bg-bg text-ink"
                      />
                      <Button
                        type="button"
                        variant="primary"
                        disabled={savingNrs}
                        onClick={() => void handleSaveNrsClearance(inv.id)}
                        className="min-h-[34px] text-xs px-3 py-1"
                      >
                        {savingNrs ? 'Saving...' : 'Save IRN'}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Shipment & Origin Warehouse Logistics Tracking Editor */}
      {canManageFulfilment && (
        <form
          onSubmit={handleSaveLogistics}
          className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4"
          noValidate
        >
          <div>
            <h2 className="text-base font-bold text-ink">
              Origin warehouse & shipment tracking details
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Displayed live on the customer order tracker so customers know if cargo is at the overseas warehouse, in transit, or in Nigerian customs.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="space-y-1">
              <label htmlFor="log-country" className="text-[11px] font-semibold text-ink-muted block">
                Origin country
              </label>
              <select
                id="log-country"
                value={originCountry}
                onChange={(e) => setOriginCountry(e.target.value)}
                disabled={savingLogistics}
                className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-line-strong bg-bg text-ink"
              >
                <option value="">Select country</option>
                {SOURCING_COUNTRIES.map((country) => (
                  <option key={country} value={country}>
                    {country}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="log-hub" className="text-[11px] font-semibold text-ink-muted block">
                Origin warehouse hub
              </label>
              <input
                id="log-hub"
                type="text"
                value={warehouseLocation}
                onChange={(e) => setWarehouseLocation(e.target.value)}
                disabled={savingLogistics}
                placeholder="e.g. Guangzhou Hub"
                className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-line-strong bg-bg text-ink"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="log-carrier" className="text-[11px] font-semibold text-ink-muted block">
                Carrier / Freight line
              </label>
              <input
                id="log-carrier"
                type="text"
                list="carrier-suggestions"
                value={carrierName}
                onChange={(e) => setCarrierName(e.target.value)}
                disabled={savingLogistics}
                placeholder="e.g. DHL Express, FedEx, Ethiopian Cargo"
                className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-line-strong bg-bg text-ink"
              />
              <datalist id="carrier-suggestions">
                {POPULAR_CARRIERS.map((carrier) => (
                  <option key={carrier} value={carrier} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1">
              <label htmlFor="log-tracking" className="text-[11px] font-semibold text-ink-muted block">
                AWB / B/L / Tracking #
              </label>
              <input
                id="log-tracking"
                type="text"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                disabled={savingLogistics}
                placeholder="e.g. AWB-071-882910"
                className="w-full min-h-[40px] px-3 py-2 text-xs font-mono rounded-xl border border-line-strong bg-bg text-ink"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="log-eta" className="text-[11px] font-semibold text-ink-muted block">
                Estimated arrival (ETA)
              </label>
              <input
                id="log-eta"
                type="date"
                value={estimatedArrivalDate}
                onChange={(e) => setEstimatedArrivalDate(e.target.value)}
                disabled={savingLogistics}
                className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-line-strong bg-bg text-ink"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="secondary" disabled={savingLogistics} className="min-h-[38px] text-xs px-4 py-1.5">
              {savingLogistics ? 'Saving tracking...' : 'Save logistics tracking'}
            </Button>
          </div>
        </form>
      )}

      {/* Fulfilment Stage Controls + Sample Approval Rounds */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold text-ink">Record fulfilment milestone</h2>
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleCopyWhatsAppUpdate()}
              className="min-h-[34px] text-xs px-3 py-1"
            >
              {copiedWhatsApp ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copied for WhatsApp</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy WhatsApp update</span>
                </>
              )}
            </Button>
          </div>

          {!canManageFulfilment ? (
            <p className="text-sm text-ink-muted">
              Your staff role has read-only access to order fulfilment stages. Owner, Operations Admin, or Sourcing Agent roles update milestones.
            </p>
          ) : (
            <form onSubmit={handleRecordMilestone} className="space-y-4" noValidate>
              {isUnpaid && (
                <div className="status-warning rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed">
                  Cleared payment has not been confirmed by Finance yet. Fulfilment stages (Purchasing through Delivered) are locked until payment is verified.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="ms-stage" className="text-xs font-semibold text-ink block">
                    Next stage
                  </label>
                  <select
                    id="ms-stage"
                    value={stage}
                    onChange={(e) => {
                      const nextStage = e.target.value as typeof stage;
                      setStage(nextStage);
                      const def = FULFILMENT_RECORDABLE_STAGES.find((s) => s.stage === nextStage);
                      if (def) setMilestoneTitle(def.defaultTitle);
                    }}
                    disabled={savingMilestone}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                  >
                    {FULFILMENT_RECORDABLE_STAGES.map((opt) => (
                      <option key={opt.stage} value={opt.stage}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ms-title" className="text-xs font-semibold text-ink block">
                    Headline shown on timeline
                  </label>
                  <input
                    id="ms-title"
                    type="text"
                    value={milestoneTitle}
                    onChange={(e) => setMilestoneTitle(e.target.value)}
                    disabled={savingMilestone}
                    required
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ms-summary" className="text-xs font-semibold text-ink block">
                  Details & tracking notes
                </label>
                <textarea
                  id="ms-summary"
                  rows={3}
                  value={milestoneSummary}
                  onChange={(e) => setMilestoneSummary(e.target.value)}
                  disabled={savingMilestone}
                  placeholder="Share supplier confirmation, inspection findings, flight/vessel schedule, or delivery contact details."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-ink">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCustomProduction}
                    onChange={(e) => setIsCustomProduction(e.target.checked)}
                    disabled={savingMilestone}
                    className="rounded border-line-strong"
                  />
                  <span>Custom production (include Sample & Production stages)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCustomerVisible}
                    onChange={(e) => setIsCustomerVisible(e.target.checked)}
                    disabled={savingMilestone}
                    className="rounded border-line-strong"
                  />
                  <span>Visible to customer</span>
                </label>
                {isCustomerVisible && (
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendMilestoneEmail}
                      onChange={(e) => setSendMilestoneEmail(e.target.checked)}
                      disabled={savingMilestone}
                      className="rounded border-line-strong"
                    />
                    <span>Send customer email</span>
                  </label>
                )}
              </div>

              <div className="flex justify-end">
                <Button type="submit" variant="primary" disabled={savingMilestone}>
                  {savingMilestone ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Saving milestone...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Record milestone</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </div>

        {/* Sample Approval Rounds */}
        <div className="lg:col-span-5 bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">
              Sample approval rounds ({sampleApprovals.length})
            </h2>
          </div>

          {canManageFulfilment && !isUnpaid && order.status !== 'cancelled' && order.status !== 'delivered' && (
            <div className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-2.5">
              <div className="text-xs font-semibold text-ink">
                Open a customer sample approval round
              </div>
              <textarea
                rows={2}
                value={sampleRoundSummary}
                onChange={(e) => setSampleRoundSummary(e.target.value)}
                disabled={openingSampleRound || hasPendingSample}
                placeholder="Optional note for customer (upload dated sample photos or videos below too)."
                className="w-full px-3 py-2 text-xs rounded-lg border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
              <Button
                type="button"
                variant="secondary"
                disabled={openingSampleRound || hasPendingSample}
                onClick={() => void handleOpenSampleRound()}
                className="w-full min-h-[38px] text-xs"
              >
                {openingSampleRound ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Opening round...</span>
                  </>
                ) : hasPendingSample ? (
                  <span>Awaiting customer decision on current round</span>
                ) : (
                  <span>Open sample round {sampleApprovals.length + 1}</span>
                )}
              </Button>
            </div>
          )}

          {sampleApprovals.length === 0 ? (
            <p className="text-xs sm:text-sm text-ink-muted">
              No sample rounds opened. Off-the-shelf orders skip sample approval cleanly.
            </p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {sampleApprovals.map((sa) => {
                const sMeta = SAMPLE_STATUS_META[sa.status];
                return (
                  <li
                    key={sa.id}
                    className="p-3 rounded-xl bg-surface-soft border border-line space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-ink">Round {sa.round_number}</span>
                      <StatusBadge tone={sMeta.tone} label={sMeta.label} />
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      Opened {formatDateTime(sa.created_at)}
                      {sa.decided_at ? ` | Decided ${formatDateTime(sa.decided_at)}` : ''}
                    </div>
                    {sa.customer_notes && (
                      <p className="text-xs text-ink bg-surface rounded-lg border border-line p-2 whitespace-pre-wrap">
                        Customer note: {sa.customer_notes}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Dated Inspection, Sample & Delivery Proof Evidence */}
      <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">
              Dated inspection photos, videos & delivery proof ({evidence.length})
            </h2>
          </div>
        </div>

        {canManageFulfilment && (
          <div className="p-4 rounded-xl bg-surface-soft border border-line space-y-3.5">
            <div className="text-xs font-bold text-ink">
              Upload new dated evidence (JPG, PNG, WEBP, MP4, MOV, PDF up to 50 MB)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label htmlFor="ev-kind" className="text-[11px] font-semibold text-ink-muted block">
                  Evidence type
                </label>
                <select
                  id="ev-kind"
                  value={evidenceKind}
                  onChange={(e) => setEvidenceKind(e.target.value as EvidenceKind)}
                  disabled={uploadingEvidence}
                  className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-line-strong bg-bg text-ink"
                >
                  {(Object.keys(EVIDENCE_KIND_LABELS) as EvidenceKind[]).map((k) => (
                    <option key={k} value={k}>
                      {EVIDENCE_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="ev-date" className="text-[11px] font-semibold text-ink-muted block">
                  Captured date & time
                </label>
                <input
                  id="ev-date"
                  type="datetime-local"
                  value={evidenceCapturedAt}
                  onChange={(e) => setEvidenceCapturedAt(e.target.value)}
                  disabled={uploadingEvidence}
                  className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-line-strong bg-bg text-ink"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="ev-ms" className="text-[11px] font-semibold text-ink-muted block">
                  Link to milestone (optional)
                </label>
                <select
                  id="ev-ms"
                  value={evidenceMilestoneId}
                  onChange={(e) => setEvidenceMilestoneId(e.target.value)}
                  disabled={uploadingEvidence}
                  className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-line-strong bg-bg text-ink"
                >
                  <option value="">General order evidence</option>
                  {milestones.map((m) => (
                    <option key={m.id} value={m.id}>
                      {ORDER_STATUS_META[m.stage].label}: {m.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                type="text"
                value={evidenceCaption}
                onChange={(e) => setEvidenceCaption(e.target.value)}
                disabled={uploadingEvidence}
                placeholder="Caption shown to customer (e.g., 12 cartons verified and sealed at Guangzhou warehouse)"
                className="flex-1 min-h-[40px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
              <input
                ref={evidenceFileRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.mp4,.mov,.pdf,image/jpeg,image/png,image/webp,video/mp4,video/quicktime,application/pdf"
                onChange={handleUploadEvidenceFile}
                className="hidden"
              />
              <Button
                type="button"
                variant="primary"
                disabled={uploadingEvidence}
                onClick={() => evidenceFileRef.current?.click()}
                className="min-h-[40px] text-xs px-4 py-2 flex-shrink-0"
              >
                {uploadingEvidence ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Uploading ({evidenceProgress}%)...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>Choose & Upload File</span>
                  </>
                )}
              </Button>
            </div>

            {uploadingEvidence && (
              <div className="h-1.5 w-full bg-surface-subtle rounded-xl overflow-hidden">
                <div
                  className="h-full bg-brand transition-[width] duration-200"
                  style={{ width: `${evidenceProgress}%` }}
                />
              </div>
            )}
          </div>
        )}

        {evidence.length === 0 ? (
          <p className="text-sm text-ink-muted">No dated evidence files uploaded for this order yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {evidence.map((ev) => {
              const isBusy = busyDocId === `evidence-${ev.id}`;
              const isVideo = ev.cloudinary_resource_type === 'video';
              return (
                <div
                  key={ev.id}
                  className="p-3.5 rounded-xl bg-surface-soft border border-line flex flex-col justify-between gap-3 text-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge tone="info" label={EVIDENCE_KIND_LABELS[ev.kind]} />
                      <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                        {isVideo ? <Film className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                        <span>{formatFileSize(ev.byte_size)}</span>
                      </span>
                    </div>
                    <div className="font-bold text-ink">{ev.caption || ev.original_filename}</div>
                    <div className="text-[11px] text-ink-muted">
                      Captured {formatDateTime(ev.captured_at)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-line">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() => void handleOpenSignedRecord('evidence', ev.id, false)}
                      className="flex-1 min-h-[32px] text-xs px-2.5 py-1"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ExternalLink className="w-3.5 h-3.5" />
                      )}
                      <span>View</span>
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() => void handleOpenSignedRecord('evidence', ev.id, true)}
                      aria-label={`Download ${ev.original_filename}`}
                      className="min-h-[32px] text-xs px-2.5 py-1"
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

      {/* Realtime Order Conversation */}
      <OrderChatPanel
        orderId={order.id}
        threadReference={order.reference}
        ownerUserId={order.user_id}
        organizationId={order.organization_id}
        isStaffView={true}
        canSend={canReplyMessages}
        heading="Order conversation with customer"
      />

      {/* Payment Proofs & Receipts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-surface rounded-xl border border-line p-5 space-y-3">
          <h2 className="text-base font-bold text-ink">Payment proofs ({payments.length})</h2>
          {payments.length === 0 ? (
            <p className="text-sm text-ink-muted">No payment proofs uploaded yet.</p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {payments.map((p) => {
                const pMeta = PAYMENT_STATUS_META[p.status];
                return (
                  <li
                    key={p.id}
                    className="p-3 rounded-xl bg-surface-soft border border-line flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-ink">
                          {formatMinorMoney(p.submitted_amount_minor, p.currency)}
                        </span>
                        <StatusBadge tone={pMeta.tone} label={pMeta.label} />
                      </div>
                      <div className="text-[11px] text-ink-muted mt-0.5">
                        Ref: {p.transfer_reference || 'None'} | {formatDateTime(p.created_at)}
                      </div>
                    </div>
                    {p.proof_cloudinary_public_id && (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busyDocId === `payments-${p.id}`}
                        onClick={() => void handleOpenSignedRecord('payments', p.id, false)}
                        className="min-h-[32px] text-xs px-2.5 py-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Proof</span>
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="bg-surface rounded-xl border border-line p-5 space-y-3">
          <h2 className="text-base font-bold text-ink">Official receipts ({receipts.length})</h2>
          {receipts.length === 0 ? (
            <p className="text-sm text-ink-muted">
              Official receipts appear automatically once Finance confirms cleared payment.
            </p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {receipts.map((rec) => (
                <li
                  key={rec.id}
                  className="p-3 rounded-xl bg-surface-soft border border-line flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-mono font-bold text-ink">{rec.receipt_number}</div>
                    <div className="text-[11px] text-ink-muted">
                      {formatMinorMoney(rec.amount_minor, rec.currency)} | Issued{' '}
                      {formatDateTime(rec.issued_at)}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busyDocId === `receipt-${rec.id}`}
                    onClick={() => void handleOpenOfficialDoc('receipt', rec.id)}
                    className="min-h-[32px] text-xs px-2.5 py-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Frozen Accepted Snapshot & Milestone History */}
      <div className="bg-surface rounded-xl border border-line overflow-hidden">
        <div className="p-5 border-b border-line flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">Frozen accepted quotation lines</h2>
          <span className="font-mono text-sm font-bold text-ink">
            {formatMinorMoney(order.snapshot_total_minor, order.currency)}
          </span>
        </div>
        <div className="divide-y divide-line">
          {(order.snapshot_lines ?? []).map((line, idx) => (
            <div
              key={`${line.label}-${idx}`}
              className="p-4 flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-ink">{line.label}</span>
                  <StatusBadge
                    tone={PRICING_KIND_LABELS[line.pricing_kind].tone}
                    label={PRICING_KIND_LABELS[line.pricing_kind].label}
                  />
                </div>
                <div className="text-xs text-ink-muted">
                  {QUOTE_LINE_TYPE_LABELS[line.line_type]}
                  {line.notes ? ` | ${line.notes}` : ''}
                </div>
              </div>
              <span className="font-mono font-bold text-ink">
                {formatMinorMoney(line.amount_minor, line.currency)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-surface rounded-xl border border-line p-5 space-y-3">
        <h2 className="text-base font-bold text-ink">Recorded milestones ({milestones.length})</h2>
        {milestones.length === 0 ? (
          <p className="text-sm text-ink-muted">No milestones recorded yet.</p>
        ) : (
          <ol className="space-y-2.5">
            {milestones.map((m) => (
              <li
                key={m.id}
                className="p-3.5 rounded-xl bg-surface-soft border border-line flex flex-wrap items-start justify-between gap-2 text-xs sm:text-sm"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      tone={ORDER_STATUS_META[m.stage].tone}
                      label={ORDER_STATUS_META[m.stage].label}
                    />
                    <span className="font-bold text-ink">{m.title}</span>
                    {!m.is_customer_visible && (
                      <StatusBadge tone="neutral" label="Internal only" />
                    )}
                  </div>
                  {m.summary && <div className="text-xs text-ink-muted">{m.summary}</div>}
                </div>
                <span className="text-xs text-ink-muted flex-shrink-0">
                  {formatDateTime(m.occurred_at)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
};
