import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Download,
  Filter,
  Kanban,
  ListChecks,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Upload,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { Dialog } from '../../components/ui/Dialog.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlock.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { formatNaira, koboToNaira, nairaToKobo } from '../../lib/pricing.ts';
import {
  CRM_ACTIVE_STAGES,
  CRM_STAGES,
  CRM_STAGE_MAP,
  buildCrmLeadsExportCsv,
  buildLeadDedupeKey,
  buildWhatsAppUrl,
  computeLeadScore,
  computeWeightedPipeline,
  extractDomainFromValue,
  normalizeNigeriaPhone,
  parseCrmLeadsCsv,
  sanitizeCrmEmail,
  type ParsedCrmCsvResult,
} from '../../lib/crm.ts';
import type {
  CrmLeadRow,
  CrmPriorityTier,
  CrmStage,
  CrmTaskPriority,
  CrmTaskRow,
  StaffRow,
} from '../../lib/database.types.ts';
import { AdminCrmLeadDrawer } from './AdminCrmLeadDrawer.tsx';

type CrmViewMode = 'pipeline' | 'table' | 'tasks' | 'import';

const PAGE_SIZE = 50;
const KANBAN_COLUMN_CAP = 35;

export const AdminCrmPage: React.FC = () => {
  const { user, staffMember, staffRole } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const canManage = hasAdminPermission(staffRole, 'crm:manage');
  const canBulkImport = staffRole === 'owner' || staffRole === 'admin' || staffRole === 'sourcing_agent';

  const initialView = (searchParams.get('view') as CrmViewMode) || 'pipeline';
  const [viewMode, setViewMode] = useState<CrmViewMode>(
    ['pipeline', 'table', 'tasks', 'import'].includes(initialView) ? initialView : 'pipeline'
  );

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | CrmPriorityTier>('all');
  const [stageFilter, setStageFilter] = useState<'all' | CrmStage>('all');
  const [emailOnly, setEmailOnly] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);
  const [showLostColumn, setShowLostColumn] = useState(false);
  const [tablePage, setTablePage] = useState(1);

  // Inspector & drag-and-drop
  const [selectedLead, setSelectedLead] = useState<CrmLeadRow | null>(null);
  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<CrmStage | null>(null);

  // Add lead modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newCompany, setNewCompany] = useState('');
  const [newContact, setNewContact] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newWebsite, setNewWebsite] = useState('');
  const [newCategory, setNewCategory] = useState('General B2B Procurement');
  const [newState, setNewState] = useState('Lagos');
  const [newHub, setNewHub] = useState('');
  const [newEstNaira, setNewEstNaira] = useState('0');
  const [savingNewLead, setSavingNewLead] = useState(false);
  const [newLeadError, setNewLeadError] = useState<string | null>(null);

  // CSV Import & Portal Sync state
  const [csvFilename, setCsvFilename] = useState('');
  const [parsedCsv, setParsedCsv] = useState<ParsedCrmCsvResult | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [importResult, setImportResult] = useState<{
    inserted: number;
    updated: number;
    skipped: number;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [syncingPortal, setSyncingPortal] = useState(false);
  const [syncResult, setSyncResult] = useState<{
    synced_buyers: number;
    synced_inquiries: number;
  } | null>(null);

  // Tasks sub-view filters & inline quick add
  const [taskFilter, setTaskFilter] = useState<'open' | 'overdue' | 'done'>('open');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDue, setNewTaskDue] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [newTaskPriority, setNewTaskPriority] = useState<CrmTaskPriority>('normal');
  const [savingQuickTask, setSavingQuickTask] = useState(false);

  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  useEffect(() => {
    const paramView = searchParams.get('view') as CrmViewMode | null;
    if (paramView && ['pipeline', 'table', 'tasks', 'import'].includes(paramView)) {
      setViewMode(paramView);
    }
  }, [searchParams]);

  const leadsQuery = useQuery<CrmLeadRow[]>({
    queryKey: ['admin-crm-leads'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client is not configured.');

      // Paginate cleanly up to 3,000 leads so PostgREST 1,000-row cap does not truncate imported Lagos/Ogun leads
      const pageSize = 1000;
      const all: CrmLeadRow[] = [];
      for (let page = 0; page < 4; page++) {
        const from = page * pageSize;
        const to = from + pageSize - 1;
        const { data, error } = await supabase
          .from('crm_leads')
          .select('*')
          .order('lead_score', { ascending: false })
          .order('updated_at', { ascending: false })
          .range(from, to);

        if (error) throw new Error(error.message);
        const batch = (data as CrmLeadRow[]) ?? [];
        all.push(...batch);
        if (batch.length < pageSize) break;
      }
      return all;
    },
  });

  const tasksQuery = useQuery<CrmTaskRow[]>({
    queryKey: ['admin-crm-tasks'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) return [];
      const { data, error } = await supabase
        .from('crm_tasks')
        .select('*')
        .order('due_at', { ascending: true })
        .limit(400);
      if (error) throw new Error(error.message);
      return (data as CrmTaskRow[]) ?? [];
    },
  });

  const staffQuery = useQuery<StaffRow[]>({
    queryKey: ['admin-crm-staff-list'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) return [];
      const { data } = await supabase
        .from('staff')
        .select('*')
        .eq('is_active', true)
        .order('full_name', { ascending: true });
      return (data as StaffRow[]) ?? [];
    },
  });

  // Open specific lead drawer when routed from Cmd+K (`?lead=<uuid>`)
  useEffect(() => {
    const leadId = searchParams.get('lead');
    if (!leadId || !leadsQuery.data) return;
    const match = leadsQuery.data.find((l) => l.id === leadId);
    if (match) setSelectedLead(match);
  }, [leadsQuery.data, searchParams]);

  const leads = leadsQuery.data ?? [];
  const tasks = tasksQuery.data ?? [];
  const staffList = staffQuery.data ?? [];

  const leadById = useMemo(() => {
    const map = new Map<string, CrmLeadRow>();
    for (const l of leads) map.set(l.id, l);
    return map;
  }, [leads]);

  const staffNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of staffList) map.set(s.id, s.full_name || s.email);
    return map;
  }, [staffList]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of leads) {
      counts.set(l.category, (counts.get(l.category) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [leads]);

  const states = useMemo(() => {
    const set = new Set<string>();
    for (const l of leads) {
      if (l.state.trim()) set.add(l.state.trim());
    }
    return Array.from(set).sort();
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (categoryFilter !== 'all' && l.category !== categoryFilter) return false;
      if (stateFilter !== 'all' && l.state !== stateFilter) return false;
      if (priorityFilter !== 'all' && l.priority_tier !== priorityFilter) return false;
      if (stageFilter !== 'all' && l.stage !== stageFilter) return false;
      if (emailOnly && !l.email) return false;
      if (onlyMine && staffMember?.id && l.assigned_staff_id !== staffMember.id) return false;
      if (q) {
        const hay = `${l.company_name} ${l.contact_name} ${l.email ?? ''} ${l.phone ?? ''} ${l.category} ${l.hub_city} ${l.state}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    categoryFilter,
    emailOnly,
    leads,
    onlyMine,
    priorityFilter,
    search,
    staffMember?.id,
    stageFilter,
    stateFilter,
  ]);

  useEffect(() => {
    setTablePage(1);
  }, [search, categoryFilter, stateFilter, priorityFilter, stageFilter, emailOnly, onlyMine]);

  const pipelineSummary = useMemo(() => computeWeightedPipeline(filteredLeads), [filteredLeads]);

  const openTasks = useMemo(() => tasks.filter((t) => t.status === 'open'), [tasks]);
  const overdueTasks = useMemo(
    () => openTasks.filter((t) => new Date(t.due_at).getTime() < Date.now()),
    [openTasks]
  );

  const visibleTasks = useMemo(() => {
    if (taskFilter === 'done') return tasks.filter((t) => t.status === 'done');
    if (taskFilter === 'overdue') return overdueTasks;
    return openTasks;
  }, [openTasks, overdueTasks, taskFilter, tasks]);

  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / PAGE_SIZE));
  const pagedLeads = filteredLeads.slice((tablePage - 1) * PAGE_SIZE, tablePage * PAGE_SIZE);

  const switchView = (next: CrmViewMode) => {
    setViewMode(next);
    const params = new URLSearchParams(searchParams);
    params.set('view', next);
    params.delete('lead');
    setSearchParams(params, { replace: true });
  };

  const handleMoveStage = async (leadId: string, nextStage: CrmStage) => {
    if (!canManage) return;
    const target = leadById.get(leadId);
    if (!target || target.stage === nextStage) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { error } = await supabase.rpc('crm_move_lead_stage', {
      p_lead_id: leadId,
      p_new_stage: nextStage,
      p_note: '',
    });
    if (error) {
      setBannerMessage(`Stage update failed: ${error.message}`);
      return;
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-crm-leads'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
    ]);
  };

  const handleAddLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setNewLeadError(null);

    if (newCompany.trim().length < 2) {
      setNewLeadError('Enter a company or buyer name.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const cleanEmail = sanitizeCrmEmail(newEmail);
    const cleanPhone = normalizeNigeriaPhone(newPhone);
    const domain = extractDomainFromValue(newWebsite || cleanEmail);
    const scored = computeLeadScore({
      email: cleanEmail,
      phone: cleanPhone,
      website: newWebsite,
      domain,
      contactName: newContact,
      jobTitle: newTitle,
      state: newState,
      hubCity: newHub,
    });
    const dedupeKey = buildLeadDedupeKey({
      email: cleanEmail,
      domain,
      companyName: newCompany.trim(),
      state: newState,
    });

    setSavingNewLead(true);
    try {
      const estNairaInt = Math.max(0, Number.parseInt(newEstNaira.replace(/[^\d]/g, '') || '0', 10));
      const { data, error } = await supabase
        .from('crm_leads')
        .upsert(
          {
            dedupe_key: dedupeKey,
            company_name: newCompany.trim(),
            contact_name: newContact.trim(),
            job_title: newTitle.trim(),
            email: cleanEmail || null,
            phone: cleanPhone || null,
            whatsapp_phone: cleanPhone || null,
            website: newWebsite.trim() || null,
            domain: domain || null,
            category: newCategory.trim() || 'General B2B Procurement',
            state: newState.trim(),
            hub_city: newHub.trim(),
            stage: 'new_lead',
            priority_tier: scored.priorityTier,
            lead_score: scored.score,
            estimated_value_minor: nairaToKobo(estNairaInt),
            currency: 'NGN',
            source: 'manual',
            consent_basis: 'referral',
            assigned_staff_id: staffMember?.id ?? null,
            created_by: user?.id ?? null,
          },
          { onConflict: 'dedupe_key' }
        )
        .select('*')
        .single();

      if (error) throw new Error(error.message);
      setAddModalOpen(false);
      setNewCompany('');
      setNewContact('');
      setNewTitle('');
      setNewEmail('');
      setNewPhone('');
      setNewWebsite('');
      setNewHub('');
      setNewEstNaira('0');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-crm-leads'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
      ]);
      if (data) setSelectedLead(data as CrmLeadRow);
    } catch (err) {
      setNewLeadError(err instanceof Error ? err.message : 'Could not save lead.');
    } finally {
      setSavingNewLead(false);
    }
  };

  const handleCsvFileSelected = async (file: File | null) => {
    setImportError(null);
    setImportResult(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setImportError('Upload a .csv file (for example besideshop_master_leads.csv or besideshop_emails_only.csv).');
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseCrmLeadsCsv(text);
      if (parsed.rows.length === 0) {
        setImportError('No valid company rows found in that CSV. Check that a Company Name or Email column exists.');
        return;
      }
      setCsvFilename(file.name);
      setParsedCsv(parsed);
    } catch {
      setImportError('Could not read the selected CSV file.');
    }
  };

  const handleRunCsvImport = async () => {
    if (!canBulkImport || !parsedCsv || parsedCsv.rows.length === 0) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setImportingCsv(true);
    setImportError(null);
    setImportResult(null);
    const chunkSize = 250;
    const total = parsedCsv.rows.length;
    setImportProgress({ done: 0, total });

    let inserted = 0;
    let updated = 0;
    let skipped = 0;

    try {
      for (let i = 0; i < total; i += chunkSize) {
        const chunk = parsedCsv.rows.slice(i, i + chunkSize);
        const { data, error } = await supabase.rpc('crm_bulk_import_leads', {
          p_rows: chunk,
          p_source_batch: csvFilename || 'csv_upload',
        });
        if (error) throw new Error(error.message);
        const res = (data as { inserted?: number; updated?: number; skipped?: number } | null) ?? {};
        inserted += res.inserted ?? 0;
        updated += res.updated ?? 0;
        skipped += res.skipped ?? 0;
        setImportProgress({ done: Math.min(total, i + chunk.length), total });
      }
      setImportResult({ inserted, updated, skipped });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-crm-leads'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
      ]);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Bulk CSV import failed.');
    } finally {
      setImportingCsv(false);
    }
  };

  const handleSyncPortalRecords = async () => {
    if (!canBulkImport) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSyncingPortal(true);
    setImportError(null);
    setSyncResult(null);
    try {
      const { data, error } = await supabase.rpc('crm_sync_portal_records');
      if (error) throw new Error(error.message);
      setSyncResult(
        (data as { synced_buyers: number; synced_inquiries: number }) ?? {
          synced_buyers: 0,
          synced_inquiries: 0,
        }
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-crm-leads'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
      ]);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Portal sync failed.');
    } finally {
      setSyncingPortal(false);
    }
  };

  const handleExportFilteredCsv = () => {
    const csv = buildCrmLeadsExportCsv(filteredLeads);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `besideshop_crm_export_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddQuickTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || newTaskTitle.trim().length < 2) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSavingQuickTask(true);
    try {
      const { error } = await supabase.from('crm_tasks').insert({
        title: newTaskTitle.trim(),
        due_at: new Date(`${newTaskDue}T09:00:00Z`).toISOString(),
        priority: newTaskPriority,
        assigned_staff_id: staffMember?.id ?? null,
        created_by: user?.id ?? null,
      });
      if (error) throw new Error(error.message);
      setNewTaskTitle('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-crm-tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
      ]);
    } finally {
      setSavingQuickTask(false);
    }
  };

  const handleToggleTask = async (task: CrmTaskRow) => {
    if (!canManage) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const nextStatus = task.status === 'done' ? 'open' : 'done';
    await supabase
      .from('crm_tasks')
      .update({
        status: nextStatus,
        completed_at: nextStatus === 'done' ? new Date().toISOString() : null,
      })
      .eq('id', task.id);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-crm-tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
    ]);
  };

  const migrationMissing = Boolean(
    leadsQuery.isError &&
      leadsQuery.error instanceof Error &&
      /relation .*crm_leads.* does not exist|schema cache/i.test(leadsQuery.error.message)
  );

  if (leadsQuery.isLoading) {
    return <LoadingState label="Loading B2B CRM & pipeline..." />;
  }

  if (migrationMissing) {
    return (
      <div className="bg-surface rounded-2xl border border-amber-500/40 p-6 space-y-4 max-w-2xl">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h1 className="text-lg font-extrabold text-ink">Run Phase 16 CRM SQL Migration First</h1>
            <p className="text-sm text-ink-muted">
              The CRM database tables (<code className="font-mono">crm_leads</code>,{' '}
              <code className="font-mono">crm_activities</code>,{' '}
              <code className="font-mono">crm_tasks</code>) have not been applied to your Supabase project yet.
            </p>
            <p className="text-xs text-ink-muted">
              Open Supabase SQL Editor, paste and run{' '}
              <code className="font-mono font-semibold text-ink">
                supabase/migrations/202612100001_phase16_erp_crm.sql
              </code>
              , then click Retry below.
            </p>
          </div>
        </div>
        <div>
          <Button onClick={() => void leadsQuery.refetch()} className="!min-h-[36px] !px-3 !py-1.5 !text-xs">
            Retry connection
          </Button>
        </div>
      </div>
    );
  }

  if (leadsQuery.isError) {
    return (
      <ErrorState
        title="Could not load CRM data"
        description={leadsQuery.error instanceof Error ? leadsQuery.error.message : 'Please try again.'}
        onRetry={() => void leadsQuery.refetch()}
      />
    );
  }

  const visibleKanbanStages = showLostColumn ? CRM_STAGES : CRM_ACTIVE_STAGES;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-accent">
            CRM & Growth Pipeline
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight mt-0.5">
            B2B Leads, Pipeline & Customer 360
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Import Lagos & Ogun prospect lists, track sourcing conversations, manage follow-up tasks, and forecast deal revenue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              void leadsQuery.refetch();
              void tasksQuery.refetch();
            }}
            className="gap-1.5 !min-h-[36px] !px-3 !py-1.5 !text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </Button>
          {filteredLeads.length > 0 && (
            <Button
              variant="secondary"
              onClick={handleExportFilteredCsv}
              className="gap-1.5 !min-h-[36px] !px-3 !py-1.5 !text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
          )}
          {canManage && (
            <Button onClick={() => setAddModalOpen(true)} className="gap-1.5 !min-h-[36px] !px-3 !py-1.5 !text-xs">
              <Plus className="w-3.5 h-3.5" />
              Add lead
            </Button>
          )}
        </div>
      </div>

      {bannerMessage && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-ink flex items-center justify-between gap-2">
          <span>{bannerMessage}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="underline text-ink-muted hover:text-ink"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Ribbon */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-surface rounded-2xl border border-line p-3.5">
          <div className="text-[11px] font-semibold text-ink-muted">Matching Leads</div>
          <div className="text-xl font-extrabold text-ink mt-1">
            {pipelineSummary.totalLeads.toLocaleString()}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            {pipelineSummary.hotLeads} Hot | {pipelineSummary.warmLeads} Warm
          </div>
        </div>

        <div className="bg-surface rounded-2xl border border-line p-3.5">
          <div className="text-[11px] font-semibold text-ink-muted">Reachable Emails</div>
          <div className="text-xl font-extrabold text-ink mt-1">
            {pipelineSummary.withEmail.toLocaleString()}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            {pipelineSummary.withPhone.toLocaleString()} phones (+234)
          </div>
        </div>

        <div className="bg-surface rounded-2xl border border-line p-3.5">
          <div className="text-[11px] font-semibold text-ink-muted">Weighted Forecast</div>
          <div className="text-xl font-extrabold text-ink mt-1 truncate">
            {formatNaira(Math.round(pipelineSummary.weightedForecastNgnMinor / 100))}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">Probability-adjusted NGN</div>
        </div>

        <div className="bg-surface rounded-2xl border border-line p-3.5">
          <div className="text-[11px] font-semibold text-ink-muted">Gross Pipeline</div>
          <div className="text-xl font-extrabold text-ink mt-1 truncate">
            {formatNaira(Math.round(pipelineSummary.totalEstimatedNgnMinor / 100))}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">Active non-lost deals</div>
        </div>

        <div className="bg-surface rounded-2xl border border-line p-3.5 col-span-2 lg:col-span-1">
          <div className="text-[11px] font-semibold text-ink-muted">Follow-Up Tasks</div>
          <div className="text-xl font-extrabold text-ink mt-1">{openTasks.length}</div>
          <div className="text-[11px] mt-0.5">
            {overdueTasks.length > 0 ? (
              <span className="font-bold text-red-600 dark:text-red-400">
                {overdueTasks.length} overdue
              </span>
            ) : (
              <span className="text-ink-muted">None overdue</span>
            )}
          </div>
        </div>
      </div>

      {/* View Switcher Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'pipeline', label: 'Pipeline Board', icon: Kanban },
              { id: 'table', label: 'Leads Directory', icon: Table2 },
              { id: 'tasks', label: `Tasks (${openTasks.length})`, icon: ListChecks },
              { id: 'import', label: 'Import & Sync', icon: Upload },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchView(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                  active
                    ? 'bg-brand text-brand-ink'
                    : 'bg-surface border border-line text-ink-muted hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {viewMode === 'pipeline' && (
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink-muted cursor-pointer">
            <input
              type="checkbox"
              checked={showLostColumn}
              onChange={(e) => setShowLostColumn(e.target.checked)}
              className="rounded border-line"
            />
            Show Closed / Lost column
          </label>
        )}
      </div>

      {/* Shared Filter Bar (for Pipeline & Table views) */}
      {(viewMode === 'pipeline' || viewMode === 'table') && (
        <div className="bg-surface rounded-2xl border border-line p-3.5 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company, email, phone, hub, or sector..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-line bg-surface-soft text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-brand"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-ink-muted hidden sm:block" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="rounded-xl border border-line bg-surface-soft px-2.5 py-2 text-xs font-semibold text-ink max-w-[200px]"
            >
              <option value="all">All categories ({categories.length})</option>
              {categories.map(([cat, count]) => (
                <option key={cat} value={cat}>
                  {cat} ({count})
                </option>
              ))}
            </select>

            <select
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              aria-label="Filter by state"
              className="rounded-xl border border-line bg-surface-soft px-2.5 py-2 text-xs font-semibold text-ink"
            >
              <option value="all">All states</option>
              {states.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | CrmPriorityTier)}
              aria-label="Filter by priority"
              className="rounded-xl border border-line bg-surface-soft px-2.5 py-2 text-xs font-semibold text-ink"
            >
              <option value="all">All tiers</option>
              <option value="Hot">Hot only</option>
              <option value="Warm">Warm only</option>
              <option value="Standard">Standard only</option>
            </select>

            {viewMode === 'table' && (
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value as 'all' | CrmStage)}
                aria-label="Filter by stage"
                className="rounded-xl border border-line bg-surface-soft px-2.5 py-2 text-xs font-semibold text-ink"
              >
                <option value="all">All stages</option>
                {CRM_STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            )}

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-line bg-surface-soft text-xs font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={emailOnly}
                onChange={(e) => setEmailOnly(e.target.checked)}
                className="rounded border-line"
              />
              Has email
            </label>

            {staffMember?.id && (
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-line bg-surface-soft text-xs font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyMine}
                  onChange={(e) => setOnlyMine(e.target.checked)}
                  className="rounded border-line"
                />
                Assigned to me
              </label>
            )}
          </div>
        </div>
      )}

      {/* VIEW 1: PIPELINE KANBAN */}
      {viewMode === 'pipeline' && (
        <>
          {leads.length === 0 ? (
            <EmptyState
              title="Your CRM pipeline is ready for leads"
              description="Import your Lagos & Ogun CSV lead list or sync existing BesideShop portal buyers and website inquiries in one click."
              actionLabel={canBulkImport ? 'Open Import & Sync' : undefined}
              onAction={canBulkImport ? () => switchView('import') : undefined}
            />
          ) : (
            <div className="overflow-x-auto pb-3">
              <div className="flex gap-3 min-w-max">
                {visibleKanbanStages.map((stage) => {
                  const stageLeads = filteredLeads.filter((l) => l.stage === stage.id);
                  const visibleCards = stageLeads.slice(0, KANBAN_COLUMN_CAP);
                  const stageValue = pipelineSummary.byStage[stage.id]?.totalNgnMinor ?? 0;
                  const isDropTarget = dragOverStage === stage.id;

                  return (
                    <div
                      key={stage.id}
                      onDragOver={(e) => {
                        if (!canManage) return;
                        e.preventDefault();
                        setDragOverStage(stage.id);
                      }}
                      onDragLeave={() => setDragOverStage(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverStage(null);
                        const id = e.dataTransfer.getData('text/plain') || draggedLeadId;
                        setDraggedLeadId(null);
                        if (id) void handleMoveStage(id, stage.id);
                      }}
                      className={`w-72 flex-shrink-0 rounded-2xl border bg-surface flex flex-col max-h-[70vh] transition-colors ${
                        isDropTarget ? 'border-brand ring-2 ring-brand/20' : 'border-line'
                      }`}
                    >
                      <div className="p-3.5 border-b border-line space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-ink">{stage.label}</span>
                          <StatusBadge tone={stage.tone} label={String(stageLeads.length)} />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-ink-muted">
                          <span>Weight {Math.round(stage.probability * 100)}%</span>
                          <span className="font-semibold text-ink">
                            {stageValue > 0 ? formatNaira(Math.round(stageValue / 100)) : 'NGN 0'}
                          </span>
                        </div>
                      </div>

                      <div className="p-2.5 space-y-2 overflow-y-auto flex-1">
                        {visibleCards.length === 0 ? (
                          <div className="py-8 text-center text-xs text-ink-muted">
                            No leads in this stage
                          </div>
                        ) : (
                          visibleCards.map((lead) => {
                            const wa = buildWhatsAppUrl(lead.whatsapp_phone || lead.phone);
                            return (
                              <div
                                key={lead.id}
                                draggable={canManage}
                                onDragStart={(e) => {
                                  setDraggedLeadId(lead.id);
                                  e.dataTransfer.setData('text/plain', lead.id);
                                }}
                                onClick={() => setSelectedLead(lead)}
                                className="rounded-xl border border-line bg-surface-soft p-3 space-y-2 cursor-pointer hover:border-brand/60 transition-colors"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="text-xs font-bold text-ink line-clamp-2">
                                    {lead.company_name}
                                  </div>
                                  <span
                                    className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md flex-shrink-0 ${
                                      lead.priority_tier === 'Hot'
                                        ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                                        : lead.priority_tier === 'Warm'
                                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                                          : 'bg-surface-subtle text-ink-muted'
                                    }`}
                                  >
                                    {lead.lead_score}
                                  </span>
                                </div>

                                <div className="text-[11px] text-ink-muted truncate">
                                  {lead.category}
                                  {lead.state ? ` | ${lead.state}` : ''}
                                </div>

                                {lead.estimated_value_minor > 0 && (
                                  <div className="text-xs font-bold text-accent">
                                    {formatNaira(koboToNaira(lead.estimated_value_minor))}
                                  </div>
                                )}

                                <div className="flex items-center justify-between gap-2 pt-1 border-t border-line/60">
                                  <div className="flex items-center gap-2 text-ink-muted">
                                    {lead.email && <Mail className="w-3 h-3 text-accent" />}
                                    {wa && <MessageSquare className="w-3 h-3 text-emerald-500" />}
                                    {lead.phone && <Phone className="w-3 h-3" />}
                                  </div>
                                  <span className="text-[10px] font-semibold text-ink-muted truncate max-w-[130px]">
                                    {lead.assigned_staff_id
                                      ? staffNameById.get(lead.assigned_staff_id) ?? 'Assigned'
                                      : 'Unassigned'}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        )}

                        {stageLeads.length > KANBAN_COLUMN_CAP && (
                          <button
                            type="button"
                            onClick={() => {
                              setStageFilter(stage.id);
                              switchView('table');
                            }}
                            className="w-full py-2 rounded-xl border border-dashed border-line text-xs font-bold text-accent hover:bg-surface-soft transition-colors"
                          >
                            +{stageLeads.length - KANBAN_COLUMN_CAP} more (open in Table)
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* VIEW 2: HIGH-DENSITY LEADS DIRECTORY TABLE */}
      {viewMode === 'table' && (
        <div className="bg-surface rounded-2xl border border-line overflow-hidden">
          {filteredLeads.length === 0 ? (
            <div className="p-10 text-center text-sm text-ink-muted">
              No leads match your current filters.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-line bg-surface-soft text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      <th className="px-4 py-3">Company & Contact</th>
                      <th className="px-3 py-3">Category & Hub</th>
                      <th className="px-3 py-3">Stage</th>
                      <th className="px-3 py-3">Score</th>
                      <th className="px-3 py-3">Email & Phone</th>
                      <th className="px-3 py-3">Est. Value</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-xs">
                    {pagedLeads.map((lead) => {
                      const stageMeta = CRM_STAGE_MAP[lead.stage] ?? CRM_STAGE_MAP.new_lead;
                      const wa = buildWhatsAppUrl(lead.whatsapp_phone || lead.phone);
                      return (
                        <tr
                          key={lead.id}
                          onClick={() => setSelectedLead(lead)}
                          className="hover:bg-surface-soft cursor-pointer transition-colors"
                        >
                          <td className="px-4 py-3 max-w-[240px]">
                            <div className="font-bold text-ink truncate">{lead.company_name}</div>
                            {lead.contact_name && (
                              <div className="text-[11px] text-ink-muted truncate">
                                {lead.contact_name}
                                {lead.job_title ? ` (${lead.job_title})` : ''}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 max-w-[200px]">
                            <div className="font-medium text-ink truncate">{lead.category}</div>
                            <div className="text-[11px] text-ink-muted truncate">
                              {[lead.hub_city, lead.state].filter(Boolean).join(', ') || 'Nigeria'}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <StatusBadge tone={stageMeta.tone} label={stageMeta.shortLabel} />
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <StatusBadge
                              tone={
                                lead.priority_tier === 'Hot'
                                  ? 'danger'
                                  : lead.priority_tier === 'Warm'
                                    ? 'warning'
                                    : 'neutral'
                              }
                              label={`${lead.priority_tier} ${lead.lead_score}`}
                            />
                          </td>
                          <td className="px-3 py-3 max-w-[230px]">
                            <div className="truncate font-medium text-ink">
                              {lead.email || <span className="text-ink-muted">No email</span>}
                            </div>
                            <div className="text-[11px] text-ink-muted truncate">
                              {lead.phone || 'No phone'}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap font-semibold text-ink">
                            {lead.estimated_value_minor > 0
                              ? formatNaira(koboToNaira(lead.estimated_value_minor))
                              : '-'}
                          </td>
                          <td
                            className="px-4 py-3 whitespace-nowrap text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              {wa && (
                                <a
                                  href={wa}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 rounded-lg border border-line text-emerald-600 hover:bg-emerald-500/10"
                                  title="Open WhatsApp"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </a>
                              )}
                              {lead.email && !lead.email_opt_out && (
                                <a
                                  href={`mailto:${lead.email}`}
                                  className="p-1.5 rounded-lg border border-line text-accent hover:bg-brand/10"
                                  title="Send Email"
                                >
                                  <Mail className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedLead(lead)}
                                className="px-2.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-brand hover:text-brand-ink font-semibold transition-colors"
                              >
                                Inspect
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 border-t border-line flex items-center justify-between text-xs text-ink-muted">
                <span>
                  Showing {(tablePage - 1) * PAGE_SIZE + 1} to{' '}
                  {Math.min(tablePage * PAGE_SIZE, filteredLeads.length)} of{' '}
                  {filteredLeads.length.toLocaleString()} leads
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    disabled={tablePage <= 1}
                    onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                    className="!min-h-[34px] !px-3 !py-1 !text-xs"
                  >
                    Previous
                  </Button>
                  <span className="font-semibold text-ink">
                    Page {tablePage} / {totalPages}
                  </span>
                  <Button
                    variant="secondary"
                    disabled={tablePage >= totalPages}
                    onClick={() => setTablePage((p) => Math.min(totalPages, p + 1))}
                    className="!min-h-[34px] !px-3 !py-1 !text-xs"
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* VIEW 3: FOLLOW-UP TASKS QUEUE */}
      {viewMode === 'tasks' && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={handleAddQuickTask}
              className="bg-surface rounded-2xl border border-line p-4 flex flex-col sm:flex-row gap-2.5"
            >
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Add follow-up task (e.g. Call Ikeja hotel procurement desk)"
                className="flex-1 rounded-xl border border-line bg-surface-soft px-3.5 py-2 text-xs text-ink"
              />
              <input
                type="date"
                value={newTaskDue}
                onChange={(e) => setNewTaskDue(e.target.value)}
                className="rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
              <select
                value={newTaskPriority}
                onChange={(e) => setNewTaskPriority(e.target.value as CrmTaskPriority)}
                className="rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
              <Button type="submit" disabled={savingQuickTask || newTaskTitle.trim().length < 2} className="!min-h-[36px] !px-3 !py-1.5 !text-xs">
                Add task
              </Button>
            </form>
          )}

          <div className="flex items-center gap-2">
            {(
              [
                { id: 'open', label: `Open (${openTasks.length})` },
                { id: 'overdue', label: `Overdue (${overdueTasks.length})` },
                { id: 'done', label: `Completed (${tasks.filter((t) => t.status === 'done').length})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTaskFilter(f.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  taskFilter === f.id
                    ? 'bg-brand text-brand-ink'
                    : 'bg-surface border border-line text-ink-muted hover:text-ink'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="bg-surface rounded-2xl border border-line divide-y divide-line">
            {visibleTasks.length === 0 ? (
              <div className="p-8 text-center text-xs text-ink-muted">
                No tasks in this bucket.
              </div>
            ) : (
              visibleTasks.map((task) => {
                const linkedLead = task.lead_id ? leadById.get(task.lead_id) : null;
                const isDone = task.status === 'done';
                const isOverdue = !isDone && new Date(task.due_at).getTime() < Date.now();
                return (
                  <div
                    key={task.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() => void handleToggleTask(task)}
                        className="mt-0.5 text-ink-muted hover:text-emerald-500"
                        aria-label={isDone ? 'Reopen task' : 'Complete task'}
                      >
                        {isDone ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                        ) : (
                          <Circle className="w-5 h-5" />
                        )}
                      </button>
                      <div className="min-w-0 space-y-1">
                        <div className={`text-sm font-bold ${isDone ? 'line-through text-ink-muted' : 'text-ink'}`}>
                          {task.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                          <span className={isOverdue ? 'text-red-600 dark:text-red-400 font-bold' : ''}>
                            Due {new Date(task.due_at).toLocaleDateString('en-NG')}
                          </span>
                          <span>| Priority: {task.priority}</span>
                          {task.assigned_staff_id && (
                            <span>| Rep: {staffNameById.get(task.assigned_staff_id) ?? 'Staff'}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {linkedLead && (
                      <button
                        type="button"
                        onClick={() => setSelectedLead(linkedLead)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-line bg-surface-soft text-xs font-bold text-accent hover:bg-surface-subtle self-start sm:self-center"
                      >
                        <span>{linkedLead.company_name}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* VIEW 4: CSV BULK IMPORT & LIVE PORTAL SYNC */}
      {viewMode === 'import' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-7 bg-surface rounded-2xl border border-line p-5 space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-ink">1-Click B2B Leads CSV Importer</h2>
              <p className="text-xs text-ink-muted mt-1">
                Upload <code className="font-mono">besideshop_master_leads.csv</code>,{' '}
                <code className="font-mono">besideshop_emails_only.csv</code>, or any B2B prospect CSV. Existing leads are matched automatically by email, domain, or company name without creating duplicates.
              </p>
            </div>

            {!canBulkImport ? (
              <p className="text-xs text-ink-muted">
                Bulk CSV import is restricted to Owner, Operations Admin, and Sourcing Agents.
              </p>
            ) : (
              <>
                <label className="block rounded-2xl border-2 border-dashed border-line hover:border-brand/60 bg-surface-soft p-6 text-center cursor-pointer transition-colors">
                  <Upload className="w-7 h-7 text-accent mx-auto mb-2" />
                  <div className="text-sm font-bold text-ink">
                    {csvFilename ? `Selected: ${csvFilename}` : 'Click to select a leads CSV file'}
                  </div>
                  <div className="text-xs text-ink-muted mt-1">
                    UTF-8 CSV files supported (chunks 250 rows safely per batch)
                  </div>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => void handleCsvFileSelected(e.target.files?.[0] ?? null)}
                  />
                </label>

                {parsedCsv && (
                  <div className="rounded-xl border border-line bg-surface-soft p-4 space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div>
                        <div className="text-ink-muted">Ready to import</div>
                        <div className="text-base font-extrabold text-ink">
                          {parsedCsv.rows.length.toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-ink-muted">Hot priority</div>
                        <div className="text-base font-extrabold text-red-600 dark:text-red-400">
                          {parsedCsv.hotCount.toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-ink-muted">Valid emails</div>
                        <div className="text-base font-extrabold text-ink">
                          {parsedCsv.withEmailCount.toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-ink-muted">+234 phones</div>
                        <div className="text-base font-extrabold text-ink">
                          {parsedCsv.withPhoneCount.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-ink-muted">
                      Preview (first 5 rows):{' '}
                      {parsedCsv.rows
                        .slice(0, 5)
                        .map((r) => r.company_name)
                        .join(', ')}
                    </div>

                    {importProgress && importingCsv && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold text-ink">
                          <span>Uploading chunks to Supabase...</span>
                          <span>
                            {importProgress.done} / {importProgress.total}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-surface overflow-hidden">
                          <div
                            className="h-full bg-brand transition-all"
                            style={{
                              width: `${Math.round((importProgress.done / Math.max(1, importProgress.total)) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        disabled={importingCsv}
                        onClick={() => void handleRunCsvImport()}
                        className="gap-1.5 !min-h-[36px] !px-3 !py-1.5 !text-xs"
                      >
                        {importingCsv ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        Import {parsedCsv.rows.length.toLocaleString()} leads into CRM
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={importingCsv}
                        onClick={() => {
                          setParsedCsv(null);
                          setCsvFilename('');
                          setImportResult(null);
                        }}
                        className="!min-h-[36px] !px-3 !py-1.5 !text-xs"
                      >
                        Clear
                      </Button>
                    </div>
                  </div>
                )}

                {importResult && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-ink flex items-center justify-between gap-3">
                    <div>
                      <strong>Import complete:</strong> {importResult.inserted.toLocaleString()} new leads inserted,{' '}
                      {importResult.updated.toLocaleString()} existing leads enriched, {importResult.skipped} skipped.
                    </div>
                    <Button variant="secondary" onClick={() => switchView('table')} className="!min-h-[34px] !px-3 !py-1 !text-xs">
                      View leads
                    </Button>
                  </div>
                )}

                {importError && (
                  <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs font-semibold text-red-600 dark:text-red-400">
                    {importError}
                  </div>
                )}
              </>
            )}
          </section>

          <section className="lg:col-span-5 bg-surface rounded-2xl border border-line p-5 space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-ink">Sync Live BesideShop Buyers & Inquiries</h2>
              <p className="text-xs text-ink-muted mt-1">
                Pull all registered BesideShop portal customers (with live non-cancelled order counts and NGN totals) and open website Quick Inquiries directly into your CRM pipeline.
              </p>
            </div>

            <div className="rounded-xl border border-line bg-surface-soft p-3.5 space-y-1.5 text-xs text-ink-muted">
              <div>- Repeat buyers (2+ active orders) auto-score at 95 and enter Repeat Buyer.</div>
              <div>- First-time paid buyers auto-score at 85 and enter Active Client.</div>
              <div>- Website inquiries are linked without regressing leads you already moved.</div>
            </div>

            {canBulkImport && (
              <Button
                variant="secondary"
                disabled={syncingPortal}
                onClick={() => void handleSyncPortalRecords()}
                className="gap-1.5 !min-h-[36px] !px-3 !py-1.5 !text-xs"
              >
                {syncingPortal ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Sync portal buyers & inquiries now
              </Button>
            )}

            {syncResult && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-ink">
                <strong>Sync complete:</strong> {syncResult.synced_buyers} portal accounts and{' '}
                {syncResult.synced_inquiries} website inquiries synced into CRM.
              </div>
            )}
          </section>
        </div>
      )}

      {/* Add Manual Lead Modal */}
      <Dialog
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        titleId="add-crm-lead-title"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleAddLead} className="p-6 space-y-4">
          <div>
            <h2 id="add-crm-lead-title" className="text-lg font-extrabold text-ink">
              Add New B2B Lead
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Score and deduplication key are calculated automatically.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink-muted mb-1">Company / Business name *</label>
              <input
                type="text"
                required
                value={newCompany}
                onChange={(e) => setNewCompany(e.target.value)}
                placeholder="e.g. Kora Packaging Nigeria Ltd"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Contact name</label>
              <input
                type="text"
                value={newContact}
                onChange={(e) => setNewContact(e.target.value)}
                placeholder="Adaeze Okafor"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Job title</label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Procurement Manager"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Work email</label>
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="procurement@company.com"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Phone / WhatsApp</label>
              <input
                type="text"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="0803... or +234..."
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Category / Sector</label>
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Website</label>
              <input
                type="text"
                value={newWebsite}
                onChange={(e) => setNewWebsite(e.target.value)}
                placeholder="https://company.com"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">State</label>
              <input
                type="text"
                value={newState}
                onChange={(e) => setNewState(e.target.value)}
                placeholder="Lagos"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Hub / City</label>
              <input
                type="text"
                value={newHub}
                onChange={(e) => setNewHub(e.target.value)}
                placeholder="Ikeja / Lekki / Ota"
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink-muted mb-1">Estimated Deal Value (NGN)</label>
              <input
                type="number"
                min={0}
                step={50000}
                value={newEstNaira}
                onChange={(e) => setNewEstNaira(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
              />
            </div>
          </div>

          {newLeadError && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">{newLeadError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddModalOpen(false)} className="!min-h-[36px] !px-3 !py-1.5 !text-xs">
              Cancel
            </Button>
            <Button type="submit" disabled={savingNewLead} className="!min-h-[36px] !px-3 !py-1.5 !text-xs">
              {savingNewLead ? 'Saving...' : 'Save lead'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Slide-Over Lead 360 Inspector Drawer */}
      <AdminCrmLeadDrawer
        lead={selectedLead}
        staffList={staffList}
        canManage={canManage}
        currentUserId={user?.id ?? null}
        currentStaffId={staffMember?.id ?? null}
        onClose={() => {
          setSelectedLead(null);
          if (searchParams.has('lead')) {
            const next = new URLSearchParams(searchParams);
            next.delete('lead');
            setSearchParams(next, { replace: true });
          }
        }}
        onLeadUpdated={(updated) => setSelectedLead(updated)}
      />
    </div>
  );
};
