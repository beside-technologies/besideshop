export type LegalPolicyKey = 'terms' | 'privacy' | 'refund';

export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

export interface LegalPolicyDocument {
  key: LegalPolicyKey;
  title: string;
  effectiveDate: string;
  intro: string;
  sections: LegalSection[];
}

export const LEGAL_POLICIES: Record<LegalPolicyKey, LegalPolicyDocument> = {
  terms: {
    key: 'terms',
    title: 'Terms of Service',
    effectiveDate: 'Effective upon publication',
    intro:
      'These Terms of Service govern your use of BesideShop, a managed sourcing and delivery service operated by BesideBanq. By requesting a quote or placing an order through BesideShop, you agree to these terms on behalf of yourself or the organisation you represent.',
    sections: [
      {
        heading: '1. Scope of Service',
        paragraphs: [
          'BesideShop helps businesses and individuals in Nigeria source products from international suppliers, receive itemised quotations, coordinate production checks where applicable, arrange shipping, and handle delivery to a specified Nigerian address.',
          'Submitting a sourcing request does not create a binding purchase contract. A binding order begins only after you accept a formal written quotation and BesideShop confirms receipt of cleared payment.',
        ],
      },
      {
        heading: '2. Quotations, Fixed and Estimated Costs',
        paragraphs: [
          'Every written quotation breaks down product cost, BesideShop service fee, freight, and customs clearing. Each line item is clearly marked as fixed or estimated.',
          'Quotes carry an explicit expiry window. If a quote expires before acceptance and cleared payment, BesideShop may issue a revised quote reflecting current supplier, freight, or tariff rates.',
        ],
      },
      {
        heading: '3. Payment and Verification',
        paragraphs: [
          'Payment instructions are issued only on official order invoices after quote acceptance. BesideShop never asks customers to transfer funds to personal accounts.',
          'Orders paid by bank transfer remain in payment review until BesideShop confirms cleared funds against the bank statement. Supplier purchasing begins only after payment confirmation.',
        ],
      },
      {
        heading: '4. Samples, Specifications and Responsibilities',
        paragraphs: [
          'You are responsible for confirming product specifications, artwork, quantities, and delivery details before accepting a quote or approving a sample.',
          'You confirm that requested items are lawful to import into Nigeria and do not infringe third-party intellectual property rights.',
        ],
      },
      {
        heading: '5. Liability and Governing Law',
        paragraphs: [
          'BesideShop coordinates with independent suppliers, freight carriers, and clearing partners. BesideShop is not liable for indirect or consequential losses, or for delays caused by customs inspections, port congestion, carrier schedules, or force majeure events.',
          'These terms are governed by the laws of the Federal Republic of Nigeria. Any dispute that cannot be settled amicably shall be resolved under Nigerian jurisdiction.',
        ],
      },
      {
        heading: '6. Contact',
        paragraphs: [
          'Questions about these Terms of Service may be sent to sales@besideshop.org.',
        ],
      },
    ],
  },
  privacy: {
    key: 'privacy',
    title: 'Privacy Policy',
    effectiveDate: 'Effective upon publication',
    intro:
      'BesideBanq operates BesideShop and respects your personal data in accordance with the Nigeria Data Protection Act (NDPA) 2023. This notice explains what information we collect, why we collect it, and how you can exercise your privacy rights.',
    sections: [
      {
        heading: '1. Information We Collect',
        paragraphs: [
          'When you contact us, create an account, or submit a sourcing request, we may collect your name, email address, phone number, delivery city or address, product specifications, reference files, and payment confirmation records.',
          'Business buyers requesting tax invoices or corporate billing may also provide registered business details such as CAC and TIN documentation.',
        ],
      },
      {
        heading: '2. How We Use Your Data',
        paragraphs: [
          'We process your information on lawful bases including performance of a sourcing contract, compliance with Nigerian legal and tax obligations, legitimate operational security, and your explicit consent where required.',
          'We use your information strictly to prepare quotes, communicate order milestones, coordinate delivery, issue invoices and receipts, prevent fraud, and meet regulatory record-keeping requirements.',
        ],
      },
      {
        heading: '3. Sharing and Cross-Border Processing',
        paragraphs: [
          'We share only the minimum product specification or shipping details needed with vetted supplier, freight, clearing, and delivery partners to fulfil your order.',
          'Where cloud hosting or messaging infrastructure operates outside Nigeria, transfers are protected under appropriate contractual and security safeguards in line with the NDPA.',
        ],
      },
      {
        heading: '4. Cookies and Consent Preferences',
        paragraphs: [
          'Strictly necessary storage is used for core security, session integrity, and remembering your cookie choices. Optional preference and analytics storage remain disabled unless you explicitly opt in.',
          'You may review, update, or withdraw your cookie preferences at any time using the Cookie Preferences link in the website footer.',
        ],
      },
      {
        heading: '5. Your Data Protection Rights',
        paragraphs: [
          'Under the Nigeria Data Protection Act 2023, you have the right to request access to your personal data, request correction of inaccurate data, request erasure where no legal retention duty applies, object to certain processing, and withdraw consent at any time.',
          'To exercise these rights, write to sales@besideshop.org. You also have the right to lodge a complaint with the Nigeria Data Protection Commission (NDPC) if you believe your data rights have been infringed.',
        ],
      },
    ],
  },
  refund: {
    key: 'refund',
    title: 'Refund and Defect Policy',
    effectiveDate: 'Effective upon publication',
    intro:
      'This policy explains how cancellations, defective goods, quantity shortages, and refunds are handled for orders placed through BesideShop (operated by BesideBanq).',
    sections: [
      {
        heading: '1. Cancellation Before Supplier Purchasing',
        paragraphs: [
          'If you cancel an accepted order before BesideShop confirms payment to the supplier or commits tooling and raw materials, confirmed funds are refunded to the originating bank account less any non-recoverable banking fees.',
        ],
      },
      {
        heading: '2. Custom Manufacturing and Made-to-Order Goods',
        paragraphs: [
          'Once sample approval is given or custom production has started, orders cannot be cancelled for change of mind because materials and factory production capacity have already been committed.',
        ],
      },
      {
        heading: '3. Inspection on Delivery and Defect Claims',
        paragraphs: [
          'Please inspect delivered goods promptly upon receipt and report damaged items, wrong specifications, or quantity shortages within 72 hours of delivery by writing to sales@besideshop.org.',
          'Include your order reference together with clear, dated photos or video evidence of the outer cartons and affected units so our operations team can verify the claim against your approved specification and pre-shipment records.',
        ],
      },
      {
        heading: '4. Resolution and Refund Settlement',
        paragraphs: [
          'Where a verified defect or specification mismatch occurred due to supplier or handling error, BesideShop will work with you on a fair resolution such as replacement units, repair, partial credit, or refund for the affected items.',
          'Approved refunds are returned to the original paying bank account following reconciliation, with a written credit note or confirmation sent to your registered email.',
        ],
      },
    ],
  },
};
