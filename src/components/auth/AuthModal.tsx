import React from 'react';
import { ShieldCheck, ArrowRight } from 'lucide-react';
import { Dialog } from '../ui/Dialog.tsx';
import { LinkButton } from '../ui/Button.tsx';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose }) => {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      titleId="auth-modal-title"
      maxWidthClass="max-w-md"
      closeLabel="Close sign in dialog"
    >
      <div className="p-6 sm:p-8 space-y-5">
        <div className="space-y-1.5 pr-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">
            BesideShop by BesideBanq
          </p>
          <h3 id="auth-modal-title" className="text-2xl font-bold text-ink tracking-tight">
            Customer Portal Sign In
          </h3>
          <p className="text-sm text-ink-muted leading-relaxed">
            Verified 6-digit email code sign-in is being wired to Supabase Auth and Resend in Phase 5.
          </p>
        </div>

        <div className="p-4 rounded-xl bg-surface-soft border border-line flex items-start gap-2.5 text-xs text-ink-muted">
          <ShieldCheck className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
          <span>For security, unverified and demo sign-ins are disabled.</span>
        </div>

        <LinkButton to="/app/sign-in" variant="primary" className="w-full" onClick={onClose}>
          <span>Go to sign-in page</span>
          <ArrowRight className="w-4 h-4" />
        </LinkButton>
      </div>
    </Dialog>
  );
};
