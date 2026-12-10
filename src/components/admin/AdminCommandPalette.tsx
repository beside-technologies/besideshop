import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  ClipboardList,
  Command,
  CreditCard,
  FileClock,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Loader2,
  Package,
  Scale,
  Search,
  ShieldCheck,
  Ship,
  SlidersHorizontal,
  Target,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { canAccessAdminRoute, hasAdminPermission } from '../../lib/rbac.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import type { StaffRole } from '../../lib/database.types.ts';

interface PaletteItem {
  id: string;
  group: 'Navigation' | 'Quick actions' | 'Requests' | 'Orders' | 'Shipments' | 'CRM leads';
  title: string;
  subtitle: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords?: string;
}

interface AdminCommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  staffRole: StaffRole | null;
}

export const AdminCommandPalette: React.FC<AdminCommandPaletteProps> = ({
  isOpen,
  onClose,
  staffRole,
}) => {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [searching, setSearching] = useState(false);
  const [liveItems, setLiveItems] = useState<PaletteItem[]>([]);

  const staticItems = useMemo<PaletteItem[]>(() => {
    const rawNavEntries: PaletteItem[] = [
      {
        id: 'nav-overview',
        group: 'Navigation',
        title: 'Executive overview',
        subtitle: 'KPIs, SLA alerts, pipeline snapshot',
        to: '/admin',
        icon: LayoutDashboard,
        keywords: 'home dashboard kpi sla erp',
      },
      {
        id: 'nav-crm',
        group: 'Navigation',
        title: 'CRM & Pipeline',
        subtitle: 'Leads Kanban, Customer 360, tasks, CSV import',
        to: '/admin/crm',
        icon: Target,
        keywords: 'leads prospects sales kanban pipeline whatsapp csv',
      },
      {
        id: 'nav-requests',
        group: 'Navigation',
        title: 'Request queue',
        subtitle: 'Customer sourcing requests and website inquiries',
        to: '/admin/requests',
        icon: ClipboardList,
        keywords: 'quotes sourcing inquiries queue',
      },
      {
        id: 'nav-orders',
        group: 'Navigation',
        title: 'Orders',
        subtitle: 'Fulfillment stages, milestones, QC media, tracking',
        to: '/admin/orders',
        icon: Package,
        keywords: 'shipments tracking milestones delivery',
      },
      {
        id: 'nav-shipments',
        group: 'Navigation',
        title: 'Shipments & Import Clearance',
        subtitle: 'Air/Sea consolidation, CBM landed cost, Form M, PAAR & demurrage',
        to: '/admin/shipments',
        icon: Ship,
        keywords: 'master shipment consolidation customs form m paar sgd soncap nafdac demurrage cbm',
      },
      {
        id: 'nav-analytics',
        group: 'Navigation',
        title: 'Analytics & BI',
        subtitle: 'Procurement metrics, savings, supplier performance',
        to: '/admin/analytics',
        icon: BarChart3,
        keywords: 'reports charts csv export metrics',
      },
      {
        id: 'nav-payments',
        group: 'Navigation',
        title: 'Payments & Banks',
        subtitle: 'Proof verification, receipts, NRS invoices, bank accounts',
        to: '/admin/payments',
        icon: CreditCard,
        keywords: 'finance bank transfer nrs irn receipts invoices',
      },
      {
        id: 'nav-payouts',
        group: 'Navigation',
        title: 'Payouts, AP & WHT',
        subtitle: 'Factory payouts, approvals, Nigerian WHT, FX & order margin',
        to: '/admin/payouts',
        icon: Landmark,
        keywords: 'ap accounts payable factory deposit wht margin fx threshold',
      },
      {
        id: 'nav-ledger',
        group: 'Navigation',
        title: 'General Ledger',
        subtitle: 'Double-entry trial balance, P&L, balance sheet & period locks',
        to: '/admin/ledger',
        icon: Scale,
        keywords: 'gl accounting trial balance income statement profit loss balance sheet journal',
      },
      {
        id: 'nav-suppliers',
        group: 'Navigation',
        title: 'Suppliers',
        subtitle: 'Supplier directory and Owner Contact Vault',
        to: '/admin/suppliers',
        icon: Building2,
        keywords: 'factories vendors vault contacts',
      },
      {
        id: 'nav-pricing',
        group: 'Navigation',
        title: 'Pricing settings',
        subtitle: 'Service fee tiers and calculator rules',
        to: '/admin/pricing',
        icon: SlidersHorizontal,
        keywords: 'fees tiers margin calculator',
      },
      {
        id: 'nav-verifications',
        group: 'Navigation',
        title: 'KYB review',
        subtitle: 'CAC and TIN business verification queue',
        to: '/admin/verifications',
        icon: ShieldCheck,
        keywords: 'compliance kyb cac tin',
      },
      {
        id: 'nav-staff',
        group: 'Navigation',
        title: 'Staff & RBAC',
        subtitle: 'Manage internal staff roles and access',
        to: '/admin/staff',
        icon: Users,
        keywords: 'team roles permissions owner',
      },
      {
        id: 'nav-audit',
        group: 'Navigation',
        title: 'Audit log',
        subtitle: 'Immutable staff and financial activity trail',
        to: '/admin/audit-log',
        icon: FileClock,
        keywords: 'logs compliance history security',
      },
      {
        id: 'nav-security',
        group: 'Navigation',
        title: 'Security & MFA',
        subtitle: 'Enroll TOTP authenticator app and verify AAL2 staff session',
        to: '/admin/security',
        icon: KeyRound,
        keywords: 'mfa 2fa totp authenticator aal2 security password',
      },
      {
        id: 'nav-guide',
        group: 'Navigation',
        title: 'Staff playbook',
        subtitle: 'Interactive SOP guides and workflow simulators',
        to: '/admin/guide',
        icon: BookOpen,
        keywords: 'help sop handbook training simulator',
      },
    ];
    const navEntries = rawNavEntries.filter((item) => canAccessAdminRoute(staffRole, item.to));

    const actionEntries: PaletteItem[] = [];
    if (hasAdminPermission(staffRole, 'crm:manage')) {
      actionEntries.push({
        id: 'act-import-csv',
        group: 'Quick actions',
        title: 'Import B2B leads CSV into CRM',
        subtitle: 'Upload Lagos/Ogun leads CSV and auto-deduplicate',
        to: '/admin/crm?view=import',
        icon: Upload,
        keywords: 'upload csv leads import excel',
      });
      actionEntries.push({
        id: 'act-crm-tasks',
        group: 'Quick actions',
        title: 'Open CRM follow-up tasks',
        subtitle: 'Review due calls, WhatsApp follow-ups, and quote reminders',
        to: '/admin/crm?view=tasks',
        icon: Target,
        keywords: 'tasks reminders calls follow up',
      });
    }

    return [...navEntries, ...actionEntries];
  }, [staffRole]);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setLiveItems([]);
      setActiveIndex(0);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setLiveItems([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const supabase = getSupabaseClient();
      if (!supabase) return;
      setSearching(true);
      const pattern = `%${trimmed.replace(/[%_]/g, '')}%`;

      try {
        const [reqRes, ordRes, shipRes, leadRes] = await Promise.all([
          hasAdminPermission(staffRole, 'requests:read')
            ? supabase
                .from('requests')
                .select('reference, title, status, delivery_city')
                .or(`reference.ilike.${pattern},title.ilike.${pattern}`)
                .order('created_at', { ascending: false })
                .limit(5)
            : Promise.resolve({ data: [] }),
          hasAdminPermission(staffRole, 'orders:read')
            ? supabase
                .from('orders')
                .select('reference, status, delivery_city')
                .or(`reference.ilike.${pattern},delivery_city.ilike.${pattern}`)
                .order('created_at', { ascending: false })
                .limit(5)
            : Promise.resolve({ data: [] }),
          hasAdminPermission(staffRole, 'shipments:read')
            ? supabase
                .from('master_shipments')
                .select('reference, title, status, destination_port')
                .or(`reference.ilike.${pattern},title.ilike.${pattern},master_bill_or_awb.ilike.${pattern}`)
                .order('created_at', { ascending: false })
                .limit(5)
            : Promise.resolve({ data: [] }),
          hasAdminPermission(staffRole, 'crm:read')
            ? supabase
                .from('crm_leads')
                .select('id, company_name, email, category, priority_tier')
                .or(`company_name.ilike.${pattern},email.ilike.${pattern},category.ilike.${pattern}`)
                .order('lead_score', { ascending: false })
                .limit(6)
            : Promise.resolve({ data: [] }),
        ]);

        if (cancelled) return;
        const found: PaletteItem[] = [];

        for (const r of (reqRes.data as Array<Record<string, string>> | null) ?? []) {
          found.push({
            id: `req-${r.reference}`,
            group: 'Requests',
            title: `${r.reference} - ${r.title}`,
            subtitle: `${r.status} | ${r.delivery_city}`,
            to: `/admin/requests/${r.reference}`,
            icon: ClipboardList,
          });
        }

        for (const o of (ordRes.data as Array<Record<string, string>> | null) ?? []) {
          found.push({
            id: `ord-${o.reference}`,
            group: 'Orders',
            title: o.reference,
            subtitle: `${o.status} | ${o.delivery_city}`,
            to: `/admin/orders/${o.reference}`,
            icon: Package,
          });
        }

        for (const s of (shipRes.data as Array<Record<string, string>> | null) ?? []) {
          found.push({
            id: `shp-${s.reference}`,
            group: 'Shipments',
            title: `${s.reference} - ${s.title}`,
            subtitle: `${s.status.replace(/_/g, ' ')} | ${s.destination_port}`,
            to: '/admin/shipments',
            icon: Ship,
          });
        }

        for (const l of (leadRes.data as Array<Record<string, string>> | null) ?? []) {
          found.push({
            id: `lead-${l.id}`,
            group: 'CRM leads',
            title: l.company_name,
            subtitle: `${l.priority_tier} | ${l.category}${l.email ? ` | ${l.email}` : ''}`,
            to: `/admin/crm?lead=${l.id}`,
            icon: Target,
          });
        }

        setLiveItems(found);
      } catch {
        if (!cancelled) setLiveItems([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, query, staffRole]);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filteredStatic = !q
      ? staticItems
      : staticItems.filter((item) =>
          `${item.title} ${item.subtitle} ${item.keywords ?? ''}`.toLowerCase().includes(q)
        );
    return [...liveItems, ...filteredStatic];
  }, [liveItems, query, staticItems]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, liveItems.length]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (visibleItems.length === 0 ? 0 : (prev + 1) % visibleItems.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          visibleItems.length === 0 ? 0 : (prev - 1 + visibleItems.length) % visibleItems.length
        );
      } else if (e.key === 'Enter' && visibleItems[activeIndex]) {
        e.preventDefault();
        navigate(visibleItems[activeIndex].to);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, isOpen, navigate, onClose, visibleItems]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-start justify-center pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Admin command palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-surface text-ink rounded-2xl border border-line-strong shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-line">
          <Search className="w-4 h-4 text-ink-muted flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a module, BS-REQ / BS-ORD reference, or CRM company..."
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          {searching && <Loader2 className="w-4 h-4 text-accent animate-spin flex-shrink-0" />}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
          {visibleItems.length === 0 ? (
            <div className="py-10 text-center text-sm text-ink-muted">
              No matching ERP modules, references, or leads found.
            </div>
          ) : (
            visibleItems.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              const showGroupHeader = idx === 0 || visibleItems[idx - 1].group !== item.group;
              return (
                <React.Fragment key={item.id}>
                  {showGroupHeader && (
                    <div className="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      navigate(item.to);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                      isSelected
                        ? 'bg-brand text-brand-ink'
                        : 'text-ink hover:bg-surface-subtle'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`w-4 h-4 flex-shrink-0 ${
                          isSelected ? 'text-brand-ink' : 'text-ink-muted'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{item.title}</div>
                        <div
                          className={`text-xs truncate ${
                            isSelected ? 'text-brand-ink/80' : 'text-ink-muted'
                          }`}
                        >
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                    <ArrowRight
                      className={`w-3.5 h-3.5 flex-shrink-0 ${
                        isSelected ? 'text-brand-ink' : 'text-ink-muted/60'
                      }`}
                    />
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-line bg-surface-soft flex items-center justify-between text-[11px] text-ink-muted">
          <div className="flex items-center gap-3">
            <span>Up/Down to navigate</span>
            <span>Enter to open</span>
            <span>Esc to close</span>
          </div>
          <span className="inline-flex items-center gap-1 font-semibold">
            <Command className="w-3 h-3" />K
          </span>
        </div>
      </div>
    </div>
  );
};
