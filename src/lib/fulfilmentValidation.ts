import { z } from 'zod';
import type {
  EvidenceKind,
  OrderStatus,
  SampleApprovalStatus,
} from './database.types.ts';
import type { StatusTone } from '../components/ui/StatusBadge.tsx';

export interface TimelineStageMeta {
  stage: OrderStatus;
  shortLabel: string;
  label: string;
  description: string;
}

const OFF_THE_SHELF_STAGES: readonly TimelineStageMeta[] = [
  {
    stage: 'awaiting_payment',
    shortLabel: 'Invoice',
    label: 'Awaiting payment',
    description: 'Quote accepted and official invoice issued.',
  },
  {
    stage: 'payment_review',
    shortLabel: 'Review',
    label: 'Payment review',
    description: 'Transfer proof uploaded and awaiting Finance verification.',
  },
  {
    stage: 'paid',
    shortLabel: 'Paid',
    label: 'Payment confirmed',
    description: 'Cleared funds verified and official receipt issued.',
  },
  {
    stage: 'purchasing',
    shortLabel: 'Purchasing',
    label: 'Purchasing',
    description: 'Sourcing officer places and confirms supplier order.',
  },
  {
    stage: 'origin_warehouse',
    shortLabel: 'Warehouse',
    label: 'At origin warehouse',
    description: 'Goods received at overseas consolidation warehouse before export.',
  },
  {
    stage: 'inspection',
    shortLabel: 'Inspection',
    label: 'Inspection',
    description: 'Pre-shipment quantity and quality checks with dated evidence.',
  },
  {
    stage: 'shipping',
    shortLabel: 'Transit',
    label: 'In transit',
    description: 'Goods dispatched via air or sea freight toward Nigeria.',
  },
  {
    stage: 'customs',
    shortLabel: 'Customs',
    label: 'Customs clearing',
    description: 'Nigerian port and tariff clearing handled by partner agents.',
  },
  {
    stage: 'out_for_delivery',
    shortLabel: 'Dispatch',
    label: 'Out for delivery',
    description: 'Cleared cargo dispatched to your destination city.',
  },
  {
    stage: 'delivered',
    shortLabel: 'Delivered',
    label: 'Delivered',
    description: 'Order received and delivery proof recorded.',
  },
];

const CUSTOM_PRODUCTION_EXTRA_STAGES: readonly TimelineStageMeta[] = [
  {
    stage: 'sample_approval',
    shortLabel: 'Sample',
    label: 'Sample approval',
    description: 'Customer reviews dated sample photos or video before bulk run.',
  },
  {
    stage: 'production',
    shortLabel: 'Production',
    label: 'In production',
    description: 'Approved custom specifications enter factory production.',
  },
];

/**
 * Returns the ordered visual timeline stages for an order.
 * Off-the-shelf orders (isCustomProduction = false) skip sample_approval and production cleanly.
 */
export function getOrderTimelineStages(isCustomProduction: boolean): TimelineStageMeta[] {
  if (!isCustomProduction) {
    return [...OFF_THE_SHELF_STAGES];
  }
  const purchaseIndex = OFF_THE_SHELF_STAGES.findIndex((s) => s.stage === 'purchasing');
  return [
    ...OFF_THE_SHELF_STAGES.slice(0, purchaseIndex + 1),
    ...CUSTOM_PRODUCTION_EXTRA_STAGES,
    ...OFF_THE_SHELF_STAGES.slice(purchaseIndex + 1),
  ];
}

export interface TimelineProgress {
  stages: TimelineStageMeta[];
  currentIndex: number;
  progressPercent: number;
  isExceptionStatus: boolean;
}

export function computeOrderTimelineProgress(
  status: OrderStatus,
  isCustomProduction: boolean
): TimelineProgress {
  const effectiveCustom =
    isCustomProduction || status === 'sample_approval' || status === 'production';
  const stages = getOrderTimelineStages(effectiveCustom);

  if (status === 'cancelled' || status === 'disputed') {
    return {
      stages,
      currentIndex: -1,
      progressPercent: 0,
      isExceptionStatus: true,
    };
  }

  const idx = stages.findIndex((s) => s.stage === status);
  const clampedIndex = idx >= 0 ? idx : 0;
  const maxIndex = Math.max(1, stages.length - 1);
  const progressPercent = Math.round((clampedIndex / maxIndex) * 100);

  return {
    stages,
    currentIndex: clampedIndex,
    progressPercent,
    isExceptionStatus: false,
  };
}

