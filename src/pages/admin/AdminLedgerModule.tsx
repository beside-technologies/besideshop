import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Landmark,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Trash2,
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
  buildJournalIdempotencyKey,
  computeFinancialStatements,
  computeTrialBalance,
  validateBalancedJournalDraft,
  type DraftJournalLine,
} from '../../lib/erpLogisticsLedger.ts';
import type {
  ExpenditureCurrency,
  LedgerAccountRow,
  LedgerJournalRow,
  LedgerPeriodLockRow,
  LedgerPostingRow,
} from '../../lib/database.types.ts';

type LedgerTab = 'trial_balance' | 'pnl' | 'balance_sheet' | 'journals' | 'accounts_locks';

interface EditableLine {
  key: string;
  accountId: string;
  side: 'debit' | 'credit';
  amountText: string;
  memo: string;
}

function parseMajorToMinor(raw: string): number {
  const cleaned = raw.replace(/[^\d.]/g, '');
  const n = Number.parseFloat(cleaned);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 100);
}

function sourceBadgeLabel(sourceType: LedgerJournalRow['source_type']): string {
  switch (sourceType) {
    case 'customer_payment':
      return 'Customer Payment';
    case 'ap_disbursement':
      return 'AP Disbursement';
    case 'reversal':
      return 'Reversal';
    case 'adjustment':
      return 'Adjustment';
    default:
      return 'Manual';
  }
}

