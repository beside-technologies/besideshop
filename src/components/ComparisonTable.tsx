import React from 'react';
import { X, Check } from 'lucide-react';

export const ComparisonTable: React.FC = () => {
  const comparisons = [
    {
      feature: 'Supplier communication',
      diy: 'Juggling unfamiliar directories, time zones, and unverified contacts across separate chats.',
      besideshop: 'Work with one BesideShop team that communicates with international suppliers on your behalf.',
    },
    {
      feature: 'Cost transparency',
      diy: 'Unexpected shipping charges, port fees, or unclear totals discovered after paying a supplier.',
      besideshop: 'Written quotes itemising product cost, service fee, freight, and clearing, marked fixed or estimated.',
    },
    {
      feature: 'Sample and quality checks',
      diy: 'Paying for bulk orders without structured sample sign-off or pre-shipment photo records.',
      besideshop: 'Sample approval for custom goods plus dated photos and videos before goods leave the supplier.',
    },
    {
      feature: 'Freight and customs clearing',
      diy: 'Coordinating separate shipping agents, clearing paperwork, and local delivery yourself.',
      besideshop: 'Air and sea shipping, Nigerian customs clearing, and delivery stay tied to one order record.',
    },
    {
      feature: 'Payment workflow',
      diy: 'Sending international transfers to unknown suppliers with no formal Nigerian order record.',
      besideshop: 'Official order invoices and bank transfer verification before supplier purchasing begins.',
    },
    {
      feature: 'Order updates and reorders',
      diy: 'Scattered messages and spreadsheets whenever you need to check progress or order again.',
      besideshop: 'Clear six-step status updates and saved product specifications for straightforward reorders.',
    },
  ];

  return (
    <section id="comparison" className="py-16 md:py-24 bg-surface-soft border-b border-line">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto text-center space-y-3 mb-12">
          <h2 className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">
            Importing on your own vs. BesideShop
          </h2>
          <p className="text-base sm:text-lg text-ink-muted">
            See how managed sourcing removes the friction of sourcing from international suppliers.
          </p>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="md:hidden space-y-4">
          {comparisons.map((row) => (
            <div key={row.feature} className="bg-surface rounded-xl border border-line p-5 space-y-3">
              <h3 className="text-base font-bold text-ink">{row.feature}</h3>
              <div className="bg-surface-soft rounded-xl p-3.5 border border-line space-y-1">
                <span className="text-xs font-semibold text-ink-muted block">On your own</span>
                <div className="flex items-start gap-2 text-sm text-ink-muted">
                  <X className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{row.diy}</span>
                </div>
              </div>
              <div className="bg-surface-soft rounded-xl p-3.5 border border-brand space-y-1">
                <span className="text-xs font-semibold text-accent block">With BesideShop</span>
                <div className="flex items-start gap-2 text-sm text-ink font-medium">
                  <Check className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{row.besideshop}</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block bg-surface rounded-xl border border-line overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-line bg-surface-subtle">
                <th className="py-4 px-6 text-sm font-bold text-ink w-1/4">Stage</th>
                <th className="py-4 px-6 text-sm font-bold text-ink-muted w-[37.5%]">Importing on your own</th>
                <th className="py-4 px-6 text-sm font-bold text-ink bg-tint w-[37.5%]">BesideShop managed sourcing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-sm">
              {comparisons.map((row) => (
                <tr key={row.feature}>
                  <td className="py-4 px-6 font-bold text-ink align-top">{row.feature}</td>
                  <td className="py-4 px-6 text-ink-muted align-top">
                    <div className="flex items-start gap-2.5">
                      <X className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{row.diy}</span>
                    </div>
                  </td>
                  <td className="py-4 px-6 text-ink font-medium bg-surface-soft align-top">
                    <div className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{row.besideshop}</span>
                    </div>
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