export const FULFILMENT_RECORDABLE_STAGES: ReadonlyArray<{
  stage:
    | 'purchasing'
    | 'sample_approval'
    | 'production'
    | 'origin_warehouse'
    | 'inspection'
    | 'shipping'
    | 'customs'
    | 'out_for_delivery'
    | 'delivered'
    | 'disputed'
    | 'cancelled';
  label: string;
  defaultTitle: string;
}> = [
  {
    stage: 'purchasing',
    label: 'Purchasing with supplier',
    defaultTitle: 'Supplier order placed and confirmed',
  },
  {
    stage: 'sample_approval',
    label: 'Sample approval',
    defaultTitle: 'Production sample submitted for customer review',
  },
  {
    stage: 'production',
    label: 'In production',
    defaultTitle: 'Bulk factory production underway',
  },
  {
    stage: 'origin_warehouse',
    label: 'At origin warehouse',
    defaultTitle: 'Goods received at overseas consolidation warehouse',
  },
  {
    stage: 'inspection',
    label: 'Pre-shipment inspection',
    defaultTitle: 'Pre-shipment quality and quantity inspection completed',
  },
  {
    stage: 'shipping',
    label: 'In transit to Nigeria',
    defaultTitle: 'Shipment departed origin warehouse for Nigeria',
  },
  {
    stage: 'customs',
    label: 'Customs clearing',
    defaultTitle: 'Cargo arrived in Nigeria and entered customs clearing',
  },
  {
    stage: 'out_for_delivery',
    label: 'Out for delivery',
    defaultTitle: 'Cleared goods dispatched for final delivery',
  },
  {
    stage: 'delivered',
    label: 'Delivered',
    defaultTitle: 'Order delivered and confirmed',
  },
  {
    stage: 'disputed',
    label: 'Disputed / Issue under review',
    defaultTitle: 'Order issue logged for resolution',
  },
  {
    stage: 'cancelled',
    label: 'Cancelled',
    defaultTitle: 'Order cancelled',
  },
];

export const EVIDENCE_KIND_LABELS: Record<EvidenceKind, string> = {
  sample_photo: 'Sample photo',
  sample_video: 'Sample video',
  production_photo: 'Production photo',
  inspection_photo: 'Inspection photo',
  inspection_video: 'Inspection video',
  packing_photo: 'Packing & carton photo',
  delivery_proof: 'Delivery proof',
};

export const SAMPLE_STATUS_META: Record<
  SampleApprovalStatus,
  { label: string; tone: StatusTone }
> = {
  pending: { label: 'Awaiting your decision', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  changes_requested: { label: 'Changes requested', tone: 'info' },
};

export const milestoneFormSchema = z.object({
  stage: z.enum([
    'purchasing',
    'sample_approval',
    'production',
    'origin_warehouse',
    'inspection',
    'shipping',
    'customs',
    'out_for_delivery',
    'delivered',
    'disputed',
    'cancelled',
  ]),
  title: z
    .string()
    .trim()
    .min(3, 'Milestone title must be at least 3 characters.')
    .max(160, 'Milestone title cannot exceed 160 characters.'),
  summary: z.string().trim().max(1500, 'Summary cannot exceed 1,500 characters.').default(''),
  isCustomerVisible: z.boolean().default(true),
  isCustomProduction: z.boolean().default(false),
  sendEmail: z.boolean().default(true),
});

export const evidenceMetaSchema = z.object({
  kind: z.enum([
    'sample_photo',
    'sample_video',
    'production_photo',
    'inspection_photo',
    'inspection_video',
    'packing_photo',
    'delivery_proof',
  ]),
  caption: z.string().trim().max(500, 'Caption cannot exceed 500 characters.').default(''),
  capturedAtIso: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid capture date.'),
  milestoneId: z.string().uuid().nullable().optional().default(null),
});

export const sampleDecisionSchema = z
  .object({
    decision: z.enum(['approved', 'changes_requested']),
    notes: z.string().trim().max(1500, 'Notes cannot exceed 1,500 characters.').default(''),
  })
  .superRefine((val, ctx) => {
    if (val.decision === 'changes_requested' && val.notes.length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Please describe the adjustments required before requesting changes.',
        path: ['notes'],
      });
    }
  });

export const reorderFormSchema = z.object({
  quantity: z
    .number()
    .int('Quantity must be a whole number.')
    .min(1, 'Quantity must be at least 1.')
    .max(100000000, 'Quantity is too large.')
    .nullable()
    .optional(),
  deliveryCity: z
    .string()
    .trim()
    .min(2, 'Enter a valid delivery city.')
    .max(120, 'Delivery city cannot exceed 120 characters.'),
  notes: z.string().trim().max(2000, 'Notes cannot exceed 2,000 characters.').default(''),
});

export const chatMessageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Type a message before sending.')
    .max(4000, 'Message cannot exceed 4,000 characters.'),
});

export function buildWhatsAppMilestoneMessage(opts: {
  orderReference: string;
  stageLabel: string;
  title: string;
  summary?: string;
  deliveryCity: string;
  portalBaseUrl?: string;
}): string {
  const base = (opts.portalBaseUrl || 'https://besideshop.org').replace(/\/$/, '');
  const orderLink = `${base}/app/orders/${encodeURIComponent(opts.orderReference)}`;
  const lines = [
    `BesideShop Order Update (${opts.orderReference})`,
    `Stage: ${opts.stageLabel}`,
    `Update: ${opts.title}`,
  ];
  if (opts.summary && opts.summary.trim().length > 0) {
    lines.push(`Details: ${opts.summary.trim()}`);
  }
  lines.push(`Destination: ${opts.deliveryCity}`);
  lines.push(`View timeline & dated evidence: ${orderLink}`);
  return lines.join('\n');
}
