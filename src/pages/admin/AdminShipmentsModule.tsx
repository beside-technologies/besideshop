import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Anchor,
  Calculator,
  CheckCircle2,
  Clock,
  FileCheck2,
  Loader2,
  Package,
  Plane,
  Plus,
  RefreshCw,
  Search,
  Send,
  Ship,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { formatMinorMoney } from '../../lib/requestValidation.ts';
import {
  ALLOCATION_DRIVER_LABELS,
  MASTER_SHIPMENT_STAGES,
  SHIPPING_MODE_LABELS,
  computeImportClearanceChecklist,
  computeShipmentDemurrageStatus,
  previewLandedCostApportionment,
} from '../../lib/erpLogisticsLedger.ts';
import type {
  LandedCostDriver,
  MasterShipmentMode,
  MasterShipmentRow,
  MasterShipmentStatus,
  OrderRow,
  RegulatoryClearanceStatus,
  ShipmentOrderAllocationRow,
} from '../../lib/database.types.ts';

function parseNairaInputToMinor(raw: string): number {
  const cleaned = raw.replace(/[^\d.]/g, '');
  const n = Number.parseFloat(cleaned);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

function formatCbmMilli(milli: number): string {
  return `${(milli / 1000).toFixed(3)} CBM`;
}

function formatWeightGrams(grams: number): string {
  return `${(grams / 1000).toFixed(1)} kg`;
}

function statusBadgeTone(
  status: MasterShipmentStatus
): 'neutral' | 'info' | 'warning' | 'success' | 'danger' {
  if (status === 'delivered' || status === 'released') return 'success';
  if (status === 'arrived_nigeria' || status === 'customs_clearance') return 'warning';
  if (status === 'departed_origin' || status === 'in_transit') return 'info';
  return 'neutral';
}

function stageLabel(status: MasterShipmentStatus): string {
  return MASTER_SHIPMENT_STAGES.find((s) => s.id === status)?.label ?? status;
}

export const AdminShipmentsPage: React.FC = () => {
  const { user, staffRole } = useAuth();
  const queryClient = useQueryClient();
  const canManage = hasAdminPermission(staffRole, 'shipments:manage');

  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<'all' | 'active' | 'at_port' | 'done'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'allocations' | 'clearance'>('allocations');

  // Create shipment modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newMode, setNewMode] = useState<MasterShipmentMode>('sea_lcl');
  const [newOriginCountry, setNewOriginCountry] = useState('China');
  const [newOriginHub, setNewOriginHub] = useState('');
  const [newDestPort, setNewDestPort] = useState('Lagos');
  const [newCarrier, setNewCarrier] = useState('');
  const [newVessel, setNewVessel] = useState('');
  const [newAwb, setNewAwb] = useState('');
  const [newContainer, setNewContainer] = useState('');
  const [newEtd, setNewEtd] = useState('');
  const [newEta, setNewEta] = useState('');
  const [newTerminal, setNewTerminal] = useState('');
  const [newTermFreeDays, setNewTermFreeDays] = useState('3');
  const [newDetFreeDays, setNewDetFreeDays] = useState('7');
  const [savingNew, setSavingNew] = useState(false);

  // Stage broadcast state
  const [nextStage, setNextStage] = useState<MasterShipmentStatus>('in_transit');
  const [broadcastNote, setBroadcastNote] = useState('');
  const [broadcastOrders, setBroadcastOrders] = useState(true);
  const [advancingStage, setAdvancingStage] = useState(false);

  // Attach order form
  const [attachOrderId, setAttachOrderId] = useState('');
  const [attachCbmText, setAttachCbmText] = useState('1.000');
  const [attachWeightKgText, setAttachWeightKgText] = useState('100');
  const [attachFobNairaText, setAttachFobNairaText] = useState('0');
  const [attachHsCode, setAttachHsCode] = useState('');
  const [attachingOrder, setAttachingOrder] = useState(false);

  // Pool editing state (initialized when opening a shipment)
  const [freightPoolText, setFreightPoolText] = useState('0');
  const [dutyPoolText, setDutyPoolText] = useState('0');
  const [freightDriver, setFreightDriver] = useState<LandedCostDriver>('cbm');
  const [dutyDriver, setDutyDriver] = useState<LandedCostDriver>('fob_value');
  const [apportioning, setApportioning] = useState(false);

  // Clearance editing state
  const [editFormM, setEditFormM] = useState('');
  const [editPaar, setEditPaar] = useState('');
  const [editSgd, setEditSgd] = useState('');
  const [editTerminal, setEditTerminal] = useState('');
  const [editBerthDate, setEditBerthDate] = useState('');
  const [editTermDays, setEditTermDays] = useState('3');
  const [editDetDays, setEditDetDays] = useState('7');
  const [editHsVerified, setEditHsVerified] = useState(false);
  const [editCcvoReady, setEditCcvoReady] = useState(false);
  const [editMarineIns, setEditMarineIns] = useState(false);
  const [editSoncap, setEditSoncap] = useState<RegulatoryClearanceStatus>('not_required');
  const [editNafdac, setEditNafdac] = useState<RegulatoryClearanceStatus>('not_required');
  const [editNotes, setEditNotes] = useState('');
  const [savingClearance, setSavingClearance] = useState(false);

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const shipmentsQuery = useQuery({
    queryKey: ['admin-master-shipments'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client is not configured.');

      const [shipRes, allocRes, ordRes] = await Promise.all([
        supabase
          .from('master_shipments')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('shipment_order_allocations')
          .select('*')
          .order('created_at', { ascending: true })
          .limit(1000),
        supabase
          .from('orders')
          .select('id, reference, status, currency, snapshot_total_minor, delivery_city, created_at')
          .neq('status', 'cancelled')
          .order('created_at', { ascending: false })
          .limit(300),
      ]);

      const needsMigration = Boolean(
        shipRes.error &&
          /relation .*master_shipments.* does not exist|schema cache/i.test(shipRes.error.message)
      );

      if (needsMigration) {
        return {
          needsMigration: true,
          shipments: [] as MasterShipmentRow[],
          allocations: [] as ShipmentOrderAllocationRow[],
          orders: (ordRes.data as OrderRow[]) ?? [],
        };
      }

      if (shipRes.error) throw new Error(shipRes.error.message);
      if (allocRes.error) throw new Error(allocRes.error.message);
      if (ordRes.error) throw new Error(ordRes.error.message);

      return {
        needsMigration: false,
        shipments: (shipRes.data as MasterShipmentRow[]) ?? [],
        allocations: (allocRes.data as ShipmentOrderAllocationRow[]) ?? [],
        orders: (ordRes.data as OrderRow[]) ?? [],
      };
    },
  });

  const shipments = shipmentsQuery.data?.shipments ?? [];
  const allocations = shipmentsQuery.data?.allocations ?? [];
  const orders = shipmentsQuery.data?.orders ?? [];
  const needsMigration = shipmentsQuery.data?.needsMigration ?? false;

  const orderById = useMemo(() => {
    const map = new Map<string, OrderRow>();
    for (const o of orders) map.set(o.id, o);
    return map;
  }, [orders]);

  const allocationsByShipment = useMemo(() => {
    const map = new Map<string, ShipmentOrderAllocationRow[]>();
    for (const a of allocations) {
      const list = map.get(a.shipment_id) ?? [];
      list.push(a);
      map.set(a.shipment_id, list);
    }
    return map;
  }, [allocations]);

  const selectedShipment = useMemo(
    () => shipments.find((s) => s.id === selectedId) ?? null,
    [shipments, selectedId]
  );

  const selectedAllocations = useMemo(
    () => (selectedShipment ? allocationsByShipment.get(selectedShipment.id) ?? [] : []),
    [allocationsByShipment, selectedShipment]
  );

  const openInspector = (ship: MasterShipmentRow) => {
    setSelectedId(ship.id);
    setDrawerTab('allocations');
    setFeedback(null);
    const curIdx = MASTER_SHIPMENT_STAGES.findIndex((s) => s.id === ship.status);
    const defaultNext =
      MASTER_SHIPMENT_STAGES[Math.min(MASTER_SHIPMENT_STAGES.length - 1, Math.max(0, curIdx + 1))]
        ?.id ?? ship.status;
    setNextStage(defaultNext);
    setBroadcastNote('');
    setBroadcastOrders(true);
    setFreightPoolText(String((ship.freight_pool_ngn_minor / 100).toFixed(2)));
    setDutyPoolText(String((ship.duty_clearing_pool_ngn_minor / 100).toFixed(2)));
    setFreightDriver(ship.freight_allocation_driver);
    setDutyDriver(ship.duty_allocation_driver);
    setEditFormM(ship.form_m_number);
    setEditPaar(ship.paar_number);
    setEditSgd(ship.customs_sgd_number);
    setEditTerminal(ship.terminal_name);
    setEditBerthDate(ship.berth_arrival_at ? ship.berth_arrival_at.slice(0, 10) : '');
    setEditTermDays(String(ship.terminal_free_days));
    setEditDetDays(String(ship.detention_free_days));
    setEditHsVerified(ship.hs_codes_verified);
    setEditCcvoReady(ship.ccvo_ready);
    setEditMarineIns(ship.marine_insurance_ready);
    setEditSoncap(ship.soncap_status);
    setEditNafdac(ship.nafdac_status);
    setEditNotes(ship.notes);
  };

  const kpis = useMemo(() => {
    let activeCount = 0;
    let atPortCount = 0;
    let demurrageAlertCount = 0;
    let totalLandedPoolMinor = 0;

    for (const s of shipments) {
      if (s.status !== 'delivered') activeCount += 1;
      if (s.status === 'arrived_nigeria' || s.status === 'customs_clearance') atPortCount += 1;
      const dem = computeShipmentDemurrageStatus(s);
      if (dem.needsAlert) demurrageAlertCount += 1;
      totalLandedPoolMinor += s.freight_pool_ngn_minor + s.duty_clearing_pool_ngn_minor;
    }

    return {
      activeCount,
      atPortCount,
      demurrageAlertCount,
      linkedOrdersCount: allocations.length,
      totalLandedPoolMinor,
    };
  }, [allocations.length, shipments]);

  const filteredShipments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shipments.filter((s) => {
      if (stageFilter === 'active' && (s.status === 'released' || s.status === 'delivered')) {
        return false;
      }
      if (
        stageFilter === 'at_port' &&
        s.status !== 'arrived_nigeria' &&
        s.status !== 'customs_clearance'
      ) {
        return false;
      }
      if (stageFilter === 'done' && s.status !== 'released' && s.status !== 'delivered') {
        return false;
      }
      if (!q) return true;
      return `${s.reference} ${s.title} ${s.carrier_name} ${s.master_bill_or_awb} ${s.container_number} ${s.form_m_number} ${s.paar_number} ${s.origin_country}`
        .toLowerCase()
        .includes(q);
    });
  }, [search, shipments, stageFilter]);

  const attachableOrders = useMemo(() => {
    const attached = new Set(selectedAllocations.map((a) => a.order_id));
    return orders.filter((o) => !attached.has(o.id));
  }, [orders, selectedAllocations]);

  const livePreviewMap = useMemo(() => {
    if (!selectedShipment || selectedAllocations.length === 0) return new Map<string, number>();
    const preview = previewLandedCostApportionment(
      {
        freight_pool_ngn_minor: parseNairaInputToMinor(freightPoolText),
        duty_clearing_pool_ngn_minor: parseNairaInputToMinor(dutyPoolText),
        freight_allocation_driver: freightDriver,
        duty_allocation_driver: dutyDriver,
      },
      selectedAllocations
    );
    const map = new Map<string, number>();
    for (const row of preview) map.set(row.id, row.allocated_total_ngn_minor);
    return map;
  }, [dutyDriver, dutyPoolText, freightDriver, freightPoolText, selectedAllocations, selectedShipment]);

  const handleCreateShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newTitle.trim().length < 3) {
      setFeedback({ tone: 'danger', text: 'Enter a shipment title (at least 3 characters).' });
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingNew(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase
        .from('master_shipments')
        .insert({
          title: newTitle.trim(),
          shipping_mode: newMode,
          origin_country: newOriginCountry.trim(),
          origin_port_or_hub: newOriginHub.trim(),
          destination_port: newDestPort.trim() || 'Lagos',
          carrier_name: newCarrier.trim(),
          vessel_or_flight: newVessel.trim(),
          master_bill_or_awb: newAwb.trim(),
          container_number: newContainer.trim(),
          etd_date: newEtd || null,
          eta_date: newEta || null,
          terminal_name: newTerminal.trim(),
          terminal_free_days: Math.max(0, Math.min(60, Number.parseInt(newTermFreeDays, 10) || 3)),
          detention_free_days: Math.max(0, Math.min(90, Number.parseInt(newDetFreeDays, 10) || 7)),
          created_by: user?.id ?? null,
        })
        .select('*')
        .single();

      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['admin-master-shipments'] });
      setCreateOpen(false);
      setNewTitle('');
      setNewOriginHub('');
      setNewCarrier('');
      setNewVessel('');
      setNewAwb('');
      setNewContainer('');
      setNewEtd('');
      setNewEta('');
      setNewTerminal('');
      if (data) openInspector(data as MasterShipmentRow);
      setFeedback({
        tone: 'success',
        text: `Master shipment ${(data as MasterShipmentRow)?.reference ?? ''} created.`,
      });
    } finally {
      setSavingNew(false);
    }
  };

  const handleAdvanceStage = async () => {
    if (!selectedShipment) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setAdvancingStage(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.rpc('advance_master_shipment_stage', {
        p_shipment_id: selectedShipment.id,
        p_new_status: nextStage,
        p_milestone_summary: broadcastNote.trim(),
        p_broadcast_to_orders: broadcastOrders,
      });

      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }

      const updatedCount =
        (data as { orders_updated?: number } | null)?.orders_updated ?? 0;

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-master-shipments'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
      ]);
      setBroadcastNote('');
      setFeedback({
        tone: 'success',
        text: `Shipment moved to ${stageLabel(nextStage)}. Broadcasted milestone to ${updatedCount} linked customer ${updatedCount === 1 ? 'order' : 'orders'}.`,
      });
    } finally {
      setAdvancingStage(false);
    }
  };

  const handleAttachOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShipment || !attachOrderId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const cbmVal = Number.parseFloat(attachCbmText) || 0;
    const kgVal = Number.parseFloat(attachWeightKgText) || 0;
    const fobMinor = parseNairaInputToMinor(attachFobNairaText);

    setAttachingOrder(true);
    setFeedback(null);
    try {
      const { error } = await supabase.from('shipment_order_allocations').insert({
        shipment_id: selectedShipment.id,
        order_id: attachOrderId,
        cbm_milli: Math.max(0, Math.round(cbmVal * 1000)),
        weight_grams: Math.max(0, Math.round(kgVal * 1000)),
        fob_value_ngn_minor: fobMinor,
        hs_code: attachHsCode.trim(),
      });

      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['admin-master-shipments'] });
      setAttachOrderId('');
      setAttachCbmText('1.000');
      setAttachWeightKgText('100');
      setAttachFobNairaText('0');
      setAttachHsCode('');
      setFeedback({
        tone: 'success',
        text: 'Order attached to consolidated shipment. Click Apportion Landed Costs to recalculate exact shares.',
      });
    } finally {
      setAttachingOrder(false);
    }
  };

  const handleRemoveAllocation = async (allocationId: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase
      .from('shipment_order_allocations')
      .delete()
      .eq('id', allocationId);
    if (error) {
      setFeedback({ tone: 'danger', text: error.message });
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ['admin-master-shipments'] });
  };

  const handleSavePoolsAndApportion = async () => {
    if (!selectedShipment) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setApportioning(true);
    setFeedback(null);
    try {
      const { error: updErr } = await supabase
        .from('master_shipments')
        .update({
          freight_pool_ngn_minor: parseNairaInputToMinor(freightPoolText),
          duty_clearing_pool_ngn_minor: parseNairaInputToMinor(dutyPoolText),
          freight_allocation_driver: freightDriver,
          duty_allocation_driver: dutyDriver,
        })
        .eq('id', selectedShipment.id);

      if (updErr) {
        setFeedback({ tone: 'danger', text: updErr.message });
        return;
      }

      const { data, error: rpcErr } = await supabase.rpc('apportion_shipment_landed_costs', {
        p_shipment_id: selectedShipment.id,
      });

      if (rpcErr) {
        setFeedback({ tone: 'danger', text: rpcErr.message });
        return;
      }

      const count = (data as { orders_allocated?: number } | null)?.orders_allocated ?? 0;
      await queryClient.invalidateQueries({ queryKey: ['admin-master-shipments'] });
      setFeedback({
        tone: 'success',
        text: `Exact landed costs apportioned across ${count} ${count === 1 ? 'order' : 'orders'} with zero kobo drift.`,
      });
    } finally {
      setApportioning(false);
    }
  };

  const handleSaveClearance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShipment) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingClearance(true);
    setFeedback(null);
    try {
      const { error } = await supabase
        .from('master_shipments')
        .update({
          form_m_number: editFormM.trim(),
          paar_number: editPaar.trim(),
          customs_sgd_number: editSgd.trim(),
          terminal_name: editTerminal.trim(),
          berth_arrival_at: editBerthDate ? `${editBerthDate}T00:00:00Z` : null,
          terminal_free_days: Math.max(0, Math.min(60, Number.parseInt(editTermDays, 10) || 3)),
          detention_free_days: Math.max(0, Math.min(90, Number.parseInt(editDetDays, 10) || 7)),
          hs_codes_verified: editHsVerified,
          ccvo_ready: editCcvoReady,
          marine_insurance_ready: editMarineIns,
          soncap_status: editSoncap,
          nafdac_status: editNafdac,
          notes: editNotes.trim(),
        })
        .eq('id', selectedShipment.id);

      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-master-shipments'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
      ]);
      setFeedback({
        tone: 'success',
        text: 'Import clearance checklist and demurrage clock saved.',
      });
    } finally {
      setSavingClearance(false);
    }
  };

  if (shipmentsQuery.isLoading) {
    return <LoadingState rows={4} label="Loading master shipments and customs tracker..." />;
  }

  if (shipmentsQuery.isError) {
    return (
      <ErrorState
        title="Could not load Shipments & Import Clearance"
        description={
          shipmentsQuery.error instanceof Error
            ? shipmentsQuery.error.message
            : 'Please refresh and try again.'
        }
        onRetry={() => void shipmentsQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-accent">
            Logistics & Trade Compliance
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight mt-0.5">
            Shipments & Import Clearance
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Consolidate customer orders into Air or Sea master shipments, apportion freight and customs duty by CBM/Weight/FOB, and monitor Nigeria port demurrage free days.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => void shipmentsQuery.refetch()}
            className="!min-h-[38px] !px-3 !py-1.5 !text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </Button>
          {canManage && !needsMigration && (
            <Button
              variant="primary"
              onClick={() => {
                setFeedback(null);
                setCreateOpen(true);
              }}
              className="!min-h-[38px] !px-3.5 !py-1.5 !text-xs"
            >
              <Plus className="w-4 h-4" />
              <span>New master shipment</span>
            </Button>
          )}
        </div>
      </div>

      {needsMigration && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3 text-sm">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
          <div>
            <div className="font-bold text-ink">Phase 18 database migration required</div>
            <p className="text-xs text-ink-muted mt-0.5">
              Run{' '}
              <code className="font-mono text-ink">
                supabase/migrations/202612100003_phase18_shipments_bids_ledger.sql
              </code>{' '}
              in your Supabase SQL Editor to activate Master Shipments, Import Clearance Checklists, Supplier Bid Matrix, and General Ledger.
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.tone === 'danger' ? 'alert' : 'status'}
          className={`${
            feedback.tone === 'danger' ? 'status-danger' : 'status-success'
          } rounded-xl border px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-2`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-surface rounded-2xl border border-line p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Active Shipments</span>
            <Ship className="w-4 h-4 text-accent" />
          </div>
          <div className="text-2xl font-extrabold text-ink mt-1.5">{kpis.activeCount}</div>
          <div className="text-[11px] text-ink-muted mt-0.5">{shipments.length} total logged</div>
        </div>
        <div className="bg-surface rounded-2xl border border-line p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>At Nigeria Port</span>
            <Anchor className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-extrabold text-ink mt-1.5">{kpis.atPortCount}</div>
          <div className="text-[11px] text-ink-muted mt-0.5">Pending customs release</div>
        </div>
        <div className="bg-surface rounded-2xl border border-line p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Demurrage Alerts</span>
            <Clock className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-2xl font-extrabold text-ink mt-1.5">{kpis.demurrageAlertCount}</div>
          <div className="text-[11px] text-ink-muted mt-0.5">2 days or less free time</div>
        </div>
        <div className="bg-surface rounded-2xl border border-line p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Consolidated Orders</span>
            <Package className="w-4 h-4 text-accent" />
          </div>
          <div className="text-2xl font-extrabold text-ink mt-1.5">{kpis.linkedOrdersCount}</div>
          <div className="text-[11px] text-ink-muted mt-0.5">Mapped to shipments</div>
        </div>
        <div className="bg-surface rounded-2xl border border-line p-4 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Landed Cost Pools</span>
            <Calculator className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl font-extrabold text-ink mt-1.5 truncate">
            {formatMinorMoney(kpis.totalLandedPoolMinor, 'NGN')}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">Freight + duty/clearing</div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'All shipments' },
              { id: 'active', label: 'In progress' },
              { id: 'at_port', label: 'At Nigeria port' },
              { id: 'done', label: 'Released / Delivered' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStageFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                stageFilter === tab.id
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-surface text-ink-muted border-line hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search BS-SHP, AWB, Form M, PAAR..."
            className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl bg-surface border border-line-strong text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent"
          />
        </div>
      </div>

      {/* Create Master Shipment Inline Form */}
      {createOpen && canManage && (
        <form
          onSubmit={handleCreateShipment}
          className="bg-surface rounded-2xl border border-line-strong p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-line pb-3">
            <div>
              <h2 className="text-base font-bold text-ink">Create Master Shipment</h2>
              <p className="text-xs text-ink-muted">
                Group multiple customer orders into one consolidated Air or Sea shipment for unified tracking and landed-cost allocation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink mb-1">Shipment title</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. December Consolidated Sea Batch 04"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Shipping mode</label>
              <select
                value={newMode}
                onChange={(e) => setNewMode(e.target.value as MasterShipmentMode)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink"
              >
                {Object.entries(SHIPPING_MODE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Origin country</label>
              <input
                type="text"
                value={newOriginCountry}
                onChange={(e) => setNewOriginCountry(e.target.value)}
                placeholder="China, India, Turkey..."
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Origin port or airport</label>
              <input
                type="text"
                value={newOriginHub}
                onChange={(e) => setNewOriginHub(e.target.value)}
                placeholder="Origin sea port or air hub"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Nigeria destination port</label>
              <input
                type="text"
                value={newDestPort}
                onChange={(e) => setNewDestPort(e.target.value)}
                placeholder="Lagos (Apapa / Tin Can / MMIA)"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Carrier / Forwarder</label>
              <input
                type="text"
                value={newCarrier}
                onChange={(e) => setNewCarrier(e.target.value)}
                placeholder="Shipping line or air carrier"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Vessel / Flight number</label>
              <input
                type="text"
                value={newVessel}
                onChange={(e) => setNewVessel(e.target.value)}
                placeholder="Optional vessel or flight code"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Master B/L or AWB</label>
              <input
                type="text"
                value={newAwb}
                onChange={(e) => setNewAwb(e.target.value)}
                placeholder="Waybill or bill of lading #"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm font-mono text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Container # (if sea)</label>
              <input
                type="text"
                value={newContainer}
                onChange={(e) => setNewContainer(e.target.value)}
                placeholder="Optional container ID"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm font-mono text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">ETD (Departure date)</label>
              <input
                type="date"
                value={newEtd}
                onChange={(e) => setNewEtd(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">ETA (Arrival date)</label>
              <input
                type="date"
                value={newEta}
                onChange={(e) => setNewEta(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Port terminal name</label>
              <input
                type="text"
                value={newTerminal}
                onChange={(e) => setNewTerminal(e.target.value)}
                placeholder="e.g. Tin Can Terminal / NAHCO"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Terminal free days</label>
              <input
                type="number"
                min={0}
                max={60}
                value={newTermFreeDays}
                onChange={(e) => setNewTermFreeDays(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm font-mono text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Detention free days</label>
              <input
                type="number"
                min={0}
                max={90}
                value={newDetFreeDays}
                onChange={(e) => setNewDetFreeDays(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-sm font-mono text-ink"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCreateOpen(false)}
              className="!min-h-[38px] !px-3.5 !py-1.5 !text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={savingNew}
              className="!min-h-[38px] !px-4 !py-1.5 !text-xs"
            >
              {savingNew ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>Create shipment</span>
            </Button>
          </div>
        </form>
      )}

      {/* Shipments Table / Cards */}
      {filteredShipments.length === 0 ? (
        <EmptyState
          title="No master shipments recorded yet"
          description="Create your first Air or Sea master shipment to group customer orders, broadcast milestone tracking, apportion landed costs, and track Nigeria import clearance."
          actionLabel={canManage && !needsMigration ? 'New master shipment' : undefined}
          onAction={canManage && !needsMigration ? () => setCreateOpen(true) : undefined}
        />
      ) : (
        <div className="space-y-3">
          {filteredShipments.map((ship) => {
            const linked = allocationsByShipment.get(ship.id) ?? [];
            const dem = computeShipmentDemurrageStatus(ship);
            const checklist = computeImportClearanceChecklist(ship);
            const totalPool = ship.freight_pool_ngn_minor + ship.duty_clearing_pool_ngn_minor;
            const ModeIcon =
              ship.shipping_mode === 'air'
                ? Plane
                : ship.shipping_mode === 'courier'
                  ? Truck
                  : Ship;

            return (
              <div
                key={ship.id}
                className="bg-surface rounded-2xl border border-line p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-brand/40 transition-colors"
              >
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-accent">{ship.reference}</span>
                    <StatusBadge tone={statusBadgeTone(ship.status)} label={stageLabel(ship.status)} />
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-surface-soft border border-line text-[11px] font-semibold text-ink">
                      <ModeIcon className="w-3 h-3 text-accent" />
                      {SHIPPING_MODE_LABELS[ship.shipping_mode]}
                    </span>
                    <StatusBadge tone={dem.tone} label={dem.headline} />
                  </div>

                  <div>
                    <div className="text-base font-bold text-ink truncate">{ship.title}</div>
                    <div className="text-xs text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                      <span>
                        Route: <strong className="text-ink">{ship.origin_country || 'Origin'}</strong>{' '}
                        ({ship.origin_port_or_hub || 'Hub'}) -&gt;{' '}
                        <strong className="text-ink">{ship.destination_port}</strong>
                      </span>
                      {ship.carrier_name && <span>Carrier: {ship.carrier_name}</span>}
                      {ship.master_bill_or_awb && (
                        <span className="font-mono">AWB/BL: {ship.master_bill_or_awb}</span>
                      )}
                      {ship.eta_date && <span>ETA: {ship.eta_date}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted pt-1">
                    <span>
                      Linked orders: <strong className="text-ink">{linked.length}</strong>
                    </span>
                    <span>
                      Landed pool:{' '}
                      <strong className="text-ink">{formatMinorMoney(totalPool, 'NGN')}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <FileCheck2 className="w-3.5 h-3.5 text-accent" />
                      <span>
                        Import docs:{' '}
                        <strong className="text-ink">
                          {checklist.completedCount}/{checklist.totalCount}
                        </strong>{' '}
                        ({checklist.percent}%)
                      </span>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start lg:self-center">
                  <Button
                    variant="primary"
                    onClick={() => openInspector(ship)}
                    className="!min-h-[38px] !px-3.5 !py-1.5 !text-xs"
                  >
                    <span>Open workspace</span>
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-Over Shipment Workspace Drawer */}
      {selectedShipment && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Shipment ${selectedShipment.reference}`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedId(null);
          }}
        >
          <div className="w-full max-w-3xl bg-surface text-ink h-full overflow-y-auto border-l border-line-strong shadow-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-accent">
                    {selectedShipment.reference}
                  </span>
                  <StatusBadge
                    tone={statusBadgeTone(selectedShipment.status)}
                    label={stageLabel(selectedShipment.status)}
                  />
                  <StatusBadge
                    tone={computeShipmentDemurrageStatus(selectedShipment).tone}
                    label={computeShipmentDemurrageStatus(selectedShipment).headline}
                  />
                </div>
                <h2 className="text-xl font-extrabold text-ink truncate">
                  {selectedShipment.title}
                </h2>
                <p className="text-xs text-ink-muted">
                  {SHIPPING_MODE_LABELS[selectedShipment.shipping_mode]} |{' '}
                  {selectedShipment.origin_country} -&gt; {selectedShipment.destination_port}
                  {selectedShipment.master_bill_or_awb
                    ? ` | B/L or AWB: ${selectedShipment.master_bill_or_awb}`
                    : ''}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-2 rounded-xl border border-line text-ink-muted hover:text-ink hover:bg-surface-subtle"
                aria-label="Close workspace"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 1-Click Stage Broadcast Control */}
            {canManage && (
              <div className="rounded-xl border border-line bg-surface-soft p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-accent">
                    Stage Progression & Customer Milestone Broadcast
                  </div>
                  <span className="text-[11px] text-ink-muted">
                    Updates {selectedAllocations.length} linked{' '}
                    {selectedAllocations.length === 1 ? 'order' : 'orders'} in 1 click
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={nextStage}
                    onChange={(e) => setNextStage(e.target.value as MasterShipmentStatus)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-surface border border-line-strong text-xs font-semibold text-ink"
                  >
                    {MASTER_SHIPMENT_STAGES.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label} (Order -&gt; {st.orderStageLabel})
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={broadcastNote}
                    onChange={(e) => setBroadcastNote(e.target.value)}
                    placeholder="Optional customer milestone note..."
                    className="sm:col-span-2 min-h-[38px] px-3 py-1.5 rounded-xl bg-surface border border-line-strong text-xs text-ink"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={broadcastOrders}
                      onChange={(e) => setBroadcastOrders(e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>Broadcast stage & carrier tracking to all linked customer orders</span>
                  </label>
                  <Button
                    variant="primary"
                    disabled={advancingStage}
                    onClick={() => void handleAdvanceStage()}
                    className="!min-h-[36px] !px-3.5 !py-1.5 !text-xs"
                  >
                    {advancingStage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Advance stage</span>
                  </Button>
                </div>
              </div>
            )}

            {/* Drawer Sub-Tabs */}
            <div className="flex gap-2 border-b border-line pb-2">
              <button
                type="button"
                onClick={() => setDrawerTab('allocations')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                  drawerTab === 'allocations'
                    ? 'bg-brand text-brand-ink'
                    : 'bg-surface-soft text-ink-muted hover:text-ink'
                }`}
              >
                Consolidated Orders & Landed Cost ({selectedAllocations.length})
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('clearance')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                  drawerTab === 'clearance'
                    ? 'bg-brand text-brand-ink'
                    : 'bg-surface-soft text-ink-muted hover:text-ink'
                }`}
              >
                Nigeria Import Clearance & Demurrage
              </button>
            </div>

            {drawerTab === 'allocations' ? (
              <div className="space-y-5">
                {/* Landed Cost Pool Controls */}
                <div className="rounded-xl border border-line p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-ink">
                        Shipment Landed Cost Apportionment (Exact Zero-Drift Kobo Math)
                      </div>
                      <p className="text-xs text-ink-muted">
                        Enter pooled NGN freight and customs duty/clearing costs and choose the cost driver for each bucket.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Freight Pool (NGN)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={!canManage}
                        value={freightPoolText}
                        onChange={(e) => setFreightPoolText(e.target.value)}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-mono text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Freight Driver
                      </label>
                      <select
                        disabled={!canManage}
                        value={freightDriver}
                        onChange={(e) => setFreightDriver(e.target.value as LandedCostDriver)}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs text-ink"
                      >
                        {Object.entries(ALLOCATION_DRIVER_LABELS).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Customs Duty & Clearing Pool (NGN)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={!canManage}
                        value={dutyPoolText}
                        onChange={(e) => setDutyPoolText(e.target.value)}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-mono text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Duty & Clearing Driver
                      </label>
                      <select
                        disabled={!canManage}
                        value={dutyDriver}
                        onChange={(e) => setDutyDriver(e.target.value as LandedCostDriver)}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs text-ink"
                      >
                        {Object.entries(ALLOCATION_DRIVER_LABELS).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {canManage && (
                    <div className="flex justify-end">
                      <Button
                        variant="primary"
                        disabled={apportioning || selectedAllocations.length === 0}
                        onClick={() => void handleSavePoolsAndApportion()}
                        className="!min-h-[36px] !px-3.5 !py-1.5 !text-xs"
                      >
                        {apportioning ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Calculator className="w-3.5 h-3.5" />
                        )}
                        <span>Save pools & apportion across orders</span>
                      </Button>
                    </div>
                  )}
                </div>

                {/* Attach Order Form */}
                {canManage && (
                  <form
                    onSubmit={handleAttachOrder}
                    className="rounded-xl border border-line bg-surface-soft p-4 space-y-3"
                  >
                    <div className="text-xs font-bold uppercase tracking-wider text-ink">
                      Attach Customer Order to This Shipment
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          BesideShop Order
                        </label>
                        <select
                          required
                          value={attachOrderId}
                          onChange={(e) => {
                            const id = e.target.value;
                            setAttachOrderId(id);
                            const ord = orderById.get(id);
                            if (ord && ord.currency === 'NGN') {
                              setAttachFobNairaText(String(Math.round(ord.snapshot_total_minor / 100)));
                            }
                          }}
                          className="w-full min-h-[36px] px-2.5 py-1.5 rounded-xl bg-surface border border-line-strong text-xs text-ink"
                        >
                          <option value="">Select order...</option>
                          {attachableOrders.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.reference} ({o.delivery_city})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Volume (CBM)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={attachCbmText}
                          onChange={(e) => setAttachCbmText(e.target.value)}
                          className="w-full min-h-[36px] px-2.5 py-1.5 rounded-xl bg-surface border border-line-strong text-xs font-mono text-ink"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Weight (kg)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={attachWeightKgText}
                          onChange={(e) => setAttachWeightKgText(e.target.value)}
                          className="w-full min-h-[36px] px-2.5 py-1.5 rounded-xl bg-surface border border-line-strong text-xs font-mono text-ink"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          FOB Value (NGN)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={attachFobNairaText}
                          onChange={(e) => setAttachFobNairaText(e.target.value)}
                          className="w-full min-h-[36px] px-2.5 py-1.5 rounded-xl bg-surface border border-line-strong text-xs font-mono text-ink"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <input
                        type="text"
                        value={attachHsCode}
                        onChange={(e) => setAttachHsCode(e.target.value)}
                        placeholder="Optional HS Code (e.g. 8504.40)"
                        className="min-h-[34px] px-2.5 py-1 rounded-xl bg-surface border border-line-strong text-xs font-mono text-ink w-56"
                      />
                      <Button
                        type="submit"
                        variant="secondary"
                        disabled={attachingOrder || !attachOrderId}
                        className="!min-h-[34px] !px-3 !py-1 !text-xs"
                      >
                        {attachingOrder ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                        <span>Attach order</span>
                      </Button>
                    </div>
                  </form>
                )}

                {/* Linked Orders Table */}
                {selectedAllocations.length === 0 ? (
                  <p className="text-xs text-ink-muted py-4 text-center">
                    No customer orders attached to this master shipment yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-line">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-surface-soft text-ink-muted border-b border-line">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold">Order</th>
                          <th className="px-3 py-2.5 font-semibold">CBM / Weight</th>
                          <th className="px-3 py-2.5 font-semibold">FOB Value</th>
                          <th className="px-3 py-2.5 font-semibold">Saved Allocation</th>
                          <th className="px-3 py-2.5 font-semibold">Live Preview</th>
                          {canManage && <th className="px-3 py-2.5 text-right font-semibold">Remove</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {selectedAllocations.map((alloc) => {
                          const ord = orderById.get(alloc.order_id);
                          const previewTotal = livePreviewMap.get(alloc.id) ?? alloc.allocated_total_ngn_minor;
                          return (
                            <tr key={alloc.id} className="hover:bg-surface-soft/60">
                              <td className="px-3 py-2.5">
                                {ord ? (
                                  <Link
                                    to={`/admin/orders/${ord.reference}`}
                                    className="font-mono font-bold text-accent hover:underline"
                                  >
                                    {ord.reference}
                                  </Link>
                                ) : (
                                  <span className="font-mono">{alloc.order_id.slice(0, 8)}</span>
                                )}
                                {alloc.hs_code && (
                                  <div className="text-[10px] font-mono text-ink-muted">
                                    HS: {alloc.hs_code}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-ink">
                                <div>{formatCbmMilli(alloc.cbm_milli)}</div>
                                <div className="text-[11px] text-ink-muted">
                                  {formatWeightGrams(alloc.weight_grams)}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 font-mono text-ink">
                                {formatMinorMoney(alloc.fob_value_ngn_minor, 'NGN')}
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="font-mono font-bold text-ink">
                                  {formatMinorMoney(alloc.allocated_total_ngn_minor, 'NGN')}
                                </div>
                                <div className="text-[10px] text-ink-muted">
                                  Frt {formatMinorMoney(alloc.allocated_freight_ngn_minor, 'NGN')} | Duty{' '}
                                  {formatMinorMoney(alloc.allocated_duty_clearing_ngn_minor, 'NGN')}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 font-mono text-accent font-semibold">
                                {formatMinorMoney(previewTotal, 'NGN')}
                              </td>
                              {canManage && (
                                <td className="px-3 py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoveAllocation(alloc.id)}
                                    className="p-1.5 rounded-lg text-ink-muted hover:text-red-500 hover:bg-surface-subtle"
                                    aria-label="Remove order from shipment"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              /* Tab 2: Nigeria Import Clearance & Demurrage Control */
              <form onSubmit={handleSaveClearance} className="space-y-4">
                {(() => {
                  const summary = computeImportClearanceChecklist({
                    form_m_number: editFormM,
                    paar_number: editPaar,
                    customs_sgd_number: editSgd,
                    hs_codes_verified: editHsVerified,
                    ccvo_ready: editCcvoReady,
                    marine_insurance_ready: editMarineIns,
                    soncap_status: editSoncap,
                    nafdac_status: editNafdac,
                  });
                  return (
                    <div className="rounded-xl border border-line bg-surface-soft p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-ink">
                          Nigeria Import Clearance Readiness: {summary.completedCount}/{summary.totalCount} ({summary.percent}%)
                        </span>
                        <StatusBadge
                          tone={summary.percent === 100 ? 'success' : 'warning'}
                          label={summary.percent === 100 ? 'Ready for Release' : 'Items Pending'}
                        />
                      </div>
                      <div className="h-2 rounded-full bg-surface-subtle overflow-hidden">
                        <div
                          className="h-full rounded-full bg-brand transition-all"
                          style={{ width: `${summary.percent}%` }}
                        />
                      </div>
                      {summary.missingItems.length > 0 && (
                        <p className="text-[11px] text-ink-muted">
                          Remaining: {summary.missingItems.join(', ')}
                        </p>
                      )}
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Form M Number</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={editFormM}
                      onChange={(e) => setEditFormM(e.target.value)}
                      placeholder="e.g. MF2026..."
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-mono text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">PAAR Number</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={editPaar}
                      onChange={(e) => setEditPaar(e.target.value)}
                      placeholder="Pre-Arrival Assessment Report #"
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-mono text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Customs SGD Number</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={editSgd}
                      onChange={(e) => setEditSgd(e.target.value)}
                      placeholder="Single Goods Declaration #"
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-mono text-ink"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Port Terminal</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={editTerminal}
                      onChange={(e) => setEditTerminal(e.target.value)}
                      placeholder="Terminal / cargo shed"
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Nigeria Berth Arrival Date
                    </label>
                    <input
                      type="date"
                      disabled={!canManage}
                      value={editBerthDate}
                      onChange={(e) => setEditBerthDate(e.target.value)}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs text-ink"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">Term. Free (d)</label>
                      <input
                        type="number"
                        min={0}
                        max={60}
                        disabled={!canManage}
                        value={editTermDays}
                        onChange={(e) => setEditTermDays(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-mono text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">Detent. Free (d)</label>
                      <input
                        type="number"
                        min={0}
                        max={90}
                        disabled={!canManage}
                        value={editDetDays}
                        onChange={(e) => setEditDetDays(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs font-mono text-ink"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">SONCAP Status</label>
                    <select
                      disabled={!canManage}
                      value={editSoncap}
                      onChange={(e) => setEditSoncap(e.target.value as RegulatoryClearanceStatus)}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs text-ink"
                    >
                      <option value="not_required">Not Required</option>
                      <option value="pending">Pending Product / SONCAP Certificate</option>
                      <option value="cleared">SONCAP Cleared</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">NAFDAC Status</label>
                    <select
                      disabled={!canManage}
                      value={editNafdac}
                      onChange={(e) => setEditNafdac(e.target.value as RegulatoryClearanceStatus)}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs text-ink"
                    >
                      <option value="not_required">Not Required</option>
                      <option value="pending">Pending NAFDAC Permit</option>
                      <option value="cleared">NAFDAC Cleared</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 pt-1 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-ink">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={editHsVerified}
                      onChange={(e) => setEditHsVerified(e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>HS Codes verified</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-ink">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={editCcvoReady}
                      onChange={(e) => setEditCcvoReady(e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>CCVO & Packing List ready</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-ink">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={editMarineIns}
                      onChange={(e) => setEditMarineIns(e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>Nigerian Marine Insurance certificate issued</span>
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Clearing Broker / Operations Notes
                  </label>
                  <textarea
                    rows={3}
                    disabled={!canManage}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Inspection schedule, examination officer notes, terminal release status..."
                    className="w-full px-3 py-2 rounded-xl bg-surface-soft border border-line-strong text-xs text-ink"
                  />
                </div>

                {canManage && (
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={savingClearance}
                      className="!min-h-[38px] !px-4 !py-1.5 !text-xs"
                    >
                      {savingClearance ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>Save clearance checklist</span>
                    </Button>
                  </div>
                )}
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
