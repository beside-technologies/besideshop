import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Camera,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  FileClock,
  FileSpreadsheet,
  Lock,
  MessageSquare,
  Monitor,
  Package,
  Printer,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Tablet,
  Video,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { StatusBadge } from '../../components/ui/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  canAccessAdminRoute,
  STAFF_ROLE_DEFINITIONS,
} from '../../lib/rbac.ts';
import type { StaffRole } from '../../lib/database.types.ts';
import {
  AdminGuideSimulator,
  GuideSimulatorId,
  PreviewViewport,
} from './AdminGuideSimulators.tsx';

type PlaybookCategory =
  | 'all'
  | 'my_role'
  | 'requests'
  | 'quotes'
  | 'finance'
  | 'orders'
  | 'suppliers'
  | 'compliance'
  | 'governance';

interface PlaybookSection {
  id: string;
  simulatorId: GuideSimulatorId;
  category: Exclude<PlaybookCategory, 'all' | 'my_role'>;
  title: string;
  summary: string;
  roles: readonly StaffRole[];
  routeTo?: string;
  routeLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  steps: readonly string[];
  rules: readonly string[];
  keywords: readonly string[];
}

const ALL_ROLES: readonly StaffRole[] = [
  'owner',
  'admin',
  'sourcing_agent',
  'finance',
  'compliance',
  'support',
];

const OWNER_LAUNCH_CHECKLIST = [
  {
    title: 'Configure active settlement bank accounts',
    detail: 'Add your NGN and USD settlement accounts so accepted orders display accurate payment instructions.',
    to: '/admin/payments',
    action: 'Payments & Banks',
  },
  {
    title: 'Set your NRS / TIN tax profile',
    detail: 'Enter legal company name, TIN, RC number, and VAT rate. Setting VAT above 0% switches issued invoices to Tax Invoice format.',
    to: '/admin/payments',
    action: 'NRS Tax Profile',
  },
  {
    title: 'Confirm published fee tiers',
    detail: 'Check the flat-tier fee schedule. Updates publish immediately to the homepage Fee Calculator and /pricing.',
    to: '/admin/pricing',
    action: 'Pricing settings',
  },
  {
    title: 'Assign least-privilege staff roles',
    detail: 'Add each team member under their own email with only the role they need. Never share an Owner login.',
    to: '/admin/staff',
    action: 'Staff & RBAC',
  },
] as const;

