import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { Dialog } from '../ui/Dialog.tsx';
import { Button } from '../ui/Button.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { SOURCING_CATEGORIES, SOURCING_COUNTRIES } from '../../lib/sourcing.ts';
import type { SourcingCategory, SourcingCountry } from '../../lib/sourcing.ts';
import {
  REQUEST_AND_CHAT_FILE_ACCEPT,
  uploadPrivateAsset,
  validateClientFile,
} from '../../lib/storage.ts';
import {
  REQUEST_UNITS,
  buildSpecificationsJson,
  customerRequestStep1Schema,
  customerRequestStep2Schema,
  formatFileSize,
  formatMinorMoney,
  getCategorySpecHints,
  parseMajorCurrencyToMinor,
} from '../../lib/requestValidation.ts';

const MAX_FILES = 6;

interface FileUploadProgressItem {
  key: string;
  file: File;
  status: 'queued' | 'uploading' | 'done' | 'error';
  percent: number;
  error?: string;
}

export interface CreatedRequestSummary {
  requestId: string;
  reference: string;
  title: string;
  uploadedCount: number;
  failedFiles: string[];
}

interface RequestFormWizardProps {
  initialCategory?: SourcingCategory;
  onCancel?: () => void;
  onViewRequest: (reference: string) => void;
  onViewAllRequests: () => void;
}

