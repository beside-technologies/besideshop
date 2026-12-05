export type StaffRole =
  | 'owner'
  | 'admin'
  | 'sourcing_agent'
  | 'finance'
  | 'compliance'
  | 'support';

export type AccountType = 'individual' | 'business';
export type KybStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export type RequestStatus = 'submitted' | 'sourcing' | 'quoted' | 'accepted' | 'closed';

export type PublicInquiryStatus = 'new' | 'contacted' | 'converted' | 'closed';

export type QuoteStatus =
  | 'draft'
  | 'sent'
  | 'changes_requested'
  | 'accepted'
  | 'declined'
  | 'expired';

export type OrderStatus =
  | 'awaiting_payment'
  | 'payment_review'
  | 'paid'
  | 'purchasing'
  | 'sample_approval'
  | 'production'
  | 'inspection'
  | 'shipping'
  | 'customs'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'disputed';

export type PaymentStatus =
  | 'pending_proof'
  | 'under_review'
  | 'confirmed'
  | 'rejected'
  | 'part_paid'
  | 'overpaid'
  | 'refunded';

export type ShippingMode = 'air' | 'sea' | 'courier' | 'local';
export type QuotePricingKind = 'fixed' | 'estimate';
export type QuoteLineType =
  | 'product'
  | 'service_fee'
  | 'freight'
  | 'duty_clearing'
  | 'delivery'
  | 'other';

export type CloudinaryResourceType = 'image' | 'raw' | 'video';

