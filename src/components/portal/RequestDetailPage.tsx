import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  Upload,
} from 'lucide-react';
import { Button } from '../ui/Button.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { QuoteComparisonPanel } from './QuoteComparisonPanel.tsx';
import { OrderChatPanel } from './OrderChatPanel.tsx';
import {
  REQUEST_STATUS_META,
  formatFileSize,
  formatMinorMoney,
  formatSpecLabel,
} from '../../lib/requestValidation.ts';
import {
  REQUEST_AND_CHAT_FILE_ACCEPT,
  getSignedDownloadUrl,
  isSpreadsheetAttachment,
  uploadPrivateAsset,
  validateClientFile,
} from '../../lib/storage.ts';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { isOwnCustomerRecord } from '../../lib/customerScope.ts';
import type { FullQuote } from '../../lib/quoteValidation.ts';
import type {
  AttachmentRow,
  RequestItemRow,
  RequestRow,
} from '../../lib/database.types.ts';

export interface RequestDetailData {
  request: RequestRow;
  items: RequestItemRow[];
  attachments: AttachmentRow[];
  quotes: FullQuote[];
  existingOrderReference: string | null;
}

interface RequestDetailPageProps {
  detail: RequestDetailData | null;
  currentUserId?: string;
  organizationId?: string | null;
  onBack: () => void;
  onOrderCreated: (orderReference: string) => void;
  onAttachmentUploaded?: () => Promise<void> | void;
  onQuoteUpdated?: () => Promise<void> | void;
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const RequestDetailPage: React.FC<RequestDetailPageProps> = ({
  detail,
  currentUserId,
  organizationId = null,
  onBack,
  onOrderCreated,
  onAttachmentUploaded,
  onQuoteUpdated,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  if (!detail) {
    return (
      <div className="max-w-2xl mx-auto bg-surface rounded-xl border border-line p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-ink">Request not found</h1>
        <p className="text-sm text-ink-muted">
          This sourcing request does not exist or is not available in your workspace.
        </p>
        <div>
          <Button variant="primary" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
            <span>Back to requests</span>
          </Button>
        </div>
      </div>
    );
  }

  const { request, items, attachments, quotes, existingOrderReference } = detail;
  const referenceAttachments = attachments.filter((att) => att.purpose !== 'chat');
  const statusMeta = REQUEST_STATUS_META[request.status];
  const primaryItem = items[0];
  const isMultiItem = items.length > 1;
  const specEntries = Object.entries(primaryItem?.specifications ?? {}).filter(
    ([key, val]) =>
      val !== null &&
      val !== '' &&
      val !== false &&
      !(isMultiItem && key === 'item_notes')
  );
  const isOwner = isOwnCustomerRecord(request, currentUserId, organizationId);
  const canAttachMore =
    isOwner && (request.status === 'submitted' || request.status === 'sourcing');

  const handleOpenAttachment = async (attachment: AttachmentRow, asAttachment: boolean) => {
    setDownloadError(null);
    setDownloadingId(attachment.id);
    try {
      const { url } = await getSignedDownloadUrl({
        table: 'attachments',
        recordId: attachment.id,
        asAttachment,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Unable to generate a temporary file link.'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleAddAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file || !currentUserId) return;

    setUploadError(null);
    setUploadSuccess(null);

    try {
      validateClientFile(file, 'request_reference');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unsupported file.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setUploadError('Backend storage is not connected.');
      return;
    }

    setUploading(true);
    setUploadPercent(5);
    try {
      const uploaded = await uploadPrivateAsset({
        file,
        purpose: 'request_reference',
        recordId: request.id,
        onProgress: (percent) => setUploadPercent(percent),
      });

      const { error: insertErr } = await supabase.from('attachments').insert({
        owner_user_id: currentUserId,
        organization_id: organizationId,
        request_id: request.id,
        purpose: 'request_reference',
        storage_provider: uploaded.storageProvider,
        cloudinary_public_id: uploaded.cloudinaryPublicId,
        cloudinary_resource_type: uploaded.cloudinaryResourceType,
        cloudinary_delivery_type: uploaded.cloudinaryDeliveryType,
        original_filename: uploaded.originalFilename,
        mime_type: uploaded.mimeType,
        byte_size: uploaded.byteSize,
        uploaded_by: currentUserId,
      });

      if (insertErr) {
        throw new Error(insertErr.message);
      }

      setUploadSuccess(`Attached ${file.name} securely.`);
      await onAttachmentUploaded?.();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
      setUploadPercent(0);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to requests</span>
        </button>

        <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-ink">{request.reference}</span>
              <span className="text-xs text-ink-muted">| {request.category}</span>
            </div>
            <h1 className="text-2xl font-bold text-ink tracking-tight">{request.title}</h1>
            <p className="text-xs sm:text-sm text-ink-muted">
              Submitted {formatDateTime(request.created_at)}
              {request.target_date ? ` | Needed by ${request.target_date}` : ''}
            </p>
          </div>
          <StatusBadge tone={statusMeta.tone} label={statusMeta.label} />
        </div>
      </div>

      {/* Live Written Quotation Comparison & Atomic Acceptance */}
      <QuoteComparisonPanel
        requestReference={request.reference}
        quotes={quotes}
        existingOrderReference={existingOrderReference}
        canDecideAsCustomer={isOwner}
        onOrderCreated={onOrderCreated}
        onQuoteUpdated={async () => {
          await onQuoteUpdated?.();
        }}
      />

      {/* Item & Delivery Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-ink">
            {isMultiItem ? `Requested items (${items.length})` : 'Product specifications'}
          </h2>

          {isMultiItem ? (
            <div className="space-y-3">
              <div className="space-y-2">
                {items.map((item, idx) => {
                  const itemNotes =
                    typeof item.specifications?.item_notes === 'string'
                      ? item.specifications.item_notes
                      : '';
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-surface-soft border border-line space-y-1.5 text-xs sm:text-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="font-bold text-ink">
                          {idx + 1}. {item.item_name}
                        </div>
                        <span className="font-mono font-bold text-ink flex-shrink-0">
                          {item.quantity.toLocaleString('en-US')} {item.unit}
                        </span>
                      </div>
                      {itemNotes && (
                        <p className="text-xs text-ink-muted leading-relaxed">{itemNotes}</p>
                      )}
                      {item.target_unit_price_minor !== null && (
                        <div className="text-xs text-ink-muted">
                          Target unit budget:{' '}
                          <span className="font-mono font-semibold text-ink">
                            {formatMinorMoney(item.target_unit_price_minor, item.currency)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {primaryItem && (
                <div className="flex justify-between gap-4 pb-2 border-b border-line text-sm">
                  <span className="text-ink-muted">Preferred quote currency</span>
                  <span className="font-bold text-ink font-mono">{primaryItem.currency}</span>
                </div>
              )}
            </div>
          ) : (
            items.map((item) => (
              <div key={item.id} className="space-y-2.5 text-sm">
                <div className="flex justify-between gap-4 pb-2 border-b border-line">
                  <span className="text-ink-muted">Quantity</span>
                  <span className="font-bold text-ink">
                    {item.unit === 'spreadsheet list'
                      ? 'Excel / CSV item list'
                      : `${item.quantity.toLocaleString('en-US')} ${item.unit}`}
                  </span>
                </div>
                <div className="flex justify-between gap-4 pb-2 border-b border-line">
                  <span className="text-ink-muted">Preferred quote currency</span>
                  <span className="font-bold text-ink font-mono">{item.currency}</span>
                </div>
                {item.target_unit_price_minor !== null && (
                  <div className="flex justify-between gap-4 pb-2 border-b border-line">
                    <span className="text-ink-muted">Target unit budget</span>
                    <span className="font-bold text-ink font-mono">
                      {formatMinorMoney(item.target_unit_price_minor, item.currency)}
                    </span>
                  </div>
                )}
              </div>
            ))
          )}

          {specEntries.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Category details
              </div>
              <dl className="space-y-1.5 text-xs sm:text-sm">
                {specEntries.map(([key, val]) => (
                  <div key={key} className="flex justify-between gap-3">
                    <dt className="text-ink-muted">{formatSpecLabel(key)}</dt>
                    <dd className="font-semibold text-ink text-right">
                      {val === true ? 'Yes' : String(val)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {request.description && (
            <div className="pt-2 border-t border-line space-y-1">
              <div className="text-xs font-bold text-ink-muted">Additional notes</div>
              <p className="text-sm text-ink whitespace-pre-wrap leading-relaxed">
                {request.description}
              </p>
            </div>
          )}
        </div>

        <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">Delivery details</h2>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between gap-4 pb-2 border-b border-line">
              <span className="text-ink-muted">Delivery city</span>
              <span className="font-bold text-ink text-right">{request.delivery_city}</span>
            </div>
            <div className="flex justify-between gap-4 pb-2 border-b border-line">
              <span className="text-ink-muted">Street address</span>
              <span className="font-medium text-ink text-right">
                {request.delivery_address || 'Not provided'}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-ink-muted">Target date</span>
              <span className="font-medium text-ink text-right">
                {request.target_date || 'Flexible'}
              </span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-surface-soft border border-line text-xs text-ink-muted leading-relaxed">
            Our sourcing team prepares quotes with partner freight rates and Nigerian tariff-code clearing estimates. No payment is requested until you review and accept a written quotation.
          </div>
        </div>
      </div>

      {/* Private Documents & Messages */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-surface rounded-xl border border-line p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold text-ink">
                Reference files ({referenceAttachments.length})
              </h2>
            </div>

            {canAttachMore && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={REQUEST_AND_CHAT_FILE_ACCEPT}
                  onChange={handleAddAttachment}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="secondary"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[36px] text-xs px-3 py-1.5"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{uploadPercent}%</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      <span>Add file</span>
                    </>
                  )}
                </Button>
              </>
            )}
          </div>

          {uploading && (
            <div className="h-1.5 w-full bg-surface-subtle rounded-xl overflow-hidden">
              <div
                className="h-full bg-brand transition-all duration-200"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
          )}

          {uploadError && (
            <div role="alert" className="status-danger rounded-xl border px-3.5 py-2.5 text-xs">
              {uploadError}
            </div>
          )}

          {uploadSuccess && (
            <div role="status" className="status-success rounded-xl border px-3.5 py-2.5 text-xs">
              {uploadSuccess}
            </div>
          )}

          {downloadError && (
            <div role="alert" className="status-danger rounded-xl border px-3.5 py-2.5 text-xs">
              {downloadError}
            </div>
          )}

          {referenceAttachments.length === 0 ? (
            <p className="text-sm text-ink-muted">
              No reference photos, PDFs, or Excel/CSV spreadsheets attached to this request yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {referenceAttachments.map((att) => {
                const isBusy = downloadingId === att.id;
                const isSheet = isSpreadsheetAttachment(att.original_filename, att.mime_type);
                return (
                  <li
                    key={att.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-surface-soft border border-line text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-ink truncate" title={att.original_filename}>
                          {att.original_filename}
                        </span>
                        {isSheet && (
                          <span className="px-1.5 py-0.5 rounded bg-tint text-accent text-[10px] font-bold flex-shrink-0">
                            Spreadsheet
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {formatFileSize(att.byte_size)} | Private signed access
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {!isSheet && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOpenAttachment(att, false)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:bg-surface-subtle text-ink font-semibold"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ExternalLink className="w-3.5 h-3.5" />
                          )}
                          <span>View</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleOpenAttachment(att, true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:bg-surface-subtle text-ink font-semibold"
                        aria-label={`Download ${att.original_filename}`}
                      >
                        {isBusy && isSheet ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        {isSheet && <span>Download</span>}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <OrderChatPanel
          requestId={request.id}
          threadReference={request.reference}
          ownerUserId={request.user_id}
          organizationId={request.organization_id}
          isStaffView={false}
          canSend={isOwner}
          heading="Request messages"
          compact
        />
      </div>
    </div>
  );
};
