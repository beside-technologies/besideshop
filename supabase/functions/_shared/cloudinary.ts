// Shared Cloudinary signing & validation utilities (Web Crypto API, compatible with Deno & Node 20+)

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

export type CloudinaryResourceType = 'image' | 'raw' | 'video';

export interface PurposePolicy {
  maxBytes: number;
  videoMaxBytes?: number;
  allowedMimeTypes: readonly string[];
  allowedFormats: readonly string[];
  staffOnlyRoles?: readonly string[];
}

const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const DOC_MIMES = ['application/pdf'] as const;
const SPREADSHEET_MIMES = [
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;
const VIDEO_MIMES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;

export const UPLOAD_PURPOSE_POLICIES: Record<UploadPurpose, PurposePolicy> = {
  request_reference: {
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: [...IMAGE_MIMES, ...DOC_MIMES, ...SPREADSHEET_MIMES],
    allowedFormats: ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'xlsx', 'xls', 'csv'],
  },
  artwork: {
    maxBytes: 15 * 1024 * 1024,
    allowedMimeTypes: [...IMAGE_MIMES, ...DOC_MIMES],
    allowedFormats: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
  },
  spec_sheet: {
    maxBytes: 15 * 1024 * 1024,
    allowedMimeTypes: [...IMAGE_MIMES, ...DOC_MIMES, ...SPREADSHEET_MIMES],
    allowedFormats: ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'xlsx', 'xls', 'csv'],
  },
  chat_attachment: {
    maxBytes: 10 * 1024 * 1024,
    videoMaxBytes: 50 * 1024 * 1024,
    allowedMimeTypes: [...IMAGE_MIMES, ...DOC_MIMES, ...SPREADSHEET_MIMES, ...VIDEO_MIMES],
    allowedFormats: ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'xlsx', 'xls', 'csv', 'mp4', 'mov', 'webm'],
  },
  kyb_document: {
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: [...IMAGE_MIMES, ...DOC_MIMES],
    allowedFormats: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
  },
  payment_proof: {
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: [...IMAGE_MIMES, ...DOC_MIMES],
    allowedFormats: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
  },
  inspection_evidence: {
    maxBytes: 50 * 1024 * 1024,
    allowedMimeTypes: [...IMAGE_MIMES, ...VIDEO_MIMES, ...DOC_MIMES],
    allowedFormats: ['jpg', 'jpeg', 'png', 'webp', 'mp4', 'mov', 'webm', 'pdf'],
    staffOnlyRoles: ['owner', 'admin', 'sourcing_agent'],
  },
  invoice_pdf: {
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: [...DOC_MIMES],
    allowedFormats: ['pdf'],
    staffOnlyRoles: ['owner', 'admin', 'finance'],
  },
  receipt_pdf: {
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: [...DOC_MIMES],
    allowedFormats: ['pdf'],
    staffOnlyRoles: ['owner', 'admin', 'finance'],
  },
  expenditure_document: {
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: [...IMAGE_MIMES, ...DOC_MIMES],
    allowedFormats: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
    staffOnlyRoles: ['owner', 'admin', 'finance'],
  },
};