export const AdminLedgerPage: React.FC = () => {
  const { staffRole } = useAuth();
  const queryClient = useQueryClient();

  const canPost = hasAdminPermission(staffRole, 'ledger:post');
  const canLockPeriod = hasAdminPermission(staffRole, 'ledger:lock_period');

  const [activeTab, setActiveTab] = useState<LedgerTab>('trial_balance');
  const [currency, setCurrency] = useState<ExpenditureCurrency>('NGN');
  const [expandedJournals, setExpandedJournals] = useState<Record<string, boolean>>({});
  const [syncing, setSyncing] = useState(false);

  // New manual journal form
  const [composerOpen, setComposerOpen] = useState(false);
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<EditableLine[]>([
    { key: 'line-1', accountId: '', side: 'debit', amountText: '', memo: '' },
    { key: 'line-2', accountId: '', side: 'credit', amountText: '', memo: '' },
  ]);
  const [postingJournal, setPostingJournal] = useState(false);

  // Reversal inline prompt
  const [reversingJournalId, setReversingJournalId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalBusy, setReversalBusy] = useState(false);

  // Period lock form (Owner only)
  const [lockPeriodYm, setLockPeriodYm] = useState(() => {
    const d = new Date();
    const prevMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
    return prevMonth.toISOString().slice(0, 7);
  });
  const [lockNote, setLockNote] = useState('');
  const [lockingBusy, setLockingBusy] = useState(false);

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const ledgerQuery = useQuery({
    queryKey: ['admin-general-ledger'],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client is not configured.');

      const [acctRes, jrnRes, postRes, lockRes] = await Promise.all([
        supabase.from('ledger_accounts').select('*').order('code', { ascending: true }),
        supabase
          .from('ledger_journals')
          .select('*')
          .order('entry_date', { ascending: false })
          .order('posted_at', { ascending: false })
          .limit(300),
        supabase
          .from('ledger_postings')
          .select('*')
          .order('created_at', { ascending: true })
          .limit(2000),
        supabase
          .from('ledger_period_locks')
          .select('*')
          .order('period_ym', { ascending: false }),
      ]);

      const needsMigration = Boolean(
        acctRes.error &&
          /relation .*ledger_accounts.* does not exist|schema cache/i.test(acctRes.error.message)
      );

      if (needsMigration) {
        return {
          needsMigration: true,
          accounts: [] as LedgerAccountRow[],
          journals: [] as LedgerJournalRow[],
          postings: [] as LedgerPostingRow[],
          periodLocks: [] as LedgerPeriodLockRow[],
        };
      }

      if (acctRes.error) throw new Error(acctRes.error.message);
      if (jrnRes.error) throw new Error(jrnRes.error.message);
      if (postRes.error) throw new Error(postRes.error.message);
      if (lockRes.error) throw new Error(lockRes.error.message);

      return {
        needsMigration: false,
        accounts: (acctRes.data as LedgerAccountRow[]) ?? [],
        journals: (jrnRes.data as LedgerJournalRow[]) ?? [],
        postings: (postRes.data as LedgerPostingRow[]) ?? [],
        periodLocks: (lockRes.data as LedgerPeriodLockRow[]) ?? [],
      };
    },
  });

  const accounts = ledgerQuery.data?.accounts ?? [];
  const journals = ledgerQuery.data?.journals ?? [];
  const postings = ledgerQuery.data?.postings ?? [];
  const periodLocks = ledgerQuery.data?.periodLocks ?? [];
  const needsMigration = ledgerQuery.data?.needsMigration ?? false;

  const accountById = useMemo(() => {
    const map = new Map<string, LedgerAccountRow>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  const postingsByJournal = useMemo(() => {
    const map = new Map<string, LedgerPostingRow[]>();
    for (const p of postings) {
      const list = map.get(p.journal_id) ?? [];
      list.push(p);
      map.set(p.journal_id, list);
    }
    return map;
  }, [postings]);

  const reversedJournalIds = useMemo(() => {
    const set = new Set<string>();
    for (const j of journals) {
      if (j.reversed_journal_id) set.add(j.reversed_journal_id);
    }
    return set;
  }, [journals]);

  const trialBalance = useMemo(
    () => computeTrialBalance(accounts, postings, currency),
    [accounts, postings, currency]
  );

  const statements = useMemo(
    () => computeFinancialStatements(accounts, postings, currency),
    [accounts, postings, currency]
  );

  const draftValidation = useMemo(() => {
    const mapped: DraftJournalLine[] = lines.map((l) => {
      const acct = accountById.get(l.accountId);
      return {
        accountId: l.accountId,
        currency: acct?.currency_code ?? 'NGN',
        side: l.side,
        amountMinor: parseMajorToMinor(l.amountText),
        memo: l.memo,
      };
    });
    return validateBalancedJournalDraft(mapped);
  }, [accountById, lines]);

  const handleSyncOperations = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSyncing(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.rpc('sync_ledger_from_operations');
      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }
      const res = (data as { posted_inflows?: number; posted_outflows?: number } | null) ?? {};
      const inflows = res.posted_inflows ?? 0;
      const outflows = res.posted_outflows ?? 0;
      await queryClient.invalidateQueries({ queryKey: ['admin-general-ledger'] });
      setFeedback({
        tone: 'success',
        text:
          inflows === 0 && outflows === 0
            ? 'Ledger is already up to date. Zero new confirmed payments or AP disbursements to sync.'
            : `Synced ${inflows} confirmed customer ${inflows === 1 ? 'payment' : 'payments'} and ${outflows} AP ${outflows === 1 ? 'disbursement' : 'disbursements'} into balanced ledger journals.`,
      });
    } finally {
      setSyncing(false);
    }
  };

  const handlePostManualJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 3) {
      setFeedback({ tone: 'danger', text: 'Enter a journal description (at least 3 characters).' });
      return;
    }
    if (!draftValidation.valid) {
      setFeedback({ tone: 'danger', text: draftValidation.error ?? 'Journal is not balanced.' });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setPostingJournal(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.rpc('post_ledger_journal', {
        p_idempotency_key: buildJournalIdempotencyKey(),
        p_entry_date: entryDate,
        p_description: description.trim(),
        p_lines: draftValidation.rpcPayload,
        p_source_type: 'manual',
        p_source_id: null,
      });

      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }

      const posted = data as LedgerJournalRow | null;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-general-ledger'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      setComposerOpen(false);
      setDescription('');
      setLines([
        { key: 'line-1', accountId: '', side: 'debit', amountText: '', memo: '' },
        { key: 'line-2', accountId: '', side: 'credit', amountText: '', memo: '' },
      ]);
      setFeedback({
        tone: 'success',
        text: `Balanced journal ${posted?.journal_number ?? ''} posted permanently to the General Ledger.`,
      });
    } finally {
      setPostingJournal(false);
    }
  };

  const handleReverseJournal = async (journalId: string) => {
    if (reversalReason.trim().length < 5) {
      setFeedback({ tone: 'danger', text: 'Provide a clear reversal reason (at least 5 characters).' });
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setReversalBusy(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.rpc('reverse_ledger_journal', {
        p_journal_id: journalId,
        p_reason: reversalReason.trim(),
      });
      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }
      const rev = data as LedgerJournalRow | null;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-general-ledger'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      setReversingJournalId(null);
      setReversalReason('');
      setFeedback({
        tone: 'success',
        text: `Reversing journal ${rev?.journal_number ?? ''} posted. Original journal stays immutable for audit history.`,
      });
    } finally {
      setReversalBusy(false);
    }
  };

  const handleLockPeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setLockingBusy(true);
    setFeedback(null);
    try {
      const { error } = await supabase.rpc('lock_ledger_period', {
        p_period_ym: lockPeriodYm.trim(),
        p_note: lockNote.trim(),
      });
      if (error) {
        setFeedback({ tone: 'danger', text: error.message });
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-general-ledger'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit-log'] }),
      ]);
      setLockNote('');
      setFeedback({
        tone: 'success',
        text: `Accounting period ${lockPeriodYm} is now locked against further postings.`,
      });
    } finally {
      setLockingBusy(false);
    }
  };

  if (ledgerQuery.isLoading) {
    return <LoadingState rows={4} label="Loading double-entry General Ledger..." />;
  }

  if (ledgerQuery.isError) {
    return (
      <ErrorState
        title="Could not load General Ledger"
        description={
          ledgerQuery.error instanceof Error ? ledgerQuery.error.message : 'Please refresh and try again.'
        }
        onRetry={() => void ledgerQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-accent">
            Immutable Double-Entry Accounting
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight mt-0.5">
            General Ledger & Financial Statements
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Append-only multi-currency books protected by PostgreSQL deferred zero-sum constraints, reversing journals, and Owner monthly period locks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Statement currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as ExpenditureCurrency)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-surface border border-line-strong text-xs font-bold text-ink"
          >
            <option value="NGN">NGN Books</option>
            <option value="USD">USD Books</option>
            <option value="CNY">CNY Books</option>
          </select>

          <Button
            variant="secondary"
            onClick={() => void ledgerQuery.refetch()}
            className="!min-h-[38px] !px-3 !py-1.5 !text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </Button>

          {canPost && !needsMigration && (
            <>
              <Button
                variant="secondary"
                disabled={syncing}
                onClick={() => void handleSyncOperations()}
                className="!min-h-[38px] !px-3 !py-1.5 !text-xs"
              >
                {syncing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Landmark className="w-3.5 h-3.5" />
                )}
                <span>Sync Payments & AP</span>
              </Button>

              <Button
                variant="primary"
                onClick={() => {
                  setFeedback(null);
                  setComposerOpen((prev) => !prev);
                }}
                className="!min-h-[38px] !px-3.5 !py-1.5 !text-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Post journal</span>
              </Button>
            </>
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
              in Supabase SQL Editor to seed the Chart of Accounts and activate the Double-Entry General Ledger.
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

      {/* KPI Health Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface rounded-2xl border border-line p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Trial Balance Check ({currency})</span>
            <Scale className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2">
            <StatusBadge
              tone={trialBalance.isBalanced ? 'success' : 'danger'}
              label={
                trialBalance.isBalanced
                  ? 'Balanced (Zero Drift)'
                  : `Drift: ${formatMinorMoney(trialBalance.netDriftMinor, currency)}`
              }
            />
          </div>
          <div className="text-[11px] text-ink-muted mt-1.5">
            {journals.length} immutable {journals.length === 1 ? 'journal' : 'journals'}
          </div>
        </div>

        <div className="bg-surface rounded-2xl border border-line p-4">
          <div className="text-xs font-semibold text-ink-muted">Total Revenue ({currency})</div>
          <div className="text-xl font-extrabold text-ink mt-1.5 truncate">
            {formatMinorMoney(statements.totalRevenueMinor, currency)}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            Gross Profit: {formatMinorMoney(statements.grossProfitMinor, currency)}
          </div>
        </div>

        <div className="bg-surface rounded-2xl border border-line p-4">
          <div className="text-xs font-semibold text-ink-muted">Net Income ({currency})</div>
          <div
            className={`text-xl font-extrabold mt-1.5 truncate ${
              statements.netIncomeMinor < 0 ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {formatMinorMoney(statements.netIncomeMinor, currency)}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            Assets: {formatMinorMoney(statements.totalAssetsMinor, currency)}
          </div>
        </div>

        <div className="bg-surface rounded-2xl border border-line p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Locked Periods</span>
            <Lock className="w-4 h-4 text-accent" />
          </div>
          <div className="text-2xl font-extrabold text-ink mt-1.5">{periodLocks.length}</div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            {periodLocks[0] ? `Latest lock: ${periodLocks[0].period_ym}` : 'No closed months yet'}
          </div>
        </div>
      </div>

      {/* Balanced Manual Journal Entry Composer */}
      {composerOpen && canPost && (
        <form
          onSubmit={handlePostManualJournal}
          className="bg-surface rounded-2xl border border-line-strong p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-line pb-3">
            <div>
              <h2 className="text-base font-bold text-ink">Post Balanced Double-Entry Journal</h2>
              <p className="text-xs text-ink-muted">
                Every currency in this entry must balance to zero (Debits === Credits) before PostgreSQL commits it.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink"
              aria-label="Close composer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Entry Date</label>
              <input
                type="date"
                required
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs text-ink"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-ink mb-1">Journal Narration</label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Owner capital injection to NGN operations bank account"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-soft border border-line-strong text-xs text-ink"
              />
            </div>
          </div>

          <div className="space-y-2">
            {lines.map((line, idx) => (
              <div
                key={line.key}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-surface-soft p-2.5 rounded-xl border border-line"
              >
                <div className="sm:col-span-4">
                  <select
                    aria-label={`Line ${idx + 1} account`}
                    value={line.accountId}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((item) =>
                          item.key === line.key ? { ...item, accountId: e.target.value } : item
                        )
                      )
                    }
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-xl bg-surface border border-line-strong text-xs text-ink"
                  >
                    <option value="">Select GL account...</option>
                    {accounts
                      .filter((a) => a.is_active)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} - {a.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <select
                    aria-label={`Line ${idx + 1} side`}
                    value={line.side}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((item) =>
                          item.key === line.key
                            ? { ...item, side: e.target.value as 'debit' | 'credit' }
                            : item
                        )
                      )
                    }
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-xl bg-surface border border-line-strong text-xs font-semibold text-ink"
                  >
                    <option value="debit">Debit (Dr)</option>
                    <option value="credit">Credit (Cr)</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Amount"
                    value={line.amountText}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((item) =>
                          item.key === line.key ? { ...item, amountText: e.target.value } : item
                        )
                      )
                    }
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-xl bg-surface border border-line-strong text-xs font-mono text-ink"
                  />
                </div>

                <div className="sm:col-span-3">
                  <input
                    type="text"
                    placeholder="Line memo (optional)"
                    value={line.memo}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((item) =>
                          item.key === line.key ? { ...item, memo: e.target.value } : item
                        )
                      )
                    }
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-xl bg-surface border border-line-strong text-xs text-ink"
                  />
                </div>

                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    disabled={lines.length <= 2}
                    onClick={() => setLines((prev) => prev.filter((item) => item.key !== line.key))}
                    className="p-1.5 rounded-lg text-ink-muted hover:text-red-500 disabled:opacity-30"
                    aria-label="Remove line"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  {
                    key: `line-${Date.now()}-${prev.length + 1}`,
                    accountId: '',
                    side: 'credit',
                    amountText: '',
                    memo: '',
                  },
                ])
              }
              className="!min-h-[34px] !px-3 !py-1 !text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add posting line</span>
            </Button>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              {Object.entries(draftValidation.currencyTotals).map(([ccy, totals]) => (
                <span key={ccy} className="font-mono text-ink-muted">
                  {ccy}: Dr {formatMinorMoney(totals.debits, ccy)} | Cr{' '}
                  {formatMinorMoney(totals.credits, ccy)}
                </span>
              ))}
              <StatusBadge
                tone={draftValidation.valid ? 'success' : 'warning'}
                label={draftValidation.valid ? 'Balanced' : draftValidation.error ?? 'Unbalanced'}
              />
              <Button
                type="submit"
                variant="primary"
                disabled={postingJournal || !draftValidation.valid}
                className="!min-h-[36px] !px-4 !py-1.5 !text-xs"
              >
                {postingJournal ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>Post immutable journal</span>
              </Button>
            </div>
          </div>
        </form>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-line pb-2">
        {(
          [
            { id: 'trial_balance', label: 'Trial Balance' },
            { id: 'pnl', label: 'Profit & Loss (P&L)' },
            { id: 'balance_sheet', label: 'Balance Sheet' },
            { id: 'journals', label: `Journal Explorer (${journals.length})` },
            { id: 'accounts_locks', label: 'Chart of Accounts & Period Locks' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === tab.id
                ? 'bg-brand text-brand-ink'
                : 'bg-surface text-ink-muted border border-line hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: TRIAL BALANCE */}
      {activeTab === 'trial_balance' && (
        <section className="bg-surface rounded-2xl border border-line overflow-hidden">
          <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink">Trial Balance ({currency})</h2>
              <p className="text-xs text-ink-muted">
                Aggregated directly from immutable posted ledger lines. Total Debits must equal Total Credits.
              </p>
            </div>
            <StatusBadge
              tone={trialBalance.isBalanced ? 'success' : 'danger'}
              label={trialBalance.isBalanced ? 'Debits === Credits' : 'Out of balance'}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-surface-soft text-ink-muted border-b border-line">
                <tr>
                  <th className="px-4 py-3 font-semibold">Code</th>
                  <th className="px-4 py-3 font-semibold">Account Name</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Debits</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Credits</th>
                  <th className="px-4 py-3 text-right font-semibold">Normal Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {trialBalance.rows.map((row) => (
                  <tr key={row.accountId} className="hover:bg-surface-soft/50">
                    <td className="px-4 py-2.5 font-mono font-bold text-accent">{row.code}</td>
                    <td className="px-4 py-2.5 font-semibold text-ink">{row.name}</td>
                    <td className="px-4 py-2.5 capitalize text-ink-muted">{row.accountType}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-ink">
                      {row.debitTotalMinor > 0 ? formatMinorMoney(row.debitTotalMinor, currency) : '-'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-ink">
                      {row.creditTotalMinor > 0 ? formatMinorMoney(row.creditTotalMinor, currency) : '-'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-ink">
                      {formatMinorMoney(row.normalDisplayMinor, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-surface-soft border-t-2 border-line-strong font-bold text-ink">
                <tr>
                  <td colSpan={3} className="px-4 py-3">
                    Total ({currency})
                  </td>
                  <td className="px-4 py-3 text-right font-mono">
                    {formatMinorMoney(trialBalance.totalDebitsMinor, currency)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono">
                    {formatMinorMoney(trialBalance.totalCreditsMinor, currency)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono">
                    Drift: {formatMinorMoney(trialBalance.netDriftMinor, currency)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: PROFIT & LOSS (P&L) */}
      {activeTab === 'pnl' && (
        <section className="bg-surface rounded-2xl border border-line p-5 space-y-5">
          <div>
            <h2 className="text-base font-bold text-ink">Income Statement / Profit & Loss ({currency})</h2>
            <p className="text-xs text-ink-muted">
              Real-time revenue, direct factory/freight/customs costs, gross profit, operating overhead, and net income.
            </p>
          </div>

          <div className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <div className="font-bold uppercase tracking-wider text-accent">Revenue</div>
              {statements.revenueRows.map((r) => (
                <div key={r.accountId} className="flex justify-between py-1.5 border-b border-line">
                  <span className="text-ink">
                    <span className="font-mono text-ink-muted mr-2">{r.code}</span>
                    {r.name}
                  </span>
                  <span className="font-mono font-semibold text-ink">
                    {formatMinorMoney(r.normalDisplayMinor, currency)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between pt-1.5 font-bold text-ink text-sm">
                <span>Total Revenue</span>
                <span className="font-mono">{formatMinorMoney(statements.totalRevenueMinor, currency)}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="font-bold uppercase tracking-wider text-accent">
                Direct Cost of Goods, Freight, Customs & FX
              </div>
              {statements.directCostRows.map((r) => (
                <div key={r.accountId} className="flex justify-between py-1.5 border-b border-line">
                  <span className="text-ink">
                    <span className="font-mono text-ink-muted mr-2">{r.code}</span>
                    {r.name}
                  </span>
                  <span className="font-mono font-semibold text-ink">
                    {formatMinorMoney(r.normalDisplayMinor, currency)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between pt-1.5 font-bold text-ink text-sm">
                <span>Gross Profit</span>
                <span className="font-mono">{formatMinorMoney(statements.grossProfitMinor, currency)}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="font-bold uppercase tracking-wider text-accent">Operating Expenses</div>
              {statements.operatingExpenseRows.map((r) => (
                <div key={r.accountId} className="flex justify-between py-1.5 border-b border-line">
                  <span className="text-ink">
                    <span className="font-mono text-ink-muted mr-2">{r.code}</span>
                    {r.name}
                  </span>
                  <span className="font-mono font-semibold text-ink">
                    {formatMinorMoney(r.normalDisplayMinor, currency)}
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-surface-soft border border-line-strong p-4 flex items-center justify-between text-base font-extrabold">
              <span>Net Income ({currency})</span>
              <span
                className={`font-mono ${
                  statements.netIncomeMinor < 0 ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {formatMinorMoney(statements.netIncomeMinor, currency)}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: BALANCE SHEET */}
      {activeTab === 'balance_sheet' && (
        <section className="bg-surface rounded-2xl border border-line p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink">Balance Sheet ({currency})</h2>
              <p className="text-xs text-ink-muted">
                Verifies Assets === Liabilities + Equity + Current Period Net Income.
              </p>
            </div>
            <StatusBadge
              tone={statements.isBalanceSheetBalanced ? 'success' : 'danger'}
              label={
                statements.isBalanceSheetBalanced
                  ? 'Accounting Equation Balanced'
                  : `Gap: ${formatMinorMoney(statements.balanceSheetGapMinor, currency)}`
              }
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className="space-y-2">
              <div className="font-bold uppercase tracking-wider text-accent">Assets</div>
              {statements.assetRows.map((r) => (
                <div key={r.accountId} className="flex justify-between py-1.5 border-b border-line">
                  <span className="text-ink">
                    <span className="font-mono text-ink-muted mr-2">{r.code}</span>
                    {r.name}
                  </span>
                  <span className="font-mono font-semibold text-ink">
                    {formatMinorMoney(r.normalDisplayMinor, currency)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between pt-2 font-extrabold text-sm text-ink">
                <span>Total Assets</span>
                <span className="font-mono">{formatMinorMoney(statements.totalAssetsMinor, currency)}</span>
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <div className="font-bold uppercase tracking-wider text-accent">Liabilities</div>
                {statements.liabilityRows.map((r) => (
                  <div key={r.accountId} className="flex justify-between py-1.5 border-b border-line">
                    <span className="text-ink">
                      <span className="font-mono text-ink-muted mr-2">{r.code}</span>
                      {r.name}
                    </span>
                    <span className="font-mono font-semibold text-ink">
                      {formatMinorMoney(r.normalDisplayMinor, currency)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between pt-1.5 font-bold text-ink">
                  <span>Total Liabilities</span>
                  <span className="font-mono">
                    {formatMinorMoney(statements.totalLiabilitiesMinor, currency)}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-bold uppercase tracking-wider text-accent">Equity</div>
                {statements.equityRows.map((r) => (
                  <div key={r.accountId} className="flex justify-between py-1.5 border-b border-line">
                    <span className="text-ink">
                      <span className="font-mono text-ink-muted mr-2">{r.code}</span>
                      {r.name}
                    </span>
                    <span className="font-mono font-semibold text-ink">
                      {formatMinorMoney(r.normalDisplayMinor, currency)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between py-1.5 border-b border-line">
                  <span className="text-ink font-semibold">Current Period Net Income</span>
                  <span className="font-mono font-semibold text-ink">
                    {formatMinorMoney(statements.netIncomeMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 font-extrabold text-sm text-ink">
                  <span>Total Liabilities & Equity</span>
                  <span className="font-mono">
                    {formatMinorMoney(
                      statements.totalLiabilitiesMinor + statements.totalEquityWithNetIncomeMinor,
                      currency
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: JOURNAL EXPLORER */}
      {activeTab === 'journals' && (
        <section className="space-y-3">
          {journals.length === 0 ? (
            <EmptyState
              title="No journals posted yet"
              description="Click Sync Payments & AP above to automatically post confirmed customer payments and AP disbursements, or post a manual balanced journal."
            />
          ) : (
            journals.map((jrn) => {
              const jLines = postingsByJournal.get(jrn.id) ?? [];
              const isExpanded = Boolean(expandedJournals[jrn.id]);
              const alreadyReversed = reversedJournalIds.has(jrn.id);
              const isReversalEntry = jrn.source_type === 'reversal';

              return (
                <div key={jrn.id} className="bg-surface rounded-2xl border border-line overflow-hidden">
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedJournals((prev) => ({ ...prev, [jrn.id]: !prev[jrn.id] }))
                      }
                      className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 text-ink-muted mt-0.5 flex-shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-ink-muted mt-0.5 flex-shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-accent">
                            {jrn.journal_number}
                          </span>
                          <span className="text-xs font-mono text-ink-muted">{jrn.entry_date}</span>
                          <StatusBadge
                            tone={isReversalEntry ? 'warning' : 'info'}
                            label={sourceBadgeLabel(jrn.source_type)}
                          />
                          {alreadyReversed && <StatusBadge tone="neutral" label="Reversed" />}
                        </div>
                        <div className="text-sm font-semibold text-ink mt-0.5">
                          {jrn.description}
                        </div>
                      </div>
                    </button>

                    {canPost && !alreadyReversed && !isReversalEntry && (
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setReversingJournalId(reversingJournalId === jrn.id ? null : jrn.id);
                          setReversalReason('');
                        }}
                        className="!min-h-[34px] !px-3 !py-1 !text-xs self-start sm:self-center"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reverse</span>
                      </Button>
                    )}
                  </div>

                  {reversingJournalId === jrn.id && (
                    <div className="px-4 pb-4 pt-2 border-t border-line bg-surface-soft flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={reversalReason}
                        onChange={(e) => setReversalReason(e.target.value)}
                        placeholder="Mandatory audit reason for reversal (min 5 chars)..."
                        className="flex-1 min-h-[36px] px-3 py-1.5 rounded-xl bg-surface border border-line-strong text-xs text-ink"
                      />
                      <Button
                        variant="primary"
                        disabled={reversalBusy}
                        onClick={() => void handleReverseJournal(jrn.id)}
                        className="!min-h-[36px] !px-3.5 !py-1.5 !text-xs"
                      >
                        {reversalBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3.5 h-3.5" />
                        )}
                        <span>Confirm reversal</span>
                      </Button>
                    </div>
                  )}

                  {isExpanded && (
                    <div className="border-t border-line bg-surface-soft/50 overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="text-ink-muted border-b border-line">
                          <tr>
                            <th className="px-4 py-2 font-semibold">Account</th>
                            <th className="px-4 py-2 font-semibold">Memo</th>
                            <th className="px-4 py-2 text-right font-semibold">Debit</th>
                            <th className="px-4 py-2 text-right font-semibold">Credit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {jLines.map((line) => {
                            const acct = accountById.get(line.account_id);
                            const isDebit = line.amount_minor > 0;
                            return (
                              <tr key={line.id}>
                                <td className="px-4 py-2 font-semibold text-ink">
                                  <span className="font-mono text-accent mr-1.5">
                                    {acct?.code ?? ''}
                                  </span>
                                  {acct?.name ?? line.account_id.slice(0, 8)}
                                </td>
                                <td className="px-4 py-2 text-ink-muted">{line.line_memo || '-'}</td>
                                <td className="px-4 py-2 text-right font-mono text-ink">
                                  {isDebit
                                    ? formatMinorMoney(line.amount_minor, line.currency_code)
                                    : '-'}
                                </td>
                                <td className="px-4 py-2 text-right font-mono text-ink">
                                  {!isDebit
                                    ? formatMinorMoney(
                                        Math.abs(line.amount_minor),
                                        line.currency_code
                                      )
                                    : '-'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}

      {/* TAB 5: CHART OF ACCOUNTS & PERIOD LOCKS */}
      {activeTab === 'accounts_locks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-7 bg-surface rounded-2xl border border-line overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold text-ink">
                Chart of Accounts ({accounts.length})
              </h2>
            </div>
            <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-surface-soft text-ink-muted border-b border-line sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Code</th>
                    <th className="px-4 py-2.5 font-semibold">Name</th>
                    <th className="px-4 py-2.5 font-semibold">Type</th>
                    <th className="px-4 py-2.5 font-semibold">CCY</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {accounts.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-2 font-mono font-bold text-accent">{a.code}</td>
                      <td className="px-4 py-2 text-ink font-medium">{a.name}</td>
                      <td className="px-4 py-2 capitalize text-ink-muted">{a.account_type}</td>
                      <td className="px-4 py-2 font-mono text-ink">{a.currency_code}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="lg:col-span-5 bg-surface rounded-2xl border border-line p-5 space-y-4">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold text-ink">Monthly Period Locks (Owner Only)</h2>
            </div>
            <p className="text-xs text-ink-muted">
              Closing a month prevents any backdated manual journals, operational syncs, or reversals from altering that period.
            </p>

            {canLockPeriod ? (
              <form onSubmit={handleLockPeriod} className="space-y-3 rounded-xl bg-surface-soft border border-line p-4">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Period (YYYY-MM)
                  </label>
                  <input
                    type="text"
                    required
                    pattern="[0-9]{4}-(0[1-9]|1[0-2])"
                    value={lockPeriodYm}
                    onChange={(e) => setLockPeriodYm(e.target.value)}
                    placeholder="2026-11"
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface border border-line-strong text-xs font-mono text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Close note (optional)
                  </label>
                  <input
                    type="text"
                    value={lockNote}
                    onChange={(e) => setLockNote(e.target.value)}
                    placeholder="Reconciled against bank statement and NRS VAT/WHT"
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-surface border border-line-strong text-xs text-ink"
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={lockingBusy}
                  className="!min-h-[36px] !px-4 !py-1.5 !text-xs w-full"
                >
                  {lockingBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  <span>Lock accounting period</span>
                </Button>
              </form>
            ) : (
              <div className="rounded-xl border border-line bg-surface-soft p-3 text-xs text-ink-muted">
                Only an active Owner can lock accounting periods.
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-bold text-ink">Closed Months</div>
              {periodLocks.length === 0 ? (
                <p className="text-xs text-ink-muted">No accounting periods locked yet.</p>
              ) : (
                periodLocks.map((lk) => (
                  <div
                    key={lk.period_ym}
                    className="rounded-xl border border-line bg-surface-soft px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-mono font-bold text-ink">{lk.period_ym}</div>
                      {lk.lock_note && <div className="text-[11px] text-ink-muted">{lk.lock_note}</div>}
                    </div>
                    <StatusBadge tone="danger" label="Locked" />
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
