import React, { useState, useEffect } from 'react';
import { Mail, Copy, Check } from 'lucide-react';
import { Dialog } from './ui/Dialog.tsx';
import { Button } from './ui/Button.tsx';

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
  const [copied, setCopied] = useState(false);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    productName: defaultCategory || '',
    quantity: '',
    destination: 'Lagos',
    notes: '',
  });

  useEffect(() => {
    if (isOpen) {
      setCopied(false);
      setFormData((prev) => ({
        ...prev,
        productName: defaultCategory || prev.productName,
      }));
    }
  }, [isOpen, defaultCategory]);

  const buildBriefText = () => {
    return [
      'BesideShop Sourcing Request',
      '---------------------------',
      `Name: ${formData.fullName || 'Not provided'}`,
      `Email: ${formData.email || 'Not provided'}`,
      `Phone: ${formData.phone || 'Not provided'}`,
      `Product: ${formData.productName || 'Not provided'}`,
      `Target Quantity: ${formData.quantity || 'Not provided'}`,
      `Delivery City: ${formData.destination || 'Not provided'}`,
      `Specifications and Notes: ${formData.notes || 'None'}`,
    ].join('\n');
  };

  const handleOpenEmailDraft = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = encodeURIComponent(
      `BesideShop Sourcing Request: ${formData.productName || 'Product inquiry'}`
    );
    const body = encodeURIComponent(buildBriefText());
    window.location.href = `mailto:sales@besidebanq.com?subject=${subject}&body=${body}`;
  };

  const handleCopyBrief = async () => {
    try {
      await navigator.clipboard.writeText(buildBriefText());
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(false);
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
      <form onSubmit={handleOpenEmailDraft} className="p-5 sm:p-6 space-y-3.5 text-left">
        <div className="pr-8 space-y-1">
          <span className="text-xs font-semibold text-accent uppercase tracking-wider block">
            Sourcing Request Preview
          </span>
          <h3 id="quick-inquiry-title" className="text-xl sm:text-2xl font-bold text-ink tracking-tight">
            Prepare a sourcing request
          </h3>
          <p className="text-xs text-ink-muted leading-relaxed">
            Direct web intake connects to the server in Phase 6. Until then, you can draft your details here to send to{' '}
            <span className="font-semibold text-ink">sales@besidebanq.com</span> or copy your brief.
          </p>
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
              value={formData.fullName}
              onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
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
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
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
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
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
              placeholder="e.g. 1,000 units"
              value={formData.quantity}
              onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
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
              placeholder="e.g. 250ml amber glass jars"
              value={formData.productName}
              onChange={(e) => setFormData({ ...formData, productName: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
            />
          </div>
          <div>
            <label htmlFor="inq-city" className="text-xs font-bold text-ink block mb-1">
              Delivery City
            </label>
            <input
              id="inq-city"
              required
              type="text"
              placeholder="e.g. Lagos, Abuja, Port Harcourt"
              value={formData.destination}
              onChange={(e) => setFormData({ ...formData, destination: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
            />
          </div>
        </div>

        <div>
          <label htmlFor="inq-notes" className="text-xs font-bold text-ink block mb-1">
            Specifications and Notes
          </label>
          <textarea
            id="inq-notes"
            rows={2}
            placeholder="Include sizes, material, colour, branding requirements, or target timeline."
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
            className="w-full px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
          />
        </div>

        <div className="pt-1 flex flex-col sm:flex-row gap-2.5">
          <Button type="submit" variant="primary" className="flex-1">
            <Mail className="w-4 h-4" />
            <span>Open Email Draft</span>
          </Button>
          <Button type="button" variant="secondary" onClick={handleCopyBrief}>
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy Brief'}</span>
          </Button>
        </div>
      </form>
    </Dialog>
  );
};
