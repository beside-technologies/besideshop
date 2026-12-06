import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Loader2, Send } from 'lucide-react';
import { Dialog } from './ui/Dialog.tsx';
import { Button, LinkButton } from './ui/Button.tsx';
import { TurnstileWidget } from './ui/TurnstileWidget.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { getSupabaseClient } from '../lib/supabase.ts';
import { isTurnstileEnabled } from '../lib/turnstile.ts';
import { SOURCING_COUNTRIES } from '../lib/sourcing.ts';
import type { SourcingCountry } from '../lib/sourcing.ts';
import { publicInquirySchema } from '../lib/requestValidation.ts';

interface QuickInquiryModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCategory?: string;
}

export const QuickInquiryModal: React.FC<QuickInquiryModalProps> = ({
  isOpen,
  onClose,
  defaultCategory,
}) => {
  const { user, profile } = useAuth();
  const openedAtRef = useRef<number>(Date.now());

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [productName, setProductName] = useState(defaultCategory || '');
  const [quantityText, setQuantityText] = useState('');
  const [deliveryCity, setDeliveryCity] = useState('Lagos');
  const [preferredCountry, setPreferredCountry] = useState<'' | SourcingCountry>('');
  const [notes, setNotes] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const turnstileActive = isTurnstileEnabled();

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      openedAtRef.current = Date.now();
      setErrorMessage(null);
      setSubmittedRef(null);
      setHoneypot('');
      setTurnstileToken(null);
      setTurnstileResetKey((k) => k + 1);
      if (defaultCategory) {
        setProductName(defaultCategory);
      }
      if (profile?.full_name && !fullName) {
        setFullName(profile.full_name);
      }
      if (user?.email && !email) {
        setEmail(user.email);
      }
      if (profile?.phone && !phone) {
        setPhone(profile.phone);
      }
      if (profile?.default_city) {
        setDeliveryCity(profile.default_city);
      }
    }
  }, [isOpen, defaultCategory, profile, user, fullName, email, phone]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const parsed = publicInquirySchema.safeParse({
      source: 'quick_modal',
      fullName,
      email,
      phone,
      category: defaultCategory || 'General',
      productName,
      quantityText,
      deliveryCity,
      preferredCountry,
      notes,
    });

    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please check your inquiry details.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMessage('Service connection is unavailable right now. Please email sales@besideshop.org.');
      return;
    }

    if (turnstileActive && !turnstileToken) {
      setErrorMessage('Completing quick security check. Please click Submit again in a moment.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke('submit-inquiry', {
        body: {
          ...parsed.data,
          website: honeypot,
          elapsedMs: Date.now() - openedAtRef.current,
          ...(turnstileToken ? { turnstileToken } : {}),
        },
      });

      if (error) {
        setTurnstileResetKey((k) => k + 1);
        const msg =
          typeof data === 'object' && data && 'error' in data && typeof data.error === 'string'
            ? data.error
            : error.message || 'Unable to submit your inquiry right now.';
        setErrorMessage(msg);
        return;
      }

      const reference =
        typeof data === 'object' && data && 'reference' in data && typeof data.reference === 'string'
          ? data.reference
          : null;

      if (!reference) {
        setErrorMessage('Your inquiry could not be confirmed by the server. Please try again.');
        return;
      }

      setSubmittedRef(reference);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to submit your inquiry right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      titleId="quick-inquiry-title"
      maxWidthClass="max-w-xl"
      closeLabel="Close sourcing brief dialog"
    >
      {submittedRef ? (
        <div className="p-6 sm:p-8 space-y-5 text-left" role="status" aria-live="polite">
          <div className="status-success rounded-xl border p-5 space-y-2">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-mono text-xs font-bold uppercase tracking-wider">
                  Reference: {submittedRef}
                </div>
                <h3 id="quick-inquiry-title" className="text-xl font-bold text-ink">
                  Inquiry received
                </h3>
                <p className="text-sm text-ink-muted leading-relaxed">
                  We have logged your brief for <strong className="text-ink">{productName}</strong> and emailed a confirmation copy to <strong className="text-ink">{email}</strong>. Our sourcing team will follow up shortly.
                </p>
              </div>
            </div>
          </div>

          <p className="text-xs text-ink-muted leading-relaxed">
            Sign in or create an account later with <strong className="text-ink">{email}</strong> and you can import this inquiry directly onto your dashboard in one click to attach Excel/CSV files, photos, or PDF specs and track quotes online.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <LinkButton
              to={user ? '/app/requests/new' : '/app/sign-in'}
              variant="primary"
              onClick={onClose}
            >
              <span>{user ? 'Open full portal form' : 'Sign in to Customer Portal'}</span>
              <ArrowRight className="w-4 h-4" />
            </LinkButton>
            <Button type="button" variant="secondary" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-3.5 text-left" noValidate>
          <div className="pr-8 space-y-1">
            <span className="text-xs font-semibold text-accent uppercase tracking-wider block">
              Sourcing Request
            </span>
            <h3 id="quick-inquiry-title" className="text-xl sm:text-2xl font-bold text-ink tracking-tight">
              Tell us what you want to source
            </h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Submit your brief directly to the BesideShop sourcing team.{' '}
              {user ? (
                <Link
                  to="/app/requests/new"
                  onClick={onClose}
                  className="font-semibold text-accent underline"
                >
                  Open full portal form for multiple items or Excel/CSV uploads
                </Link>
              ) : (
                <Link
                  to="/app/sign-in"
                  onClick={onClose}
                  className="font-semibold text-accent underline"
                >
                  Sign in for multi-item requests, Excel/CSV uploads, and quote tracking
                </Link>
              )}
              .
            </p>
          </div>

          {/* Visually hidden honeypot for spam protection */}
          <div className="sr-only" aria-hidden="true">
            <label htmlFor="inq-website">Website</label>
            <input
              id="inq-website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
            <div>
              <label htmlFor="inq-name" className="text-xs font-bold text-ink block mb-1">
                Full Name
              </label>
              <input
                id="inq-name"
                required
                type="text"
                placeholder="Your full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={submitting}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>
            <div>
              <label htmlFor="inq-email" className="text-xs font-bold text-ink block mb-1">
                Email Address
              </label>
              <input
                id="inq-email"
                required
                type="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="inq-phone" className="text-xs font-bold text-ink block mb-1">
                Phone or WhatsApp Number
              </label>
              <input
                id="inq-phone"
                required
                type="tel"
                placeholder="+234 800 000 0000"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                disabled={submitting}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>
            <div>
              <label htmlFor="inq-qty" className="text-xs font-bold text-ink block mb-1">
                Target Quantity
              </label>
              <input
                id="inq-qty"
                required
                type="text"
                placeholder="e.g. 500 units or 1 machine"
                value={quantityText}
                onChange={(e) => setQuantityText(e.target.value)}
                disabled={submitting}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="inq-product" className="text-xs font-bold text-ink block mb-1">
                Product Name or Category
              </label>
              <input
                id="inq-product"
                required
                type="text"
                placeholder="e.g. Toilet roll machine, solar inverters"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                disabled={submitting}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>
            <div>
              <label htmlFor="inq-city" className="text-xs font-bold text-ink block mb-1">
                Delivery City in Nigeria
              </label>
              <input
                id="inq-city"
                required
                type="text"
                placeholder="e.g. Lagos, Abuja, Port Harcourt"
                value={deliveryCity}
                onChange={(e) => setDeliveryCity(e.target.value)}
                disabled={submitting}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>
          </div>

          <div>
            <label htmlFor="inq-country" className="text-xs font-bold text-ink block mb-1">
              Preferred Sourcing Country (optional)
            </label>
            <select
              id="inq-country"
              value={preferredCountry}
              onChange={(e) => setPreferredCountry(e.target.value as '' | SourcingCountry)}
              disabled={submitting}
              className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
            >
              <option value="">Any approved country (China, India, Vietnam, Indonesia, Turkey, Bangladesh)</option>
              {SOURCING_COUNTRIES.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="inq-notes" className="text-xs font-bold text-ink block mb-1">
              Specifications and Notes
            </label>
            <textarea
              id="inq-notes"
              rows={2}
              placeholder="Include model specs, capacity, sizes, colour, branding requirements, or target timeline."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={submitting}
              className="w-full px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
            />
          </div>

          {errorMessage && (
            <div role="alert" className="status-danger rounded-xl border px-3.5 py-2.5 text-xs">
              {errorMessage}
            </div>
          )}

          {turnstileActive && (
            <TurnstileWidget
              action="quick_inquiry"
              resetKey={turnstileResetKey}
              onTokenChange={setTurnstileToken}
            />
          )}

          <div className="pt-1 flex flex-col sm:flex-row gap-2.5">
            <Button type="submit" variant="primary" className="flex-1" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sending request...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Submit sourcing inquiry</span>
                </>
              )}
            </Button>
            <Button type="button" variant="secondary" disabled={submitting} onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
};