export const RequestFormWizard: React.FC<RequestFormWizardProps> = ({
  initialCategory = 'Heavy-Duty Machines',
  onCancel,
  onViewRequest,
  onViewAllRequests,
}) => {
  const { user, profile, organization } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

  // Step 1 fields
  const [category, setCategory] = useState<SourcingCategory>(initialCategory);
  const [title, setTitle] = useState('');
  const [quantityText, setQuantityText] = useState('');
  const [unit, setUnit] = useState<(typeof REQUEST_UNITS)[number]>('units');
  const [preferredCountry, setPreferredCountry] = useState<'' | SourcingCountry>('');
  const [powerOrCapacity, setPowerOrCapacity] = useState('');
  const [modelOrPartNumber, setModelOrPartNumber] = useState('');
  const [materialOrFinish, setMaterialOrFinish] = useState('');
  const [customBranding, setCustomBranding] = useState(false);
  const [description, setDescription] = useState('');

  // Step 2 fields
  const [deliveryCity, setDeliveryCity] = useState(profile?.default_city ?? '');
  const [deliveryAddress, setDeliveryAddress] = useState(profile?.default_address ?? '');
  const [targetDate, setTargetDate] = useState('');
  const [currency, setCurrency] = useState<'NGN' | 'USD'>('NGN');
  const [targetUnitBudgetText, setTargetUnitBudgetText] = useState('');
  const [fileItems, setFileItems] = useState<FileUploadProgressItem[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);

  // Submission state
  const [stepError, setStepError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitPhase, setSubmitPhase] = useState('');
  const [created, setCreated] = useState<CreatedRequestSummary | null>(null);

  useEffect(() => {
    if (!deliveryCity && profile?.default_city) {
      setDeliveryCity(profile.default_city);
    }
    if (!deliveryAddress && profile?.default_address) {
      setDeliveryAddress(profile.default_address);
    }
  }, [profile?.default_city, profile?.default_address, deliveryCity, deliveryAddress]);

  const specHints = getCategorySpecHints(category);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const selected = e.target.files;
    if (!selected || selected.length === 0) return;

    const incoming = Array.from(selected);
    const rejected: string[] = [];
    const accepted: FileUploadProgressItem[] = [];

    for (const file of incoming) {
      try {
        validateClientFile(file, 'request_reference');
        accepted.push({
          key: `${file.name}-${file.size}-${file.lastModified}`,
          file,
          status: 'queued',
          percent: 0,
        });
      } catch (err) {
        rejected.push(
          `${file.name}: ${err instanceof Error ? err.message : 'Unsupported file.'}`
        );
      }
    }

    setFileItems((prev) => {
      const seen = new Set(prev.map((item) => item.key));
      const deduped = accepted.filter((item) => !seen.has(item.key));
      const merged = [...prev, ...deduped];
      if (merged.length > MAX_FILES) {
        rejected.push(`You can attach up to ${MAX_FILES} files per submission.`);
        return merged.slice(0, MAX_FILES);
      }
      return merged;
    });

    if (rejected.length > 0) {
      setFileError(rejected.join(' '));
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveFile = (key: string) => {
    setFileItems((prev) => prev.filter((item) => item.key !== key));
  };

  const validateStep1 = (): boolean => {
    setStepError(null);
    const qty = Number.parseInt(quantityText.replace(/,/g, '').trim(), 10);
    const parsed = customerRequestStep1Schema.safeParse({
      category,
      title,
      quantity: Number.isNaN(qty) ? 0 : qty,
      unit,
      preferredCountry,
      description,
      powerOrCapacity,
      modelOrPartNumber,
      materialOrFinish,
      customBranding,
    });
    if (!parsed.success) {
      setStepError(parsed.error.issues[0]?.message ?? 'Please check the product details.');
      return false;
    }
    return true;
  };

  const validateStep2 = (): boolean => {
    setStepError(null);
    const budgetMinor = parseMajorCurrencyToMinor(targetUnitBudgetText);
    if (budgetMinor !== null && Number.isNaN(budgetMinor)) {
      setStepError('Target unit budget must be a valid positive number (up to 2 decimal places).');
      return false;
    }
    const parsed = customerRequestStep2Schema.safeParse({
      deliveryCity,
      deliveryAddress,
      targetDate,
      currency,
      targetUnitPriceMinor: budgetMinor,
    });
    if (!parsed.success) {
      setStepError(parsed.error.issues[0]?.message ?? 'Please check your delivery details.');
      return false;
    }
    return true;
  };

  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    if (currentStep === 1) {
      if (validateStep1()) setCurrentStep(2);
      return;
    }
    if (currentStep === 2) {
      if (validateStep2()) setCurrentStep(3);
      return;
    }
    void handleSubmitRequest();
  };

  const handleSubmitRequest = async () => {
    if (!validateStep1() || !validateStep2()) return;
    if (!user) {
      setStepError('Your session expired. Please sign in again.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setStepError('Unable to reach the BesideShop backend right now.');
      return;
    }

    const parsedQty = Number.parseInt(quantityText.replace(/,/g, '').trim(), 10);
    const budgetMinor = parseMajorCurrencyToMinor(targetUnitBudgetText);
    const specsJson = buildSpecificationsJson({
      preferredCountry,
      powerOrCapacity: specHints.showPowerOrCapacity ? powerOrCapacity : '',
      modelOrPartNumber: specHints.showModelOrPartNumber ? modelOrPartNumber : '',
      materialOrFinish: specHints.showMaterialOrFinish ? materialOrFinish : '',
      customBranding: specHints.showCustomBranding ? customBranding : false,
    });

    setSubmitting(true);
    setStepError(null);
    setSubmitPhase('Saving your sourcing request...');

    try {
      const { data: rpcRows, error: rpcErr } = await supabase.rpc('create_customer_request', {
        p_category: category,
        p_title: title.trim(),
        p_description: description.trim(),
        p_delivery_city: deliveryCity.trim(),
        p_delivery_address: deliveryAddress.trim() || null,
        p_target_date: targetDate || null,
        p_organization_id: profile?.account_type === 'business' ? organization?.id ?? null : null,
        p_item_name: title.trim(),
        p_quantity: parsedQty,
        p_unit: unit,
        p_currency: currency,
        p_target_unit_price_minor: budgetMinor,
        p_specifications: specsJson,
      });

      if (rpcErr) {
        setStepError(rpcErr.message);
        return;
      }

      const createdRow = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
      const requestId = createdRow?.request_id as string | undefined;
      const reference = createdRow?.reference as string | undefined;

      if (!requestId || !reference) {
        setStepError('The server saved the request without returning a reference. Please check your Requests list.');
        return;
      }

      // Upload attached reference files privately to Cloudinary with real progress
      let uploadedCount = 0;
      const failedFiles: string[] = [];

      if (fileItems.length > 0) {
        setSubmitPhase(`Uploading ${fileItems.length} private reference file${fileItems.length === 1 ? '' : 's'}...`);

        for (let idx = 0; idx < fileItems.length; idx++) {
          const item = fileItems[idx];
          setFileItems((prev) =>
            prev.map((f) => (f.key === item.key ? { ...f, status: 'uploading', percent: 5 } : f))
          );

          try {
            const uploaded = await uploadPrivateAsset({
              file: item.file,
              purpose: 'request_reference',
              recordId: requestId,
              onProgress: (percent) => {
                setFileItems((prev) =>
                  prev.map((f) => (f.key === item.key ? { ...f, percent } : f))
                );
              },
            });

            const { error: attErr } = await supabase.from('attachments').insert({
              owner_user_id: user.id,
              organization_id:
                profile?.account_type === 'business' ? organization?.id ?? null : null,
              request_id: requestId,
              purpose: 'request_reference',
              storage_provider: uploaded.storageProvider,
              cloudinary_public_id: uploaded.cloudinaryPublicId,
              cloudinary_resource_type: uploaded.cloudinaryResourceType,
              cloudinary_delivery_type: uploaded.cloudinaryDeliveryType,
              original_filename: uploaded.originalFilename,
              mime_type: uploaded.mimeType,
              byte_size: uploaded.byteSize,
              uploaded_by: user.id,
            });

            if (attErr) {
              throw new Error(attErr.message);
            }

            uploadedCount += 1;
            setFileItems((prev) =>
              prev.map((f) => (f.key === item.key ? { ...f, status: 'done', percent: 100 } : f))
            );
          } catch (uploadErr) {
            const message =
              uploadErr instanceof Error ? uploadErr.message : 'Upload failed.';
            failedFiles.push(`${item.file.name} (${message})`);
            setFileItems((prev) =>
              prev.map((f) =>
                f.key === item.key ? { ...f, status: 'error', error: message } : f
              )
            );
          }
        }
      }

      // Send confirmation email via Resend Edge Function (non-blocking)
      setSubmitPhase('Sending confirmation notification...');
      try {
        await supabase.functions.invoke('notify-request-received', {
          body: { requestId },
        });
      } catch {
        // Request is already safely saved in Postgres even if email delivery is unavailable
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['customer-requests'] }),
        queryClient.invalidateQueries({ queryKey: ['customer-dashboard-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['customer-notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-requests'] }),
      ]);

      setCreated({
        requestId,
        reference,
        title: title.trim(),
        uploadedCount,
        failedFiles,
      });
    } catch (err) {
      setStepError(
        err instanceof Error ? err.message : 'Unable to submit your sourcing request.'
      );
    } finally {
      setSubmitting(false);
      setSubmitPhase('');
    }
  };

  if (created) {
    return (
      <div className="space-y-5" role="status" aria-live="polite">
        <div className="status-success rounded-xl border p-5 sm:p-6 space-y-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-xs font-mono font-bold uppercase tracking-wider">
                Reference: {created.reference}
              </div>
              <h2 className="text-xl font-bold text-ink">Sourcing request submitted</h2>
              <p className="text-sm text-ink-muted">
                We received your brief for <strong className="text-ink">{created.title}</strong>. Our sourcing team will prepare an itemised written quote showing fixed and estimated cost lines.
              </p>
            </div>
          </div>

          {created.uploadedCount > 0 && (
            <p className="text-xs text-ink-muted pt-1">
              {created.uploadedCount} private reference file{created.uploadedCount === 1 ? '' : 's'} attached securely.
            </p>
          )}
        </div>

        {created.failedFiles.length > 0 && (
          <div role="alert" className="status-warning rounded-xl border p-4 text-xs sm:text-sm space-y-1">
            <div className="font-bold">Some files could not be uploaded</div>
            <p>
              Your request {created.reference} is saved, but these files failed to upload: {created.failedFiles.join('; ')}. You can attach them from the request detail page.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={() => onViewRequest(created.reference)}>
            <span>View request {created.reference}</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
          <Button variant="secondary" onClick={onViewAllRequests}>
            Back to all requests
          </Button>
        </div>
      </div>
    );
  }

  const parsedBudgetMinor = parseMajorCurrencyToMinor(targetUnitBudgetText);

  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-4 border-b border-line">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-accent">
            Step {currentStep} of 3
          </span>
          <span className="text-xs text-ink-muted">
            {currentStep === 1
              ? 'Product details & specifications'
              : currentStep === 2
              ? 'Delivery city, budget & reference files'
              : 'Review & submit'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className={`h-1.5 rounded-xl transition-colors ${currentStep >= 1 ? 'bg-brand' : 'bg-surface-subtle'}`} />
          <div className={`h-1.5 rounded-xl transition-colors ${currentStep >= 2 ? 'bg-brand' : 'bg-surface-subtle'}`} />
          <div className={`h-1.5 rounded-xl transition-colors ${currentStep >= 3 ? 'bg-brand' : 'bg-surface-subtle'}`} />
        </div>
      </div>

      <form onSubmit={handleContinue} className="space-y-5" noValidate>
        {currentStep === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="req-category" className="text-xs font-bold text-ink block mb-1.5">
                  Sourcing category
                </label>
                <select
                  id="req-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SourcingCategory)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                >
                  {SOURCING_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="req-country" className="text-xs font-bold text-ink block mb-1.5">
                  Preferred sourcing country (optional)
                </label>
                <select
                  id="req-country"
                  value={preferredCountry}
                  onChange={(e) => setPreferredCountry(e.target.value as '' | SourcingCountry)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                >
                  <option value="">Any approved country (BesideShop recommends best match)</option>
                  {SOURCING_COUNTRIES.map((country) => (
                    <option key={country} value={country}>
                      {country}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="req-title" className="text-xs font-bold text-ink block mb-1.5">
                Product name
              </label>
              <input
                id="req-title"
                required
                type="text"
                placeholder="e.g. Automatic toilet roll rewinding machine, 250ml amber cosmetic bottles"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="req-qty" className="text-xs font-bold text-ink block mb-1.5">
                  Quantity
                </label>
                <input
                  id="req-qty"
                  required
                  type="number"
                  min={1}
                  step={1}
                  placeholder="e.g. 500"
                  value={quantityText}
                  onChange={(e) => setQuantityText(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>

              <div>
                <label htmlFor="req-unit" className="text-xs font-bold text-ink block mb-1.5">
                  Unit
                </label>
                <select
                  id="req-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as (typeof REQUEST_UNITS)[number])}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                >
                  <option value="units">Units</option>
                  <option value="pieces">Pieces</option>
                  <option value="cartons">Cartons</option>
                  <option value="sets">Sets</option>
                  <option value="machines">Machines</option>
                  <option value="kg">Kilograms</option>
                </select>
              </div>
            </div>

            {/* Optional category-specific specification fields */}
            <div className="p-4 rounded-xl bg-surface-soft border border-line space-y-3">
              <div className="text-xs font-bold text-ink">
                Optional specifications for {category}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {specHints.showPowerOrCapacity && (
                  <div>
                    <label htmlFor="req-power" className="text-xs font-semibold text-ink-muted block mb-1">
                      Power, voltage, or output capacity
                    </label>
                    <input
                      id="req-power"
                      type="text"
                      value={powerOrCapacity}
                      onChange={(e) => setPowerOrCapacity(e.target.value)}
                      placeholder={specHints.powerPlaceholder}
                      className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                    />
                  </div>
                )}

                {specHints.showModelOrPartNumber && (
                  <div>
                    <label htmlFor="req-model" className="text-xs font-semibold text-ink-muted block mb-1">
                      Model or OEM part number
                    </label>
                    <input
                      id="req-model"
                      type="text"
                      value={modelOrPartNumber}
                      onChange={(e) => setModelOrPartNumber(e.target.value)}
                      placeholder={specHints.modelPlaceholder}
                      className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                    />
                  </div>
                )}

                {specHints.showMaterialOrFinish && (
                  <div className={specHints.showModelOrPartNumber ? '' : 'sm:col-span-2'}>
                    <label htmlFor="req-material" className="text-xs font-semibold text-ink-muted block mb-1">
                      Material, size, or colour breakdown
                    </label>
                    <input
                      id="req-material"
                      type="text"
                      value={materialOrFinish}
                      onChange={(e) => setMaterialOrFinish(e.target.value)}
                      placeholder={specHints.materialPlaceholder}
                      className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                    />
                  </div>
                )}
              </div>

              {specHints.showCustomBranding && (
                <label className="flex items-center gap-2.5 text-xs font-semibold text-ink cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={customBranding}
                    onChange={(e) => setCustomBranding(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#2A238C]"
                  />
                  <span>Requires custom logo printing, woven label, or private-label packaging</span>
                </label>
              )}
            </div>

            <div>
              <label htmlFor="req-specs" className="text-xs font-bold text-ink block mb-1.5">
                Additional notes and requirements (optional)
              </label>
              <textarea
                id="req-specs"
                rows={3}
                placeholder="Share reference links, quality expectations, packaging notes, or questions for our sourcing team."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>
          </div>
        )}

        {currentStep === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="req-city" className="text-xs font-bold text-ink block mb-1.5">
                  Delivery city in Nigeria
                </label>
                <input
                  id="req-city"
                  required
                  type="text"
                  placeholder="e.g. Lagos, Abuja, Port Harcourt, Kano"
                  value={deliveryCity}
                  onChange={(e) => setDeliveryCity(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>

              <div>
                <label htmlFor="req-date" className="text-xs font-bold text-ink block mb-1.5">
                  Needed by (optional)
                </label>
                <input
                  id="req-date"
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                />
              </div>
            </div>

            <div>
              <label htmlFor="req-address" className="text-xs font-bold text-ink block mb-1.5">
                Delivery street address or area (optional)
              </label>
              <input
                id="req-address"
                type="text"
                placeholder="e.g. Allen Avenue, Ikeja, Lagos"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="req-curr" className="text-xs font-bold text-ink block mb-1.5">
                  Preferred quote currency
                </label>
                <select
                  id="req-curr"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as 'NGN' | 'USD')}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                >
                  <option value="NGN">Nigerian Naira (NGN)</option>
                  <option value="USD">US Dollars (USD)</option>
                </select>
              </div>

              <div>
                <label htmlFor="req-budget" className="text-xs font-bold text-ink block mb-1.5">
                  Target unit budget in {currency} (optional)
                </label>
                <input
                  id="req-budget"
                  type="text"
                  inputMode="decimal"
                  placeholder={currency === 'NGN' ? 'e.g. 25000' : 'e.g. 15.50'}
                  value={targetUnitBudgetText}
                  onChange={(e) => setTargetUnitBudgetText(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-ink block mb-1.5">
                Reference photos, PDF specs, or Excel/CSV item lists (optional)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={REQUEST_AND_CHAT_FILE_ACCEPT}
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
                  Select reference photos, PDF specs, or Excel/CSV spreadsheets
                </span>
                <span className="text-[11px] text-ink-muted block mt-0.5">
                  JPG, PNG, WEBP, PDF, XLSX, XLS, or CSV up to 10 MB each (max {MAX_FILES} files). Stored privately.
                </span>
              </button>

              {fileError && (
                <div role="alert" className="mt-2 status-danger rounded-xl border px-3.5 py-2.5 text-xs">
                  {fileError}
                </div>
              )}

              {fileItems.length > 0 && (
                <div className="mt-3 space-y-2">
                  {fileItems.map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-surface-soft border border-line text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-accent flex-shrink-0" />
                        <div className="min-w-0">
                          <div className="text-ink font-medium truncate">{item.file.name}</div>
                          <div className="text-[11px] text-ink-muted">{formatFileSize(item.file.size)}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(item.key)}
                        className="text-ink-muted hover:text-red-600 p-1.5 rounded-lg"
                        aria-label={`Remove ${item.file.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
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
            <div className="bg-surface-soft rounded-xl p-5 border border-line space-y-3 text-xs sm:text-sm">
              <div className="flex justify-between gap-4 pb-2 border-b border-line">
                <span className="text-ink-muted">Category</span>
                <span className="font-bold text-ink text-right">{category}</span>
              </div>
              <div className="flex justify-between gap-4 pb-2 border-b border-line">
                <span className="text-ink-muted">Product</span>
                <span className="font-bold text-ink text-right">{title}</span>
              </div>
              <div className="flex justify-between gap-4 pb-2 border-b border-line">
                <span className="text-ink-muted">Quantity</span>
                <span className="font-bold text-ink text-right">
                  {Number.parseInt(quantityText.replace(/,/g, ''), 10).toLocaleString('en-US')} {unit}
                </span>
              </div>
              {preferredCountry && (
                <div className="flex justify-between gap-4 pb-2 border-b border-line">
                  <span className="text-ink-muted">Preferred country</span>
                  <span className="font-bold text-ink text-right">{preferredCountry}</span>
                </div>
              )}
              <div className="flex justify-between gap-4 pb-2 border-b border-line">
                <span className="text-ink-muted">Delivery destination</span>
                <span className="font-bold text-ink text-right">
                  {deliveryAddress ? `${deliveryCity} (${deliveryAddress})` : deliveryCity}
                </span>
              </div>
              <div className="flex justify-between gap-4 pb-2 border-b border-line">
                <span className="text-ink-muted">Needed by</span>
                <span className="font-bold text-ink text-right">{targetDate || 'Flexible'}</span>
              </div>
              <div className="flex justify-between gap-4 pb-2 border-b border-line">
                <span className="text-ink-muted">Preferred quote currency</span>
                <span className="font-bold text-ink text-right">{currency}</span>
              </div>
              {parsedBudgetMinor !== null && !Number.isNaN(parsedBudgetMinor) && (
                <div className="flex justify-between gap-4 pb-2 border-b border-line">
                  <span className="text-ink-muted">Target unit budget</span>
                  <span className="font-bold text-ink font-mono text-right">
                    {formatMinorMoney(parsedBudgetMinor, currency)}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <span className="text-ink-muted">Reference files</span>
                <span className="font-bold text-ink text-right">{fileItems.length}</span>
              </div>
            </div>

            {fileItems.length > 0 && submitting && (
              <div className="space-y-2 p-4 rounded-xl bg-surface border border-line">
                <div className="text-xs font-bold text-ink">Private file upload progress</div>
                {fileItems.map((item) => (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="text-ink truncate">{item.file.name}</span>
                      <span className="font-mono text-ink-muted flex-shrink-0">
                        {item.status === 'done'
                          ? 'Uploaded'
                          : item.status === 'error'
                          ? 'Failed'
                          : `${item.percent}%`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-surface-subtle rounded-xl overflow-hidden">
                      <div
                        className={`h-full transition-all duration-200 ${
                          item.status === 'error' ? 'bg-red-600' : 'bg-brand'
                        }`}
                        style={{ width: `${item.percent}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <p className="text-xs text-ink-muted leading-relaxed">
              Submitting a sourcing request is free and creates no payment obligation. BesideShop will review your brief and send a written quote showing fixed and estimated cost lines.
            </p>
          </div>
        )}

        {stepError && (
          <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs sm:text-sm">
            {stepError}
          </div>
        )}

        <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
          {currentStep > 1 ? (
            <Button
              type="button"
              variant="ghost"
              disabled={submitting}
              onClick={() => {
                setStepError(null);
                setCurrentStep((prev) => (prev === 3 ? 2 : 1));
              }}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Previous</span>
            </Button>
          ) : onCancel ? (
            <Button type="button" variant="ghost" disabled={submitting} onClick={onCancel}>
              Cancel
            </Button>
          ) : (
            <span />
          )}

          {currentStep < 3 ? (
            <Button type="submit" variant="primary">
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          ) : (
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{submitPhase || 'Submitting...'}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Submit sourcing request</span>
                </>
              )}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
};

interface NewRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (reference: string) => void;
}

export const NewRequestModal: React.FC<NewRequestModalProps> = ({
  isOpen,
  onClose,
  onCreated,
}) => {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      titleId="new-request-title"
      maxWidthClass="max-w-2xl"
      closeLabel="Close new request dialog"
    >
      <div className="p-6 sm:p-8 space-y-4">
        <div className="pr-8">
          <h2 id="new-request-title" className="text-2xl font-bold text-ink tracking-tight">
            New sourcing request
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Share your product specifications, delivery city, and optional reference files.
          </p>
        </div>

        <RequestFormWizard
          onCancel={onClose}
          onViewRequest={(ref) => {
            onClose();
            onCreated?.(ref);
          }}
          onViewAllRequests={onClose}
        />
      </div>
    </Dialog>
  );
};