const PLAYBOOK_SECTIONS: readonly PlaybookSection[] = [
  {
    id: 'intake-requests-inquiries',
    simulatorId: 'requests-inquiries',
    category: 'requests',
    title: '1. Request Queue, Multi-Item Briefs & Website Inquiries',
    summary: 'Triage Customer Requests (BS-REQ), download Excel/CSV lists, and convert Website Inquiries (BS-INQ).',
    roles: ['owner', 'admin', 'sourcing_agent', 'support'],
    routeTo: '/admin/requests',
    routeLabel: 'Open Request queue',
    icon: ClipboardList,
    steps: [
      'Open Customer Requests to view incoming portal briefs (1 item, up to 25 manual items, or bulk Excel/CSV uploads). Filter by status or search by reference, product, customer, or city.',
      'Click into any request to inspect every line item and download client photos, PDFs, or Excel/CSV spreadsheets via short-lived signed links.',
      'Assign a Sourcing Agent and change status from Submitted to Sourcing, then click Save triage. Moving to Sourcing automatically notifies the customer.',
      'Switch to Website Inquiries for unauthenticated leads (BS-INQ). Mark Contacted/Closed, assign staff, and keep private follow-up notes inside Internal staff notes.',
      'When a visitor creates a portal account with the same email, click Convert to Request (or let them click Import on their own Dashboard) to create a quotable BS-REQ linked to their account.',
    ],
    rules: [
      'Website Inquiries cannot receive written quotes until converted into a Customer Request (BS-REQ).',
      'Excel/CSV spreadsheets are stored privately as authenticated raw assets and always open via temporary signed downloads.',
    ],
    keywords: ['request', 'inquiry', 'csv', 'excel', 'convert', 'import', 'triage', 'lead', 'assign', 'multi-item'],
  },
  {
    id: 'written-quotes-margins',
    simulatorId: 'quotes-margins',
    category: 'quotes',
    title: '2. Written Quotes, Hidden Supplier Costs & Revisions',
    summary: 'Build Air and Sea quote options, record staff-only supplier costs, and issue new quote versions.',
    roles: ['owner', 'admin', 'sourcing_agent'],
    routeTo: '/admin/requests',
    routeLabel: 'Open Request queue',
    icon: SlidersHorizontal,
    steps: [
      'Open a Customer Request (BS-REQ) and scroll to the Quote Builder below the item brief.',
      'Add staff-only Supplier Quote Costs (FOB, pickup, factory price) to track true margin. Supplier costs are strictly blocked from customer visibility by Postgres RLS.',
      'Build Air Freight and Sea Freight options with itemized Fixed and Estimated cost lines, lead-time ranges, and a valid-until expiry date.',
      'Check Custom production if the factory must produce samples before bulk run, then click Send quote to lock it and email the customer automatically.',
      'To revise price or terms after sending, click Create new version (v2). Sent quotes are immutable in Postgres so quote history stays auditable.',
    ],
    rules: [
      'Sent quotes can never be edited or deleted once sent to a customer.',
      'Enabling Custom production automatically unlocks Sample Approval rounds when the customer accepts.',
    ],
    keywords: ['quote', 'air', 'sea', 'freight', 'margin', 'supplier cost', 'version', 'v2', 'custom production', 'immutable'],
  },
  {
    id: 'payments-receipts-banks',
    simulatorId: 'payments-receipts',
    category: 'finance',
    title: '3. Payment Proof Review, Official Receipts & Bank Accounts',
    summary: 'Verify customer transfer proofs, confirm cleared funds, reject unclear proofs, and manage bank accounts.',
    roles: ['owner', 'admin', 'finance'],
    routeTo: '/admin/payments',
    routeLabel: 'Open Payments & Banks',
    icon: CreditCard,
    steps: [
      'When a client accepts a quote, BesideShop creates an Order (BS-ORD), auto-issues a PDF Invoice, and emails active settlement bank details.',
      'In Payments & Banks, inspect the customer transfer proof file via View proof and verify the exact amount has settled in your corporate bank statement.',
      'Click Confirm cleared funds to mark the order Paid, email the client, and auto-issue an official branded PDF Receipt (or Reject proof with a clear note if funds did not clear).',
      'Owner only: add, edit, deactivate, or switch default NGN and USD settlement bank accounts in the Settlement Bank Accounts section.',
    ],
    rules: [
      'Never confirm payment from a transfer screenshot alone before verifying cleared funds in the bank.',
      'Only the Owner role can create or modify settlement bank accounts.',
    ],
    keywords: ['payment', 'proof', 'confirm', 'reject', 'receipt', 'bank', 'settlement', 'account', 'finance', 'ngn', 'usd'],
  },
  {
    id: 'invoices-nrs-tax',
    simulatorId: 'invoices-nrs-tax',
    category: 'finance',
    title: '4. NRS Tax Profile, NRS JSON Export & IRN Clearance',
    summary: 'Configure VAT/TIN rules, download NRS UBL JSON for your accountant/NRS portal, and stamp the approved IRN onto the PDF.',
    roles: ['owner', 'admin', 'finance'],
    routeTo: '/admin/payments',
    routeLabel: 'Open NRS Tax Profile',
    icon: FileSpreadsheet,
    steps: [
      'Open Payments & Banks -> NRS Company Tax Profile to save legal business name, NRS Tax ID (TIN), CAC RC number, office address, and VAT status (0% = INVOICE; VAT > 0% = TAX INVOICE with VAT breakdown).',
      'Open the Order (/admin/orders/BS-ORD-...) under Official Invoices & Receipts. If an invoice has not been issued yet, click Issue Invoice.',
      'Click NRS JSON on the invoice row to download the standardized UBL 2.1 file (BS-INV-...-NRS-UBL.json) ready for your accountant or NRS Merchant Buyer Solution (MBS) / Access Point Provider portal.',
      'Upload or submit that NRS JSON file to NRS to clear the invoice and receive the official Invoice Reference Number (IRN) and optional Cryptographic Stamp ID (CSID).',
      'Return to the invoice row in BesideShop, click Record NRS IRN, paste the approved IRN (and optional CSID), and click Save IRN. The next Download PDF click automatically stamps the official NRS IRN onto the invoice PDF.',
    ],
    rules: [
      'Not VAT-registered or not yet required to submit live NRS e-invoices? Leave VAT unchecked (0%) and skip Steps 3 to 5; BesideShop still issues clean commercial INVOICE PDFs automatically.',
      'Every issued PDF Invoice and Receipt is stored privately in Cloudinary and served via temporary signed links.',
    ],
    keywords: ['nrs', 'tax', 'vat', 'tin', 'irn', 'csid', 'json', 'ubl', 'invoice', 'tax invoice', 'clearance', 'accountant', 'pdf'],
  },
  {
    id: 'orders-milestones-tracking',
    simulatorId: 'orders-milestones-tracking',
    category: 'orders',
    title: '5. Order Milestones & Live Carrier Tracking (/track)',
    summary: 'Advance orders through fulfilment stages and publish live carrier tracking to the portal and /track.',
    roles: ['owner', 'admin', 'sourcing_agent'],
    routeTo: '/admin/orders',
    routeLabel: 'Open Orders',
    icon: Package,
    steps: [
      'Open any Order (BS-ORD) in /admin/orders and record each fulfilment milestone (Paid -> Sourcing -> Production -> Origin Warehouse -> Inspection -> Shipping -> Customs -> Out for Delivery -> Delivered).',
      'Choose whether the milestone is Customer-visible (updates the client timeline and sends a notification email) or Internal-only (saved strictly for staff operations without emailing the buyer).',
      'Fill in Origin country, Origin warehouse location, Carrier name, Tracking number, and Estimated arrival date in the Logistics card, then click Save logistics to update both the client portal and the public /track page.',
      'Scroll down on the same Order page anytime to inspect Frozen accepted quotation lines, view Payment proofs, or download Official Receipts (BS-RCP-...) via temporary signed PDF links.',
    ],
    rules: [
      'Always double-check tracking numbers and carrier names before saving because customers can look them up directly on /track.',
    ],
    keywords: ['order', 'milestone', 'stage', 'tracking', 'carrier', 'dhl', 'eta', 'logistics', 'customs', 'delivery', 'track'],
  },
  {
    id: 'samples-qc-videos',
    simulatorId: 'samples-qc-videos',
    category: 'orders',
    title: '6. Sample Approval Rounds & 50 MB Dated QC Videos',
    summary: 'Run formal sample sign-offs and upload official dated inspection videos, photos, and delivery proof.',
    roles: ['owner', 'admin', 'sourcing_agent'],
    routeTo: '/admin/orders',
    routeLabel: 'Open Orders',
    icon: Camera,
    steps: [
      'On custom production orders, open a Sample approval round so the client receives Approve sample and Request changes buttons directly on their Order page.',
      'Scroll to "Dated inspection photos, videos & delivery proof" to upload official QC videos (MP4, MOV, WEBM up to 50 MB), sample videos, packing photos, or delivery proofs.',
      'Choose the exact Evidence type, captured date/time, optional linked milestone, and a clear customer-facing caption before uploading.',
    ],
    rules: [
      'Always upload formal QC inspection videos, sample videos, and delivery proof here (not only in chat) so every record is dated and archived cleanly.',
      'Only Owner, Operations Admin, and Sourcing Agent can upload order evidence or open sample rounds.',
    ],
    keywords: ['sample', 'approval', 'qc', 'inspection', 'video', '50mb', 'photo', 'packing', 'delivery proof', 'evidence'],
  },
  {
    id: 'chat-video-clips',
    simulatorId: 'chat-video-clips',
    category: 'requests',
    title: '7. Request & Order Chat (with 50 MB Inline Video Clips)',
    summary: 'Message clients in real time, share quick product videos up to 50 MB, and rely on 12h email nudges.',
    roles: ALL_ROLES,
    routeTo: '/admin/requests',
    routeLabel: 'Open Request queue',
    icon: MessageSquare,
    steps: [
      'Use Request Chat (bottom of /admin/requests/BS-REQ-...) for pre-quote questions, factory demo clips, or spec confirmations, and Order Chat (/admin/orders/BS-ORD-...) after payment.',
      'Click the paperclip icon to attach photos, PDFs, or Excel/CSV files (up to 10 MB) or MP4, MOV, and WEBM video clips (up to 50 MB).',
      'Click Send. Both staff and customers can click Play right inside the chat message to watch the private signed video stream inline or click Download.',
    ],
    rules: [
      'If a staff reply goes unread by the customer for 12+ hours, BesideShop automatically sends an email reminder nudging them back to the portal.',
      'Keep key pricing or scope confirmations inside portal chat so every agreement stays auditable.',
    ],
    keywords: ['chat', 'message', 'video', 'clip', 'play', '50mb', 'attachment', 'reminder', '12h', 'realtime'],
  },
  {
    id: 'suppliers-owner-vault',
    simulatorId: 'suppliers-vault',
    category: 'suppliers',
    title: '8. Supplier Directory & Owner Contact Vault',
    summary: 'Maintain vetted overseas factories while locking direct supplier contacts behind Owner access grants.',
    roles: ['owner', 'admin', 'sourcing_agent', 'finance'],
    routeTo: '/admin/suppliers',
    routeLabel: 'Open Suppliers',
    icon: Building2,
    steps: [
      'Add verified factories with country, categories, and operational notes (MOQ, lead time, quality history) so sourcing agents can compare options cleanly.',
      'Keep sensitive factory phone numbers, WeChat IDs, WhatsApp handles, and direct contact emails inside the Owner Contact Vault.',
      'Owner only: issue a time-limited Access Grant to a specific staff member when needed and revoke grants anytime. Every staff contact reveal requires typing a stated business reason, triggers an instant Owner bell notification, and writes permanently to the Supplier Vault Reveal Log.',
    ],
    rules: [
      'Never paste private factory phone or WeChat contacts into customer-visible notes or chat messages.',
      'Every single contact reveal (including Owner reveals) is permanently logged in supplier_reveal_logs.',
    ],
    keywords: ['supplier', 'factory', 'vault', 'contact', 'wechat', 'grant', 'revoke', 'reveal', 'owner'],
  },
  {
    id: 'kyb-verification',
    simulatorId: 'kyb-verification',
    category: 'compliance',
    title: '9. Business KYB Verification Review',
    summary: 'Inspect corporate CAC and TIN documents via signed links and approve or reject with notes.',
    roles: ['owner', 'admin', 'compliance', 'finance'],
    routeTo: '/admin/verifications',
    routeLabel: 'Open KYB review',
    icon: ShieldCheck,
    steps: [
      'Open KYB review to inspect pending corporate verification submissions (legal entity type, CAC number, TIN, authorized signatory, and uploaded CAC/TIN PDFs or images via temporary signed links).',
      'Click Approve to mark the business verified or Reject with clear review notes explaining what needs updating. Submitting automatically emails the customer via notify-kyb-reviewed.',
    ],
    rules: [
      'Customers can never modify their own kyb_status; Postgres triggers allow updates exclusively through authorised Compliance, Operations Admin, or Owner staff.',
    ],
    keywords: ['kyb', 'cac', 'tin', 'verification', 'compliance', 'business', 'approve', 'reject'],
  },
  {
    id: 'pricing-analytics-staff-audit',
    simulatorId: 'pricing-analytics-staff-audit',
    category: 'governance',
    title: '10. Pricing Tiers, Analytics, Staff RBAC & Audit Log',
    summary: 'Update live public fees, review operations KPIs, manage staff access, and audit every action.',
    roles: ['owner', 'admin', 'finance', 'compliance'],
    routeTo: '/admin/analytics',
    routeLabel: 'Open Analytics',
    icon: Lock,
    steps: [
      'In Pricing settings (/admin/pricing), Owner and Operations Admin can add, edit, reorder, or deactivate published fee tiers; changes sync immediately to the homepage Fee Calculator and /pricing.',
      'In Analytics (/admin/analytics), track order volume by category, customer verified savings, and the staff-only Supplier Performance table (auto-populated whenever agents link a supplier in Quote Builder).',
      'Owner only in Staff & RBAC (/admin/staff): add staff by email with a least-privilege role, update roles when duties change, and deactivate departing staff immediately.',
      'Use Audit log (/admin/audit-log) weekly to verify quote sends, payment confirmations, bank updates, KYB decisions, staff changes, and vault reveals.',
    ],
    rules: [
      'Audit log rows are protected by Postgres triggers and can never be modified or deleted.',
      'Never share one staff login across multiple people; keep all server secrets strictly in Supabase Edge Function secrets, never in Vercel VITE_* variables.',
    ],
    keywords: ['pricing', 'tier', 'calculator', 'analytics', 'kpi', 'staff', 'rbac', 'deactivate', 'audit', 'owner', 'security'],
  },
];

