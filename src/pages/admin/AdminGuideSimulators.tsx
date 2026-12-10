import React, { useState } from 'react';
import {
  Anchor,
  ArrowRight,
  Award,
  BarChart3,
  Calculator,
  Camera,
  CheckCircle2,
  Command,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Landmark,
  Lock,
  Mail,
  Monitor,
  Paperclip,
  Play,
  RotateCcw,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Ship,
  Smartphone,
  Tablet,
  Target,
  Truck,
  Upload,
  UserPlus,
  Video,
} from 'lucide-react';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';

export type PreviewViewport = 'auto' | 'desktop' | 'tablet' | 'mobile';

export type GuideSimulatorId =
  | 'erp-command-portal-isolation'
  | 'crm-pipeline-leads'
  | 'requests-inquiries'
  | 'quotes-margins'
  | 'payments-receipts'
  | 'invoices-nrs-tax'
  | 'payouts-ap-wht-margin'
  | 'general-ledger-statements'
  | 'orders-milestones-tracking'
  | 'shipments-customs-landed-cost'
  | 'samples-qc-videos'
  | 'chat-video-clips'
  | 'suppliers-vault'
  | 'kyb-verification'
  | 'security-staff-mfa'
  | 'pricing-analytics-staff-audit';

interface AdminGuideSimulatorProps {
  id: GuideSimulatorId;
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (stepIndex: number) => void;
}

