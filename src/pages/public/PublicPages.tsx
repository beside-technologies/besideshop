import React, { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ArrowRight, Mail, Copy, Check } from 'lucide-react';
import { PublicOutletContext } from '../../layouts/PublicLayout.tsx';
import { HowItWorks } from '../../components/HowItWorks.tsx';
import { FeeCalculator } from '../../components/FeeCalculator.tsx';
import { FaqSection } from '../../components/FaqSection.tsx';
import { Button, LinkButton } from '../../components/ui/Button.tsx';
import { LEGAL_POLICIES, LegalPolicyKey } from '../../content/legalPolicies.ts';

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
      <FeeCalculator headingAs="h1" />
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
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [product, setProduct] = useState('');
  const [message, setMessage] = useState('');

  const summary = [
    'BesideShop Contact Message',
    `Name: ${name || 'Not provided'}`,
    `Email: ${email || 'Not provided'}`,
    `Product: ${product || 'Not provided'}`,
    `Details: ${message || 'None'}`,
  ].join('\n');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = encodeURIComponent(`BesideShop Inquiry: ${product || 'General question'}`);
    window.location.href = `mailto:sales@besideshop.org?subject=${subject}&body=${encodeURIComponent(summary)}`;
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(false);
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
            BesideShop is operated by BesideBanq. Online contact submission connects to our server in Phase 6. Until then, use this form to prepare a message to{' '}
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

        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-surface-soft rounded-xl border border-line p-6 sm:p-8 space-y-4"
        >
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
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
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
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
              />
            </div>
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
              placeholder="e.g. Packaging quote, bulk order question"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
            />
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
              placeholder="Share quantities, specifications, or questions."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <Button type="submit" variant="primary" className="flex-1">
              <Mail className="w-4 h-4" />
              <span>Open Email Draft</span>
            </Button>
            <Button type="button" variant="secondary" onClick={handleCopy}>
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied' : 'Copy Message'}</span>
            </Button>
          </div>
        </form>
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
            BesideShop Legal Documentation (Operated by BesideBanq)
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
