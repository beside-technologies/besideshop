import React, { useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Loader2, Mail, Send } from 'lucide-react';
import { PublicOutletContext } from '../../layouts/PublicLayout.tsx';
import { HowItWorks } from '../../components/HowItWorks.tsx';
import { FeeCalculator } from '../../components/FeeCalculator.tsx';
import { FaqSection } from '../../components/FaqSection.tsx';
import { Button, LinkButton } from '../../components/ui/Button.tsx';
import { TurnstileWidget } from '../../components/ui/TurnstileWidget.tsx';
import { LEGAL_POLICIES, LegalPolicyKey } from '../../content/legalPolicies.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { isTurnstileEnabled } from '../../lib/turnstile.ts';
import { publicInquirySchema } from '../../lib/requestValidation.ts';

export const HowItWorksPage: React.FC = () => {
  const { openInquiry } = useOutletContext<PublicOutletContext>();
  return (
    <div>
      <HowItWorks headingAs="h1" />
      <section className="py-14 bg-bg border-b border-line">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center space-y-4">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink">Start with a simple product brief</h2>
          <p className="text-sm sm:text-base text-ink-muted">
            Tell us what you want to source and where in Nigeria you need it delivered.
          </p>
          <div className="flex justify-center gap-3 pt-1">
            <Button variant="primary" onClick={() => openInquiry()}>
              <span>Start a request</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
            <LinkButton to="/pricing" variant="secondary">
              View pricing
            </LinkButton>
          </div>
        </div>
      </section>
    </div>
  );
};

export const PricingPage: React.FC = () => {
  const { openInquiry } = useOutletContext<PublicOutletContext>();
  return (
    <div>
      <FeeCalculator headingAs="h1" onStartRequest={(cat) => openInquiry(cat)} />
      <section className="py-14 bg-bg">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center space-y-4">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink">Need a written quote for your goods?</h2>
          <p className="text-sm sm:text-base text-ink-muted">
            Share your product details and quantity to receive a full quote showing fixed and estimated line items.
          </p>
          <div className="flex justify-center gap-3 pt-1">
            <Button variant="primary" onClick={() => openInquiry()}>
              <span>Start a request</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
            <LinkButton to="/how-it-works" variant="secondary">
              How it works
            </LinkButton>
          </div>
        </div>
      </section>
    </div>
  );
};