export interface ProfileRow {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  whatsapp_phone: string | null;
  account_type: AccountType;
  default_city: string | null;
  default_address: string | null;
  onboarding_completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrganizationRow {
  id: string;
  owner_user_id: string;
  legal_name: string;
  trading_name: string | null;
  cac_number: string | null;
  tin: string | null;
  billing_address: string | null;
  kyb_status: KybStatus;
  created_at: string;
  updated_at: string;
}

export interface StaffRow {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  role: StaffRole;
  is_active: boolean;
  added_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentAccountRow {
  id: string;
  label: string;
  currency: string;
  bank_name: string;
  account_name: string;
  account_number: string;
  routing_or_swift: string | null;
  instructions: string;
  is_active: boolean;
  is_default: boolean;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditLogRow {
  id: string;
  actor_user_id: string | null;
  actor_role: string;
  action: string;
  entity_table: string;
  entity_id: string | null;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface RequestRow {
  id: string;
  reference: string;
  user_id: string;
  organization_id: string | null;
  category: string;
  title: string;
  description: string;
  delivery_city: string;
  delivery_address: string | null;
  target_date: string | null;
  status: RequestStatus;
  assigned_staff_id: string | null;
  source: 'portal' | 'public_inquiry';
  created_at: string;
  updated_at: string;
}

export interface RequestItemRow {
  id: string;
  request_id: string;
  item_name: string;
  quantity: number;
  unit: string;
  specifications: Record<string, unknown>;
  target_unit_price_minor: number | null;
  currency: string;
  created_at: string;
  updated_at: string;
}

export interface AttachmentRow {
  id: string;
  owner_user_id: string;
  organization_id: string | null;
  request_id: string | null;
  order_id: string | null;
  message_id: string | null;
  purpose: 'request_reference' | 'artwork' | 'spec_sheet' | 'chat' | 'other';
  storage_provider: 'cloudinary';
  cloudinary_public_id: string;
  cloudinary_resource_type: CloudinaryResourceType;
  cloudinary_delivery_type: 'authenticated';
  original_filename: string;
  mime_type: string;
  byte_size: number;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
}

export interface PublicInquiryRow {
  id: string;
  reference: string;
  source: 'quick_modal' | 'contact_page';
  full_name: string;
  email: string;
  phone: string | null;
  category: string;
  product_name: string;
  quantity_text: string;
  delivery_city: string;
  preferred_country: string | null;
  notes: string;
  status: PublicInquiryStatus;
  assigned_staff_id: string | null;
  internal_notes: string;
  created_at: string;
  updated_at: string;
}

export interface SupplierRow {
  id: string;
  name: string;
  country: string;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  categories: string[];
  internal_notes: string;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupplierQuoteCostRow {
  id: string;
  request_id: string;
  quote_option_id: string | null;
  supplier_id: string | null;
  supplier_cost_minor: number;
  currency: string;
  internal_notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  request_id: string | null;
  order_id: string | null;
  sender_user_id: string;
  sender_is_staff: boolean;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  link_path: string | null;
  read_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuoteRow {
  id: string;
  request_id: string;
  version_number: number;
  status: QuoteStatus;
  valid_until: string;
  customer_notes: string;
  created_by: string;
  sent_at: string | null;
  accepted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuoteOptionRow {
  id: string;
  quote_id: string;
  label: string;
  shipping_mode: ShippingMode;
  currency: string;
  total_minor: number;
  delivery_window_note: string;
  is_selected: boolean;
  created_at: string;
  updated_at: string;
}

export interface QuoteLineRow {
  id: string;
  quote_option_id: string;
  sort_order: number;
  label: string;
  line_type: QuoteLineType;
  amount_minor: number;
  currency: string;
  pricing_kind: QuotePricingKind;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface OrderRow {
  id: string;
  reference: string;
  request_id: string;
  quote_id: string;
  quote_option_id: string;
  user_id: string;
  organization_id: string | null;
  currency: string;
  snapshot_total_minor: number;
  snapshot_lines: Array<{
    label: string;
    line_type: QuoteLineType;
    amount_minor: number;
    currency: string;
    pricing_kind: QuotePricingKind;
    notes: string;
  }>;
  shipping_mode: ShippingMode;
  delivery_city: string;
  delivery_address: string | null;
  is_custom_production: boolean;
  status: OrderStatus;
  assigned_staff_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderMilestoneRow {
  id: string;
  order_id: string;
  stage: OrderStatus;
  title: string;
  summary: string;
  occurred_at: string;
  is_customer_visible: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type EvidenceKind =
  | 'sample_photo'
  | 'sample_video'
  | 'production_photo'
  | 'inspection_photo'
  | 'inspection_video'
  | 'packing_photo'
  | 'delivery_proof';

export interface EvidenceRow {
  id: string;
  order_id: string;
  milestone_id: string | null;
  kind: EvidenceKind;
  caption: string;
  captured_at: string;
  storage_provider: 'cloudinary';
  cloudinary_public_id: string;
  cloudinary_resource_type: CloudinaryResourceType;
  cloudinary_delivery_type: 'authenticated';
  original_filename: string;
  mime_type: string;
  byte_size: number;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
}

export type SampleApprovalStatus = 'pending' | 'approved' | 'changes_requested';

export interface SampleApprovalRow {
  id: string;
  order_id: string;
  round_number: number;
  status: SampleApprovalStatus;
  customer_notes: string;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentRow {
  id: string;
  order_id: string;
  user_id: string;
  organization_id: string | null;
  method: 'bank_transfer' | 'paystack' | 'monnify';
  currency: string;
  expected_amount_minor: number;
  submitted_amount_minor: number;
  confirmed_amount_minor: number | null;
  status: PaymentStatus;
  transfer_reference: string | null;
  storage_provider: 'cloudinary';
  proof_cloudinary_public_id: string | null;
  proof_cloudinary_resource_type: 'image' | 'raw' | null;
  proof_cloudinary_delivery_type: 'authenticated' | null;
  proof_original_filename: string | null;
  proof_mime_type: string | null;
  proof_byte_size: number | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentEventRow {
  id: string;
  payment_id: string | null;
  provider: 'manual_bank' | 'paystack' | 'monnify';
  provider_event_id: string;
  event_type: string;
  amount_minor: number;
  currency: string;
  payload: Record<string, unknown>;
  processed_at: string;
  created_at: string;
  updated_at: string;
}

export interface InvoiceRow {
  id: string;
  invoice_number: string;
  order_id: string;
  currency: string;
  total_minor: number;
  bank_name: string | null;
  account_name: string | null;
  account_number: string | null;
  payment_reference: string;
  due_at: string | null;
  status: 'issued' | 'paid' | 'void';
  cloudinary_public_id: string | null;
  cloudinary_resource_type: 'raw' | 'image' | null;
  issued_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReceiptRow {
  id: string;
  receipt_number: string;
  order_id: string;
  payment_id: string;
  currency: string;
  amount_minor: number;
  cloudinary_public_id: string | null;
  cloudinary_resource_type: 'raw' | 'image' | null;
  issued_by: string | null;
  issued_at: string;
  created_at: string;
  updated_at: string;
}

export interface PricingTierRow {
  id: string;
  sort_order: number;
  label: string;
  min_value_minor: number;
  max_value_minor: number | null;
  fee_minor: number | null;
  is_custom: boolean;
  currency: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
