import React, { useState, useEffect, useRef } from 'react';
import { ArrowRight, ArrowLeft, Upload, FileText, Trash2, Mail } from 'lucide-react';
import { Dialog } from '../ui/Dialog.tsx';
import { Button } from '../ui/Button.tsx';

export interface RequestDraftPayload {
  title: string;
  quantity: number;
  unit: string;
  specifications: string;
  destination: string;
  targetDate: string;
  currency: 'NGN' | 'USD';
  files: File[];
}

interface NewRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitDraft?: (payload: RequestDraftPayload) => void;
}

export const NewRequestModal: React.FC<NewRequestModalProps> = ({
  isOpen,
  onClose,
  onSubmitDraft,
}) => {
  const [currentStep, setCurrentStep] = useState(1);
  const [productTitle, setProductTitle] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('units');
  const [specifications, setSpecifications] = useState('');
  const [destination, setDestination] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [currency, setCurrency] = useState<'NGN' | 'USD'>('NGN');
  const [files, setFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setCurrentStep(1);
      setProductTitle('');
      setQuantity('');
      setUnit('units');
      setSpecifications('');
      setDestination('');
      setTargetDate('');
      setCurrency('NGN');
      setFiles([]);
    }
  }, [isOpen]);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files;
    if (!selected || selected.length === 0) return;
    const incoming = Array.from(selected);
    setFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}-${f.size}`));
      const unique = incoming.filter((f) => !seen.has(`${f.name}-${f.size}`));
      return [...prev, ...unique];
    });
  };

  const handleRemoveFile = (index: number) => {
    setFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleNext = (e: React.FormEvent) => {
    e.preventDefault();
    if (currentStep < 3) {
      setCurrentStep(currentStep + 1);
      return;
    }

    const parsedQty = Math.max(1, parseInt(quantity.replace(/,/g, ''), 10) || 1);
    if (onSubmitDraft) {
      onSubmitDraft({
        title: productTitle.trim(),
        quantity: parsedQty,
        unit,
        specifications: specifications.trim(),
        destination: destination.trim(),
        targetDate,
        currency,
        files,
      });
    }
  };

  const buildMailtoHref = () => {
    const subject = encodeURIComponent(`BesideShop Sourcing Request: ${productTitle || 'New item'}`);
    const body = encodeURIComponent(
      [
        'BesideShop Sourcing Request',
        `Product: ${productTitle || 'Not specified'}`,
        `Quantity: ${quantity || 'Not specified'} ${unit}`,
        `Delivery City: ${destination || 'Not specified'}`,
        `Target Date: ${targetDate || 'Flexible'}`,
        `Preferred Currency: ${currency}`,
        `Specifications: ${specifications || 'None provided'}`,
        `Files to attach (${files.length}): ${files.map((f) => f.name).join(', ') || 'None'}`,
      ].join('\n')
    );
    return `mailto:sales@besidebanq.com?subject=${subject}&body=${body}`;
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      titleId="new-request-title"
      maxWidthClass="max-w-2xl"
      closeLabel="Close new request dialog"
    >
      <div className="p-6 sm:p-8">
        <div className="mb-6 pb-4 border-b border-line pr-8">
          <span className="text-xs font-semibold uppercase tracking-wider text-accent block mb-1">
            New Sourcing Request
          </span>
          <h2 id="new-request-title" className="text-2xl font-bold text-ink tracking-tight">
            Tell us what you need
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Step {currentStep} of 3:{' '}
            {currentStep === 1
              ? 'Product details and quantity'
              : currentStep === 2
              ? 'Delivery city and reference files'
              : 'Review your request'}
          </p>

          <div className="grid grid-cols-3 gap-2 mt-4">
            <div className={`h-1.5 rounded-xl transition-colors ${currentStep >= 1 ? 'bg-brand' : 'bg-surface-subtle'}`} />
            <div className={`h-1.5 rounded-xl transition-colors ${currentStep >= 2 ? 'bg-brand' : 'bg-surface-subtle'}`} />
            <div className={`h-1.5 rounded-xl transition-colors ${currentStep >= 3 ? 'bg-brand' : 'bg-surface-subtle'}`} />
          </div>
        </div>

        <form onSubmit={handleNext} className="space-y-5">
          {currentStep === 1 && (
            <div className="space-y-4">
              <div>
                <label htmlFor="req-title" className="text-xs font-bold text-ink block mb-1">
                  Product name
                </label>
                <input
                  id="req-title"
                  required
                  type="text"
                  placeholder="e.g. 250ml amber glass skincare bottles"
                  value={productTitle}
                  onChange={(e) => setProductTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="req-qty" className="text-xs font-bold text-ink block mb-1">
                    Quantity
                  </label>
                  <input
                    id="req-qty"
                    required
                    type="number"
                    min="1"
                    placeholder="e.g. 1000"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="req-unit" className="text-xs font-bold text-ink block mb-1">
                    Unit
                  </label>
                  <select
                    id="req-unit"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                  >
                    <option value="units">Units</option>
                    <option value="pieces">Pieces</option>
                    <option value="cartons">Cartons</option>
                    <option value="sets">Sets</option>
                    <option value="kg">Kilograms</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="req-specs" className="text-xs font-bold text-ink block mb-1">
                  Specifications and finish (optional)
                </label>
                <textarea
                  id="req-specs"
                  rows={3}
                  placeholder="Dimensions, material, colour, printing or custom packaging notes."
                  value={specifications}
                  onChange={(e) => setSpecifications(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                />
              </div>
            </div>
          )}

          {currentStep === 2 && (
            <div className="space-y-4">
              <div>
                <label htmlFor="req-dest" className="text-xs font-bold text-ink block mb-1">
                  Delivery city and address in Nigeria
                </label>
                <input
                  id="req-dest"
                  required
                  type="text"
                  placeholder="e.g. Ikeja, Lagos"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="req-date" className="text-xs font-bold text-ink block mb-1">
                    Needed by (optional)
                  </label>
                  <input
                    id="req-date"
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="req-curr" className="text-xs font-bold text-ink block mb-1">
                    Preferred quote currency
                  </label>
                  <select
                    id="req-curr"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as 'NGN' | 'USD')}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                  >
                    <option value="NGN">Nigerian Naira (NGN)</option>
                    <option value="USD">US Dollars (USD)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-ink block mb-1">
                  Reference files (optional)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.png,.jpg,.jpeg,.ai,.eps"
                  onChange={handleFilePick}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full border-2 border-dashed border-line-strong rounded-xl p-5 text-center hover:bg-surface-soft transition-colors cursor-pointer block"
                >
                  <Upload className="w-6 h-6 text-ink-muted mx-auto mb-2" />
                  <span className="text-xs font-semibold text-ink block">
                    Select photos, artwork or specification sheets
                  </span>
                  <span className="text-[11px] text-ink-muted block mt-0.5">
                    PDF, PNG, JPG, AI or EPS files
                  </span>
                </button>

                {files.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {files.map((file, idx) => (
                      <div
                        key={`${file.name}-${idx}`}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-surface-soft border border-line text-xs"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <FileText className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                          <span className="text-ink truncate">{file.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(idx)}
                          className="text-ink-muted hover:text-red-600 p-1"
                          aria-label={`Remove ${file.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {currentStep === 3 && (
            <div className="space-y-4">
              <div className="bg-surface-soft rounded-xl p-5 border border-line space-y-3 text-xs">
                <div className="flex justify-between pb-2 border-b border-line">
                  <span className="text-ink-muted">Product:</span>
                  <span className="font-bold text-ink">{productTitle || 'Not provided'}</span>
                </div>
                <div className="flex justify-between pb-2 border-b border-line">
                  <span className="text-ink-muted">Quantity:</span>
                  <span className="font-bold text-ink">{quantity || '0'} {unit}</span>
                </div>
                <div className="flex justify-between pb-2 border-b border-line">
                  <span className="text-ink-muted">Delivery city:</span>
                  <span className="font-bold text-ink">{destination || 'Not provided'}</span>
                </div>
                <div className="flex justify-between pb-2 border-b border-line">
                  <span className="text-ink-muted">Needed by:</span>
                  <span className="font-bold text-ink">{targetDate || 'Flexible'}</span>
                </div>
                <div className="flex justify-between pb-2 border-b border-line">
                  <span className="text-ink-muted">Currency:</span>
                  <span className="font-bold text-ink">{currency}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Selected files:</span>
                  <span className="font-bold text-ink">{files.length}</span>
                </div>
              </div>

              <div className="p-4 bg-surface-soft rounded-xl border border-line text-xs text-ink-muted leading-relaxed">
                Live server submission and private file storage connect in Phase 6. Until then, you can send this summary to{' '}
                <span className="font-semibold text-ink">sales@besidebanq.com</span>.
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-line flex items-center justify-between gap-3">
            {currentStep > 1 ? (
              <Button variant="ghost" onClick={() => setCurrentStep(currentStep - 1)}>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </Button>
            ) : (
              <span />
            )}

            {currentStep < 3 ? (
              <Button type="submit" variant="primary">
                <span>Continue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            ) : (
              <a
                href={buildMailtoHref()}
                className="inline-flex items-center gap-2 min-h-[44px] bg-brand hover:bg-brand-hover text-brand-ink text-xs font-bold px-5 py-2.5 rounded-xl transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email Request</span>
              </a>
            )}
          </div>
        </form>
      </div>
    </Dialog>
  );
};