export function normalizeUploadMimeType(filename: string, rawMimeType: string): string {
  const cleanMime = (rawMimeType ?? '').trim().toLowerCase();
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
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

export function resolveCloudinaryResourceType(mimeType: string): CloudinaryResourceType {
  if (mimeType.startsWith('video/')) return 'video';
  if (
    mimeType === 'application/pdf' ||
    (SPREADSHEET_MIMES as readonly string[]).includes(mimeType)
  ) {
    return 'raw';
  }
  return 'image';
}

export function validateUploadRequest(input: {
  purpose: UploadPurpose;
  mimeType: string;
  byteSize: number;
  filename: string;
}): {
  ok: true;
  resourceType: CloudinaryResourceType;
  policy: PurposePolicy;
  maxBytes: number;
} | { ok: false; error: string } {
  const policy = UPLOAD_PURPOSE_POLICIES[input.purpose];
  if (!policy) {
    return { ok: false, error: 'Unsupported upload purpose' };
  }

  if (!Number.isInteger(input.byteSize) || input.byteSize <= 0) {
    return { ok: false, error: 'File size must be a positive integer' };
  }

  const effectiveMime = normalizeUploadMimeType(input.filename, input.mimeType);
  if (!policy.allowedMimeTypes.includes(effectiveMime)) {
    return { ok: false, error: `File type ${effectiveMime || 'unknown'} is not allowed for ${input.purpose}` };
  }

  const ext = input.filename.split('.').pop()?.toLowerCase() ?? '';
  if (!ext || !policy.allowedFormats.includes(ext)) {
    return { ok: false, error: `File extension .${ext || 'unknown'} is not permitted` };
  }

  const resourceType = resolveCloudinaryResourceType(effectiveMime);
  const effectiveMaxBytes =
    resourceType === 'video' && policy.videoMaxBytes ? policy.videoMaxBytes : policy.maxBytes;

  if (input.byteSize > effectiveMaxBytes) {
    const maxMb = Math.round(effectiveMaxBytes / (1024 * 1024));
    return { ok: false, error: `File exceeds the ${maxMb} MB limit for ${input.purpose}` };
  }

  return {
    ok: true,
    resourceType,
    policy,
    maxBytes: effectiveMaxBytes,
  };
}

export async function sha1Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function buildSignatureString(params: Record<string, string | number | boolean | undefined>): string {
  return Object.keys(params)
    .filter((key) => {
      const value = params[key];
      return value !== undefined && value !== null && String(value).length > 0;
    })
    .sort()
    .map((key) => `${key}=${String(params[key])}`)
    .join('&');
}

export async function signCloudinaryParams(
  params: Record<string, string | number | boolean | undefined>,
  apiSecret: string
): Promise<string> {
  if (!apiSecret) {
    throw new Error('Missing CLOUDINARY_API_SECRET');
  }
  const toSign = buildSignatureString(params);
  return sha1Hex(`${toSign}${apiSecret}`);
}

export interface SignedUploadPayload {
  uploadUrl: string;
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  resourceType: CloudinaryResourceType;
  type: 'authenticated';
  allowedFormats: string;
  maxBytes: number;
}

export async function createSignedUploadPayload(opts: {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  purpose: UploadPurpose;
  recordId: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  nowSeconds?: number;
  uniqueToken?: string;
}): Promise<SignedUploadPayload> {
  const validation = validateUploadRequest({
    purpose: opts.purpose,
    mimeType: opts.mimeType,
    byteSize: opts.byteSize,
    filename: opts.filename,
  });
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const timestamp = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  const safeRecordId = opts.recordId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeRecordId) {
    throw new Error('Invalid record identifier');
  }

  const ext = opts.filename.split('.').pop()?.toLowerCase() ?? 'bin';
  const token = (opts.uniqueToken ?? crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, '');
  const folder = `besideshop/${opts.purpose}/${safeRecordId}`;
  // For raw documents (PDF, XLSX, XLS, CSV), preserve extension in public_id and omit allowed_formats
  // because Cloudinary's allowed_formats parameter only applies to image/video uploads.
  const publicId =
    validation.resourceType === 'raw' ? `${token}.${ext}` : token;
  const allowedFormats =
    validation.resourceType === 'raw'
      ? ''
      : validation.policy.allowedFormats
          .filter((fmt) =>
            validation.resourceType === 'video'
              ? ['mp4', 'mov', 'webm'].includes(fmt)
              : ['jpg', 'jpeg', 'png', 'webp'].includes(fmt)
          )
          .join(',');

  const signedParams: Record<string, string | number | undefined> = {
    allowed_formats: allowedFormats || undefined,
    folder,
    public_id: publicId,
    timestamp,
    type: 'authenticated',
  };

  const signature = await signCloudinaryParams(signedParams, opts.apiSecret);

  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${opts.cloudName}/${validation.resourceType}/upload`,
    cloudName: opts.cloudName,
    apiKey: opts.apiKey,
    timestamp,
    signature,
    folder,
    publicId,
    resourceType: validation.resourceType,
    type: 'authenticated',
    allowedFormats,
    maxBytes: validation.maxBytes,
  };
}

export async function buildCloudinaryPrivateDownloadUrl(opts: {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  publicId: string;
  resourceType: CloudinaryResourceType;
  format?: string;
  attachment?: boolean;
  ttlSeconds?: number;
  nowSeconds?: number;
}): Promise<{ url: string; expiresAt: number }> {
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = Math.max(60, Math.min(opts.ttlSeconds ?? 300, 900));
  const expiresAt = now + ttl;

  const params: Record<string, string | number | boolean | undefined> = {
    attachment: opts.attachment ? 'true' : undefined,
    expires_at: expiresAt,
    format: opts.resourceType === 'raw' ? undefined : opts.format,
    public_id: opts.publicId,
    timestamp: now,
    type: 'authenticated',
  };

  const signature = await signCloudinaryParams(params, opts.apiSecret);

  const query = new URLSearchParams();
  query.set('api_key', opts.apiKey);
  query.set('expires_at', String(expiresAt));
  query.set('public_id', opts.publicId);
  query.set('signature', signature);
  query.set('timestamp', String(now));
  query.set('type', 'authenticated');
  if (opts.attachment) {
    query.set('attachment', 'true');
  }
  if (opts.resourceType !== 'raw' && opts.format) {
    query.set('format', opts.format);
  }

  return {
    url: `https://api.cloudinary.com/v1_1/${opts.cloudName}/${opts.resourceType}/download?${query.toString()}`,
    expiresAt,
  };
}