const DeviceFrame: React.FC<{
  viewport: PreviewViewport;
  routeLabel: string;
  onReset?: () => void;
  showReset?: boolean;
  children: React.ReactNode;
}> = ({ viewport, routeLabel, onReset, showReset = false, children }) => {
  const widthClass =
    viewport === 'mobile'
      ? 'max-w-[336px] mx-auto'
      : viewport === 'tablet'
      ? 'max-w-[540px] mx-auto'
      : 'w-full';

  const isCompactMode = viewport === 'mobile';

  return (
    <div className={`${widthClass} transition-all duration-200`}>
      <div
        className={`rounded-2xl border-2 border-line-strong bg-surface overflow-hidden shadow-sm ${
          isCompactMode ? 'rounded-[26px]' : 'rounded-2xl'
        }`}
      >
        {/* Adaptive Chrome: Desktop Browser Bar on PC/Tablet, Mobile Admin Bar on Phone */}
        {isCompactMode ? (
          <div className="bg-surface border-b border-line px-3.5 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Smartphone className="w-3.5 h-3.5 text-accent flex-shrink-0" />
              <span className="font-mono text-[10px] font-bold text-ink truncate">
                {routeLabel}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {showReset && onReset && (
                <button
                  type="button"
                  onClick={onReset}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-accent hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
              <span className="px-1.5 py-0.5 rounded bg-tint text-accent text-[9px] font-bold">
                Sandbox
              </span>
            </div>
          </div>
        ) : (
          <div className="bg-surface-soft border-b border-line px-3.5 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="hidden sm:flex items-center gap-1" aria-hidden="true">
                <span className="w-2.5 h-2.5 rounded-full bg-line-strong" />
                <span className="w-2.5 h-2.5 rounded-full bg-line-strong" />
                <span className="w-2.5 h-2.5 rounded-full bg-line-strong" />
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-surface border border-line font-mono text-[10.5px] font-semibold text-ink truncate">
                {viewport === 'tablet' ? (
                  <Tablet className="w-3 h-3 text-accent flex-shrink-0" />
                ) : (
                  <Monitor className="w-3 h-3 text-accent flex-shrink-0" />
                )}
                <span className="truncate">besideshop.org{routeLabel}</span>
              </span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {showReset && onReset && (
                <button
                  type="button"
                  onClick={onReset}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset demo</span>
                </button>
              )}
              <span className="px-2 py-0.5 rounded-full bg-tint text-accent text-[10px] font-bold">
                Interactive preview
              </span>
            </div>
          </div>
        )}

        {/* Simulated Admin Workspace Body */}
        <div
          className={`bg-surface-soft ${
            isCompactMode ? 'p-3' : 'p-3.5 sm:p-4'
          } space-y-3 text-xs`}
        >
          {children}
        </div>
      </div>
    </div>
  );
};

function ringFor(active: boolean): string {
  return active ? 'ring-2 ring-brand border-brand' : 'border-line';
}

/* 1. REQUEST QUEUE & WEBSITE INQUIRIES */
const RequestsInquiriesSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [tab, setTab] = useState<'requests' | 'inquiries'>('requests');
  const [reqStatus, setReqStatus] = useState<'submitted' | 'sourcing'>('submitted');
  const [assignee, setAssignee] = useState('Unassigned');
  const [sheetDownloaded, setSheetDownloaded] = useState(false);
  const [inqStatus, setInqStatus] = useState<'new' | 'contacted' | 'converted'>('new');
  const [convertedRef, setConvertedRef] = useState<string | null>(null);

  const effectiveTab = activeStep >= 3 ? 'inquiries' : tab;
  const dirty =
    reqStatus !== 'submitted' ||
    assignee !== 'Unassigned' ||
    sheetDownloaded ||
    inqStatus !== 'new' ||
    convertedRef !== null;

  const reset = () => {
    setTab('requests');
    setReqStatus('submitted');
    setAssignee('Unassigned');
    setSheetDownloaded(false);
    setInqStatus('new');
    setConvertedRef(null);
  };

  return (
    <DeviceFrame
      viewport={viewport}
      routeLabel="/admin"
      showReset={dirty}
      onReset={reset}
    >
      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-surface p-1 border border-line">
          <button
            type="button"
            onClick={() => {
              setTab('requests');
              onStepHint?.(0);
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
              effectiveTab === 'requests'
                ? 'bg-brand text-brand-ink'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Customer Requests (4)
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('inquiries');
              onStepHint?.(3);
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
              effectiveTab === 'inquiries'
                ? 'bg-brand text-brand-ink'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Website Inquiries (2)
          </button>
        </div>
      </div>

      {effectiveTab === 'requests' ? (
        <div className="space-y-2.5">
          {/* Request Row + Multi-item & Excel download */}
          <div className={`bg-surface rounded-xl border p-3 space-y-2 ${ringFor(activeStep === 0 || activeStep === 1)}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-bold text-ink">BS-REQ-100048</span>
                <span className="text-ink-muted">| Solar & Power</span>
              </div>
              <StatusBadge
                tone={reqStatus === 'sourcing' ? 'info' : 'neutral'}
                label={reqStatus === 'sourcing' ? 'Sourcing' : 'Submitted'}
              />
            </div>
            <div className="font-bold text-ink text-xs sm:text-sm">
              5kVA Hybrid Inverter + 2 more items
            </div>
            <div className="text-[11px] text-ink-muted">
              3 items (90 total) | Lagos | Assigned: <strong className="text-ink">{assignee}</strong>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-ink">
                <FileSpreadsheet className="w-3.5 h-3.5 text-accent" />
                <span className="font-semibold">Q2_Solar_Restock.xlsx</span>
                <span className="px-1.5 py-0.5 rounded bg-tint text-accent text-[9.5px] font-bold">
                  Spreadsheet
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSheetDownloaded(true);
                  onStepHint?.(1);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-line-strong bg-surface-soft hover:bg-surface-subtle text-[11px] font-bold text-ink"
              >
                <Download className="w-3 h-3" />
                <span>{sheetDownloaded ? 'Signed link opened' : 'Download'}</span>
              </button>
            </div>
          </div>

          {/* Staff Triage Bar */}
          <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep === 2)}`}>
            <div className="text-[11px] font-bold text-ink">Staff triage & assignment</div>
            <div className={`grid gap-2 ${viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-2'}`}>
              <select
                aria-label="Simulated request status"
                value={reqStatus}
                onChange={(e) => {
                  setReqStatus(e.target.value as 'submitted' | 'sourcing');
                  onStepHint?.(2);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-line-strong bg-bg text-ink text-[11px] font-semibold"
              >
                <option value="submitted">Submitted</option>
                <option value="sourcing">Sourcing (notifies customer)</option>
              </select>
              <select
                aria-label="Simulated assignee"
                value={assignee}
                onChange={(e) => {
                  setAssignee(e.target.value);
                  onStepHint?.(2);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-line-strong bg-bg text-ink text-[11px] font-semibold"
              >
                <option value="Unassigned">Unassigned</option>
                <option value="Tunde A. (Sourcing Agent)">Tunde A. (Sourcing Agent)</option>
                <option value="Chiamaka O. (Admin)">Chiamaka O. (Admin)</option>
              </select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] text-ink-muted">
                {reqStatus === 'sourcing'
                  ? 'Customer notified: Sourcing started.'
                  : 'Move to Sourcing to notify customer.'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setReqStatus('sourcing');
                  setAssignee('Tunde A. (Sourcing Agent)');
                  onStepHint?.(2);
                }}
                className="px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold"
              >
                Save triage
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Website Inquiry Card with 1-Click Convert */}
          <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep === 3 || activeStep === 4)}`}>
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono font-bold text-ink">BS-INQ-100019</span>
                <StatusBadge
                  tone={
                    inqStatus === 'converted'
                      ? 'success'
                      : inqStatus === 'contacted'
                      ? 'info'
                      : 'warning'
                  }
                  label={
                    inqStatus === 'converted'
                      ? 'Converted'
                      : inqStatus === 'contacted'
                      ? 'Contacted'
                      : 'New'
                  }
                />
                {convertedRef ? (
                  <span className="px-2 py-0.5 rounded-full bg-tint text-accent font-mono text-[10px] font-bold">
                    Linked: {convertedRef}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full status-info border text-[10px] font-semibold">
                    Portal account exists
                  </span>
                )}
              </div>
            </div>

            <div className="font-bold text-ink">Automatic Toilet Roll Machine</div>
            <div className="text-[11px] text-ink-muted">
              Adaobi N. | adaobi@company.ng | Qty: 2 machines | Lagos
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
              {inqStatus === 'new' && (
                <button
                  type="button"
                  onClick={() => {
                    setInqStatus('contacted');
                    onStepHint?.(3);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface-soft text-[11px] font-bold text-ink"
                >
                  Mark Contacted
                </button>
              )}
              {!convertedRef ? (
                <button
                  type="button"
                  onClick={() => {
                    setInqStatus('converted');
                    setConvertedRef('BS-REQ-100049');
                    onStepHint?.(4);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold"
                >
                  <ArrowRight className="w-3 h-3" />
                  <span>Convert to Request</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg status-success border text-[11px] font-bold">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Open {convertedRef} in Quote Builder</span>
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </DeviceFrame>
  );
};

/* 2. WRITTEN QUOTES & HIDDEN SUPPLIER COSTS */
const QuotesMarginsSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [showSupplierCost, setShowSupplierCost] = useState(true);
  const [customProd, setCustomProd] = useState(false);
  const [quoteStatus, setQuoteStatus] = useState<'draft' | 'sent' | 'v2_draft'>('draft');

  const dirty = customProd || quoteStatus !== 'draft' || !showSupplierCost;
  const reset = () => {
    setShowSupplierCost(true);
    setCustomProd(false);
    setQuoteStatus('draft');
  };

  return (
    <DeviceFrame
      viewport={viewport}
      routeLabel="/admin/requests/BS-REQ-100048"
      showReset={dirty}
      onReset={reset}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-bold text-ink">
            Quote {quoteStatus === 'v2_draft' ? 'v2 (Draft)' : quoteStatus === 'sent' ? 'v1 (Locked)' : 'v1 (Draft)'}
          </span>
          <StatusBadge
            tone={quoteStatus === 'sent' ? 'success' : 'warning'}
            label={quoteStatus === 'sent' ? 'Sent & immutable' : 'Draft'}
          />
        </div>
        <button
          type="button"
          onClick={() => setShowSupplierCost((v) => !v)}
          className="text-[10.5px] font-bold text-accent hover:underline"
        >
          {showSupplierCost ? 'Hide internal cost' : 'Show internal cost'}
        </button>
      </div>

      {/* Staff-Only Supplier Cost */}
      {showSupplierCost && (
        <div className={`bg-surface rounded-xl border p-3 space-y-1.5 ${ringFor(activeStep === 1)}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-ink">
              <Lock className="w-3 h-3 text-accent" />
              <span>Staff-only supplier cost (never shown to customer)</span>
            </span>
            <span className="font-mono font-bold text-ink">NGN 10,850,000</span>
          </div>
          <div className="text-[10.5px] text-ink-muted">
            Guangzhou Solar Tech | FOB unit cost + domestic pickup | Est. margin: +12.4%
          </div>
        </div>
      )}

      {/* Air vs Sea Options */}
      <div className={`grid gap-2 ${viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-2'} ${ringFor(activeStep === 2)} rounded-xl`}>
        <div className="bg-surface rounded-xl border border-line p-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-bold text-ink">Air Freight</span>
            <span className="font-mono text-[10px] text-ink-muted">7 to 12 days</span>
          </div>
          <div className="flex justify-between text-[10.5px]">
            <span className="text-ink-muted">Product + Fee (Fixed)</span>
            <span className="font-mono text-ink">NGN 12,150,000</span>
          </div>
          <div className="flex justify-between text-[10.5px]">
            <span className="text-ink-muted">Air & Clearing (Est.)</span>
            <span className="font-mono text-ink">NGN 1,450,000</span>
          </div>
          <div className="pt-1 border-t border-line flex justify-between font-bold text-ink font-mono">
            <span>Total</span>
            <span>NGN 13,600,000</span>
          </div>
        </div>

        <div className="bg-surface rounded-xl border border-line p-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-bold text-ink">Sea Freight</span>
            <span className="font-mono text-[10px] text-ink-muted">35 to 45 days</span>
          </div>
          <div className="flex justify-between text-[10.5px]">
            <span className="text-ink-muted">Product + Fee (Fixed)</span>
            <span className="font-mono text-ink">NGN 12,150,000</span>
          </div>
          <div className="flex justify-between text-[10.5px]">
            <span className="text-ink-muted">Sea & Clearing (Est.)</span>
            <span className="font-mono text-ink">NGN 610,000</span>
          </div>
          <div className="pt-1 border-t border-line flex justify-between font-bold text-ink font-mono">
            <span>Total</span>
            <span>NGN 12,760,000</span>
          </div>
        </div>
      </div>

      {/* Custom Production Toggle + Send / Create v2 */}
      <div className={`bg-surface rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2 ${ringFor(activeStep === 3 || activeStep === 4)}`}>
        <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={customProd}
            disabled={quoteStatus === 'sent'}
            onChange={(e) => setCustomProd(e.target.checked)}
            className="w-3.5 h-3.5 accent-[#2A238C]"
          />
          <span>Custom production (enables sample rounds)</span>
        </label>

        {quoteStatus !== 'sent' ? (
          <button
            type="button"
            onClick={() => {
              setQuoteStatus('sent');
              onStepHint?.(3);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold"
          >
            <Send className="w-3 h-3" />
            <span>Send quote to customer</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setQuoteStatus('v2_draft');
              onStepHint?.(4);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-line-strong bg-surface-soft text-[11px] font-bold text-ink"
          >
            <span>Create v2 revision</span>
          </button>
        )}
      </div>
    </DeviceFrame>
  );
};

/* 3. PAYMENTS REVIEW & OWNER SETTLEMENT BANKS */
const PaymentsReceiptsSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [proofState, setProofState] = useState<'pending' | 'confirmed' | 'rejected'>('pending');
  const [bankDefault, setBankDefault] = useState<'ngn' | 'usd'>('ngn');

  const dirty = proofState !== 'pending' || bankDefault !== 'ngn';
  const reset = () => {
    setProofState('pending');
    setBankDefault('ngn');
  };

  return (
    <DeviceFrame
      viewport={viewport}
      routeLabel="/admin/payments"
      showReset={dirty}
      onReset={reset}
    >
      {/* Payment Proof Queue Item */}
      <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep === 1 || activeStep === 2)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono font-bold text-ink">BS-ORD-100021</span>
            <span className="text-ink-muted"> | Transfer proof</span>
          </div>
          <StatusBadge
            tone={
              proofState === 'confirmed'
                ? 'success'
                : proofState === 'rejected'
                ? 'danger'
                : 'warning'
            }
            label={
              proofState === 'confirmed'
                ? 'Confirmed & Receipt issued'
                : proofState === 'rejected'
                ? 'Rejected (client alerted)'
                : 'Awaiting Finance review'
            }
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-surface-soft rounded-lg p-2.5 border border-line">
          <div className="space-y-0.5">
            <div className="font-mono font-bold text-ink">NGN 12,760,000</div>
            <div className="text-ink-muted">Ref: NIP-98310442 | proof_transfer.pdf</div>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line bg-surface text-ink font-semibold">
            <FileText className="w-3 h-3 text-accent" />
            <span>View proof</span>
          </span>
        </div>

        {proofState === 'pending' ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setProofState('rejected');
                onStepHint?.(2);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface-soft text-[11px] font-bold text-ink"
            >
              Reject proof
            </button>
            <button
              type="button"
              onClick={() => {
                setProofState('confirmed');
                onStepHint?.(2);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold"
            >
              <CheckCircle2 className="w-3 h-3" />
              <span>Confirm cleared funds</span>
            </button>
          </div>
        ) : proofState === 'confirmed' ? (
          <div className="status-success rounded-lg border px-2.5 py-2 text-[11px] font-semibold flex items-center justify-between gap-2">
            <span>Order marked Paid. Official PDF Receipt issued.</span>
            <span className="font-mono font-bold">BS-RCP-2026-014</span>
          </div>
        ) : (
          <div className="status-danger rounded-lg border px-2.5 py-2 text-[11px] font-semibold">
            Proof rejected with note. Client emailed to upload a clear transfer receipt.
          </div>
        )}
      </div>

      {/* Settlement Bank Accounts (Owner-only) */}
      <div className={`bg-surface rounded-xl border p-3 space-y-2 ${ringFor(activeStep === 3)}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-ink">
            <Landmark className="w-3.5 h-3.5 text-accent" />
            <span>Settlement bank accounts (Owner only)</span>
          </span>
        </div>
        <div className={`grid gap-2 ${viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-2'}`}>
          <button
            type="button"
            onClick={() => setBankDefault('ngn')}
            className={`text-left p-2.5 rounded-lg border text-[11px] ${
              bankDefault === 'ngn' ? 'bg-tint border-brand' : 'bg-surface-soft border-line'
            }`}
          >
            <div className="font-bold text-ink">NGN Corporate Account</div>
            <div className="font-mono text-[10.5px] text-ink-muted">Settlement Bank (NGN) | ••••••0001</div>
          </button>
          <button
            type="button"
            onClick={() => setBankDefault('usd')}
            className={`text-left p-2.5 rounded-lg border text-[11px] ${
              bankDefault === 'usd' ? 'bg-tint border-brand' : 'bg-surface-soft border-line'
            }`}
          >
            <div className="font-bold text-ink">USD Domiciliary Account</div>
            <div className="font-mono text-[10.5px] text-ink-muted">Settlement Bank (USD) | ••••••0002</div>
          </button>
        </div>
      </div>
    </DeviceFrame>
  );
};

/* 4. NRS TAX PROFILE, NRS JSON EXPORT & IRN CLEARANCE */
const InvoicesNrsTaxSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [vatRate, setVatRate] = useState<'0' | '7.5'>('0');
  const [jsonDownloaded, setJsonDownloaded] = useState(false);
  const [irnRecorded, setIrnRecorded] = useState(false);
  const [pdfDownloaded, setPdfDownloaded] = useState(false);

  const dirty = vatRate !== '0' || jsonDownloaded || irnRecorded || pdfDownloaded;
  const reset = () => {
    setVatRate('0');
    setJsonDownloaded(false);
    setIrnRecorded(false);
    setPdfDownloaded(false);
  };

  return (
    <DeviceFrame
      viewport={viewport}
      routeLabel="/admin/payments & /admin/orders/BS-ORD-100021"
      showReset={dirty}
      onReset={reset}
    >
      {/* Step 1: NRS Company Tax Profile */}
      <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep === 0)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-ink">NRS Company Tax Profile</span>
          <div className="inline-flex rounded-lg bg-surface-soft p-0.5 border border-line">
            <button
              type="button"
              onClick={() => {
                setVatRate('0');
                onStepHint?.(0);
              }}
              className={`px-2 py-1 rounded text-[10.5px] font-bold ${
                vatRate === '0' ? 'bg-brand text-brand-ink' : 'text-ink-muted'
              }`}
            >
              VAT 0%
            </button>
            <button
              type="button"
              onClick={() => {
                setVatRate('7.5');
                onStepHint?.(0);
              }}
              className={`px-2 py-1 rounded text-[10.5px] font-bold ${
                vatRate === '7.5' ? 'bg-brand text-brand-ink' : 'text-ink-muted'
              }`}
            >
              VAT 7.5%
            </button>
          </div>
        </div>

        {/* Live PDF Header Preview */}
        <div className="p-3 rounded-lg bg-surface-soft border border-line space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-ink tracking-wide">
              {vatRate === '7.5' ? 'TAX INVOICE' : 'INVOICE'}
            </span>
            <span className="font-mono text-[10.5px] text-ink-muted">BS-INV-2026-014</span>
          </div>
          <div className="grid grid-cols-4 gap-1 text-[10px] font-bold text-ink-muted border-b border-line pb-1">
            <span>Description</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Unit Price</span>
            <span className="text-right">Amount</span>
          </div>
          <div className="grid grid-cols-4 gap-1 text-[10.5px] text-ink font-mono">
            <span className="font-sans truncate">Solar Bundle</span>
            <span className="text-right">1</span>
            <span className="text-right">12,760,000</span>
            <span className="text-right">12,760,000</span>
          </div>
          {vatRate === '7.5' && (
            <div className="flex justify-between text-[10.5px] font-mono text-accent font-bold pt-1 border-t border-line">
              <span>VAT (7.5%) | TIN: 10293847-0001</span>
              <span>+ NGN 957,000</span>
            </div>
          )}
          {irnRecorded && (
            <div className="pt-1 border-t border-line font-mono text-[10px] font-bold text-accent">
              Official Stamp: NRS IRN NRS-NG-2026-8841209 (Cleared)
            </div>
          )}
        </div>
      </div>

      {/* Steps 2-5: Order Invoice Row Actions (NRS JSON -> Submit to NRS -> Record IRN -> Download Stamped PDF) */}
      <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep >= 1)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold text-ink">Order Invoice Actions (BS-INV-2026-014)</div>
            <div className="text-[10.5px] text-ink-muted">
              {pdfDownloaded
                ? 'Signed PDF downloaded with NRS IRN stamp included.'
                : irnRecorded
                ? 'IRN saved. Click Download PDF to get the stamped invoice.'
                : jsonDownloaded
                ? 'BS-INV-2026-014-NRS-UBL.json exported! Upload to NRS/accountant, then paste IRN below.'
                : 'Export NRS JSON for clearance, or download the commercial PDF directly.'}
            </div>
          </div>
          <StatusBadge
            tone={irnRecorded ? 'success' : jsonDownloaded ? 'info' : 'neutral'}
            label={irnRecorded ? 'IRN cleared' : jsonDownloaded ? 'JSON exported' : 'Issued'}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setJsonDownloaded(true);
              onStepHint?.(2);
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${
              activeStep === 2 || activeStep === 3
                ? 'bg-tint border-brand text-accent'
                : 'border-line-strong bg-surface-soft text-ink'
            }`}
          >
            <Download className="w-3 h-3" />
            <span>{jsonDownloaded ? 'NRS JSON downloaded' : 'NRS JSON (UBL 2.1)'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setJsonDownloaded(true);
              setIrnRecorded(true);
              onStepHint?.(4);
            }}
            className="px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold"
          >
            {irnRecorded ? 'IRN saved (NRS-NG-2026-8841209)' : 'Record NRS IRN'}
          </button>

          <button
            type="button"
            onClick={() => {
              setPdfDownloaded(true);
              onStepHint?.(4);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface-soft text-[11px] font-bold text-ink"
          >
            <FileText className="w-3 h-3 text-accent" />
            <span>{pdfDownloaded ? 'Stamped PDF ready' : 'Download PDF'}</span>
          </button>
        </div>
      </div>
    </DeviceFrame>
  );
};

/* 5. ORDERS, MILESTONES & LOGISTICS TRACKING */
const OrdersMilestonesSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const stages = [
    { key: 'paid', label: 'Paid' },
    { key: 'sourcing', label: 'Sourcing' },
    { key: 'inspection', label: 'Inspection' },
    { key: 'shipping', label: 'Shipping' },
    { key: 'customs', label: 'Customs' },
    { key: 'delivered', label: 'Delivered' },
  ] as const;

  const [stageIdx, setStageIdx] = useState(2);
  const [customerVisible, setCustomerVisible] = useState(true);
  const [trackingSaved, setTrackingSaved] = useState(false);

  const dirty = stageIdx !== 2 || !customerVisible || trackingSaved;
  const reset = () => {
    setStageIdx(2);
    setCustomerVisible(true);
    setTrackingSaved(false);
  };

  return (
    <DeviceFrame
      viewport={viewport}
      routeLabel="/admin/orders/BS-ORD-100021"
      showReset={dirty}
      onReset={reset}
    >
      {/* Milestone Stepper */}
      <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep === 0 || activeStep === 1)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-ink">Fulfilment stage progression</span>
          <StatusBadge tone="info" label={stages[stageIdx].label} />
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
          {stages.map((st, idx) => (
            <button
              key={st.key}
              type="button"
              onClick={() => {
                setStageIdx(idx);
                onStepHint?.(0);
              }}
              className={`px-1.5 py-1.5 rounded-lg text-[10px] font-bold border text-center transition-colors ${
                idx === stageIdx
                  ? 'bg-brand text-brand-ink border-brand'
                  : idx < stageIdx
                  ? 'bg-tint text-accent border-line'
                  : 'bg-surface-soft text-ink-muted border-line'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={customerVisible}
              onChange={(e) => {
                setCustomerVisible(e.target.checked);
                onStepHint?.(1);
              }}
              className="w-3.5 h-3.5 accent-[#2A238C]"
            />
            <span>{customerVisible ? 'Customer-visible (emails client)' : 'Internal-only staff note'}</span>
          </label>
          <button
            type="button"
            disabled={stageIdx >= stages.length - 1}
            onClick={() => {
              setStageIdx((i) => Math.min(stages.length - 1, i + 1));
              onStepHint?.(0);
            }}
            className="px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold disabled:opacity-50"
          >
            Record next milestone
          </button>
        </div>
      </div>

      {/* Logistics & Public /track Sync */}
      <div className={`bg-surface rounded-xl border p-3 space-y-2 ${ringFor(activeStep === 2)}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-ink">
            <Truck className="w-3.5 h-3.5 text-accent" />
            <span>Carrier tracking (syncs to public /track)</span>
          </span>
        </div>
        <div className={`grid gap-2 ${viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-3'} text-[11px]`}>
          <div className="px-2.5 py-1.5 rounded-lg bg-surface-soft border border-line">
            <div className="text-[9.5px] text-ink-muted">Origin</div>
            <div className="font-semibold text-ink">Guangzhou, China</div>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-surface-soft border border-line">
            <div className="text-[9.5px] text-ink-muted">Carrier</div>
            <div className="font-semibold text-ink">DHL Express</div>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-surface-soft border border-line">
            <div className="text-[9.5px] text-ink-muted">Tracking #</div>
            <div className="font-mono font-semibold text-ink">JD01460000921</div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[10.5px] text-ink-muted">
            {trackingSaved
              ? 'Live on /track for reference BS-ORD-100021.'
              : 'Save logistics to update customer portal & /track.'}
          </span>
          <button
            type="button"
            onClick={() => {
              setTrackingSaved(true);
              onStepHint?.(2);
            }}
            className="px-3 py-1.5 rounded-lg border border-line-strong bg-surface-soft hover:bg-surface-subtle text-[11px] font-bold text-ink"
          >
            {trackingSaved ? 'Logistics saved' : 'Save logistics'}
          </button>
        </div>
      </div>
    </DeviceFrame>
  );
};

/* 6. SAMPLE APPROVAL ROUNDS & 50 MB DATED QC VIDEOS */
const SamplesQcVideosSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [sampleOpen, setSampleOpen] = useState(false);
  const [evidenceUploaded, setEvidenceUploaded] = useState(false);
  const [evidenceKind, setEvidenceKind] = useState<'inspection_video' | 'sample_video' | 'delivery_proof'>('inspection_video');

  const dirty = sampleOpen || evidenceUploaded || evidenceKind !== 'inspection_video';
  const reset = () => {
    setSampleOpen(false);
    setEvidenceUploaded(false);
    setEvidenceKind('inspection_video');
  };

  return (
    <DeviceFrame
      viewport={viewport}
      routeLabel="/admin/orders/BS-ORD-100021"
      showReset={dirty}
      onReset={reset}
    >
      {/* Sample Approval Round */}
      <div className={`bg-surface rounded-xl border p-3 space-y-2 ${ringFor(activeStep === 0)}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-ink">
            <ShieldCheck className="w-3.5 h-3.5 text-accent" />
            <span>Sample approval rounds</span>
          </span>
          <StatusBadge
            tone={sampleOpen ? 'warning' : 'neutral'}
            label={sampleOpen ? 'Round #1 awaiting client' : 'None open'}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-ink-muted">
            {sampleOpen
              ? 'Customer sees Approve sample / Request changes buttons.'
              : 'For custom production orders before full factory run.'}
          </span>
          <button
            type="button"
            onClick={() => {
              setSampleOpen(true);
              onStepHint?.(0);
            }}
            className="px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold"
          >
            {sampleOpen ? 'Round #1 opened' : 'Open sample round'}
          </button>
        </div>
      </div>

      {/* Dated Inspection Photos, 50 MB Videos & Delivery Proof */}
      <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep === 1 || activeStep === 2)}`}>
        <div className="flex items-center gap-1.5 font-bold text-ink">
          <Camera className="w-3.5 h-3.5 text-accent" />
          <span>Dated inspection photos, videos & delivery proof (up to 50 MB)</span>
        </div>

        <div className={`grid gap-2 ${viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-2'}`}>
          <select
            aria-label="Simulated evidence type"
            value={evidenceKind}
            onChange={(e) =>
              setEvidenceKind(
                e.target.value as 'inspection_video' | 'sample_video' | 'delivery_proof'
              )
            }
            className="px-2.5 py-1.5 rounded-lg border border-line-strong bg-bg text-ink text-[11px] font-semibold"
          >
            <option value="inspection_video">Inspection video (MP4/MOV/WEBM)</option>
            <option value="sample_video">Sample video (MP4/MOV/WEBM)</option>
            <option value="delivery_proof">Delivery proof (Photo/PDF)</option>
          </select>
          <button
            type="button"
            onClick={() => {
              setEvidenceUploaded(true);
              onStepHint?.(1);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{evidenceUploaded ? 'Uploaded (34.2 MB)' : 'Upload 50 MB QC video'}</span>
          </button>
        </div>

        {evidenceUploaded && (
          <div className="status-success rounded-lg border px-2.5 py-2 text-[11px] flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Video className="w-3.5 h-3.5" />
              <span>QC_Voltage_Test_Guangzhou.mp4 (34.2 MB)</span>
            </span>
            <span className="font-mono text-[10px]">Dated & Private</span>
          </div>
        )}
      </div>
    </DeviceFrame>
  );
};

/* 7. REQUEST & ORDER CHAT WITH 50 MB INLINE VIDEO CLIPS */
const ChatVideoClipsSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [stagedVideo, setStagedVideo] = useState(false);
  const [sentVideo, setSentVideo] = useState(false);
  const [playing, setPlaying] = useState(false);

  const dirty = stagedVideo || sentVideo || playing;
  const reset = () => {
    setStagedVideo(false);
    setSentVideo(false);
    setPlaying(false);
  };

  return (
    <DeviceFrame
      viewport={viewport}
      routeLabel="/admin/requests/BS-REQ-100048 (Chat)"
      showReset={dirty}
      onReset={reset}
    >
      {/* Chat Bubble Area */}
      <div className="bg-surface rounded-xl border border-line p-3 space-y-2.5">
        <div className="flex justify-start">
          <div className="max-w-[85%] rounded-xl px-3 py-2 bg-surface-soft border border-line text-[11px] text-ink">
            <div className="font-bold text-[10px] text-ink-muted mb-0.5">Customer</div>
            Can the supplier show the inverter powering a 3kW load before we approve?
          </div>
        </div>

        {sentVideo && (
          <div className="flex justify-end">
            <div className="max-w-[90%] rounded-xl px-3 py-2 bg-brand text-brand-ink space-y-2 text-[11px]">
              <div>Factory load-test clip attached below!</div>
              <div className="rounded-lg bg-surface text-ink border border-line p-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold truncate">
                    <Video className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                    <span className="truncate">inverter_load_test.mp4 (28.4 MB)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPlaying((p) => !p);
                      onStepHint?.(2);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-brand text-brand-ink font-bold text-[10px] flex-shrink-0"
                  >
                    <Play className="w-2.5 h-2.5" />
                    <span>{playing ? 'Hide' : 'Play'}</span>
                  </button>
                </div>
                {playing && (
                  <div className="rounded-lg bg-[#111118] text-white p-3 text-center space-y-1">
                    <div className="font-mono text-[10px] text-[#31FFFF]">
                      Playing signed private Cloudinary stream (0:24)
                    </div>
                    <div className="h-1 w-full bg-white/20 rounded-full overflow-hidden">
                      <div className="h-full w-2/3 bg-[#31FFFF]" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Composer */}
        <div className={`pt-2 border-t border-line flex items-center gap-2 ${ringFor(activeStep === 1 || activeStep === 2)} rounded-xl p-1`}>
          <button
            type="button"
            onClick={() => {
              setStagedVideo(true);
              onStepHint?.(1);
            }}
            className="h-8 w-8 rounded-lg border border-line-strong bg-surface-soft flex items-center justify-center text-ink flex-shrink-0"
            title="Attach photo, PDF, Excel (10 MB) or video (50 MB)"
          >
            <Paperclip className="w-3.5 h-3.5" />
          </button>
          <div className="flex-1 px-2.5 py-1.5 rounded-lg border border-line bg-bg text-[11px] text-ink-muted truncate">
            {stagedVideo && !sentVideo
              ? 'Staged: inverter_load_test.mp4 (28.4 MB)'
              : 'Click paperclip to attach up to 50 MB video...'}
          </div>
          <button
            type="button"
            onClick={() => {
              setStagedVideo(true);
              setSentVideo(true);
              onStepHint?.(2);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold flex-shrink-0"
          >
            <Send className="w-3 h-3" />
            <span>Send</span>
          </button>
        </div>
        <div className="text-[10px] text-ink-muted">
          12h reminder rule: if a staff message goes unread for 12+ hours, BesideShop emails the customer automatically.
        </div>
      </div>
    </DeviceFrame>
  );
};

/* 8. SUPPLIER DIRECTORY, BID COMPARISON MATRIX & OWNER CONTACT VAULT */
const SuppliersVaultSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [subTab, setSubTab] = useState<'vault' | 'bids'>('vault');
  const [grantActive, setGrantActive] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [winningBid, setWinningBid] = useState<'a' | 'b' | null>(null);

  const effectiveTab = activeStep >= 3 ? 'bids' : subTab;
  const dirty = grantActive || revealed || winningBid !== null;
  const reset = () => {
    setSubTab('vault');
    setGrantActive(false);
    setRevealed(false);
    setWinningBid(null);
  };

  return (
    <DeviceFrame
      viewport={viewport}
      routeLabel="/admin/suppliers"
      showReset={dirty}
      onReset={reset}
    >
      <div className="inline-flex rounded-xl bg-surface p-1 border border-line">
        <button
          type="button"
          onClick={() => {
            setSubTab('vault');
            onStepHint?.(0);
          }}
          className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold ${
            effectiveTab === 'vault' ? 'bg-brand text-brand-ink' : 'text-ink-muted hover:text-ink'
          }`}
        >
          Directory & Vault
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab('bids');
            onStepHint?.(3);
          }}
          className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold ${
            effectiveTab === 'bids' ? 'bg-brand text-brand-ink' : 'text-ink-muted hover:text-ink'
          }`}
        >
          Bid Comparison Matrix
        </button>
      </div>

      {effectiveTab === 'vault' ? (
        <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep === 0 || activeStep === 1)}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-ink">Shenzhen PowerMax Industries</div>
              <div className="text-[10.5px] text-ink-muted">
                SUP-0014 | China | Solar & Power | MOQ 20 units
              </div>
            </div>
            <StatusBadge tone="success" label="Verified factory" />
          </div>

          {/* Locked Vault Box */}
          <div className={`p-3 rounded-xl bg-surface-soft border space-y-2 ${ringFor(activeStep === 2)}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-ink">
                <KeyRound className="w-3.5 h-3.5 text-accent" />
                <span>Owner Contact Vault</span>
              </span>
              <span className="text-[10px] font-mono text-ink-muted">
                {revealed ? 'Logged in reveal_logs' : 'Masked'}
              </span>
            </div>

            <div className="font-mono text-[11px] text-ink bg-surface rounded-lg border border-line px-2.5 py-2">
              {revealed
                ? 'WeChat: wxid_powermax88 | +86 138-0013-8000 | export@powermax.cn'
                : 'WeChat: •••••••••• | Phone: +86 •••-••••-•••• | Email: •••••@••••.cn'}
            </div>
            {revealed && (
              <div className="text-[10px] text-ink-muted">
                Reason logged: "Confirming inverter QC schedule for BS-ORD-100021" | Owner bell alert sent.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setGrantActive((g) => !g);
                  onStepHint?.(2);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface text-[11px] font-bold text-ink"
              >
                {grantActive ? 'Revoke 24h staff grant' : 'Grant 24h staff access'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRevealed((r) => !r);
                  onStepHint?.(2);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold"
              >
                {revealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                <span>{revealed ? 'Mask contact' : 'Reveal contact'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep >= 3)}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-ink">Side-by-Side Bids for BS-REQ-100048</span>
            <StatusBadge tone="info" label="Sorted lowest NGN first" />
          </div>
          <div className="space-y-2">
            {[
              {
                id: 'a' as const,
                code: 'BS-SUP-1001',
                quote: 'USD 6,400 (EXW, 12d)',
                ngn: 'NGN 10,240,000',
                badge: 'Lowest Cost',
              },
              {
                id: 'b' as const,
                code: 'BS-SUP-1004',
                quote: 'CNY 49,000 (FOB, 10d)',
                ngn: 'NGN 11,025,000',
                badge: 'Faster Lead',
              },
            ].map((bid) => {
              const selected = winningBid === bid.id;
              return (
                <div
                  key={bid.id}
                  className={`p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                    selected ? 'bg-tint border-brand' : 'bg-surface-soft border-line'
                  }`}
                >
                  <div>
                    <div className="font-mono font-bold text-ink">
                      {bid.code} | {bid.ngn}
                    </div>
                    <div className="text-[10.5px] text-ink-muted">
                      {bid.quote} | {bid.badge}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setWinningBid(bid.id);
                      onStepHint?.(3);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold ${
                      selected
                        ? 'status-success border'
                        : 'bg-brand text-brand-ink'
                    }`}
                  >
                    <Award className="w-3 h-3" />
                    <span>{selected ? 'Winner -> Cost Logged' : 'Select winner'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </DeviceFrame>
  );
};

/* 9. BUSINESS KYB VERIFICATION REVIEW */
const KybVerificationSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [decision, setDecision] = useState<'pending' | 'approved' | 'rejected'>('pending');

  const dirty = decision !== 'pending';
  const reset = () => setDecision('pending');

  return (
    <DeviceFrame
      viewport={viewport}
      routeLabel="/admin/verifications"
      showReset={dirty}
      onReset={reset}
    >
      <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep === 0 || activeStep === 1)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold text-ink">Apex Meridian Imports Ltd</div>
            <div className="font-mono text-[10.5px] text-ink-muted">
              RC-1948201 | TIN: 24910384-0001
            </div>
          </div>
          <StatusBadge
            tone={
              decision === 'approved'
                ? 'success'
                : decision === 'rejected'
                ? 'danger'
                : 'warning'
            }
            label={
              decision === 'approved'
                ? 'Verified business'
                : decision === 'rejected'
                ? 'Needs updates'
                : 'Pending review'
            }
          />
        </div>

        <div className="flex flex-wrap gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-soft border border-line text-ink font-semibold">
            <FileText className="w-3 h-3 text-accent" />
            <span>CAC_Certificate.pdf (Signed)</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-soft border border-line text-ink font-semibold">
            <FileText className="w-3 h-3 text-accent" />
            <span>TIN_Confirmation.pdf (Signed)</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-line">
          <button
            type="button"
            onClick={() => {
              setDecision('rejected');
              onStepHint?.(1);
            }}
            className="px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface-soft text-[11px] font-bold text-ink"
          >
            Reject with notes
          </button>
          <button
            type="button"
            onClick={() => {
              setDecision('approved');
              onStepHint?.(1);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold"
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>Approve KYB (emails client)</span>
          </button>
        </div>
      </div>
    </DeviceFrame>
  );
};

/* 10. PRICING TIERS, ANALYTICS, STAFF RBAC & AUDIT LOG */
const PricingStaffAuditSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [subView, setSubView] = useState<'pricing' | 'staff' | 'audit'>('pricing');
  const [tierFee, setTierFee] = useState('450,000');
  const [staffActive, setStaffActive] = useState(true);

  const effectiveView =
    activeStep === 1 ? 'staff' : activeStep >= 2 ? 'audit' : subView;
  const dirty = tierFee !== '450,000' || !staffActive;
  const reset = () => {
    setSubView('pricing');
    setTierFee('450,000');
    setStaffActive(true);
  };

  return (
    <DeviceFrame
      viewport={viewport}
      routeLabel={
        effectiveView === 'pricing'
          ? '/admin/pricing'
          : effectiveView === 'staff'
          ? '/admin/staff'
          : '/admin/audit-log'
      }
      showReset={dirty}
      onReset={reset}
    >
      <div className="inline-flex rounded-xl bg-surface p-1 border border-line">
        {(
          [
            ['pricing', 'Pricing & Analytics'],
            ['staff', 'Staff RBAC'],
            ['audit', 'Audit Log'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setSubView(k);
              onStepHint?.(k === 'pricing' ? 0 : k === 'staff' ? 1 : 2);
            }}
            className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold ${
              effectiveView === k ? 'bg-brand text-brand-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {effectiveView === 'pricing' && (
        <div className="bg-surface rounded-xl border border-line p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-ink">
              <BarChart3 className="w-3.5 h-3.5 text-accent" />
              <span>Published Fee Tier (syncs live to Fee Calculator)</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-surface-soft border border-line">
            <div>
              <div className="font-bold text-ink">NGN 10M to 25M order band</div>
              <div className="font-mono text-[10.5px] text-ink-muted">Flat fee: NGN {tierFee}</div>
            </div>
            <button
              type="button"
              onClick={() => setTierFee((f) => (f === '450,000' ? '425,000' : '450,000'))}
              className="px-2.5 py-1 rounded-lg bg-brand text-brand-ink text-[10.5px] font-bold"
            >
              Toggle fee preview
            </button>
          </div>
        </div>
      )}

      {effectiveView === 'staff' && (
        <div className="bg-surface rounded-xl border border-line p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-ink">
              <UserPlus className="w-3.5 h-3.5 text-accent" />
              <span>Staff member management (Owner only)</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-surface-soft border border-line">
            <div>
              <div className="font-bold text-ink">Tunde Adeyemi</div>
              <div className="font-mono text-[10.5px] text-ink-muted">
                tunde@besideshop.org | sourcing_agent
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge
                tone={staffActive ? 'success' : 'neutral'}
                label={staffActive ? 'Active' : 'Deactivated'}
              />
              <button
                type="button"
                onClick={() => setStaffActive((a) => !a)}
                className="px-2.5 py-1 rounded-lg border border-line-strong bg-surface text-[10.5px] font-bold text-ink"
              >
                {staffActive ? 'Deactivate' : 'Reactivate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {effectiveView === 'audit' && (
        <div className="bg-surface rounded-xl border border-line p-3 space-y-1.5">
          <div className="font-bold text-ink">Append-only Audit Log (immutable)</div>
          <div className="space-y-1.5 font-mono text-[10.5px]">
            <div className="p-2 rounded-lg bg-surface-soft border border-line flex justify-between gap-2">
              <span className="text-ink">payment_confirmed (BS-ORD-100021)</span>
              <span className="text-ink-muted">finance</span>
            </div>
            <div className="p-2 rounded-lg bg-surface-soft border border-line flex justify-between gap-2">
              <span className="text-ink">supplier_contact_revealed (SUP-0014)</span>
              <span className="text-ink-muted">owner</span>
            </div>
            <div className="p-2 rounded-lg bg-surface-soft border border-line flex justify-between gap-2">
              <span className="text-ink">public_inquiry_converted_by_staff</span>
              <span className="text-ink-muted">sourcing_agent</span>
            </div>
          </div>
        </div>
      )}
    </DeviceFrame>
  );
};

/* 11. EXECUTIVE OVERVIEW, CTRL+K PALETTE, 12H REMINDERS & PORTAL ISOLATION */
const ErpCommandPortalSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [remindersSent, setRemindersSent] = useState(false);
  const [portalMode, setPortalMode] = useState<'admin' | 'customer'>('admin');

  const dirty = paletteOpen || remindersSent || portalMode !== 'admin';
  const reset = () => {
    setPaletteOpen(false);
    setRemindersSent(false);
    setPortalMode('admin');
  };

  return (
    <DeviceFrame
      viewport={viewport}
      routeLabel={portalMode === 'admin' ? '/admin' : '/app (Personal Account Only)'}
      showReset={dirty}
      onReset={reset}
    >
      <div className={`bg-surface rounded-xl border p-3 space-y-2 ${ringFor(activeStep === 0 || activeStep === 1)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-ink">ERP Command Header & Ctrl+K</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPaletteOpen((p) => !p);
                onStepHint?.(1);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-line-strong bg-surface-soft text-[10.5px] font-bold text-ink"
            >
              <Command className="w-3 h-3 text-accent" />
              <span>{paletteOpen ? 'Close Ctrl+K' : 'Open Ctrl+K'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRemindersSent(true);
                onStepHint?.(2);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand text-brand-ink text-[10.5px] font-bold"
            >
              <Mail className="w-3 h-3" />
              <span>{remindersSent ? 'Sent 1 reminder' : 'Send 12h reminders (1)'}</span>
            </button>
          </div>
        </div>

        {paletteOpen && (
          <div className="p-2.5 rounded-lg bg-surface-soft border border-brand space-y-1 text-[10.5px]">
            <div className="font-mono text-ink-muted">Search: "BS-SHP" or "Solar"...</div>
            <div className="font-semibold text-accent">Jump: /admin/shipments | /admin/payouts | /admin/ledger</div>
          </div>
        )}

        {remindersSent && (
          <div className="status-success rounded-lg border px-2.5 py-1.5 text-[10.5px] font-semibold">
            Sent 1 reminder email via Resend. Hourly pg_cron also sweeps automatically every hour.
          </div>
        )}
      </div>

      <div className={`bg-surface rounded-xl border p-3 space-y-2 ${ringFor(activeStep >= 3)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-ink">Admin vs Customer Portal Isolation</span>
          <div className="inline-flex rounded-lg bg-surface-soft p-0.5 border border-line">
            <button
              type="button"
              onClick={() => {
                setPortalMode('admin');
                onStepHint?.(3);
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                portalMode === 'admin' ? 'bg-brand text-brand-ink' : 'text-ink-muted'
              }`}
            >
              Admin (/admin)
            </button>
            <button
              type="button"
              onClick={() => {
                setPortalMode('customer');
                onStepHint?.(3);
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                portalMode === 'customer' ? 'bg-brand text-brand-ink' : 'text-ink-muted'
              }`}
            >
              Customer (/app)
            </button>
          </div>
        </div>
        <div className="text-[10.5px] text-ink-muted">
          {portalMode === 'admin'
            ? 'Shows all client requests, quotes, orders, payouts, and SLA alerts according to your RBAC role.'
            : 'Strictly shows ONLY your own personal orders. Client records are hidden and staff can never accept or decline quotes for clients.'}
        </div>
      </div>
    </DeviceFrame>
  );
};

/* 12. B2B CRM PIPELINE, KANBAN & CSV LEAD IMPORT */
const CrmPipelineLeadsSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [leadStage, setLeadStage] = useState<'new_lead' | 'contacted' | 'quote_sent'>('new_lead');
  const [csvImported, setCsvImported] = useState(false);

  const dirty = leadStage !== 'new_lead' || csvImported;
  const reset = () => {
    setLeadStage('new_lead');
    setCsvImported(false);
  };

  const probLabel = leadStage === 'new_lead' ? '10%' : leadStage === 'contacted' ? '25%' : '60%';
  const weightedNgn =
    leadStage === 'new_lead'
      ? 'NGN 1,500,000'
      : leadStage === 'contacted'
      ? 'NGN 3,750,000'
      : 'NGN 9,000,000';

  return (
    <DeviceFrame viewport={viewport} routeLabel="/admin/crm" showReset={dirty} onReset={reset}>
      <div className={`bg-surface rounded-xl border p-3 space-y-2 ${ringFor(activeStep === 0 || activeStep === 1)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold text-ink">Lagos Solar Distributions Ltd</div>
            <div className="text-[10.5px] text-ink-muted">
              Hot (Score 88) | Ikeja, Lagos | Est. Deal: NGN 15,000,000
            </div>
          </div>
          <StatusBadge tone="warning" label={`Weighted: ${weightedNgn} (${probLabel})`} />
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {(
            [
              ['new_lead', 'New Lead (10%)'],
              ['contacted', 'Contacted (25%)'],
              ['quote_sent', 'Quote Sent (60%)'],
            ] as const
          ).map(([st, lbl]) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setLeadStage(st);
                onStepHint?.(1);
              }}
              className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold border ${
                leadStage === st
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-surface-soft text-ink border-line'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className={`bg-surface rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2 ${ringFor(activeStep >= 2)}`}>
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 font-bold text-ink">
            <Target className="w-3.5 h-3.5 text-accent" />
            <span>CSV Lead Import & Auto-Dedupe</span>
          </div>
          <div className="text-[10.5px] text-ink-muted">
            {csvImported
              ? 'Imported 250 Lagos/Ogun leads (0 duplicates created) + scheduled follow-up tasks.'
              : 'Upload besideshop_master_leads.csv to score, tag, and assign sales tasks.'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setCsvImported(true);
            onStepHint?.(2);
          }}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold"
        >
          <Upload className="w-3 h-3" />
          <span>{csvImported ? 'Imported cleanly' : 'Simulate CSV import'}</span>
        </button>
      </div>
    </DeviceFrame>
  );
};

/* 13. ACCOUNTS PAYABLE, FACTORY PAYOUTS, 2025 WHT & TRUE ORDER MARGIN */
const PayoutsApWhtSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [hasTin, setHasTin] = useState(true);
  const [approved, setApproved] = useState(false);

  const dirty = !hasTin || approved;
  const reset = () => {
    setHasTin(true);
    setApproved(false);
  };

  const whtRate = hasTin ? '2%' : '4% (2x No-TIN Penalty)';
  const whtDeducted = hasTin ? 'NGN 30,000' : 'NGN 60,000';
  const netPayable = hasTin ? 'NGN 1,470,000' : 'NGN 1,440,000';

  return (
    <DeviceFrame viewport={viewport} routeLabel="/admin/payouts" showReset={dirty} onReset={reset}>
      <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep <= 1)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono font-bold text-accent">BS-AP-100012</span>
            <span className="font-bold text-ink"> | Port Clearing Agent Bill</span>
          </div>
          <StatusBadge tone="danger" label=">= NGN 1M -> Owner Approval Required" />
        </div>

        <div className="p-2.5 rounded-lg bg-surface-soft border border-line space-y-1 text-[10.5px]">
          <div className="flex justify-between">
            <span className="text-ink-muted">Gross Bill Amount</span>
            <span className="font-mono font-bold text-ink">NGN 1,500,000</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-muted">Nigerian 2025 WHT ({whtRate})</span>
            <span className="font-mono font-bold text-accent">- {whtDeducted}</span>
          </div>
          <div className="flex justify-between pt-1 border-t border-line font-bold text-ink">
            <span>Net Cash Payable to Vendor</span>
            <span className="font-mono">{netPayable}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={hasTin}
              onChange={(e) => {
                setHasTin(e.target.checked);
                onStepHint?.(1);
              }}
              className="w-3.5 h-3.5 accent-[#2A238C]"
            />
            <span>Vendor TIN verified on file</span>
          </label>
          <button
            type="button"
            onClick={() => {
              setApproved(true);
              onStepHint?.(2);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold"
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>{approved ? 'Owner Approved -> Ready to Disburse' : 'Approve as Owner'}</span>
          </button>
        </div>
      </div>

      <div className={`bg-surface rounded-xl border p-2.5 text-[10.5px] text-ink-muted flex flex-wrap items-center justify-between gap-2 ${ringFor(activeStep >= 3)}`}>
        <span>True Margin = Confirmed Inflow - Booked AP Costs - Realized FX Diff</span>
        <span className="font-mono font-bold text-ink">WHT due 21st next month</span>
      </div>
    </DeviceFrame>
  );
};

/* 14. MASTER SHIPMENTS, LANDED COST APPORTIONMENT & IMPORT CLEARANCE */
const ShipmentsCustomsSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [driver, setDriver] = useState<'cbm' | 'fob_value'>('cbm');
  const [broadcastDone, setBroadcastDone] = useState(false);

  const dirty = driver !== 'cbm' || broadcastDone;
  const reset = () => {
    setDriver('cbm');
    setBroadcastDone(false);
  };

  return (
    <DeviceFrame viewport={viewport} routeLabel="/admin/shipments" showReset={dirty} onReset={reset}>
      <div className={`bg-surface rounded-xl border p-3 space-y-2 ${ringFor(activeStep === 0 || activeStep === 1)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Ship className="w-3.5 h-3.5 text-accent" />
            <span className="font-mono font-bold text-ink">BS-SHP-100001</span>
            <StatusBadge tone="warning" label="1 free day left before demurrage" />
          </div>
          <button
            type="button"
            onClick={() => {
              setBroadcastDone(true);
              onStepHint?.(1);
            }}
            className="px-2.5 py-1 rounded-lg bg-brand text-brand-ink text-[10.5px] font-bold"
          >
            {broadcastDone ? 'Broadcasted to 3 orders' : 'Broadcast stage (3 orders)'}
          </button>
        </div>
        <div className="text-[10.5px] text-ink-muted flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1">
            <Anchor className="w-3 h-3 text-accent" />
            Import docs: Form M, PAAR, Customs SGD, CCVO, Marine Insurance, SONCAP/NAFDAC
          </span>
        </div>
      </div>

      <div className={`bg-surface rounded-xl border p-3 space-y-2 ${ringFor(activeStep >= 2)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-ink">
            <Calculator className="w-3.5 h-3.5 text-accent" />
            <span>Zero-Drift Landed Cost Pool: NGN 2,400,000</span>
          </span>
          <div className="inline-flex rounded-lg bg-surface-soft p-0.5 border border-line">
            <button
              type="button"
              onClick={() => {
                setDriver('cbm');
                onStepHint?.(2);
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                driver === 'cbm' ? 'bg-brand text-brand-ink' : 'text-ink-muted'
              }`}
            >
              By CBM
            </button>
            <button
              type="button"
              onClick={() => {
                setDriver('fob_value');
                onStepHint?.(2);
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                driver === 'fob_value' ? 'bg-brand text-brand-ink' : 'text-ink-muted'
              }`}
            >
              By FOB Value
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[10.5px] font-mono">
          <div className="p-2 rounded-lg bg-surface-soft border border-line">
            <div className="text-ink-muted">BS-ORD-100021 (3.0 CBM)</div>
            <div className="font-bold text-ink">
              {driver === 'cbm' ? 'NGN 1,440,000' : 'NGN 1,000,000'}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-surface-soft border border-line">
            <div className="text-ink-muted">BS-ORD-100024 (2.0 CBM)</div>
            <div className="font-bold text-ink">
              {driver === 'cbm' ? 'NGN 960,000' : 'NGN 1,400,000'}
            </div>
          </div>
        </div>
      </div>
    </DeviceFrame>
  );
};

/* 15. IMMUTABLE DOUBLE-ENTRY GENERAL LEDGER & PERIOD LOCKS */
const GeneralLedgerSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [synced, setSynced] = useState(false);
  const [periodLocked, setPeriodLocked] = useState(false);

  const dirty = synced || periodLocked;
  const reset = () => {
    setSynced(false);
    setPeriodLocked(false);
  };

  return (
    <DeviceFrame viewport={viewport} routeLabel="/admin/ledger" showReset={dirty} onReset={reset}>
      <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep <= 1)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-ink">
            <Scale className="w-3.5 h-3.5 text-emerald-500" />
            <span>Trial Balance (NGN)</span>
          </span>
          <StatusBadge tone="success" label="Debits === Credits (Zero Drift)" />
        </div>

        <div className="p-2.5 rounded-lg bg-surface-soft border border-line font-mono text-[10.5px] space-y-1">
          <div className="flex justify-between">
            <span className="text-ink">1010-NGN Cash at Bank</span>
            <span className="font-bold text-ink">Dr {synced ? 'NGN 12,760,000' : 'NGN 0'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink">4010-NGN Procurement Revenue</span>
            <span className="font-bold text-ink">Cr {synced ? 'NGN 12,760,000' : 'NGN 0'}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setSynced(true);
              onStepHint?.(0);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[10.5px] font-bold"
          >
            <Landmark className="w-3 h-3" />
            <span>{synced ? 'Synced Payments & AP' : 'Sync Payments & AP'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPeriodLocked((p) => !p);
              onStepHint?.(3);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface-soft text-[10.5px] font-bold text-ink"
          >
            <Lock className="w-3 h-3 text-accent" />
            <span>{periodLocked ? '2026-11 Locked (Owner)' : 'Lock 2026-11 Period'}</span>
          </button>
        </div>
      </div>
    </DeviceFrame>
  );
};

/* 16. STAFF SECURITY & TOTP TWO-FACTOR MFA */
const SecurityStaffMfaSim: React.FC<{
  activeStep: number;
  viewport: PreviewViewport;
  onStepHint?: (idx: number) => void;
}> = ({ activeStep, viewport, onStepHint }) => {
  const [aal2, setAal2] = useState(false);

  const dirty = aal2;
  const reset = () => setAal2(false);

  return (
    <DeviceFrame viewport={viewport} routeLabel="/admin/security" showReset={dirty} onReset={reset}>
      <div className={`bg-surface rounded-xl border p-3 space-y-2.5 ${ringFor(activeStep >= 0)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-ink">
            {aal2 ? (
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-amber-500" />
            )}
            <span>Staff Session Assurance</span>
          </span>
          <StatusBadge
            tone={aal2 ? 'success' : 'warning'}
            label={aal2 ? 'AAL2 (MFA Verified)' : 'AAL1 (Standard Session)'}
          />
        </div>
        <p className="text-[10.5px] text-ink-muted">
          {aal2
            ? 'Authenticator app active. Vault reveals, AP approvals, and General Ledger sessions are protected with 2FA.'
            : 'Scan the TOTP QR code with Google Authenticator, Authy, or 1Password and enter the 6-digit code.'}
        </p>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setAal2((v) => !v);
              onStepHint?.(1);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-[11px] font-bold"
          >
            <KeyRound className="w-3 h-3" />
            <span>{aal2 ? 'Verified (Reset demo)' : 'Verify 6-digit TOTP -> AAL2'}</span>
          </button>
        </div>
      </div>
    </DeviceFrame>
  );
};

export const AdminGuideSimulator: React.FC<AdminGuideSimulatorProps> = ({
  id,
  activeStep,
  viewport,
  onStepHint,
}) => {
  switch (id) {
    case 'erp-command-portal-isolation':
      return <ErpCommandPortalSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'crm-pipeline-leads':
      return <CrmPipelineLeadsSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'requests-inquiries':
      return <RequestsInquiriesSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'quotes-margins':
      return <QuotesMarginsSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'payments-receipts':
      return <PaymentsReceiptsSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'invoices-nrs-tax':
      return <InvoicesNrsTaxSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'payouts-ap-wht-margin':
      return <PayoutsApWhtSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'general-ledger-statements':
      return <GeneralLedgerSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'orders-milestones-tracking':
      return <OrdersMilestonesSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'shipments-customs-landed-cost':
      return <ShipmentsCustomsSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'samples-qc-videos':
      return <SamplesQcVideosSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'chat-video-clips':
      return <ChatVideoClipsSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'suppliers-vault':
      return <SuppliersVaultSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'kyb-verification':
      return <KybVerificationSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'security-staff-mfa':
      return <SecurityStaffMfaSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
    case 'pricing-analytics-staff-audit':
      return <PricingStaffAuditSim activeStep={activeStep} viewport={viewport} onStepHint={onStepHint} />;
  }
};
