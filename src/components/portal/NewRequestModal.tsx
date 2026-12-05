import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  ListChecks,
  Loader2,
  Plus,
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
  SPREADSHEET_FILE_ACCEPT,
  isSpreadsheetAttachment,
  uploadPrivateAsset,
  validateClientFile,
} from '../../lib/storage.ts';
import {
  MAX_MANUAL_REQUEST_ITEMS,
  REQUEST_UNITS,
  SAMPLE_REQUEST_CSV_FILENAME,
  buildSampleRequestCsv,
  buildSpecificationsJson,
  customerMultiItemStep1Schema,
  customerRequestStep2Schema,
  customerSpreadsheetStep1Schema,
  deriveMultiItemRequestTitle,
  formatFileSize,
  formatMinorMoney,
  getCategorySpecHints,
  parseMajorCurrencyToMinor,
  parseRequestItemsCsv,
} from '../../lib/requestValidation.ts';
import type {
  CsvRequestParseResult,
  RequestItemLineInput,
  RequestUnit,
} from '../../lib/requestValidation.ts';

const MAX_FILES = 6;

type RequestInputMode = 'items' | 'spreadsheet';

interface DraftRequestItem {
  id: string;
  itemName: string;
  quantityText: string;
  unit: RequestUnit;
  notes: string;
  targetUnitBudgetText: string;
}

interface FileUploadProgressItem {
  key: string;
  file: File;
  isSpreadsheet: boolean;
  status: 'queued' | 'uploading' | 'done' | 'error';
  percent: number;
  error?: string;
}

interface CsvPreviewState {
  fileKey: string;
  filename: string;
  result: CsvRequestParseResult;
}

export interface CreatedRequestSummary {
  requestId: string;
  reference: string;
  title: string;
  itemCount: number;
  uploadedCount: number;
  failedFiles: string[];
  extraItemsWarning: string | null;
}

interface RequestFormWizardProps {
  initialCategory?: SourcingCategory;
  initialMode?: RequestInputMode;
  onCancel?: () => void;
  onViewRequest: (reference: string) => void;
  onViewAllRequests: () => void;
}

let draftItemSeq = 1;
function createBlankDraftItem(): DraftRequestItem {
  draftItemSeq += 1;
  return {
    id: `draft-item-${draftItemSeq}`,
    itemName: '',
    quantityText: '',
    unit: 'units',
    notes: '',
    targetUnitBudgetText: '',
  };
}

