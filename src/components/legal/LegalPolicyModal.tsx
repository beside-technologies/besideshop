import React from 'react';
import { LEGAL_POLICIES, LegalPolicyKey } from '../../content/legalPolicies.ts';
import { Dialog } from '../ui/Dialog.tsx';
import { Button } from '../ui/Button.tsx';

interface LegalPolicyModalProps {
  activePolicy: LegalPolicyKey | null;
  onSelectPolicy: (policy: LegalPolicyKey) => void;
  onClose: () => void;
}

const POLICY_TABS: { key: LegalPolicyKey; label: string }[] = [
  { key: 'terms', label: 'Terms of Service' },
  { key: 'privacy', label: 'Privacy Policy' },
  { key: 'refund', label: 'Refund and Defect Policy' },
];

export const LegalPolicyModal: React.FC<LegalPolicyModalProps> = ({
  activePolicy,
  onSelectPolicy,
  onClose,
}) => {
  if (!activePolicy) return null;
  const doc = LEGAL_POLICIES[activePolicy];

  return (
    <Dialog
      isOpen={Boolean(activePolicy)}
      onClose={onClose}
      titleId="legal-policy-title"
      maxWidthClass="max-w-3xl"
      closeLabel="Close legal policy dialog"
    >
      <div className="max-h-[88vh] flex flex-col overflow-hidden rounded-xl">
        <div className="p-6 border-b border-line pr-14 space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">
            BesideShop Legal Documentation (Operated by BesideBanq)
          </p>
          <h2 id="legal-policy-title" className="text-2xl font-bold text-ink tracking-tight">
            {doc.title}
          </h2>
          <p className="text-xs text-ink-muted">{doc.effectiveDate}</p>
        </div>

        <div className="px-6 py-3 bg-surface-soft border-b border-line flex flex-wrap gap-2">
          {POLICY_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => onSelectPolicy(tab.key)}
              aria-pressed={activePolicy === tab.key}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activePolicy === tab.key
                  ? 'bg-brand text-brand-ink'
                  : 'bg-surface text-ink border border-line hover:bg-surface-subtle'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-6 sm:p-8 overflow-y-auto space-y-6 text-sm text-ink-muted leading-relaxed">
          <p className="text-ink font-medium">{doc.intro}</p>

          {doc.sections.map((section) => (
            <section key={section.heading} className="space-y-2">
              <h3 className="text-base font-bold text-ink">{section.heading}</h3>
              {section.paragraphs.map((paragraph, pIdx) => (
                <p key={pIdx}>{paragraph}</p>
              ))}
            </section>
          ))}
        </div>

        <div className="px-6 py-4 bg-surface-soft border-t border-line flex items-center justify-between gap-4 text-xs text-ink-muted">
          <span>Questions? Write to sales@besideshop.org</span>
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
