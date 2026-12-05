import React from 'react';

interface ComparisonRow {
  id: string;
  stage: string;
  diy: string;
  besideshop: string;
}

const COMPARISONS: ComparisonRow[] = [
  {
    id: 'suppliers',
    stage: 'Supplier sourcing',
    diy: 'Juggling unfamiliar directories, time zones, and unverified contacts across scattered chats.',
    besideshop:
      'One BesideShop team sources, vets, and negotiates directly across 6 approved countries.',
  },
  {
    id: 'pricing',
    stage: 'Cost transparency',
    diy: 'Hidden percentage markups, surprise freight add-ons, or port charges found after paying.',
    besideshop:
      'Published flat-tier service fees with air vs sea quotes marked Fixed or Estimate upfront.',
  },
  {
    id: 'checks',
    stage: 'Quality & sample checks',
    diy: 'Paying for bulk orders without sample sign-off or dated pre-shipment inspection records.',
    besideshop:
      'Dated QC photos, inspection videos, and Excel packing lists reviewed inside Order Chat.',
  },
  {
    id: 'logistics',
    stage: 'Freight & customs clearing',
    diy: 'Coordinating separate shipping agents, clearing paperwork, and local delivery yourself.',
    besideshop:
      'Origin warehouse check-in, freight, Nigerian customs clearing, and door delivery on /track.',
  },
  {
    id: 'payments',
    stage: 'Payments & official PDFs',
    diy: 'Sending overseas transfers to unknown suppliers with no formal Nigerian invoice trail.',
    besideshop:
      'Pay by Nigerian bank transfer against auto-issued Official PDF Invoices and confirmed Receipts.',
  },
  {
    id: 'reorders',
    stage: 'Bulk orders & analytics',
    diy: 'Manually re-typing SKUs and guessing spend across old chats when it is time to restock.',
    besideshop:
      'Upload bulk Excel/CSV lists, track verified budget savings, and export CSV order history.',
  },
];

export const ComparisonTable: React.FC = () => {
  return (
    <section id="comparison" className="py-10 md:py-14 bg-surface-soft border-b border-line">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="max-w-3xl mx-auto text-center space-y-2">
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-ink tracking-tight">
            Importing on your own vs. BesideShop
          </h2>
          <p className="text-sm sm:text-base text-ink-muted">
            See how managed sourcing replaces fragmented agents, surprise landed costs, and manual follow-ups.
          </p>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="md:hidden space-y-3">
          {COMPARISONS.map((row, idx) => (
            <div key={row.id} className="bg-surface rounded-xl border border-line p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-ink">{row.stage}</h3>
                <span className="font-mono text-[10px] font-bold text-ink-muted">
                  {String(idx + 1).padStart(2, '0')}
                </span>
              </div>
              <div className="rounded-lg bg-surface-soft border border-line p-3 space-y-1">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-muted block">
                  On your own
                </span>
                <p className="text-xs text-ink-muted leading-relaxed">{row.diy}</p>
              </div>
              <div className="rounded-lg bg-tint border border-brand p-3 space-y-1">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent block">
                  With BesideShop
                </span>
                <p className="text-xs text-ink font-semibold leading-relaxed">{row.besideshop}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop & Tablet Unified 3-Column Spotlight Table (locked row alignment, zero icon clutter) */}
        <div className="hidden md:block bg-surface rounded-2xl border border-line-strong shadow-sm overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-line">
                <th className="py-4 px-5 lg:px-6 text-xs font-mono font-bold uppercase tracking-wider text-ink-muted bg-surface-soft w-[22%]">
                  Stage
                </th>
                <th className="py-4 px-5 lg:px-6 bg-surface-soft w-[38%]">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-muted block">
                    Traditional
                  </span>
                  <span className="text-sm font-bold text-ink-muted">Importing on your own</span>
                </th>
                <th className="py-4 px-5 lg:px-6 bg-tint border-l-2 border-brand w-[40%]">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent block">
                        Managed End-to-End
                      </span>
                      <span className="text-sm font-bold text-ink">With BesideShop</span>
                    </div>
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-brand text-brand-ink flex-shrink-0">
                      Recommended
                    </span>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-xs sm:text-sm">
              {COMPARISONS.map((row, idx) => (
                <tr key={row.id} className="group transition-colors hover:bg-surface-soft">
                  <td className="py-3.5 px-5 lg:px-6 align-top">
                    <span className="font-mono text-[10px] font-bold text-ink-muted block">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="font-bold text-ink">{row.stage}</span>
                  </td>
                  <td className="py-3.5 px-5 lg:px-6 text-ink-muted align-top leading-relaxed">
                    {row.diy}
                  </td>
                  <td className="py-3.5 px-5 lg:px-6 text-ink font-semibold bg-surface-soft group-hover:bg-tint border-l-2 border-brand align-top leading-relaxed transition-colors">
                    {row.besideshop}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
