import { z } from 'zod';
import { getSupabaseClient } from './supabase.ts';
import { CloudinaryResourceType } from './database.types.ts';

export type UploadPurpose =
  | 'request_reference'
  | 'artwork'
  | 'spec_sheet'
  | 'kyb_document'
  | 'payment_proof'
  | 'inspection_evidence'
  | 'invoice_pdf'
  | 'receipt_pdf'
  | 'chat_attachment'
  | 'expenditure_document';

export type DownloadSourceTable =
  | 'attachments'
  | 'evidence'
  | 'kyb_submissions'
  | 'kyb_documents'
  | 'payments'
  | 'invoices'
  | 'receipts'
  | 'expenditure_documents';

const SignedUploadResponseSchema = z.object({
  uploadUrl: z.string().url(),
  cloudName: z.string().min(1),
  apiKey: z.string().min(1),
  timestamp: z.number().int().positive(),
  signature: z.string().min(20),
  folder: z.string().min(1),
  publicId: z.string().min(1),
  resourceType: z.enum(['image', 'raw', 'video']),
  type: z.literal('authenticated'),
  allowedFormats: z.string(),
  maxBytes: z.number().int().positive(),
});

const SignedDownloadResponseSchema = z.object({
  url: z.string().url(),
  expiresAt: z.number().int().positive(),
});

export interface UploadedPrivateAsset {
  storageProvider: 'cloudinary';
  cloudinaryPublicId: string;
  cloudinaryResourceType: CloudinaryResourceType;
  cloudinaryDeliveryType: 'authenticated';
  originalFilename: string;
  mimeType: string;
  byteSize: number;
}

const IMAGE_AND_PDF_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
const SPREADSHEET_MIMES = [
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;
const VIDEO_MIMES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;

export const SPREADSHEET_FILE_ACCEPT =
  '.xlsx,.xls,.csv,text/csv,application/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const REQUEST_AND_CHAT_FILE_ACCEPT =
  '.jpg,.jpeg,.png,.webp,.pdf,.xlsx,.xls,.csv,image/jpeg,image/png,image/webp,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const CHAT_FILE_ACCEPT =
  '.jpg,.jpeg,.png,.webp,.pdf,.xlsx,.xls,.csv,.mp4,.mov,.webm,image/jpeg,image/png,image/webp,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,video/mp4,video/quicktime,video/webm';

const CLIENT_LIMITS: Record<
  UploadPurpose,
  { maxBytes: number; videoMaxBytes?: number; mimes: readonly string[]; extensions: readonly string[] }
> = {
  request_reference: {
    maxBytes: 10 * 1024 * 1024,
    mimes: [...IMAGE_AND_PDF_MIMES, ...SPREADSHEET_MIMES],
    extensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'xlsx', 'xls', 'csv'],
  },
  artwork: {
    maxBytes: 15 * 1024 * 1024,
    mimes: [...IMAGE_AND_PDF_MIMES],
    extensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
  },
  spec_sheet: {
    maxBytes: 15 * 1024 * 1024,
    mimes: [...IMAGE_AND_PDF_MIMES, ...SPREADSHEET_MIMES],
    extensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'xlsx', 'xls', 'csv'],
  },
  chat_attachment: {
    maxBytes: 10 * 1024 * 1024,
    videoMaxBytes: 50 * 1024 * 1024,
    mimes: [...IMAGE_AND_PDF_MIMES, ...SPREADSHEET_MIMES, ...VIDEO_MIMES],
    extensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'xlsx', 'xls', 'csv', 'mp4', 'mov', 'webm'],
  },
  kyb_document: {
    maxBytes: 10 * 1024 * 1024,
    mimes: [...IMAGE_AND_PDF_MIMES],
    extensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
  },
  payment_proof: {
    maxBytes: 10 * 1024 * 1024,
    mimes: [...IMAGE_AND_PDF_MIMES],
    extensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
  },
  inspection_evidence: {
    maxBytes: 50 * 1024 * 1024,
    mimes: [...IMAGE_AND_PDF_MIMES, ...VIDEO_MIMES],
    extensions: ['jpg', 'jpeg', 'png', 'webp', 'mp4', 'mov', 'webm', 'pdf'],
  },
  invoice_pdf: {
    maxBytes: 10 * 1024 * 1024,
    mimes: ['application/pdf'],
    extensions: ['pdf'],
  },
  receipt_pdf: {
    maxBytes: 10 * 1024 * 1024,
    mimes: ['application/pdf'],
    extensions: ['pdf'],
  },
  expenditure_document: {
    maxBytes: 10 * 1024 * 1024,
    mimes: [...IMAGE_AND_PDF_MIMES],
    extensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
  },
};

export function normalizeClientMimeType(file: Pick<File, 'name' | 'type'>): string {
  const cleanMime = (file.type ?? '').trim().toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'csv' && (!cleanMime || cleanMime === 'text/plain' || cleanMime === 'application/octet-stream')) {
    return 'text/csv';
  }
  if (ext === 'xlsx' && (!cleanMime || cleanMime === 'application/octet-stream')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (ext === 'xls' && (!cleanMime || cleanMime === 'application/octet-stream')) {
    return 'application/vnd.ms-excel';
  }
  if (ext === 'mp4' && (!cleanMime || cleanMime === 'application/octet-stream')) {
    return 'video/mp4';
  }
  if (ext === 'mov' && (!cleanMime || cleanMime === 'application/octet-stream')) {
    return 'video/quicktime';
  }
  if (ext === 'webm' && (!cleanMime || cleanMime === 'application/octet-stream')) {
    return 'video/webm';
  }
  return cleanMime;
}