export const FaqPage: React.FC = () => {
  return (
    <div>
      <FaqSection headingAs="h1" />
      <section className="py-14 bg-bg border-t border-line">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center space-y-4">
          <h2 className="text-2xl font-bold text-ink">Still have a question?</h2>
          <p className="text-sm sm:text-base text-ink-muted">
            Reach our sourcing team directly through the contact page or by email.
          </p>
          <div className="flex justify-center pt-1">
            <LinkButton to="/contact" variant="primary">
              Contact BesideShop
            </LinkButton>
          </div>
        </div>
      </section>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const openedAtRef = useRef<number>(Date.now());
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [product, setProduct] = useState('');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const turnstileActive = isTurnstileEnabled();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const parsed = publicInquirySchema.safeParse({
      source: 'contact_page',
      fullName: name,
      email,
      phone,
      category: 'Contact Inquiry',
      productName: product,
      quantityText: '',
      deliveryCity: '',
      preferredCountry: '',
      notes: message,
    });

    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please check the form fields.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMessage('Service connection is unavailable. Please email sales@besideshop.org directly.');
      return;
    }

    if (turnstileActive && !turnstileToken) {
      setErrorMessage('Completing quick security check. Please click Send message again in a moment.');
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
            : error.message || 'Unable to submit your message right now.';
        setErrorMessage(msg);
        return;
      }

      const reference =
        typeof data === 'object' && data && 'reference' in data && typeof data.reference === 'string'
          ? data.reference
          : null;

      if (!reference) {
        setErrorMessage('Message could not be confirmed by the server. Please try again.');
        return;
      }

      setSubmittedRef(reference);
      setName('');
      setEmail('');
      setPhone('');
      setProduct('');
      setMessage('');
      setTurnstileToken(null);
      setTurnstileResetKey((k) => k + 1);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to send your message right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="py-14 md:py-20 bg-bg">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-5 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-accent">Contact BesideShop</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">
            Talk to our sourcing team
          </h1>
          <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
            BesideShop is a product of the BesideBanq group. Send your sourcing question or product brief below and our team will respond by email or phone, or write directly to{' '}
            <a href="mailto:sales@besideshop.org" className="font-semibold text-accent underline">
              sales@besideshop.org
            </a>
            .
          </p>

          <div className="bg-surface-soft rounded-xl border border-line p-5 space-y-2 text-sm">
            <div className="font-bold text-ink">Direct email</div>
            <a
              href="mailto:sales@besideshop.org"
              className="inline-flex items-center gap-2 text-accent font-semibold hover:underline"
            >
              <Mail className="w-4 h-4" />
              <span>sales@besideshop.org</span>
            </a>
          </div>
        </div>

        <div className="lg:col-span-7 bg-surface-soft rounded-xl border border-line p-6 sm:p-8">
          {submittedRef ? (
            <div className="space-y-4" role="status" aria-live="polite">
              <div className="status-success rounded-xl border p-5 flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-mono text-xs font-bold uppercase tracking-wider">
                    Reference: {submittedRef}
                  </div>
                  <h2 className="text-lg font-bold text-ink">Message received</h2>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    Thank you for reaching out. Our sourcing team has logged your inquiry and sent a confirmation copy to your email address.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <Button variant="secondary" onClick={() => setSubmittedRef(null)}>
                  Send another message
                </Button>
                <LinkButton to="/app/sign-in" variant="primary">
                  Open Customer Portal
                </LinkButton>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {/* Visually hidden honeypot for spam protection */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="contact-website">Website</label>
                <input
                  id="contact-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="contact-name" className="text-xs font-bold text-ink block mb-1">
                    Full name
                  </label>
                  <input
                    id="contact-name"
                    required
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    disabled={submitting}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                  />
                </div>
                <div>
                  <label htmlFor="contact-email" className="text-xs font-bold text-ink block mb-1">
                    Email address
                  </label>
                  <input
                    id="contact-email"
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    disabled={submitting}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="contact-phone" className="text-xs font-bold text-ink block mb-1">
                    Phone or WhatsApp (optional)
                  </label>
                  <input
                    id="contact-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+234 800 000 0000"
                    disabled={submitting}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                  />
                </div>
                <div>
                  <label htmlFor="contact-product" className="text-xs font-bold text-ink block mb-1">
                    Product or topic
                  </label>
                  <input
                    id="contact-product"
                    required
                    type="text"
                    value={product}
                    onChange={(e) => setProduct(e.target.value)}
                    placeholder="e.g. Heavy-duty machine, spare parts"
                    disabled={submitting}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="contact-msg" className="text-xs font-bold text-ink block mb-1">
                  Message
                </label>
                <textarea
                  id="contact-msg"
                  required
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share quantities, specifications, target city, or questions."
                  disabled={submitting}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>

              {errorMessage && (
                <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
                  {errorMessage}
                </div>
              )}

              {turnstileActive && (
                <TurnstileWidget
                  action="contact_inquiry"
                  resetKey={turnstileResetKey}
                  onTokenChange={setTurnstileToken}
                />
              )}

              <div className="pt-1">
                <Button type="submit" variant="primary" className="w-full sm:w-auto" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Sending message...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Send message</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};

export const LegalPage: React.FC<{ policy: LegalPolicyKey }> = ({ policy }) => {
  const { openCookiePreferences } = useOutletContext<PublicOutletContext>();
  const doc = LEGAL_POLICIES[policy];

  return (
    <section className="py-14 md:py-20 bg-bg">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="space-y-3 pb-6 border-b border-line">
          <p className="text-xs font-bold uppercase tracking-wider text-accent">
            BesideShop Legal Documentation (BesideBanq Group)
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold text-ink tracking-tight">{doc.title}</h1>
          <p className="text-xs text-ink-muted">{doc.effectiveDate}</p>

          <nav className="flex flex-wrap gap-2 pt-2" aria-label="Legal documents">
            <Link
              to="/terms"
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                policy === 'terms'
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-surface-soft text-ink border-line hover:bg-surface-subtle'
              }`}
            >
              Terms of Service
            </Link>
            <Link
              to="/privacy"
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                policy === 'privacy'
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-surface-soft text-ink border-line hover:bg-surface-subtle'
              }`}
            >
              Privacy Policy
            </Link>
            <Link
              to="/refund-policy"
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                policy === 'refund'
                  ? 'bg-brand text-brand-ink border-brand'
                  : 'bg-surface-soft text-ink border-line hover:bg-surface-subtle'
              }`}
            >
              Refund and Defect Policy
            </Link>
          </nav>
        </div>

        <div className="space-y-6 text-sm sm:text-base text-ink-muted leading-relaxed">
          <p className="text-ink font-medium">{doc.intro}</p>

          {doc.sections.map((section) => (
            <div key={section.heading} className="space-y-2">
              <h2 className="text-lg font-bold text-ink">{section.heading}</h2>
              {section.paragraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>
          ))}
        </div>

        <div className="p-5 rounded-xl bg-surface-soft border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-ink-muted">
          <span>
            Questions about this policy? Email{' '}
            <a href="mailto:sales@besideshop.org" className="font-semibold text-accent underline">
              sales@besideshop.org
            </a>
            .
          </span>
          <Button variant="secondary" onClick={openCookiePreferences}>
            Manage Cookie Preferences
          </Button>
        </div>
      </div>
    </section>
  );
};

export const NotFoundPage: React.FC = () => {
  return (
    <section className="py-20 bg-bg">
      <div className="max-w-lg mx-auto px-4 text-center space-y-4">
        <p className="text-xs font-mono font-bold uppercase tracking-wider text-accent">404</p>
        <h1 className="text-3xl font-bold text-ink">Page not found</h1>
        <p className="text-sm text-ink-muted">
          The page you asked for does not exist or may have moved.
        </p>
        <div className="pt-2 flex justify-center gap-3">
          <LinkButton to="/" variant="primary">
            Back to home
          </LinkButton>
          <LinkButton to="/contact" variant="secondary">
            Contact us
          </LinkButton>
        </div>
      </div>
    </section>
  );
};
