import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Save,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { formatNaira, koboToNaira, nairaToKobo } from '../../lib/pricing.ts';
import {
  CRM_OUTCOME_OPTIONS,
  CRM_STAGES,
  CRM_STAGE_MAP,
  buildWhatsAppUrl,
} from '../../lib/crm.ts';
import type {
  CrmActivityRow,
  CrmActivityType,
  CrmLeadRow,
  CrmStage,
  CrmTaskPriority,
  CrmTaskRow,
  StaffRow,
} from '../../lib/database.types.ts';

interface AdminCrmLeadDrawerProps {
  lead: CrmLeadRow | null;
  staffList: StaffRow[];
  canManage: boolean;
  currentUserId: string | null;
  currentStaffId: string | null;
  onClose: () => void;
  onLeadUpdated: (updated: CrmLeadRow) => void;
}

function formatShortDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const AdminCrmLeadDrawer: React.FC<AdminCrmLeadDrawerProps> = ({
  lead,
  staffList,
  canManage,
  currentUserId,
  currentStaffId,
  onClose,
  onLeadUpdated,
}) => {
  const queryClient = useQueryClient();

  const [stage, setStage] = useState<CrmStage>('new_lead');
  const [assignedStaffId, setAssignedStaffId] = useState<string>('');
  const [estimatedNaira, setEstimatedNaira] = useState<string>('0');
  const [contactName, setContactName] = useState<string>('');
  const [jobTitle, setJobTitle] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [emailOptOut, setEmailOptOut] = useState<boolean>(false);
  const [savingLead, setSavingLead] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Activity form
  const [activityType, setActivityType] = useState<CrmActivityType>('call');
  const [activityOutcome, setActivityOutcome] = useState<string>('interested');
  const [activitySummary, setActivitySummary] = useState<string>('');
  const [savingActivity, setSavingActivity] = useState(false);

  // Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState(() => {
    const d = new Date(Date.now() + 2 * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const [taskPriority, setTaskPriority] = useState<CrmTaskPriority>('normal');
  const [savingTask, setSavingTask] = useState(false);

  useEffect(() => {
    if (!lead) return;
    setStage(lead.stage);
    setAssignedStaffId(lead.assigned_staff_id ?? '');
    setEstimatedNaira(String(koboToNaira(lead.estimated_value_minor)));
    setContactName(lead.contact_name ?? '');
    setJobTitle(lead.job_title ?? '');
    setNotes(lead.notes ?? '');
    setEmailOptOut(Boolean(lead.email_opt_out));
    setSaveMessage(null);
    setSaveError(null);
    setActivitySummary('');
    setTaskTitle('');
  }, [lead]);

  useEffect(() => {
    if (!lead) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lead, onClose]);

  const activitiesQuery = useQuery<CrmActivityRow[]>({
    queryKey: ['admin-crm-activities', lead?.id],
    enabled: Boolean(lead?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !lead) return [];
      const { data, error } = await supabase
        .from('crm_activities')
        .select('*')
        .eq('lead_id', lead.id)
        .order('created_at', { ascending: false })
        .limit(40);
      if (error) throw new Error(error.message);
      return (data as CrmActivityRow[]) ?? [];
    },
  });

  const leadTasksQuery = useQuery<CrmTaskRow[]>({
    queryKey: ['admin-crm-lead-tasks', lead?.id],
    enabled: Boolean(lead?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase || !lead) return [];
      const { data, error } = await supabase
        .from('crm_tasks')
        .select('*')
        .eq('lead_id', lead.id)
        .order('status', { ascending: true })
        .order('due_at', { ascending: true })
        .limit(30);
      if (error) throw new Error(error.message);
      return (data as CrmTaskRow[]) ?? [];
    },
  });

  if (!lead) return null;

  const waUrl = buildWhatsAppUrl(
    lead.whatsapp_phone || lead.phone,
    `Hello ${lead.contact_name || lead.company_name}, reaching out from BesideShop regarding corporate sourcing and global procurement support for ${lead.company_name}.`
  );

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingLead(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      const parsedNaira = Math.max(0, Number.parseInt(estimatedNaira.replace(/[^\d]/g, '') || '0', 10));
      let latestLead = lead;

      if (stage !== lead.stage) {
        const { data: moved, error: moveErr } = await supabase.rpc('crm_move_lead_stage', {
          p_lead_id: lead.id,
          p_new_stage: stage,
          p_note: '',
        });
        if (moveErr) throw new Error(moveErr.message);
        if (moved) latestLead = moved as CrmLeadRow;
      }

      const { data: updated, error: updErr } = await supabase
        .from('crm_leads')
        .update({
          assigned_staff_id: assignedStaffId || null,
          estimated_value_minor: nairaToKobo(parsedNaira),
          contact_name: contactName.trim(),
          job_title: jobTitle.trim(),
          notes: notes.trim(),
          email_opt_out: emailOptOut,
        })
        .eq('id', lead.id)
        .select('*')
        .single();

      if (updErr) throw new Error(updErr.message);
      const finalRow = (updated as CrmLeadRow) ?? latestLead;
      onLeadUpdated(finalRow);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-crm-leads'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-crm-activities', lead.id] }),
        queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
      ]);
      setSaveMessage('Lead profile saved.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save lead changes.');
    } finally {
      setSavingLead(false);
    }
  };

  const handleLogActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !activitySummary.trim()) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingActivity(true);
    setSaveError(null);
    try {
      const { error } = await supabase.from('crm_activities').insert({
        lead_id: lead.id,
        activity_type: activityType,
        outcome: activityOutcome,
        summary: activitySummary.trim(),
        actor_user_id: currentUserId,
      });
      if (error) throw new Error(error.message);

      await supabase
        .from('crm_leads')
        .update({ last_contacted_at: new Date().toISOString() })
        .eq('id', lead.id);

      setActivitySummary('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-crm-activities', lead.id] }),
        queryClient.invalidateQueries({ queryKey: ['admin-crm-leads'] }),
      ]);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not log interaction.');
    } finally {
      setSavingActivity(false);
    }
  };

  const handleQuickWhatsAppLog = async () => {
    if (!canManage) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    try {
      await supabase.from('crm_activities').insert({
        lead_id: lead.id,
        activity_type: 'whatsapp',
        outcome: 'sent_profile',
        summary: `Opened WhatsApp handoff to ${lead.whatsapp_phone || lead.phone || 'company phone'}.`,
        actor_user_id: currentUserId,
      });
      await supabase
        .from('crm_leads')
        .update({ last_contacted_at: new Date().toISOString() })
        .eq('id', lead.id);
      await queryClient.invalidateQueries({ queryKey: ['admin-crm-activities', lead.id] });
    } catch {
      // Non-blocking audit log
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || taskTitle.trim().length < 2) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingTask(true);
    setSaveError(null);
    try {
      const dueIso = new Date(`${taskDue}T09:00:00Z`).toISOString();
      const { error } = await supabase.from('crm_tasks').insert({
        lead_id: lead.id,
        title: taskTitle.trim(),
        due_at: dueIso,
        priority: taskPriority,
        assigned_staff_id: assignedStaffId || currentStaffId,
        created_by: currentUserId,
      });
      if (error) throw new Error(error.message);
      setTaskTitle('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-crm-lead-tasks', lead.id] }),
        queryClient.invalidateQueries({ queryKey: ['admin-crm-tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
      ]);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not create follow-up task.');
    } finally {
      setSavingTask(false);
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
      queryClient.invalidateQueries({ queryKey: ['admin-crm-lead-tasks', lead.id] }),
      queryClient.invalidateQueries({ queryKey: ['admin-crm-tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-erp-overview'] }),
    ]);
  };

  const handleCopyEmail = async () => {
    if (!lead.email) return;
    try {
      await navigator.clipboard.writeText(lead.email);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const stageMeta = CRM_STAGE_MAP[lead.stage] ?? CRM_STAGE_MAP.new_lead;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Lead inspector for ${lead.company_name}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-surface text-ink h-full border-l border-line-strong shadow-2xl flex flex-col">
        {/* Header */}
        <div className="p-5 border-b border-line flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                tone={
                  lead.priority_tier === 'Hot'
                    ? 'danger'
                    : lead.priority_tier === 'Warm'
                      ? 'warning'
                      : 'neutral'
                }
                label={`${lead.priority_tier} (${lead.lead_score})`}
              />
              <StatusBadge tone={stageMeta.tone} label={stageMeta.label} />
              {lead.email_opt_out && <StatusBadge tone="danger" label="Email opt-out" />}
            </div>
            <h2 className="text-lg font-extrabold text-ink leading-tight break-words">
              {lead.company_name}
            </h2>
            <p className="text-xs text-ink-muted">
              {lead.category}
              {lead.hub_city || lead.state ? ` | ${[lead.hub_city, lead.state].filter(Boolean).join(', ')}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors"
            aria-label="Close lead inspector"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Quick Reachability Actions */}
          <div className="flex flex-wrap gap-2">
            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void handleQuickWhatsAppLog()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                WhatsApp
              </a>
            )}
            {lead.email && !lead.email_opt_out && (
              <a
                href={`mailto:${lead.email}?subject=${encodeURIComponent(`Procurement & Global Sourcing for ${lead.company_name}`)}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand text-brand-ink text-xs font-bold hover:opacity-95 transition-opacity"
              >
                <Mail className="w-3.5 h-3.5" />
                Send Email
              </a>
            )}
            {lead.email && (
              <button
                type="button"
                onClick={() => void handleCopyEmail()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-line text-xs font-semibold text-ink hover:bg-surface-subtle transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedEmail ? 'Copied' : 'Copy email'}
              </button>
            )}
            {lead.phone && (
              <a
                href={`tel:${lead.phone}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-line text-xs font-semibold text-ink hover:bg-surface-subtle transition-colors"
              >
                <Phone className="w-3.5 h-3.5" />
                Call
              </a>
            )}
            {lead.website && (
              <a
                href={lead.website.startsWith('http') ? lead.website : `https://${lead.website}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-line text-xs font-semibold text-ink hover:bg-surface-subtle transition-colors"
              >
                <Globe className="w-3.5 h-3.5" />
                Website
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {lead.maps_url && (
              <a
                href={lead.maps_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-line text-xs font-semibold text-ink hover:bg-surface-subtle transition-colors"
              >
                <MapPin className="w-3.5 h-3.5" />
                Maps
              </a>
            )}
          </div>

          {/* Contact Summary Box */}
          <div className="rounded-xl border border-line bg-surface-soft p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-ink-muted">Primary email</span>
              <span className="font-semibold text-ink break-all text-right">{lead.email || 'Not captured'}</span>
            </div>
            {lead.additional_emails && (
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">Additional emails</span>
                <span className="font-medium text-ink break-all text-right">{lead.additional_emails}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-ink-muted">Phone (+234)</span>
              <span className="font-semibold text-ink">{lead.phone || 'Not captured'}</span>
            </div>
            {lead.address && (
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">Address</span>
                <span className="text-ink text-right">{lead.address}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-ink-muted">Consent / Source</span>
              <span className="text-ink font-medium">
                {lead.consent_basis.replace(/_/g, ' ')} ({lead.source.replace(/_/g, ' ')})
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-ink-muted">Estimated deal value</span>
              <span className="font-bold text-ink">
                {formatNaira(koboToNaira(lead.estimated_value_minor))}
              </span>
            </div>
          </div>

          {/* Editable Pipeline & Assignment Controls */}
          <form onSubmit={handleSaveDetails} className="space-y-3 rounded-xl border border-line p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-accent" />
                Pipeline & Account Details
              </h3>
              {!canManage && <span className="text-[11px] text-ink-muted">Read-only role</span>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Pipeline stage</label>
                <select
                  value={stage}
                  disabled={!canManage}
                  onChange={(e) => setStage(e.target.value as CrmStage)}
                  className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
                >
                  {CRM_STAGES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} ({Math.round(s.probability * 100)}%)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Assigned rep</label>
                <select
                  value={assignedStaffId}
                  disabled={!canManage}
                  onChange={(e) => setAssignedStaffId(e.target.value)}
                  className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
                >
                  <option value="">Unassigned</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name || s.email} ({s.role})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Contact person</label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Procurement Manager name"
                  className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Job title</label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="Head of Procurement / MD"
                  className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink-muted mb-1">
                  Estimated deal value (NGN)
                </label>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  disabled={!canManage}
                  value={estimatedNaira}
                  onChange={(e) => setEstimatedNaira(e.target.value)}
                  className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink-muted mb-1">Account notes</label>
                <textarea
                  rows={2}
                  disabled={!canManage}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Products they import, buying cycle, key requirements..."
                  className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-ink-muted pt-1 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManage}
                checked={emailOptOut}
                onChange={(e) => setEmailOptOut(e.target.checked)}
                className="rounded border-line"
              />
              <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
              <span>NDPA Opt-Out: suppress this lead from all email outreach</span>
            </label>

            {saveError && <p className="text-xs font-semibold text-red-600 dark:text-red-400">{saveError}</p>}
            {saveMessage && <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{saveMessage}</p>}

            {canManage && (
              <div className="flex justify-end">
                <Button type="submit" disabled={savingLead} className="gap-1.5 !min-h-[36px] !px-3 !py-1.5 !text-xs">
                  {savingLead ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save profile
                </Button>
              </div>
            )}
          </form>

          {/* Follow-Up Tasks */}
          <div className="space-y-3 rounded-xl border border-line p-4">
            <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-accent" />
              Follow-Up Tasks ({leadTasksQuery.data?.length ?? 0})
            </h3>

            {canManage && (
              <form onSubmit={handleCreateTask} className="space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Next action (e.g. Send sourcing profile & follow up)"
                    className="flex-1 rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
                  />
                  <input
                    type="date"
                    value={taskDue}
                    onChange={(e) => setTaskDue(e.target.value)}
                    className="rounded-xl border border-line bg-surface-soft px-2.5 py-2 text-xs text-ink"
                  />
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as CrmTaskPriority)}
                    className="rounded-xl border border-line bg-surface-soft px-2.5 py-2 text-xs text-ink"
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" variant="secondary" disabled={savingTask || taskTitle.trim().length < 2} className="gap-1 !min-h-[36px] !px-3 !py-1.5 !text-xs">
                    <Plus className="w-3.5 h-3.5" />
                    Add follow-up
                  </Button>
                </div>
              </form>
            )}

            <div className="space-y-1.5">
              {(leadTasksQuery.data ?? []).length === 0 ? (
                <p className="text-xs text-ink-muted">No follow-up tasks scheduled yet.</p>
              ) : (
                (leadTasksQuery.data ?? []).map((task) => {
                  const isDone = task.status === 'done';
                  const isOverdue = !isDone && new Date(task.due_at).getTime() < Date.now();
                  return (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-soft px-3 py-2"
                    >
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() => void handleToggleTask(task)}
                        className="flex items-center gap-2 text-left min-w-0"
                      >
                        {isDone ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-ink-muted flex-shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className={`text-xs font-semibold truncate ${isDone ? 'line-through text-ink-muted' : 'text-ink'}`}>
                            {task.title}
                          </div>
                          <div className={`text-[11px] ${isOverdue ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-ink-muted'}`}>
                            Due {formatShortDateTime(task.due_at)} | {task.priority}
                          </div>
                        </div>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Log Interaction & Timeline */}
          <div className="space-y-3 rounded-xl border border-line p-4">
            <h3 className="text-sm font-bold text-ink">Interaction Log & Timeline</h3>

            {canManage && (
              <form onSubmit={handleLogActivity} className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={activityType}
                    onChange={(e) => setActivityType(e.target.value as CrmActivityType)}
                    className="rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
                  >
                    <option value="call">Phone call</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="email">Email</option>
                    <option value="meeting">Meeting</option>
                    <option value="note">Internal note</option>
                  </select>
                  <select
                    value={activityOutcome}
                    onChange={(e) => setActivityOutcome(e.target.value)}
                    className="rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-semibold text-ink"
                  >
                    {CRM_OUTCOME_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={activitySummary}
                  onChange={(e) => setActivitySummary(e.target.value)}
                  placeholder="Summary of call, WhatsApp chat, or buyer requirement..."
                  className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink"
                />
                <div className="flex justify-end">
                  <Button type="submit" disabled={savingActivity || !activitySummary.trim()} className="!min-h-[36px] !px-3 !py-1.5 !text-xs">
                    {savingActivity ? 'Logging...' : 'Log interaction'}
                  </Button>
                </div>
              </form>
            )}

            <div className="space-y-2 pt-2 border-t border-line">
              {activitiesQuery.isLoading ? (
                <p className="text-xs text-ink-muted">Loading timeline...</p>
              ) : (activitiesQuery.data ?? []).length === 0 ? (
                <p className="text-xs text-ink-muted">No logged interactions yet.</p>
              ) : (
                (activitiesQuery.data ?? []).map((act) => (
                  <div key={act.id} className="rounded-lg bg-surface-soft border border-line px-3 py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                        {act.activity_type.replace(/_/g, ' ')}
                        {act.outcome ? ` | ${act.outcome.replace(/_/g, ' ')}` : ''}
                      </span>
                      <span className="text-[11px] text-ink-muted">{formatShortDateTime(act.created_at)}</span>
                    </div>
                    <p className="text-xs text-ink whitespace-pre-wrap">{act.summary}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