export const RequestFormWizard: React.FC<RequestFormWizardProps> = ({
  initialCategory = 'Heavy-Duty Machines',
  initialMode = 'items',
  onCancel,
  onViewRequest,
  onViewAllRequests,
}) => {
  const { user, profile, organization } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const spreadsheetInputRef = useRef<HTMLInputElement>(null);

  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [inputMode, setInputMode] = useState<RequestInputMode>(initialMode);

  // Shared Step 1 fields
  const [category, setCategory] = useState<SourcingCategory>(initialCategory);
  const [preferredCountry, setPreferredCountry] = useState<'' | SourcingCountry>('');
  const [powerOrCapacity, setPowerOrCapacity] = useState('');
  const [modelOrPartNumber, setModelOrPartNumber] = useState('');
  const [materialOrFinish, setMaterialOrFinish] = useState('');
  const [customBranding, setCustomBranding] = useState(false);
  const [description, setDescription] = useState('');

  // Mode A: Manual single or multiple items
  const [briefTitle, setBriefTitle] = useState('');
  const [draftItems, setDraftItems] = useState<DraftRequestItem[]>(() => [createBlankDraftItem()]);

  // Mode B: Bulk Excel / CSV spreadsheet upload
  const [spreadsheetTitle, setSpreadsheetTitle] = useState('');
  const [estimatedItemCountText, setEstimatedItemCountText] = useState('');
  const [csvPreview, setCsvPreview] = useState<CsvPreviewState | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Step 2 fields
  const [deliveryCity, setDeliveryCity] = useState(profile?.default_city ?? '');
  const [deliveryAddress, setDeliveryAddress] = useState(profile?.default_address ?? '');
  const [targetDate, setTargetDate] = useState('');
  const [currency, setCurrency] = useState<'NGN' | 'USD'>('NGN');
  const [singleTargetUnitBudgetText, setSingleTargetUnitBudgetText] = useState('');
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
  const spreadsheetFiles = fileItems.filter((item) => item.isSpreadsheet);
  const isMultiItemManual = inputMode === 'items' && draftItems.length > 1;

  const inspectCsvFileIfApplicable = async (file: File, fileKey: string) => {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (ext !== 'csv') return;
    try {
      const text = await file.text();
      const result = parseRequestItemsCsv(text);
      setCsvPreview({ fileKey, filename: file.name, result });
      if (result.items.length > 0 && !estimatedItemCountText.trim()) {
        setEstimatedItemCountText(String(result.items.length));
      }
      if (!spreadsheetTitle.trim()) {
        const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        if (baseName.length >= 3) {
          setSpreadsheetTitle(baseName.slice(0, 120));
        }
      }
    } catch {
      // Non-fatal: the CSV file still attaches privately even if client preview fails
    }
  };

  const addIncomingFiles = (incoming: File[], spreadsheetOnly: boolean) => {
    setFileError(null);
    setStepError(null);
    if (incoming.length === 0) return;

    const rejected: string[] = [];
    const accepted: FileUploadProgressItem[] = [];

    for (const file of incoming) {
      const isSheet = isSpreadsheetAttachment(file.name, file.type);
      if (spreadsheetOnly && !isSheet) {
        rejected.push(
          `${file.name}: Use this box for Excel (.xlsx, .xls) or CSV spreadsheets. You can attach photos and PDFs on Step 2.`
        );
        continue;
      }
      try {
        validateClientFile(file, 'request_reference');
        accepted.push({
          key: `${file.name}-${file.size}-${file.lastModified}`,
          file,
          isSpreadsheet: isSheet,
          status: 'queued',
          percent: 0,
        });
      } catch (err) {
        rejected.push(
          `${file.name}: ${err instanceof Error ? err.message : 'Unsupported file.'}`
        );
      }
    }

    if (accepted.length > 0) {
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

      const firstCsv = accepted.find((a) => a.file.name.toLowerCase().endsWith('.csv'));
      if (firstCsv) {
        void inspectCsvFileIfApplicable(firstCsv.file, firstCsv.key);
      }
      if (spreadsheetOnly && !spreadsheetTitle.trim()) {
        const firstSheet = accepted[0];
        if (firstSheet) {
          const baseName = firstSheet.file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
          if (baseName.length >= 3) {
            setSpreadsheetTitle(baseName.slice(0, 120));
          }
        }
      }
    }

    if (rejected.length > 0) {
      setFileError(rejected.join(' '));
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files;
    if (selected && selected.length > 0) {
      addIncomingFiles(Array.from(selected), false);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSpreadsheetPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files;
    if (selected && selected.length > 0) {
      addIncomingFiles(Array.from(selected), true);
    }
    if (spreadsheetInputRef.current) {
      spreadsheetInputRef.current.value = '';
    }
  };

  const handleSpreadsheetDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const dropped = e.dataTransfer?.files;
    if (dropped && dropped.length > 0) {
      addIncomingFiles(Array.from(dropped), true);
    }
  };

  const handleRemoveFile = (key: string) => {
    setFileItems((prev) => prev.filter((item) => item.key !== key));
    setCsvPreview((prev) => (prev && prev.fileKey === key ? null : prev));
  };

  const handleDownloadSampleCsv = () => {
    const csvContent = buildSampleRequestCsv();
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = SAMPLE_REQUEST_CSV_FILENAME;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportCsvIntoManualItems = () => {
    if (!csvPreview || csvPreview.result.items.length === 0) return;
    const imported = csvPreview.result.items.slice(0, MAX_MANUAL_REQUEST_ITEMS).map((row) => ({
      id: createBlankDraftItem().id,
      itemName: row.itemName,
      quantityText: String(row.quantity),
      unit: row.unit,
      notes: row.notes,
      targetUnitBudgetText: row.targetUnitPriceText,
    }));
    setDraftItems(imported);
    if (spreadsheetTitle.trim() && !briefTitle.trim()) {
      setBriefTitle(spreadsheetTitle.trim());
    }
    if (imported.length === 1 && imported[0].targetUnitBudgetText) {
      setSingleTargetUnitBudgetText(imported[0].targetUnitBudgetText);
    }
    setStepError(null);
    setInputMode('items');
  };

  const handleUpdateDraftItem = (id: string, patch: Partial<DraftRequestItem>) => {
    setDraftItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const handleAddDraftItem = () => {
    if (draftItems.length >= MAX_MANUAL_REQUEST_ITEMS) return;
    setStepError(null);
    setDraftItems((prev) => {
      // Carry single-item Step 2 budget onto Item #1 if user adds a second item
      if (prev.length === 1 && singleTargetUnitBudgetText.trim() && !prev[0].targetUnitBudgetText.trim()) {
        return [
          { ...prev[0], targetUnitBudgetText: singleTargetUnitBudgetText.trim() },
          createBlankDraftItem(),
        ];
      }
      return [...prev, createBlankDraftItem()];
    });
  };

  const handleRemoveDraftItem = (id: string) => {
    setDraftItems((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((item) => item.id !== id);
      if (next.length === 1 && next[0].targetUnitBudgetText.trim() && !singleTargetUnitBudgetText.trim()) {
        setSingleTargetUnitBudgetText(next[0].targetUnitBudgetText.trim());
      }
      return next;
    });
  };

  const parseManualDraftItems = (): { ok: true; items: RequestItemLineInput[] } | { ok: false; error: string } => {
    const normalized: RequestItemLineInput[] = [];
    for (let idx = 0; idx < draftItems.length; idx++) {
      const row = draftItems[idx];
      const qty = Number.parseInt(row.quantityText.replace(/,/g, '').trim(), 10);
      const rawBudget =
        draftItems.length === 1
          ? singleTargetUnitBudgetText
          : row.targetUnitBudgetText;
      const budgetMinor = parseMajorCurrencyToMinor(rawBudget);
      if (budgetMinor !== null && Number.isNaN(budgetMinor)) {
        return {
          ok: false,
          error: `Item #${idx + 1}: Target unit budget must be a valid positive number (up to 2 decimal places).`,
        };
      }
      normalized.push({
        itemName: row.itemName.trim(),
        quantity: Number.isNaN(qty) ? 0 : qty,
        unit: row.unit,
        notes: row.notes.trim(),
        targetUnitPriceMinor: budgetMinor,
      });
    }
    return { ok: true, items: normalized };
  };

  const validateStep1 = (): boolean => {
    setStepError(null);

    if (inputMode === 'spreadsheet') {
      if (spreadsheetFiles.length === 0) {
        setStepError(
          'Upload at least one Excel (.xlsx, .xls) or CSV file, or switch to Enter items to list products manually.'
        );
        return false;
      }

      const trimmedCount = estimatedItemCountText.replace(/,/g, '').trim();
      const parsedCount = trimmedCount ? Number.parseInt(trimmedCount, 10) : null;
      if (trimmedCount && (parsedCount === null || Number.isNaN(parsedCount))) {
        setStepError('Estimated item count must be a positive whole number.');
        return false;
      }

      const parsed = customerSpreadsheetStep1Schema.safeParse({
        category,
        title: spreadsheetTitle,
        preferredCountry,
        estimatedItemCount: parsedCount,
        description,
      });
      if (!parsed.success) {
        setStepError(parsed.error.issues[0]?.message ?? 'Please check your spreadsheet brief details.');
        return false;
      }
      return true;
    }

    const parsedManual = parseManualDraftItems();
    if (!parsedManual.ok) {
      setStepError(parsedManual.error);
      return false;
    }

    if (draftItems.length === 1 && parsedManual.items[0].itemName.length < 3) {
      setStepError('Enter a product name of at least 3 characters.');
      return false;
    }

    const parsed = customerMultiItemStep1Schema.safeParse({
      category,
      title: briefTitle,
      preferredCountry,
      description,
      powerOrCapacity,
      modelOrPartNumber,
      materialOrFinish,
      customBranding,
      items: parsedManual.items,
    });
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const itemIndex =
        firstIssue?.path?.[0] === 'items' && typeof firstIssue.path[1] === 'number'
          ? firstIssue.path[1] + 1
          : null;
      const prefix = itemIndex && draftItems.length > 1 ? `Item #${itemIndex}: ` : '';
      setStepError(`${prefix}${firstIssue?.message ?? 'Please check your product details.'}`);
      return false;
    }

    const resolvedTitle = deriveMultiItemRequestTitle(briefTitle, parsedManual.items);
    if (resolvedTitle.length < 3) {
      setStepError('Enter a product name or request title of at least 3 characters.');
      return false;
    }

    return true;
  };

  const validateStep2 = (): boolean => {
    setStepError(null);
    const budgetMinor = isMultiItemManual
      ? null
      : parseMajorCurrencyToMinor(singleTargetUnitBudgetText);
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

  const resolveSubmissionPayload = (): {
    resolvedTitle: string;
    itemsToSave: Array<{
      itemName: string;
      quantity: number;
      unit: string;
      targetUnitPriceMinor: number | null;
      specifications: Record<string, string | boolean>;
    }>;
  } => {
    const sharedSpecs = buildSpecificationsJson({
      preferredCountry,
      powerOrCapacity: inputMode === 'items' && specHints.showPowerOrCapacity ? powerOrCapacity : '',
      modelOrPartNumber: inputMode === 'items' && specHints.showModelOrPartNumber ? modelOrPartNumber : '',
      materialOrFinish: inputMode === 'items' && specHints.showMaterialOrFinish ? materialOrFinish : '',
      customBranding: inputMode === 'items' && specHints.showCustomBranding ? customBranding : false,
    });

    const sheetNames = spreadsheetFiles.map((f) => f.file.name);

    if (inputMode === 'spreadsheet') {
      const resolvedTitle = spreadsheetTitle.trim();
      const parsedCsvRows = csvPreview?.result.items ?? [];
      const spreadsheetSpecs: Record<string, string | boolean> = {
        ...sharedSpecs,
        submission_mode: 'Excel / CSV list',
        ...(sheetNames.length > 0 ? { spreadsheet_files: sheetNames.join(', ') } : {}),
      };

      // If a CSV had 1..25 structured rows, store every row cleanly in request_items AND attach the CSV privately
      if (parsedCsvRows.length >= 1 && parsedCsvRows.length <= MAX_MANUAL_REQUEST_ITEMS) {
        return {
          resolvedTitle,
          itemsToSave: parsedCsvRows.map((row, idx) => ({
            itemName: row.itemName,
            quantity: row.quantity,
            unit: row.unit,
            targetUnitPriceMinor: row.targetUnitPriceMinor,
            specifications: {
              ...(idx === 0 ? spreadsheetSpecs : {}),
              ...(row.notes ? { item_notes: row.notes } : {}),
            },
          })),
        };
      }

      const trimmedCount = estimatedItemCountText.replace(/,/g, '').trim();
      const enteredCount = trimmedCount ? Number.parseInt(trimmedCount, 10) : null;
      const detectedCount = csvPreview?.result.totalDataRows ?? null;
      const effectiveCount =
        enteredCount && Number.isFinite(enteredCount) && enteredCount >= 1
          ? enteredCount
          : detectedCount && detectedCount >= 1
          ? detectedCount
          : 1;

      return {
        resolvedTitle,
        itemsToSave: [
          {
            itemName: resolvedTitle,
            quantity: effectiveCount,
            unit: effectiveCount > 1 ? 'items (spreadsheet)' : 'spreadsheet list',
            targetUnitPriceMinor: parseMajorCurrencyToMinor(singleTargetUnitBudgetText),
            specifications: {
              ...spreadsheetSpecs,
              ...(detectedCount && detectedCount > 0
                ? { detected_csv_rows: String(detectedCount) }
                : {}),
            },
          },
        ],
      };
    }

    const parsedManual = parseManualDraftItems();
    const lines = parsedManual.ok ? parsedManual.items : [];
    const resolvedTitle = deriveMultiItemRequestTitle(briefTitle, lines);

    return {
      resolvedTitle,
      itemsToSave: lines.map((line, idx) => ({
        itemName: line.itemName,
        quantity: line.quantity,
        unit: line.unit,
        targetUnitPriceMinor: line.targetUnitPriceMinor ?? null,
        specifications: {
          ...(idx === 0 ? sharedSpecs : {}),
          ...(idx === 0 && sheetNames.length > 0 ? { spreadsheet_files: sheetNames.join(', ') } : {}),
          ...(line.notes ? { item_notes: line.notes } : {}),
        },
      })),
    };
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

    const { resolvedTitle, itemsToSave } = resolveSubmissionPayload();
    const primaryItem = itemsToSave[0];
    if (!primaryItem) {
      setStepError('Please add at least one product or upload an Excel/CSV file.');
      return;
    }

    setSubmitting(true);
    setStepError(null);
    setSubmitPhase('Saving your sourcing request...');

    try {
      const { data: rpcRows, error: rpcErr } = await supabase.rpc('create_customer_request', {
        p_category: category,
        p_title: resolvedTitle,
        p_description: description.trim(),
        p_delivery_city: deliveryCity.trim(),
        p_delivery_address: deliveryAddress.trim() || null,
        p_target_date: targetDate || null,
        p_organization_id: profile?.account_type === 'business' ? organization?.id ?? null : null,
        p_item_name: primaryItem.itemName,
        p_quantity: primaryItem.quantity,
        p_unit: primaryItem.unit,
        p_currency: currency,
        p_target_unit_price_minor: primaryItem.targetUnitPriceMinor,
        p_specifications: primaryItem.specifications,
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

      // Save additional structured line items (#2..#N) directly under RLS for this submitted request
      let savedItemCount = 1;
      let extraItemsWarning: string | null = null;
      if (itemsToSave.length > 1) {
        setSubmitPhase(`Saving ${itemsToSave.length} product items...`);
        const extraRows = itemsToSave.slice(1).map((item) => ({
          request_id: requestId,
          item_name: item.itemName,
          quantity: item.quantity,
          unit: item.unit,
          specifications: item.specifications,
          target_unit_price_minor: item.targetUnitPriceMinor,
          currency,
        }));

        const { error: extraItemsErr } = await supabase.from('request_items').insert(extraRows);
        if (extraItemsErr) {
          extraItemsWarning = `Your request ${reference} was created, but ${extraRows.length} extra line item(s) could not be saved automatically (${extraItemsErr.message}). Please share them in the request notes or attach a CSV/Excel file.`;
        } else {
          savedItemCount = itemsToSave.length;
        }
      }

      // Upload attached reference files & spreadsheets privately to Cloudinary with real progress
      let uploadedCount = 0;
      const failedFiles: string[] = [];

      if (fileItems.length > 0) {
        setSubmitPhase(
          `Uploading ${fileItems.length} private file${fileItems.length === 1 ? '' : 's'}...`
        );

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
        title: resolvedTitle,
        itemCount: savedItemCount,
        uploadedCount,
        failedFiles,
        extraItemsWarning,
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
                We received your brief for <strong className="text-ink">{created.title}</strong>
                {created.itemCount > 1 ? ` (${created.itemCount} line items)` : ''}. Our sourcing team will prepare an itemised written quote showing fixed and estimated cost lines.
              </p>
            </div>
          </div>

          {created.uploadedCount > 0 && (
            <p className="text-xs text-ink-muted pt-1">
              {created.uploadedCount} private file{created.uploadedCount === 1 ? '' : 's'} attached securely.
            </p>
          )}
        </div>

        {created.extraItemsWarning && (
          <div role="alert" className="status-warning rounded-xl border p-4 text-xs sm:text-sm space-y-1">
            <div className="font-bold">Additional line items notice</div>
            <p>{created.extraItemsWarning}</p>
          </div>
        )}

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

  const parsedSingleBudgetMinor = parseMajorCurrencyToMinor(singleTargetUnitBudgetText);
  const reviewPayload = currentStep === 3 ? resolveSubmissionPayload() : null;

  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-4 border-b border-line">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-accent">
            Step {currentStep} of 3
          </span>
          <span className="text-xs text-ink-muted">
            {currentStep === 1
              ? 'Products, quantities & bulk spreadsheets'
              : currentStep === 2
              ? 'Delivery city, currency & extra files'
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
            {/* Step 1 Mode Switcher: Manual single/multi-item vs Upload Excel/CSV */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-ink block">
                How would you like to list your products?
              </span>
              <div
                role="tablist"
                aria-label="Product entry method"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-soft border border-line"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'items'}
                  onClick={() => {
                    setStepError(null);
                    setFileError(null);
                    setInputMode('items');
                  }}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 min-h-[42px] rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                    inputMode === 'items'
                      ? 'bg-brand text-brand-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <ListChecks className="w-4 h-4 flex-shrink-0" />
                  <span>Enter items</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'spreadsheet'}
                  onClick={() => {
                    setStepError(null);
                    setFileError(null);
                    setInputMode('spreadsheet');
                  }}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 min-h-[42px] rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                    inputMode === 'spreadsheet'
                      ? 'bg-brand text-brand-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <FileSpreadsheet className="w-4 h-4 flex-shrink-0" />
                  <span>Upload Excel / CSV</span>
                </button>
              </div>
            </div>

            {/* Category & Preferred Country */}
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

            {/* MODE A: ENTER ONE OR MULTIPLE ITEMS DIRECTLY */}
            {inputMode === 'items' && (
              <div className="space-y-4">
                {draftItems.length > 1 && (
                  <div>
                    <label htmlFor="req-brief-title" className="text-xs font-bold text-ink block mb-1.5">
                      Request title (optional)
                    </label>
                    <input
                      id="req-brief-title"
                      type="text"
                      placeholder={
                        deriveMultiItemRequestTitle('', draftItems) ||
                        'e.g. Q2 Solar Equipment Restock'
                      }
                      value={briefTitle}
                      onChange={(e) => setBriefTitle(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                    />
                    <p className="text-[11px] text-ink-muted mt-1">
                      Leave blank to auto-name this brief from your first product.
                    </p>
                  </div>
                )}

                {draftItems.length === 1 ? (
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="req-title" className="text-xs font-bold text-ink block mb-1.5">
                        Product name
                      </label>
                      <input
                        id="req-title"
                        required
                        type="text"
                        placeholder="e.g. Automatic toilet roll rewinding machine, 250ml amber cosmetic bottles"
                        value={draftItems[0].itemName}
                        onChange={(e) =>
                          handleUpdateDraftItem(draftItems[0].id, { itemName: e.target.value })
                        }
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
                          value={draftItems[0].quantityText}
                          onChange={(e) =>
                            handleUpdateDraftItem(draftItems[0].id, {
                              quantityText: e.target.value,
                            })
                          }
                          className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                        />
                      </div>

                      <div>
                        <label htmlFor="req-unit" className="text-xs font-bold text-ink block mb-1.5">
                          Unit
                        </label>
                        <select
                          id="req-unit"
                          value={draftItems[0].unit}
                          onChange={(e) =>
                            handleUpdateDraftItem(draftItems[0].id, {
                              unit: e.target.value as RequestUnit,
                            })
                          }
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

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={handleAddDraftItem}
                        className="min-h-[38px] text-xs px-3.5 py-2"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add another item</span>
                      </Button>
                      <span className="text-[11px] text-ink-muted">
                        Have a spreadsheet ready? Use Upload Excel / CSV above.
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">
                        Products in this request ({draftItems.length})
                      </span>
                      <span className="text-[11px] text-ink-muted">
                        Up to {MAX_MANUAL_REQUEST_ITEMS} manual items (or switch to Excel / CSV)
                      </span>
                    </div>

                    {draftItems.map((item, idx) => (
                      <div
                        key={item.id}
                        className="p-4 rounded-xl bg-surface-soft border border-line space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-ink">
                            Item #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftItem(item.id)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-red-600 px-2 py-1 rounded-lg transition-colors"
                            aria-label={`Remove item ${idx + 1}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>

                        <div>
                          <label
                            htmlFor={`req-item-name-${idx}`}
                            className="text-xs font-semibold text-ink-muted block mb-1"
                          >
                            Product name
                          </label>
                          <input
                            id={`req-item-name-${idx}`}
                            required
                            type="text"
                            placeholder="e.g. 5kVA Hybrid Solar Inverter"
                            value={item.itemName}
                            onChange={(e) =>
                              handleUpdateDraftItem(item.id, { itemName: e.target.value })
                            }
                            className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label
                              htmlFor={`req-item-qty-${idx}`}
                              className="text-xs font-semibold text-ink-muted block mb-1"
                            >
                              Quantity
                            </label>
                            <input
                              id={`req-item-qty-${idx}`}
                              required
                              type="number"
                              min={1}
                              step={1}
                              placeholder="e.g. 50"
                              value={item.quantityText}
                              onChange={(e) =>
                                handleUpdateDraftItem(item.id, { quantityText: e.target.value })
                              }
                              className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`req-item-unit-${idx}`}
                              className="text-xs font-semibold text-ink-muted block mb-1"
                            >
                              Unit
                            </label>
                            <select
                              id={`req-item-unit-${idx}`}
                              value={item.unit}
                              onChange={(e) =>
                                handleUpdateDraftItem(item.id, {
                                  unit: e.target.value as RequestUnit,
                                })
                              }
                              className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink"
                            >
                              {REQUEST_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u === 'kg'
                                    ? 'Kilograms'
                                    : `${u.charAt(0).toUpperCase()}${u.slice(1)}`}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label
                              htmlFor={`req-item-budget-${idx}`}
                              className="text-xs font-semibold text-ink-muted block mb-1"
                            >
                              Target unit budget ({currency}, opt.)
                            </label>
                            <input
                              id={`req-item-budget-${idx}`}
                              type="text"
                              inputMode="decimal"
                              placeholder={currency === 'NGN' ? 'e.g. 25000' : 'e.g. 15.50'}
                              value={item.targetUnitBudgetText}
                              onChange={(e) =>
                                handleUpdateDraftItem(item.id, {
                                  targetUnitBudgetText: e.target.value,
                                })
                              }
                              className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor={`req-item-notes-${idx}`}
                            className="text-xs font-semibold text-ink-muted block mb-1"
                          >
                            Item specs or notes (optional)
                          </label>
                          <input
                            id={`req-item-notes-${idx}`}
                            type="text"
                            placeholder="Model, size, colour, voltage, or packaging note for this item"
                            value={item.notes}
                            onChange={(e) =>
                              handleUpdateDraftItem(item.id, { notes: e.target.value })
                            }
                            className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                          />
                        </div>
                      </div>
                    ))}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={draftItems.length >= MAX_MANUAL_REQUEST_ITEMS}
                        onClick={handleAddDraftItem}
                        className="min-h-[38px] text-xs px-3.5 py-2"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add another item</span>
                      </Button>
                      {draftItems.length >= MAX_MANUAL_REQUEST_ITEMS && (
                        <span className="text-xs text-ink-muted">
                          Reached {MAX_MANUAL_REQUEST_ITEMS} items. Switch to Upload Excel / CSV for larger lists.
                        </span>
                      )}
                    </div>
                  </div>
                )}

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
              </div>
            )}

            {/* MODE B: UPLOAD EXCEL / CSV SPREADSHEET LIST */}
            {inputMode === 'spreadsheet' && (
              <div className="space-y-4">
                <div>
                  <label htmlFor="req-sheet-title" className="text-xs font-bold text-ink block mb-1.5">
                    Request title
                  </label>
                  <input
                    id="req-sheet-title"
                    required
                    type="text"
                    placeholder="e.g. Q2 Supermarket FMCG Restock, 18 Auto Spare Parts for Lagos"
                    value={spreadsheetTitle}
                    onChange={(e) => setSpreadsheetTitle(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                  />
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-bold text-ink">
                      Excel or CSV item list
                    </label>
                    <button
                      type="button"
                      onClick={handleDownloadSampleCsv}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download sample CSV template</span>
                    </button>
                  </div>

                  <input
                    ref={spreadsheetInputRef}
                    type="file"
                    multiple
                    accept={SPREADSHEET_FILE_ACCEPT}
                    onChange={handleSpreadsheetPick}
                    className="hidden"
                  />

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={handleSpreadsheetDrop}
                    className={`rounded-xl border-2 border-dashed transition-colors ${
                      dragActive
                        ? 'border-brand bg-tint'
                        : 'border-line-strong bg-bg hover:bg-surface-soft'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => spreadsheetInputRef.current?.click()}
                      className="w-full p-5 text-center cursor-pointer block"
                    >
                      <FileSpreadsheet className="w-6 h-6 text-accent mx-auto mb-2" />
                      <span className="text-xs sm:text-sm font-semibold text-ink block">
                        Click to upload or drop your Excel (.xlsx, .xls) or CSV file
                      </span>
                      <span className="text-[11px] text-ink-muted block mt-1">
                        Any clean column layout works (Product Name, Quantity, Unit, Specs, Target Budget). Up to 10 MB per file. Stored privately.
                      </span>
                    </button>
                  </div>

                  {fileError && (
                    <div role="alert" className="mt-2 status-danger rounded-xl border px-3.5 py-2.5 text-xs">
                      {fileError}
                    </div>
                  )}

                  {spreadsheetFiles.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {spreadsheetFiles.map((item) => (
                        <div
                          key={item.key}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-surface-soft border border-line text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FileSpreadsheet className="w-4 h-4 text-accent flex-shrink-0" />
                            <div className="min-w-0">
                              <div className="text-ink font-medium truncate">{item.file.name}</div>
                              <div className="text-[11px] text-ink-muted">
                                {formatFileSize(item.file.size)} | Private Excel / CSV upload
                              </div>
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

                  {/* Auto-detected CSV preview */}
                  {csvPreview && (
                    <div className="mt-3 p-4 rounded-xl bg-surface-soft border border-line space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-ink">
                          {csvPreview.result.items.length > 0
                            ? `${csvPreview.result.items.length} item${csvPreview.result.items.length === 1 ? '' : 's'} detected in ${csvPreview.filename}`
                            : `Attached ${csvPreview.filename}`}
                        </div>
                        {csvPreview.result.items.length > 0 &&
                          csvPreview.result.items.length <= MAX_MANUAL_REQUEST_ITEMS && (
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={handleImportCsvIntoManualItems}
                              className="min-h-[32px] text-xs px-3 py-1"
                            >
                              Edit items in form
                            </Button>
                          )}
                      </div>

                      {csvPreview.result.items.length > 0 && (
                        <ul className="space-y-1.5 pt-1 border-t border-line">
                          {csvPreview.result.items.slice(0, 4).map((row, i) => (
                            <li
                              key={`${row.itemName}-${i}`}
                              className="flex items-center justify-between gap-3 text-ink"
                            >
                              <span className="truncate font-medium">
                                {i + 1}. {row.itemName}
                              </span>
                              <span className="font-mono text-ink-muted flex-shrink-0">
                                {row.quantity.toLocaleString('en-US')} {row.unit}
                              </span>
                            </li>
                          ))}
                          {csvPreview.result.items.length > 4 && (
                            <li className="text-[11px] text-ink-muted">
                              + {csvPreview.result.items.length - 4} more item
                              {csvPreview.result.items.length - 4 === 1 ? '' : 's'} in file
                            </li>
                          )}
                        </ul>
                      )}

                      {csvPreview.result.warnings.length > 0 && (
                        <p className="text-[11px] text-ink-muted">
                          {csvPreview.result.warnings.join(' ')}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="req-sheet-count" className="text-xs font-bold text-ink block mb-1.5">
                    Estimated number of items or SKUs in your file (optional)
                  </label>
                  <input
                    id="req-sheet-count"
                    type="number"
                    min={1}
                    step={1}
                    placeholder="e.g. 15"
                    value={estimatedItemCountText}
                    onChange={(e) => setEstimatedItemCountText(e.target.value)}
                    className="w-full sm:max-w-xs min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                  />
                </div>
              </div>
            )}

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

              {!isMultiItemManual ? (
                <div>
                  <label htmlFor="req-budget" className="text-xs font-bold text-ink block mb-1.5">
                    {inputMode === 'spreadsheet'
                      ? `Target total budget in ${currency} (optional)`
                      : `Target unit budget in ${currency} (optional)`}
                  </label>
                  <input
                    id="req-budget"
                    type="text"
                    inputMode="decimal"
                    placeholder={currency === 'NGN' ? 'e.g. 25000' : 'e.g. 15.50'}
                    value={singleTargetUnitBudgetText}
                    onChange={(e) => setSingleTargetUnitBudgetText(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70"
                  />
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-surface-soft border border-line text-xs text-ink-muted flex items-center">
                  Any optional per-item target budgets entered on Step 1 will be quoted in {currency}.
                </div>
              )}
            </div>

            <div>
              <label className="text-xs font-bold text-ink block mb-1.5">
                {inputMode === 'spreadsheet'
                  ? 'Additional reference photos, PDF specs, or spreadsheets (optional)'
                  : 'Reference photos, PDF specs, or Excel/CSV item lists (optional)'}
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
                        {item.isSpreadsheet ? (
                          <FileSpreadsheet className="w-4 h-4 text-accent flex-shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-accent flex-shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-ink font-medium truncate">{item.file.name}</span>
                            {item.isSpreadsheet && (
                              <span className="px-1.5 py-0.5 rounded bg-tint text-accent text-[10px] font-bold flex-shrink-0">
                                Sheet
                              </span>
                            )}
                          </div>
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

        {currentStep === 3 && reviewPayload && (
          <div className="space-y-4">
            <div className="bg-surface-soft rounded-xl p-5 border border-line space-y-3 text-xs sm:text-sm">
              <div className="flex justify-between gap-4 pb-2 border-b border-line">
                <span className="text-ink-muted">Category</span>
                <span className="font-bold text-ink text-right">{category}</span>
              </div>
              <div className="flex justify-between gap-4 pb-2 border-b border-line">
                <span className="text-ink-muted">
                  {reviewPayload.itemsToSave.length > 1 || inputMode === 'spreadsheet'
                    ? 'Request title'
                    : 'Product'}
                </span>
                <span className="font-bold text-ink text-right">{reviewPayload.resolvedTitle}</span>
              </div>

              {reviewPayload.itemsToSave.length === 1 ? (
                <div className="flex justify-between gap-4 pb-2 border-b border-line">
                  <span className="text-ink-muted">Quantity</span>
                  <span className="font-bold text-ink text-right">
                    {reviewPayload.itemsToSave[0].unit === 'spreadsheet list'
                      ? 'Excel / CSV item list'
                      : `${reviewPayload.itemsToSave[0].quantity.toLocaleString('en-US')} ${reviewPayload.itemsToSave[0].unit}`}
                  </span>
                </div>
              ) : (
                <div className="pb-2 border-b border-line space-y-2">
                  <div className="flex justify-between gap-4">
                    <span className="text-ink-muted">Line items</span>
                    <span className="font-bold text-ink">{reviewPayload.itemsToSave.length} items</span>
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pt-1">
                    {reviewPayload.itemsToSave.map((item, idx) => (
                      <div
                        key={`${item.itemName}-${idx}`}
                        className="flex items-start justify-between gap-3 px-3 py-2 rounded-lg bg-surface border border-line text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-ink">
                            {idx + 1}. {item.itemName}
                          </div>
                          {typeof item.specifications.item_notes === 'string' &&
                            item.specifications.item_notes && (
                              <div className="text-[11px] text-ink-muted mt-0.5">
                                {item.specifications.item_notes}
                              </div>
                            )}
                        </div>
                        <div className="text-right flex-shrink-0">
                          <div className="font-mono font-bold text-ink">
                            {item.quantity.toLocaleString('en-US')} {item.unit}
                          </div>
                          {item.targetUnitPriceMinor !== null && (
                            <div className="font-mono text-[11px] text-ink-muted">
                              Target: {formatMinorMoney(item.targetUnitPriceMinor, currency)}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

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
              {!isMultiItemManual &&
                parsedSingleBudgetMinor !== null &&
                !Number.isNaN(parsedSingleBudgetMinor) && (
                  <div className="flex justify-between gap-4 pb-2 border-b border-line">
                    <span className="text-ink-muted">
                      {inputMode === 'spreadsheet' ? 'Target total budget' : 'Target unit budget'}
                    </span>
                    <span className="font-bold text-ink font-mono text-right">
                      {formatMinorMoney(parsedSingleBudgetMinor, currency)}
                    </span>
                  </div>
                )}
              <div className="flex justify-between gap-4">
                <span className="text-ink-muted">Attached files</span>
                <span className="font-bold text-ink text-right">
                  {fileItems.length === 0
                    ? 'None'
                    : `${fileItems.length} (${fileItems.map((f) => f.file.name).join(', ')})`}
                </span>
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
            Enter one or multiple products directly, or upload an Excel/CSV item list with your delivery city.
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
