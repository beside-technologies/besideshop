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
  | 'origin_warehouse'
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

export type KybEntityType = 'bn_business_name' | 'rc_company' | 'it_trustees';
export type KybSubmissionStatus = 'pending' | 'approved' | 'rejected';
export type KybDocKind =
  | 'cac_certificate'
  | 'cac_status_report'
  | 'tin_certificate'
  | 'director_id'
  | 'address_proof'
  | 'supporting_doc';

export interface KybSubmissionRow {
  id: string;
  organization_id: string;
  submitted_by: string;
  entity_type: KybEntityType;
  cac_number: string;
  tin: string | null;
  tin_on_cac_certificate: boolean;
  signatory_name: string;
  signatory_role: string;
  storage_provider: 'cloudinary';
  cloudinary_public_id: string;
  cloudinary_resource_type: 'image' | 'raw';
  cloudinary_delivery_type: 'authenticated';
  original_filename: string;
  mime_type: string;
  byte_size: number;
  status: KybSubmissionStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface KybDocumentRow {
  id: string;
  submission_id: string;
  organization_id: string;
  doc_kind: KybDocKind;
  storage_provider: 'cloudinary';
  cloudinary_public_id: string;
  cloudinary_resource_type: 'image' | 'raw';
  cloudinary_delivery_type: 'authenticated';
  original_filename: string;
  mime_type: string;
  byte_size: number;
  uploaded_by: string;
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
  converted_request_id?: string | null;
  converted_by_user_id?: string | null;
  converted_at?: string | null;
  dismissed_by_user_id?: string | null;
  dismissed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClaimablePublicInquiryRow {
  id: string;
  reference: string;
  source: 'quick_modal' | 'contact_page';
  category: string;
  product_name: string;
  quantity_text: string;
  delivery_city: string;
  preferred_country: string | null;
  notes: string;
  status: PublicInquiryStatus;
  created_at: string;
}

export interface SupplierRow {
  id: string;
  supplier_code?: string;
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

export interface SupplierContactVaultRow {
  supplier_id: string;
  real_legal_name: string;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  factory_address: string | null;
  private_notes: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupplierAccessGrantRow {
  id: string;
  supplier_id: string;
  grantee_user_id: string;
  granted_by: string;
  purpose_reason: string;
  expires_at: string;
  revoked_at: string | null;
  max_reveals: number;
  reveal_count: number;
  created_at: string;
  updated_at: string;
}

export interface SupplierRevealLogRow {
  id: string;
  supplier_id: string;
  grant_id: string | null;
  actor_user_id: string;
  actor_role: string;
  reason: string;
  created_at: string;
}

export interface RevealedSupplierContact {
  supplier_code: string;
  alias_name: string;
  real_legal_name: string;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  factory_address: string | null;
  private_notes: string;
  expires_at: string | null;
  reveals_remaining: number;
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
  reminder_email_sent_at?: string | null;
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
  comparison_rationale?: string;
  quality_tier?: string;
  warranty_note?: string;
  is_recommended?: boolean;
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
  origin_country?: string | null;
  origin_warehouse_location?: string | null;
  carrier_name?: string | null;
  tracking_number?: string | null;
  estimated_arrival_date?: string | null;
  warehouse_received_at?: string | null;
  departed_origin_at?: string | null;
  arrived_nigeria_at?: string | null;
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

export interface CompanyTaxProfileRow {
  id: string;
  legal_name: string;
  trading_name: string;
  nrs_tax_id: string;
  cac_rc_number: string;
  registered_address: string;
  contact_email: string;
  vat_registered: boolean;
  default_vat_rate_bps: number;
  vat_category_code: 'S' | 'Z' | 'E';
  is_active: boolean;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvoiceRow {
  id: string;
  invoice_number: string;
  order_id: string;
  currency: string;
  total_minor: number;
  invoice_type_code?: string;
  supply_date?: string;
  subtotal_minor?: number;
  vat_rate_bps?: number;
  vat_amount_minor?: number;
  vat_category_code?: 'S' | 'Z' | 'E';
  supplier_legal_name?: string;
  supplier_tax_id?: string;
  supplier_cac_number?: string;
  supplier_address?: string;
  buyer_legal_name?: string;
  buyer_tax_id?: string;
  buyer_address?: string;
  nrs_irn?: string | null;
  nrs_csid?: string | null;
  nrs_clearance_status?: 'ready' | 'submitted' | 'cleared';
  nrs_cleared_at?: string | null;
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

export type CrmStage =
  | 'new_lead'
  | 'contacted'
  | 'scoping'
  | 'quote_sent'
  | 'awaiting_deposit'
  | 'active_client'
  | 'repeat_buyer'
  | 'lost';

export type CrmPriorityTier = 'Hot' | 'Warm' | 'Standard';

export type CrmLeadSource =
  | 'manual'
  | 'csv_import'
  | 'public_inquiry'
  | 'portal_sync'
  | 'referral';

export type CrmConsentBasis =
  | 'portal_customer'
  | 'public_inquiry'
  | 'opt_in_form'
  | 'corporate_role_inbox'
  | 'referral';

export type CrmActivityType =
  | 'note'
  | 'call'
  | 'whatsapp'
  | 'email'
  | 'meeting'
  | 'stage_change'
  | 'system';

export type CrmTaskPriority = 'low' | 'normal' | 'high' | 'urgent';
export type CrmTaskStatus = 'open' | 'done' | 'cancelled';

export interface CrmLeadRow {
  id: string;
  dedupe_key: string;
  company_name: string;
  contact_name: string;
  job_title: string;
  email: string | null;
  additional_emails: string;
  phone: string | null;
  whatsapp_phone: string | null;
  website: string | null;
  domain: string | null;
  category: string;
  state: string;
  hub_city: string;
  address: string;
  linkedin_url: string | null;
  maps_url: string | null;
  stage: CrmStage;
  priority_tier: CrmPriorityTier;
  lead_score: number;
  estimated_value_minor: number;
  currency: string;
  source: CrmLeadSource;
  source_batch: string | null;
  consent_basis: CrmConsentBasis;
  email_opt_out: boolean;
  assigned_staff_id: string | null;
  linked_user_id: string | null;
  linked_organization_id: string | null;
  linked_request_id: string | null;
  linked_inquiry_id: string | null;
  last_contacted_at: string | null;
  next_follow_up_at: string | null;
  notes: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CrmActivityRow {
  id: string;
  lead_id: string;
  activity_type: CrmActivityType;
  outcome: string;
  summary: string;
  metadata: Record<string, unknown>;
  actor_user_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CrmTaskRow {
  id: string;
  lead_id: string | null;
  title: string;
  notes: string;
  due_at: string;
  priority: CrmTaskPriority;
  status: CrmTaskStatus;
  assigned_staff_id: string | null;
  completed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type PayoutCategory =
  | 'factory_deposit'
  | 'factory_balance'
  | 'air_sea_freight'
  | 'customs_clearing'
  | 'local_delivery'
  | 'inspection_qc'
  | 'staff_reimbursement'
  | 'office_operations'
  | 'marketing_spend'
  | 'tax_remittance'
  | 'other';

export type PayeeType =
  | 'foreign_factory'
  | 'local_vendor'
  | 'freight_forwarder'
  | 'customs_broker'
  | 'staff'
  | 'tax_authority';

export type ExpenditureCurrency = 'NGN' | 'USD' | 'CNY' | 'GBP' | 'EUR';

export type WhtCategory =
  | 'foreign_supplier_import'
  | 'direct_manufacturer_goods'
  | 'third_party_goods_supply'
  | 'general_services_resident'
  | 'professional_consultancy_resident'
  | 'professional_consultancy_non_resident'
  | 'staff_reimbursement'
  | 'exempt_small_business_under_2m';

export type ExpenditureStatus =
  | 'pending_approval'
  | 'approved'
  | 'partially_paid'
  | 'paid'
  | 'rejected'
  | 'voided';

export type WhtRemittanceStatus = 'not_applicable' | 'pending' | 'remitted';

export type ExpenditurePaymentMethod =
  | 'bank_transfer'
  | 'wire_swift'
  | 'domiciliary_transfer'
  | 'fx_bureau'
  | 'card'
  | 'cash';

export type ExpenditureDocKind =
  | 'vendor_invoice'
  | 'proforma'
  | 'payout_receipt'
  | 'reimbursement_receipt'
  | 'wht_remittance_receipt'
  | 'other';

export interface FinanceGovernanceSettingsRow {
  id: number;
  owner_approval_threshold_ngn_minor: number;
  require_proof_for_disbursement: boolean;
  company_is_small_business: boolean;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExpenditureRequestRow {
  id: string;
  reference: string;
  title: string;
  description: string;
  payout_category: PayoutCategory;
  order_id: string | null;
  supplier_id: string | null;
  payee_type: PayeeType;
  payee_name: string;
  payee_tin: string | null;
  payee_rc_number: string | null;
  payee_bank_name: string;
  payee_account_number: string;
  payee_account_name: string;
  vendor_invoice_number: string | null;
  vendor_nrs_irn: string | null;
  due_date: string | null;
  currency: ExpenditureCurrency;
  amount_gross_minor: number;
  fx_rate_to_ngn_scaled: number;
  booked_ngn_gross_minor: number;
  wht_category: WhtCategory;
  wht_rate_bps: number;
  wht_no_tin_doubled: boolean;
  wht_amount_minor: number;
  wht_exemption_reason: string;
  net_payout_minor: number;
  booked_ngn_net_minor: number;
  amount_paid_minor: number;
  wht_remittance_status: WhtRemittanceStatus;
  wht_due_date: string | null;
  wht_remitted_at: string | null;
  wht_remittance_reference: string | null;
  requires_owner_approval: boolean;
  status: ExpenditureStatus;
  created_by: string;
  approved_by: string | null;
  approved_at: string | null;
  approval_note: string | null;
  owner_self_approved: boolean;
  rejected_by: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  voided_by: string | null;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExpenditurePaymentRow {
  id: string;
  request_id: string;
  idempotency_key: string;
  currency: ExpenditureCurrency;
  amount_minor: number;
  settlement_fx_rate_to_ngn_scaled: number;
  booked_ngn_share_minor: number;
  settlement_ngn_minor: number;
  realized_fx_diff_minor: number;
  payment_method: ExpenditurePaymentMethod;
  payment_reference: string;
  source_bank_account_label: string;
  paid_at: string;
  paid_by: string;
  notes: string;
  is_voided: boolean;
  voided_by: string | null;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExpenditureDocumentRow {
  id: string;
  request_id: string;
  payment_id: string | null;
  doc_kind: ExpenditureDocKind;
  storage_provider: 'cloudinary';
  cloudinary_public_id: string;
  cloudinary_resource_type: 'image' | 'raw';
  cloudinary_delivery_type: 'authenticated';
  original_filename: string;
  mime_type: string;
  byte_size: number;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
}

export type MasterShipmentMode = 'air' | 'sea_fcl' | 'sea_lcl' | 'courier';

export type MasterShipmentStatus =
  | 'consolidating'
  | 'departed_origin'
  | 'in_transit'
  | 'arrived_nigeria'
  | 'customs_clearance'
  | 'released'
  | 'delivered';

export type RegulatoryClearanceStatus = 'not_required' | 'pending' | 'cleared';

export type LandedCostDriver = 'cbm' | 'weight' | 'fob_value' | 'equal';

export interface MasterShipmentRow {
  id: string;
  reference: string;
  title: string;
  shipping_mode: MasterShipmentMode;
  origin_country: string;
  origin_port_or_hub: string;
  destination_port: string;
  carrier_name: string;
  vessel_or_flight: string;
  master_bill_or_awb: string;
  container_number: string;
  status: MasterShipmentStatus;
  etd_date: string | null;
  eta_date: string | null;
  berth_arrival_at: string | null;
  terminal_name: string;
  terminal_free_days: number;
  detention_free_days: number;
  form_m_number: string;
  paar_number: string;
  customs_sgd_number: string;
  hs_codes_verified: boolean;
  ccvo_ready: boolean;
  marine_insurance_ready: boolean;
  soncap_status: RegulatoryClearanceStatus;
  nafdac_status: RegulatoryClearanceStatus;
  freight_pool_ngn_minor: number;
  duty_clearing_pool_ngn_minor: number;
  freight_allocation_driver: LandedCostDriver;
  duty_allocation_driver: LandedCostDriver;
  last_allocated_at: string | null;
  notes: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ShipmentOrderAllocationRow {
  id: string;
  shipment_id: string;
  order_id: string;
  cbm_milli: number;
  weight_grams: number;
  fob_value_ngn_minor: number;
  hs_code: string;
  allocated_freight_ngn_minor: number;
  allocated_duty_clearing_ngn_minor: number;
  allocated_total_ngn_minor: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

export type SupplierIncoterm = 'EXW' | 'FOB' | 'CIF' | 'DDP' | 'LOCAL';

export interface SupplierBidRow {
  id: string;
  request_id: string;
  supplier_id: string;
  currency: ExpenditureCurrency;
  unit_cost_minor: number;
  total_cost_minor: number;
  fx_rate_to_ngn_scaled: number;
  ngn_equivalent_minor: number;
  moq: number;
  lead_time_days: number;
  incoterm: SupplierIncoterm;
  quality_tier: string;
  notes: string;
  is_selected: boolean;
  selected_by: string | null;
  selected_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type LedgerAccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export type LedgerSourceType =
  | 'manual'
  | 'customer_payment'
  | 'ap_disbursement'
  | 'reversal'
  | 'adjustment';

export interface LedgerAccountRow {
  id: string;
  code: string;
  name: string;
  account_type: LedgerAccountType;
  currency_code: ExpenditureCurrency;
  is_system: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface LedgerPeriodLockRow {
  period_ym: string;
  locked_by: string;
  lock_note: string;
  locked_at: string;
  created_at: string;
  updated_at: string;
}

export interface LedgerJournalRow {
  id: string;
  journal_number: string;
  idempotency_key: string;
  entry_date: string;
  description: string;
  source_type: LedgerSourceType;
  source_id: string | null;
  reversed_journal_id: string | null;
  metadata: Record<string, unknown>;
  posted_by: string | null;
  posted_at: string;
  created_at: string;
  updated_at: string;
}

export interface LedgerPostingRow {
  id: string;
  journal_id: string;
  account_id: string;
  currency_code: ExpenditureCurrency;
  amount_minor: number;
  line_memo: string;
  created_at: string;
  updated_at: string;
}
