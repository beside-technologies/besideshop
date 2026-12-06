import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  FileClock,
  Lock,
  MessageSquare,
  Package,
  Printer,
  Search,
  ShieldCheck,
  SlidersHorizontal,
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

type PlaybookCategory =
  | 'all'
  | 'my_role'
  | 'owner'
  | 'requests'
  | 'quotes'
  | 'orders'
  | 'finance'
  | 'suppliers'
  | 'compliance';

interface PlaybookSection {
  id: string;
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
    category: 'requests',
    title: '1. Request Queue & Website Inquiries',
    summary: 'How to triage signed-in portal requests (BS-REQ) and convert public website leads (BS-INQ).',
    roles: ['owner', 'admin', 'sourcing_agent', 'support'],
    routeTo: '/admin',
    routeLabel: 'Open Request queue',
    icon: ClipboardList,
    steps: [
      'Check Customer Requests for signed-in briefs (BS-REQ). Buyers can submit 1 item, up to 25 manual line items, or a bulk Excel/CSV file.',
      'Open the request to review every line item, delivery city, preferred country, and any attached photos, PDFs, or Excel/CSV files (click Download for short-lived signed links).',
      'Assign a Sourcing Agent and change status from Submitted to Sourcing. Moving to Sourcing automatically notifies the customer.',
      'Check the Website Inquiries tab for unauthenticated leads (BS-INQ). Update status (Contacted / Closed) and record follow-up notes internally (visitors never see internal notes).',
      'When a visitor creates a portal account with the same email, they see a one-click Import banner on their Dashboard, and staff also see a "Portal account exists" badge with a 1-click Convert to Request button.',
    ],
    rules: [
      'Website Inquiries cannot receive written quotes until converted into a Customer Request (BS-REQ).',
      'Excel/CSV files are stored privately as authenticated raw assets and always open via temporary signed downloads.',
    ],
    keywords: ['request', 'inquiry', 'csv', 'excel', 'convert', 'import', 'triage', 'lead', 'assign'],
  },
  {
    id: 'written-quotes-margins',
    category: 'quotes',
    title: '2. Written Quotes & Hidden Supplier Costs',
    summary: 'Building Air and Sea quote options while protecting supplier costs and version history.',
    roles: ['owner', 'admin', 'sourcing_agent'],
    routeTo: '/admin',
    routeLabel: 'Open Request queue',
    icon: SlidersHorizontal,
    steps: [
      'Open any Customer Request (BS-REQ) and scroll to the Quote Builder below the item brief.',
      'Add internal Supplier Quote Costs first so margin is tracked accurately. Supplier costs are strictly staff-only and never exposed to customers.',
      'Create clear Air Freight and Sea Freight options with itemized fixed and estimated cost lines, lead time estimates, and a valid-until expiry date.',
      'Send the quote when verified. Sending emails the customer automatically and unlocks side-by-side comparison and acceptance in their portal.',
      'Need to revise pricing after sending? Create a new quote version (v2). Sent quotes are locked by Postgres triggers so the audit trail stays intact.',
    ],
    rules: [
      'Sent quotes are immutable and cannot be edited or deleted.',
      'Mark custom-manufactured items as Custom Production so Sample Approval rounds appear automatically once the order starts.',
    ],
    keywords: ['quote', 'air', 'sea', 'freight', 'margin', 'supplier cost', 'version', 'immutable'],
  },
  {
    id: 'payments-invoices-tax',
    category: 'finance',
    title: '3. Payments, Settlement Banks & Official PDFs',
    summary: 'Verifying customer transfer proofs, confirming cleared funds, and issuing official documents.',
    roles: ['owner', 'admin', 'finance'],
    routeTo: '/admin/payments',
    routeLabel: 'Open Payments & Banks',
    icon: CreditCard,
    steps: [
      'When a client accepts a quote, BesideShop creates an Order (BS-ORD), auto-generates an official PDF Invoice, and emails settlement bank details.',
      'When the client uploads a bank transfer proof, review the signed receipt file in Payments & Banks and verify the exact amount has cleared in your corporate bank account.',
      'Click Confirm payment only after funds clear. Confirming automatically updates order status, emails the client, and issues an official branded PDF Receipt.',
      'Owner only: manage active NGN/USD settlement bank accounts and keep the NRS / TIN tax profile accurate (VAT > 0% automatically enables the Tax Invoice heading).',
    ],
    rules: [
      'Never confirm a payment solely from a screenshot before checking cleared bank settlement.',
      'Only the Owner role can add, edit, or change default settlement bank accounts.',
    ],
    keywords: ['payment', 'bank', 'transfer', 'proof', 'invoice', 'tax invoice', 'receipt', 'vat', 'tin', 'nrs', 'finance'],
  },
  {
    id: 'orders-qc-videos-tracking',
    category: 'orders',
    title: '4. Orders, QC Videos (50 MB), Samples & Tracking',
    summary: 'Progressing fulfilment milestones, uploading dated QC media, and updating live shipment tracking.',
    roles: ['owner', 'admin', 'sourcing_agent'],
    routeTo: '/admin/orders',
    routeLabel: 'Open Orders',
    icon: Package,
    steps: [
      'Open any Order (BS-ORD) in /admin/orders to advance fulfilment stages (Paid -> Sourcing -> Production -> Origin Warehouse -> Inspection -> Shipping -> Customs -> Out for Delivery -> Delivered).',
      'For custom production orders, open a Sample Approval round so the client gets formal Approve sample or Request changes buttons in their portal.',
      'Scroll to "Dated inspection photos, videos & delivery proof" to upload official QC videos (MP4, MOV, WEBM up to 50 MB), sample videos, packing photos, or delivery proofs with captured date and caption.',
      'Enter Origin country, Carrier name, Tracking number, and Estimated arrival date in the logistics card. This immediately updates both the customer portal and the public /track shipment page.',
    ],
    rules: [
      'Always upload official QC inspection videos, sample videos, and delivery proof in Orders -> Dated Evidence (NOT only in chat), so every item is dated and archived cleanly.',
      'Keep captions clear and factual because customers read them directly on their order timeline.',
    ],
    keywords: ['order', 'milestone', 'video', 'qc', 'inspection', 'sample', 'approval', 'tracking', 'carrier', 'delivery', '50mb'],
  },
  {
    id: 'chat-videos-reminders',
    category: 'requests',
    title: '5. Request & Order Chat (with 50 MB Video Clips)',
    summary: 'Communicating directly with clients, sharing quick videos, and how 12-hour email reminders work.',
    roles: ALL_ROLES,
    routeTo: '/admin',
    routeLabel: 'Open Request queue',
    icon: MessageSquare,
    steps: [
      'Use Request Chat (bottom of /admin/requests/BS-REQ-...) for pre-quote clarifications, factory demo clips, or spec confirmations.',
      'Use Order Chat (bottom of /admin/orders/BS-ORD-...) for live updates, delivery coordination, and quick follow-ups after payment.',
      'Click the paperclip icon to attach photos, PDFs, or Excel/CSV files (up to 10 MB) or MP4, MOV, and WEBM video clips (up to 50 MB). Videos stream directly inside chat via private signed links.',
      'If a staff reply sits unread by the customer for 12+ hours, BesideShop automatically sends a reminder email nudging them back to the portal.',
    ],
    rules: [
      'Use Chat for quick product demos and back-and-forth questions; use Orders -> Dated Evidence for formal QC inspection and delivery proofs.',
      'Keep key pricing or scope changes inside portal chat so every commitment stays auditable.',
    ],
    keywords: ['chat', 'message', 'video', 'clip', 'attachment', 'reminder', '12h', 'email', 'whatsapp'],
  },
  {
    id: 'suppliers-owner-vault',
    category: 'suppliers',
    title: '6. Supplier Directory & Owner Contact Vault',
    summary: 'Managing vetted overseas factories while protecting direct supplier contacts.',
    roles: ['owner', 'admin', 'sourcing_agent', 'finance'],
    routeTo: '/admin/suppliers',
    routeLabel: 'Open Suppliers',
    icon: Building2,
    steps: [
      'Add verified factories with country, product categories, and operational notes (MOQ, lead times, quality rating) so sourcing agents can compare options quickly.',
      'Store sensitive factory phone numbers, WeChat IDs, WhatsApp handles, and direct contact emails strictly inside the Owner Contact Vault.',
      'Owner only: grant time-limited contact reveal access to a specific staff member when needed and revoke access anytime. Every reveal is recorded permanently in the vault reveal log.',
    ],
    rules: [
      'Never paste private factory phone/WeChat contacts into customer-visible notes or chat messages.',
      'Only the Owner can unlock or grant access to the Supplier Contact Vault.',
    ],
    keywords: ['supplier', 'factory', 'vault', 'contact', 'wechat', 'grant', 'reveal', 'owner'],
  },
  {
    id: 'kyb-compliance-audit',
    category: 'compliance',
    title: '7. Business KYB Review, Pricing & Audit Governance',
    summary: 'Verifying corporate CAC/TIN submissions, updating fee tiers, and reviewing the audit log.',
    roles: ['owner', 'admin', 'compliance', 'finance'],
    routeTo: '/admin/verifications',
    routeLabel: 'Open KYB review',
    icon: ShieldCheck,
    steps: [
      'Open KYB review to inspect pending corporate verification submissions (CAC certificate, TIN, signatory details) via temporary signed links.',
      'Approve or reject with clear review notes. Submitting your decision automatically emails the business account via notify-kyb-reviewed.',
      'Owner and Operations Admin can adjust service fee tiers in Pricing settings; changes update the live homepage Fee Calculator immediately.',
      'Use the Audit log to review an append-only timeline of request triage, quote sends, payment confirmations, KYB decisions, and staff role changes.',
    ],
    rules: [
      'Audit log rows are protected by Postgres triggers and can never be modified or deleted.',
      'When a team member leaves BesideShop, deactivate their staff record immediately in Staff & RBAC.',
    ],
    keywords: ['kyb', 'cac', 'tin', 'verification', 'compliance', 'pricing', 'tier', 'staff', 'rbac', 'audit'],
  },
  {
    id: 'owner-operations-checklist',
    category: 'owner',
    title: '8. Owner Weekly Governance & Security Habits',
    summary: 'Simple weekly checks that keep finances, margins, and platform security tight.',
    roles: ['owner', 'admin'],
    routeTo: '/admin/analytics',
    routeLabel: 'Open Analytics',
    icon: Lock,
    steps: [
      'Review /admin/analytics weekly for quote conversion rate, order pipeline value, and turnaround times.',
      'Spot-check /admin/audit-log for unexpected role changes, bank account updates, or Supplier Contact Vault reveals.',
      'Verify open Website Inquiries are being contacted and converted whenever buyers register.',
      'Keep Supabase Spend Cap enabled and keep all server secrets (Resend, Cloudinary, Turnstile, service_role) strictly in Supabase Edge Function secrets, never in Vercel frontend VITE_* variables.',
    ],
    rules: [
      'Never share one staff login across multiple employees; every action is stamped with the individual user ID in audit_log.',
    ],
    keywords: ['owner', 'security', 'weekly', 'analytics', 'secrets', 'governance', 'checklist'],
  },
];