const CATEGORY_FILTERS: Array<{ id: PlaybookCategory; label: string }> = [
  { id: 'all', label: 'All 10 guides' },
  { id: 'my_role', label: 'My role' },
  { id: 'requests', label: 'Requests & Chat' },
  { id: 'quotes', label: 'Quotes' },
  { id: 'finance', label: 'Finance & Tax' },
  { id: 'orders', label: 'Orders & QC Videos' },
  { id: 'suppliers', label: 'Suppliers & Vault' },
  { id: 'compliance', label: 'KYB' },
  { id: 'governance', label: 'Owner & Governance' },
];

function detectNaturalViewport(): Exclude<PreviewViewport, 'auto'> {
  if (typeof window === 'undefined') return 'desktop';
  if (window.innerWidth < 640) return 'mobile';
  if (window.innerWidth < 1024) return 'tablet';
  return 'desktop';
}

export const AdminGuidePage: React.FC = () => {
  const { staffRole } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<PlaybookCategory>('all');
  const [viewportPref, setViewportPref] = useState<PreviewViewport>('auto');
  const [detectedViewport, setDetectedViewport] = useState<Exclude<PreviewViewport, 'auto'>>(
    detectNaturalViewport
  );
  const [activeStepBySection, setActiveStepBySection] = useState<Record<string, number>>({});

  useEffect(() => {
    const onResize = () => setDetectedViewport(detectNaturalViewport());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const effectiveViewport: Exclude<PreviewViewport, 'auto'> =
    viewportPref === 'auto' ? detectedViewport : viewportPref;

  const currentRoleDef = staffRole ? STAFF_ROLE_DEFINITIONS[staffRole] : null;
  const isOwnerOrAdmin = staffRole === 'owner' || staffRole === 'admin';

  const filteredSections = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return PLAYBOOK_SECTIONS.filter((section) => {
      if (selectedCategory === 'my_role') {
        if (staffRole && !section.roles.includes(staffRole)) return false;
      } else if (selectedCategory !== 'all' && section.category !== selectedCategory) {
        return false;
      }

      if (!q) return true;
      const haystack = [
        section.title,
        section.summary,
        ...section.steps,
        ...section.rules,
        ...section.keywords,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [searchTerm, selectedCategory, staffRole]);

  const setSectionStep = (sectionId: string, stepIdx: number) => {
    setActiveStepBySection((prev) => ({ ...prev, [sectionId]: stepIdx }));
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Interactive Operations Manual</span>
            </span>
            {currentRoleDef && (
              <StatusBadge
                tone={staffRole === 'owner' ? 'danger' : staffRole === 'admin' ? 'warning' : 'info'}
                label={`Your role: ${currentRoleDef.label}`}
              />
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            Admin & Owner Playbook
          </h1>
          <p className="text-sm text-ink-muted">
            Every action across BesideShop Admin with live interactive UI previews that adapt to your PC, tablet, or phone (zero live customer data touched).
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          onClick={() => window.print()}
          className="self-start sm:self-auto print:hidden"
        >
          <Printer className="w-4 h-4" />
          <span>Print / Save PDF</span>
        </Button>
      </div>

      {/* Quick Cheat Sheet: Where to Upload Videos & Files */}
      <div className="bg-surface rounded-xl border-2 border-brand p-4 sm:p-5 space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-bold text-ink">
          <Video className="w-4 h-4 text-accent flex-shrink-0" />
          <span>Quick rule: where to upload videos and files</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm">
          <div className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-1">
            <div className="font-bold text-ink">Quick product clips & back-and-forth files</div>
            <p className="text-ink-muted leading-relaxed">
              Use the <strong className="text-ink">paperclip inside Request Chat or Order Chat</strong>. Accepts photos, PDF, Excel/CSV (up to 10 MB) and MP4, MOV, or WEBM videos (up to <strong className="text-ink">50 MB</strong>) with inline playback.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-1">
            <div className="font-bold text-ink">Official QC inspection, sample & delivery proofs</div>
            <p className="text-ink-muted leading-relaxed">
              Open the <strong className="text-ink">Order (/admin/orders)</strong> and scroll to <strong className="text-ink">Dated inspection photos, videos & delivery proof</strong> (up to 50 MB) plus <strong className="text-ink">Sample approval rounds</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* First-Time Owner Launch Checklist */}
      {isOwnerOrAdmin && selectedCategory === 'all' && !searchTerm.trim() && (
        <section className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
          <div className="space-y-0.5">
            <h2 className="text-base sm:text-lg font-bold text-ink">
              Owner & Admin first-time setup checklist
            </h2>
            <p className="text-xs text-ink-muted">
              Confirm these four settings before taking live customer payments.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {OWNER_LAUNCH_CHECKLIST.map((item) => {
              const allowed = canAccessAdminRoute(staffRole, item.to);
              return (
                <div
                  key={item.title}
                  className="p-4 rounded-xl bg-surface-soft border border-line flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
                      <div className="text-xs sm:text-sm font-bold text-ink">{item.title}</div>
                    </div>
                    <p className="text-xs text-ink-muted leading-relaxed pl-6">{item.detail}</p>
                  </div>
                  {allowed && (
                    <div className="pl-6">
                      <Link
                        to={item.to}
                        className="inline-flex items-center gap-1 text-xs font-bold text-accent hover:underline"
                      >
                        <span>Open {item.action}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Search, Category Filter & Device Preview Mode */}
      <div className="bg-surface rounded-xl border border-line p-4 space-y-3 print:hidden">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search any action (e.g. convert inquiry, supplier cost, VAT, IRN, tracking, 50 MB video, vault, KYB)..."
              className="w-full min-h-[42px] pl-9 pr-4 py-2 text-sm bg-bg border border-line-strong rounded-xl text-ink placeholder:text-ink-muted/70"
            />
          </div>

          {/* Responsive UI Preview Frame Switcher */}
          <div
            role="group"
            aria-label="Preview device layout"
            className="inline-flex items-center rounded-xl bg-surface-soft p-1 border border-line self-start md:self-auto"
          >
            {(
              [
                { id: 'auto', label: `Auto (${detectedViewport})`, icon: null },
                { id: 'desktop', label: 'PC', icon: Monitor },
                { id: 'tablet', label: 'Tablet', icon: Tablet },
                { id: 'mobile', label: 'Mobile', icon: Smartphone },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setViewportPref(opt.id)}
                  aria-pressed={viewportPref === opt.id}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    viewportPref === opt.id
                      ? 'bg-brand text-brand-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {Icon && <Icon className="w-3.5 h-3.5" />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {CATEGORY_FILTERS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              aria-pressed={selectedCategory === cat.id}
              className={`px-3 py-1.5 min-h-[34px] rounded-xl font-semibold border transition-colors ${
                selectedCategory === cat.id
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-surface-soft text-ink border-line hover:bg-surface-subtle'
              }`}
            >
              {cat.id === 'my_role' && currentRoleDef
                ? `My role (${currentRoleDef.label})`
                : cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive 2-Column SOP Walkthrough Cards */}
      {filteredSections.length === 0 ? (
        <div className="bg-surface rounded-xl border border-line p-8 text-center space-y-2">
          <div className="text-base font-bold text-ink">No matching playbook sections</div>
          <p className="text-xs sm:text-sm text-ink-muted">
            Try another keyword or reset the filter to view all 10 interactive guides.
          </p>
          <div className="pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setSearchTerm('');
                setSelectedCategory('all');
              }}
            >
              Show all guides
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredSections.map((section) => {
            const Icon = section.icon;
            const activeStep = activeStepBySection[section.id] ?? 0;
            const canOpenRoute =
              Boolean(section.routeTo) && canAccessAdminRoute(staffRole, section.routeTo!);

            return (
              <article
                key={section.id}
                className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-5"
              >
                {/* Section Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3.5 border-b border-line">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 text-accent flex-shrink-0" />
                      <h2 className="text-base sm:text-lg font-bold text-ink">{section.title}</h2>
                    </div>
                    <p className="text-xs sm:text-sm text-ink-muted">{section.summary}</p>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {section.roles.map((r) => (
                        <span
                          key={r}
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            r === staffRole
                              ? 'bg-tint text-accent border-brand'
                              : 'bg-surface-soft text-ink-muted border-line'
                          }`}
                        >
                          {STAFF_ROLE_DEFINITIONS[r].label}
                        </span>
                      ))}
                    </div>
                  </div>

                  {canOpenRoute && section.routeTo && section.routeLabel && (
                    <Link
                      to={section.routeTo}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl border border-line-strong bg-surface-soft hover:bg-surface-subtle text-xs font-bold text-ink flex-shrink-0 self-start print:hidden"
                    >
                      <span>{section.routeLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-accent" />
                    </Link>
                  )}
                </div>

                {/* Split: Interactive Steps (Left) + Live Responsive UI Sandbox (Right) */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                  <div className="xl:col-span-5 space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      Click a step to highlight in the live preview
                    </div>

                    <ol className="space-y-2 text-xs sm:text-sm">
                      {section.steps.map((step, idx) => {
                        const isActive = activeStep === idx;
                        return (
                          <li key={idx}>
                            <button
                              type="button"
                              onClick={() => setSectionStep(section.id, idx)}
                              className={`w-full text-left p-3 rounded-xl border transition-colors flex items-start gap-2.5 ${
                                isActive
                                  ? 'bg-tint border-brand text-ink'
                                  : 'bg-surface-soft border-line text-ink hover:border-line-strong'
                              }`}
                            >
                              <span
                                className={`w-5 h-5 rounded-full font-mono text-[11px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5 ${
                                  isActive
                                    ? 'bg-brand text-brand-ink'
                                    : 'bg-surface text-accent border border-line'
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <span className="leading-relaxed">{step}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>

                    {section.rules.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                          Key rules to remember
                        </div>
                        <ul className="space-y-1 text-xs text-ink-muted">
                          {section.rules.map((rule, i) => (
                            <li key={i} className="leading-relaxed">
                              • {rule}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Interactive Real-Token UI Simulator */}
                  <div className="xl:col-span-7 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <span className="font-semibold">
                        Try clicking the buttons inside this live preview
                      </span>
                      <span className="font-mono capitalize">{effectiveViewport} view</span>
                    </div>
                    <AdminGuideSimulator
                      id={section.simulatorId}
                      activeStep={activeStep}
                      viewport={effectiveViewport}
                      onStepHint={(stepIdx) => setSectionStep(section.id, stepIdx)}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Live Role Permissions Reference (auto-synced with rbac.ts) */}
      <section className="bg-surface rounded-xl border border-line overflow-hidden">
        <div className="p-5 border-b border-line flex items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <FileClock className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold text-ink">Staff roles & responsibilities</h2>
            </div>
            <p className="text-xs text-ink-muted">
              Synced automatically with BesideShop's live RBAC and Postgres RLS rules.
            </p>
          </div>
        </div>

        <div className="divide-y divide-line">
          {ALL_ROLES.map((roleKey) => {
            const def = STAFF_ROLE_DEFINITIONS[roleKey];
            const isCurrent = roleKey === staffRole;
            return (
              <div
                key={roleKey}
                className={`p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  isCurrent ? 'bg-tint' : ''
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-ink">{def.label}</span>
                    <span className="font-mono text-[11px] text-ink-muted">({def.role})</span>
                    {isCurrent && <StatusBadge tone="info" label="Your role" />}
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">{def.summary}</p>
                </div>
                <div className="text-xs font-mono text-ink-muted flex-shrink-0">
                  {def.permissions.length} permissions
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