export function isSpreadsheetAttachment(filename: string, mimeType?: string | null): boolean {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') return true;
  const cleanMime = (mimeType ?? '').trim().toLowerCase();
  return (SPREADSHEET_MIMES as readonly string[]).includes(cleanMime);
}

export function isVideoAttachment(filename: string, mimeType?: string | null): boolean {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'mp4' || ext === 'mov' || ext === 'webm') return true;
  const cleanMime = (mimeType ?? '').trim().toLowerCase();
  return cleanMime.startsWith('video/');
}

export function validateClientFile(file: File, purpose: UploadPurpose): void {
  const limit = CLIENT_LIMITS[purpose];
  if (!limit) {
    throw new Error('Unsupported upload category.');
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ext || !limit.extensions.includes(ext)) {
    throw new Error(`File extension .${ext || 'unknown'} is not accepted for this upload.`);
  }
  const effectiveMime = normalizeClientMimeType(file);
  if (!limit.mimes.includes(effectiveMime)) {
    throw new Error(`File type ${effectiveMime || 'unknown'} is not accepted for this upload.`);
  }
  const effectiveMaxBytes =
    effectiveMime.startsWith('video/') && limit.videoMaxBytes ? limit.videoMaxBytes : limit.maxBytes;
  if (file.size <= 0 || file.size > effectiveMaxBytes) {
    const maxMb = Math.round(effectiveMaxBytes / (1024 * 1024));
    throw new Error(`File must be smaller than ${maxMb} MB.`);
  }
}

export async function uploadPrivateAsset(opts: {
  file: File;
  purpose: UploadPurpose;
  recordId: string;
  onProgress?: (percent: number) => void;
}): Promise<UploadedPrivateAsset> {
  validateClientFile(opts.file, opts.purpose);

  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Backend storage is not connected yet.');
  }

  const effectiveMime = normalizeClientMimeType(opts.file);

  const { data, error } = await supabase.functions.invoke('cloudinary-sign-upload', {
    body: {
      purpose: opts.purpose,
      recordId: opts.recordId,
      filename: opts.file.name,
      mimeType: effectiveMime,
      byteSize: opts.file.size,
    },
  });

  if (error || !data) {
    throw new Error(error?.message || 'Unable to obtain a signed upload permission.');
  }

  const signed = SignedUploadResponseSchema.parse(data);

  const formData = new FormData();
  formData.append('file', opts.file);
  formData.append('api_key', signed.apiKey);
  formData.append('timestamp', String(signed.timestamp));
  formData.append('signature', signed.signature);
  formData.append('folder', signed.folder);
  formData.append('public_id', signed.publicId);
  formData.append('type', signed.type);
  if (signed.allowedFormats) {
    formData.append('allowed_formats', signed.allowedFormats);
  }

  const uploadResult = await new Promise<{ public_id: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', signed.uploadUrl);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && opts.onProgress) {
        opts.onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as { public_id?: string };
          if (!parsed.public_id) {
            reject(new Error('Upload finished without a valid asset reference.'));
            return;
          }
          resolve({ public_id: parsed.public_id });
        } catch {
          reject(new Error('Unexpected upload response format.'));
        }
      } else {
        reject(new Error('File upload was rejected by storage.'));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading file.'));
    xhr.send(formData);
  });

  return {
    storageProvider: 'cloudinary',
    cloudinaryPublicId: uploadResult.public_id,
    cloudinaryResourceType: signed.resourceType,
    cloudinaryDeliveryType: 'authenticated',
    originalFilename: opts.file.name,
    mimeType: effectiveMime,
    byteSize: opts.file.size,
  };
}

export async function getSignedDownloadUrl(opts: {
  table: DownloadSourceTable;
  recordId: string;
  asAttachment?: boolean;
}): Promise<{ url: string; expiresAt: number }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Backend storage is not connected yet.');
  }

  const { data, error } = await supabase.functions.invoke('cloudinary-sign-download', {
    body: {
      table: opts.table,
      recordId: opts.recordId,
      asAttachment: Boolean(opts.asAttachment),
    },
  });

  if (error || !data) {
    throw new Error(error?.message || 'Unable to generate a signed download link.');
  }

  return SignedDownloadResponseSchema.parse(data);
}

/**
 * Generates (if not yet generated) and returns a 5-minute signed private URL
 * for an official server-backed BesideShop Invoice or Receipt PDF.
 */
export async function getOfficialOrderDocumentUrl(opts: {
  kind: 'invoice' | 'receipt';
  recordId: string;
  asAttachment?: boolean;
}): Promise<{ url: string; expiresAt: number }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Backend storage is not connected yet.');
  }

  const { data, error } = await supabase.functions.invoke('generate-order-document', {
    body: {
      kind: opts.kind,
      recordId: opts.recordId,
      asAttachment: Boolean(opts.asAttachment),
    },
  });

  if (error || !data) {
    const serverErr =
      typeof data === 'object' && data && 'error' in data && typeof data.error === 'string'
        ? data.error
        : null;
    throw new Error(serverErr || error?.message || 'Unable to generate official PDF.');
  }

  return SignedDownloadResponseSchema.parse(data);
}