const CATEGORY_FILTERS: Array<{ id: PlaybookCategory; label: string }> = [
  { id: 'all', label: 'All guides' },
  { id: 'my_role', label: 'My role' },
  { id: 'owner', label: 'Owner setup' },
  { id: 'requests', label: 'Requests & Chat' },
  { id: 'quotes', label: 'Quotes' },
  { id: 'orders', label: 'Orders & QC Videos' },
  { id: 'finance', label: 'Finance & Tax' },
  { id: 'suppliers', label: 'Suppliers & Vault' },
  { id: 'compliance', label: 'KYB & Audit' },
];

export const AdminGuidePage: React.FC = () => {
  const { staffRole } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<PlaybookCategory>('all');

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

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Internal Operations Manual</span>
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
            Step-by-step SOPs for running requests, quotes, payments, 50 MB QC videos, supplier vault access, and KYB reviews on BesideShop.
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
              Open the <strong className="text-ink">Order (`/admin/orders`)</strong> and scroll to <strong className="text-ink">Dated inspection photos, videos & delivery proof</strong> (up to 50 MB) plus <strong className="text-ink">Sample approval rounds</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* First-Time Owner Launch Checklist */}
      {isOwnerOrAdmin && selectedCategory !== 'requests' && selectedCategory !== 'quotes' && !searchTerm.trim() && (
        <section className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
          <div className="space-y-0.5">
            <h2 className="text-base sm:text-lg font-bold text-ink">
              Owner & Admin first-time setup checklist
            </h2>
            <p className="text-xs text-ink-muted">
              Confirm these four settings before taking live customer payments.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                      <div className="text-sm font-bold text-ink">{item.title}</div>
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

      {/* Search & Category Filter */}
      <div className="bg-surface rounded-xl border border-line p-4 space-y-3 print:hidden">
        <div className="relative">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search SOPs (e.g. video, Excel, convert inquiry, quote, VAT, KYB, vault, bank)..."
            className="w-full min-h-[42px] pl-9 pr-4 py-2 text-sm bg-bg border border-line-strong rounded-xl text-ink placeholder:text-ink-muted/70"
          />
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

      {/* SOP Cards */}
      {filteredSections.length === 0 ? (
        <div className="bg-surface rounded-xl border border-line p-8 text-center space-y-2">
          <div className="text-base font-bold text-ink">No matching playbook sections</div>
          <p className="text-xs sm:text-sm text-ink-muted">
            Try another keyword or reset the filter to view all SOPs.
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
        <div className="space-y-4">
          {filteredSections.map((section) => {
            const Icon = section.icon;
            const canOpenRoute =
              Boolean(section.routeTo) && canAccessAdminRoute(staffRole, section.routeTo!);

            return (
              <article
                key={section.id}
                className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-line">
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

                <ol className="space-y-2.5 text-xs sm:text-sm text-ink">
                  {section.steps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-3">
                      <span className="w-5 h-5 rounded-full bg-tint text-accent font-mono text-[11px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{step}</span>
                    </li>
                  ))}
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
