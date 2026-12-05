import { z } from 'zod';
import type {
  KybDocKind,
  KybEntityType,
  KybSubmissionStatus,
} from './database.types.ts';
import type { StatusTone } from '../components/ui/StatusBadge.tsx';

export const KYB_ENTITY_TYPE_META: Record<
  KybEntityType,
  { label: string; prefixHint: string; description: string }
> = {
  rc_company: {
    label: 'Limited Liability Company (RC)',
    prefixHint: 'e.g. RC 1234567',
    description: 'Private or public company incorporated under CAMA 2020 (LTD / PLC).',
  },
  bn_business_name: {
    label: 'Business Name (BN)',
    prefixHint: 'e.g. BN 2345678',
    description: 'Sole proprietorship or partnership registered with the CAC.',
  },
  it_trustees: {
    label: 'Incorporated Trustees (IT)',
    prefixHint: 'e.g. IT 3456789',
    description: 'Association, foundation, or non-profit registered with the CAC.',
  },
};

export interface KybDocSlotMeta {
  kind: KybDocKind;
  label: string;
  helper: string;
  requiredAlways: boolean;
}

export const KYB_DOC_SLOTS: readonly KybDocSlotMeta[] = [
  {
    kind: 'cac_certificate',
    label: 'CAC Certificate of Incorporation / Business Name Registration',
    helper: 'Official CAC registration certificate (PDF, JPG, PNG, or WEBP up to 10 MB).',
    requiredAlways: true,
  },
  {
    kind: 'cac_status_report',
    label: 'CAC Electronic Status Report (CAMA 2020)',
    helper: 'Current CAC Status Report showing Active status, registered address, directors/proprietors, and PSC details.',
    requiredAlways: true,
  },
  {
    kind: 'tin_certificate',
    label: 'FIRS / JTB TIN Certificate or Tax Clearance Certificate',
    helper: 'Required when entering a TIN unless your TIN is already printed directly on your uploaded CAC Certificate.',
    requiredAlways: false,
  },
  {
    kind: 'director_id',
    label: 'Director, Proprietor, or Authorised Signatory Government ID',
    helper: 'Valid NIN Slip, International Passport, Driver Licence, or Voter Card matching a named principal on your CAC Status Report.',
    requiredAlways: true,
  },
  {
    kind: 'address_proof',
    label: 'Proof of Business Address',
    helper: 'Recent utility bill (electricity, water, or waste within 3 months) or signed commercial lease agreement.',
    requiredAlways: true,
  },
  {
    kind: 'supporting_doc',
    label: 'Additional Supporting Document (Optional)',
    helper: 'Optional MEMART, Board Resolution (if signatory is not a listed director), or sector permit (NAFDAC / SON).',
    requiredAlways: false,
  },
];

export const KYB_DOC_KIND_LABELS: Record<KybDocKind, string> = {
  cac_certificate: 'CAC Certificate',
  cac_status_report: 'CAC Electronic Status Report',
  tin_certificate: 'FIRS / JTB TIN Certificate',
  director_id: 'Director / Signatory Valid ID',
  address_proof: 'Proof of Business Address',
  supporting_doc: 'Additional Supporting Document',
};

export const KYB_SUBMISSION_STATUS_META: Record<
  KybSubmissionStatus,
  { label: string; tone: StatusTone }
> = {
  pending: { label: 'Under compliance review', tone: 'warning' },
  approved: { label: 'Approved & verified', tone: 'success' },
  rejected: { label: 'Needs updates', tone: 'danger' },
};

export const kybSubmissionFormSchema = z.object({
  entityType: z.enum(['bn_business_name', 'rc_company', 'it_trustees']),
  cacNumber: z
    .string()
    .trim()
    .min(3, 'Enter your valid CAC registration number (RC, BN, or IT).')
    .max(60, 'CAC registration number cannot exceed 60 characters.'),
  tin: z
    .string()
    .trim()
    .max(60, 'TIN cannot exceed 60 characters.')
    .default(''),
  tinOnCacCertificate: z.boolean().default(false),
  signatoryName: z
    .string()
    .trim()
    .min(2, 'Enter the full name of the Director, Proprietor, or Authorised Signatory.')
    .max(120, 'Signatory name cannot exceed 120 characters.'),
  signatoryRole: z
    .string()
    .trim()
    .min(2, 'Enter the signatory role (e.g. Managing Director, Proprietor, Procurement Head).')
    .max(80, 'Signatory role cannot exceed 80 characters.'),
});

export const kybReviewDecisionSchema = z
  .object({
    decision: z.enum(['approved', 'rejected']),
    notes: z.string().trim().max(1500, 'Review notes cannot exceed 1,500 characters.').default(''),
  })
  .superRefine((val, ctx) => {
    if (val.decision === 'rejected' && val.notes.length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide clear guidance on what needs to be fixed before rejecting.',
        path: ['notes'],
      });
    }
  });

export function getMissingRequiredKybDocs(opts: {
  uploadedKinds: ReadonlySet<KybDocKind>;
  tin: string;
  tinOnCacCertificate: boolean;
}): KybDocKind[] {
  const missing: KybDocKind[] = [];
  const requiredBase: KybDocKind[] = [
    'cac_certificate',
    'cac_status_report',
    'director_id',
    'address_proof',
  ];

  for (const kind of requiredBase) {
    if (!opts.uploadedKinds.has(kind)) {
      missing.push(kind);
    }
  }

  if (
    opts.tin.trim().length > 0 &&
    !opts.tinOnCacCertificate &&
    !opts.uploadedKinds.has('tin_certificate')
  ) {
    missing.push('tin_certificate');
  }

  return missing;
}
