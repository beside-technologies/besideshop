import type {
  CrmConsentBasis,
  CrmLeadRow,
  CrmPriorityTier,
  CrmStage,
} from './database.types.ts';

export interface CrmStageMeta {
  id: CrmStage;
  label: string;
  shortLabel: string;
  probability: number;
  tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger';
  description: string;
}

export const CRM_STAGES: readonly CrmStageMeta[] = [
  {
    id: 'new_lead',
    label: 'New Lead',
    shortLabel: 'New',
    probability: 0.05,
    tone: 'neutral',
    description: 'Imported B2B prospect or fresh website inquiry waiting for first outreach.',
  },
  {
    id: 'contacted',
    label: 'Contacted',
    shortLabel: 'Contacted',
    probability: 0.15,
    tone: 'info',
    description: 'Intro email, WhatsApp message, or discovery call initiated.',
  },
  {
    id: 'scoping',
    label: 'Scoping',
    shortLabel: 'Scoping',
    probability: 0.3,
    tone: 'info',
    description: 'Gathering product specs, quantities, target pricing, and delivery timelines.',
  },
  {
    id: 'quote_sent',
    label: 'Quote Sent',
    shortLabel: 'Quoted',
    probability: 0.45,
    tone: 'warning',
    description: 'Sourcing quote delivered and awaiting buyer review or revision.',
  },
  {
    id: 'awaiting_deposit',
    label: 'Awaiting Deposit',
    shortLabel: 'Deposit',
    probability: 0.75,
    tone: 'warning',
    description: 'Quote accepted and waiting for bank transfer proof and Finance confirmation.',
  },
  {
    id: 'active_client',
    label: 'Active Client',
    shortLabel: 'Active',
    probability: 1.0,
    tone: 'success',
    description: 'Paid customer with active sourcing, production, shipping, or delivery order.',
  },
  {
    id: 'repeat_buyer',
    label: 'Repeat Buyer',
    shortLabel: 'Repeat',
    probability: 1.0,
    tone: 'success',
    description: 'High-LTV business account placing recurring procurement orders.',
  },
  {
    id: 'lost',
    label: 'Closed / Lost',
    shortLabel: 'Lost',
    probability: 0,
    tone: 'danger',
    description: 'Unqualified, unresponsive, or opted out of procurement outreach.',
  },
] as const;

export const CRM_ACTIVE_STAGES = CRM_STAGES.filter((s) => s.id !== 'lost');

export const CRM_STAGE_MAP: Record<CrmStage, CrmStageMeta> = Object.fromEntries(
  CRM_STAGES.map((stage) => [stage.id, stage])
) as Record<CrmStage, CrmStageMeta>;

export const CRM_OUTCOME_OPTIONS = [
  { value: 'interested', label: 'Interested' },
  { value: 'quote_requested', label: 'Quote Requested' },
  { value: 'callback_requested', label: 'Callback Requested' },
  { value: 'sent_profile', label: 'Sent Company Profile' },
  { value: 'no_answer', label: 'No Answer / Voicemail' },
  { value: 'not_a_fit', label: 'Not a Fit' },
] as const;

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'yahoo.co.uk',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'icloud.com',
  'aol.com',
  'protonmail.com',
  'ymail.com',
]);

const JUNK_EMAIL_DOMAINS = new Set([
  'example.com',
  'domain.com',
  'email.com',
  'yoursite.com',
  'yourdomain.com',
  'your-domain.com',
  'mysite.com',
  'website.com',
  'godaddy.com',
  'wixpress.com',
  'sentry.wixpress.com',
  'sentry-next.wixpress.com',
  'sentry.io',
]);

const JUNK_LOCAL_EXACT = new Set([
  'example',
  'filler',
  'placeholder',
  'test',
  'yourname',
  'youremail',
  'name',
  'user',
  'sample',
  'johndoe',
  'john.doe',
  'jane.doe',
]);

const HIGH_INTENT_TITLES = [
  'procurement',
  'purchasing',
  'supply chain',
  'sourcing',
  'import',
  'buyer',
  'logistics',
  'operations',
  'inventory',
  'managing director',
  'ceo',
  'chief executive',
  'founder',
  'owner',
  'general manager',
  'factory manager',
  'plant manager',
  'head of admin',
];

const CORE_HUB_KEYWORDS = [
  'lagos',
  'ogun',
  'ikeja',
  'victoria island',
  'lekki',
  'ikoyi',
  'apapa',
  'surulere',
  'yaba',
  'gbagada',
  'magodo',
  'ilupeju',
  'isolo',
  'mushin',
  'alaba',
  'ladipo',
  'trade fair',
  'agbara',
  'ota',
  'sango',
  'sagamu',
  'abeokuta',
  'mowe',
  'ibafo',
  'ikorodu',
  'abuja',
  'port harcourt',
];

export function sanitizeCrmEmail(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^(?:\\?u003[ce]|\\?u002[27])+/, '')
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,12}$/.test(cleaned)) return '';
  const [local, domain] = cleaned.split('@');
  if (!local || !domain) return '';
  if (
    JUNK_EMAIL_DOMAINS.has(domain) ||
    domain.endsWith('.wixpress.com') ||
    domain.endsWith('.sentry.io')
  ) {
    return '';
  }
  if (JUNK_LOCAL_EXACT.has(local) || /^[0-9a-f]{24,}$/i.test(local)) return '';
  if (
    local.startsWith('noreply') ||
    local.startsWith('no-reply') ||
    local.startsWith('donotreply')
  ) {
    return '';
  }
  return cleaned;
}

export function normalizeNigeriaPhone(raw: string | null | undefined): string {
  const digits = String(raw ?? '').replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+234')) return digits;
  if (digits.startsWith('234') && digits.length >= 12) return `+${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `+234${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppUrl(
  rawPhone: string | null | undefined,
  prefillMessage?: string
): string | null {
  const normalized = normalizeNigeriaPhone(rawPhone);
  const digitsOnly = normalized.replace(/\D/g, '');
  if (digitsOnly.length < 10) return null;
  const query = prefillMessage ? `?text=${encodeURIComponent(prefillMessage)}` : '';
  return `https://wa.me/${digitsOnly}${query}`;
}

export function extractDomainFromValue(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '').trim().toLowerCase();
  if (!cleaned) return '';
  if (cleaned.includes('@')) {
    const dom = cleaned.split('@')[1] ?? '';
    return FREE_EMAIL_DOMAINS.has(dom) ? '' : dom;
  }
  try {
    const url = new URL(cleaned.startsWith('http') ? cleaned : `https://${cleaned}`);
    return url.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return cleaned.replace(/^www\./i, '').split('/')[0] ?? '';
  }
}

export function computeLeadScore(input: {
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  domain?: string | null;
  contactName?: string | null;
  jobTitle?: string | null;
  state?: string | null;
  hubCity?: string | null;
  address?: string | null;
}): { score: number; priorityTier: CrmPriorityTier } {
  let score = 0;
  const titleLower = (input.jobTitle ?? '').toLowerCase();
  const locationBlob = `${input.state ?? ''} ${input.hubCity ?? ''} ${input.address ?? ''}`.toLowerCase();

  if (HIGH_INTENT_TITLES.some((t) => titleLower.includes(t))) {
    score += 30;
  } else if ((input.contactName ?? '').trim().length >= 2) {
    score += 10;
  }

  const cleanEmail = sanitizeCrmEmail(input.email);
  if (cleanEmail) {
    const dom = cleanEmail.split('@')[1] ?? '';
    score += FREE_EMAIL_DOMAINS.has(dom) ? 15 : 25;
  }

  if (CORE_HUB_KEYWORDS.some((kw) => locationBlob.includes(kw))) {
    score += 20;
  }

  if (normalizeNigeriaPhone(input.phone)) score += 15;
  if ((input.website ?? '').trim() || (input.domain ?? '').trim()) score += 10;

  const clamped = Math.min(100, Math.max(0, score));
  const priorityTier: CrmPriorityTier =
    clamped >= 65 ? 'Hot' : clamped >= 40 ? 'Warm' : 'Standard';
  return { score: clamped, priorityTier };
}

export function buildLeadDedupeKey(input: {
  email?: string | null;
  domain?: string | null;
  companyName: string;
  state?: string | null;
}): string {
  const email = sanitizeCrmEmail(input.email);
  if (email) return `email:${email}`;
  const dom = extractDomainFromValue(input.domain);
  if (dom) return `dom:${dom}`;
  const cleanCo = input.companyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 48);
  const cleanState = (input.state ?? '').trim().toLowerCase().slice(0, 20);
  return `co:${cleanCo}:${cleanState}`;
}

export interface CrmCsvImportCandidate {
  dedupe_key: string;
  company_name: string;
  contact_name: string;
  job_title: string;
  email: string;
  additional_emails: string;
  phone: string;
  whatsapp_phone: string;
  website: string;
  domain: string;
  category: string;
  state: string;
  hub_city: string;
  address: string;
  linkedin_url: string;
  maps_url: string;
  stage: CrmStage;
  priority_tier: CrmPriorityTier;
  lead_score: number;
  estimated_value_minor: number;
  currency: string;
  consent_basis: CrmConsentBasis;
}

export interface ParsedCrmCsvResult {
  rows: CrmCsvImportCandidate[];
  skippedRows: number;
  duplicateRowsMerged: number;
  hotCount: number;
  withEmailCount: number;
  withPhoneCount: number;
}

function splitCsvRecords(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      field = '';
      if (row.some((c) => c.length > 0)) records.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) records.push(row);
  }
  return records;
}

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function parseCrmLeadsCsv(rawText: string): ParsedCrmCsvResult {
  const records = splitCsvRecords(rawText);
  if (records.length < 2) {
    return {
      rows: [],
      skippedRows: 0,
      duplicateRowsMerged: 0,
      hotCount: 0,
      withEmailCount: 0,
      withPhoneCount: 0,
    };
  }

  const headers = records[0].map(normalizeHeader);
  const findCol = (aliases: string[]): number => {
    const exact = headers.findIndex((h) => aliases.some((a) => h === a));
    if (exact >= 0) return exact;
    return headers.findIndex((h) => aliases.some((a) => h.includes(a)));
  };

  const idxCompany = findCol(['company name', 'company', 'business name', 'organization', 'account name']);
  const idxContact = findCol(['contact name', 'full name']);
  const idxTitle = findCol(['job title', 'title', 'role', 'position']);
  const idxEmail = findCol(['email', 'work email', 'email address']);
  const idxAdditionalEmails = findCol(['additional emails', 'all public emails found']);
  const idxPhone = findCol(['phone 234', 'phone', 'phone international', 'mobile phone', 'whatsapp']);
  const idxWebsite = findCol(['website', 'company website', 'url']);
  const idxDomain = findCol(['domain']);
  const idxCategory = findCol(['besideshop category', 'category', 'industry', 'sector']);
  const idxState = findCol(['state', 'company state']);
  const idxHub = findCol(['hub city', 'hub', 'city', 'industrial commercial hub']);
  const idxAddress = findCol(['address', 'formatted address']);
  const idxLinkedin = findCol(['linkedin url', 'linkedin']);
  const idxMaps = findCol(['google maps link', 'maps']);
  const idxScore = findCol(['lead score', 'score']);

  const deduped = new Map<string, CrmCsvImportCandidate>();
  let skippedRows = 0;
  let duplicateRowsMerged = 0;

  for (let i = 1; i < records.length; i++) {
    const r = records[i];
    const get = (idx: number) => (idx >= 0 ? (r[idx] ?? '').trim() : '');

    const rawCompany = get(idxCompany);
    const contactName = get(idxContact);
    const jobTitle = get(idxTitle);
    const primaryEmail = sanitizeCrmEmail(get(idxEmail));
    const extraEmails = Array.from(
      new Set(
        get(idxAdditionalEmails)
          .split(/[;,]+/)
          .map((e) => sanitizeCrmEmail(e))
          .filter((e) => Boolean(e) && e !== primaryEmail)
      )
    );
    const email = primaryEmail || extraEmails[0] || '';
    const additionalEmails = (primaryEmail ? extraEmails : extraEmails.slice(1)).join('; ');
    const phone = normalizeNigeriaPhone(get(idxPhone));
    const website = get(idxWebsite);
    const domain = extractDomainFromValue(get(idxDomain) || website || email);
    const companyName = rawCompany || domain || contactName;

    if (!companyName) {
      skippedRows += 1;
      continue;
    }

    const state = get(idxState);
    const hubCity = get(idxHub);
    const address = get(idxAddress);
    const category = get(idxCategory) || 'General B2B Procurement';
    const computed = computeLeadScore({
      email,
      phone,
      website,
      domain,
      contactName,
      jobTitle,
      state,
      hubCity,
      address,
    });

    const parsedScore = Number.parseInt(get(idxScore), 10);
    const leadScore = Number.isFinite(parsedScore)
      ? Math.min(100, Math.max(computed.score, parsedScore))
      : computed.score;
    const priorityTier: CrmPriorityTier =
      leadScore >= 65 ? 'Hot' : leadScore >= 40 ? 'Warm' : 'Standard';

    const dedupeKey = buildLeadDedupeKey({
      email,
      domain,
      companyName,
      state,
    });

    const candidate: CrmCsvImportCandidate = {
      dedupe_key: dedupeKey,
      company_name: companyName,
      contact_name: contactName,
      job_title: jobTitle,
      email,
      additional_emails: additionalEmails,
      phone,
      whatsapp_phone: phone,
      website,
      domain,
      category,
      state,
      hub_city: hubCity,
      address,
      linkedin_url: get(idxLinkedin),
      maps_url: get(idxMaps),
      stage: 'new_lead',
      priority_tier: priorityTier,
      lead_score: leadScore,
      estimated_value_minor: 0,
      currency: 'NGN',
      consent_basis: 'corporate_role_inbox',
    };

    const existing = deduped.get(dedupeKey);
    if (existing) {
      duplicateRowsMerged += 1;
      deduped.set(dedupeKey, {
        ...existing,
        contact_name: existing.contact_name || candidate.contact_name,
        job_title: existing.job_title || candidate.job_title,
        email: existing.email || candidate.email,
        additional_emails: existing.additional_emails || candidate.additional_emails,
        phone: existing.phone || candidate.phone,
        whatsapp_phone: existing.whatsapp_phone || candidate.whatsapp_phone,
        website: existing.website || candidate.website,
        domain: existing.domain || candidate.domain,
        state: existing.state || candidate.state,
        hub_city: existing.hub_city || candidate.hub_city,
        address: existing.address || candidate.address,
        linkedin_url: existing.linkedin_url || candidate.linkedin_url,
        maps_url: existing.maps_url || candidate.maps_url,
        lead_score: Math.max(existing.lead_score, candidate.lead_score),
        priority_tier:
          Math.max(existing.lead_score, candidate.lead_score) >= 65
            ? 'Hot'
            : Math.max(existing.lead_score, candidate.lead_score) >= 40
              ? 'Warm'
              : 'Standard',
      });
    } else {
      deduped.set(dedupeKey, candidate);
    }
  }

  const rows = Array.from(deduped.values());
  return {
    rows,
    skippedRows,
    duplicateRowsMerged,
    hotCount: rows.filter((r) => r.priority_tier === 'Hot').length,
    withEmailCount: rows.filter((r) => Boolean(r.email)).length,
    withPhoneCount: rows.filter((r) => Boolean(r.phone)).length,
  };
}

export interface WeightedPipelineSummary {
  totalLeads: number;
  hotLeads: number;
  warmLeads: number;
  withEmail: number;
  withPhone: number;
  totalEstimatedNgnMinor: number;
  weightedForecastNgnMinor: number;
  byStage: Record<CrmStage, { count: number; totalNgnMinor: number }>;
}

export function computeWeightedPipeline(leads: readonly CrmLeadRow[]): WeightedPipelineSummary {
  const byStage = Object.fromEntries(
    CRM_STAGES.map((s) => [s.id, { count: 0, totalNgnMinor: 0 }])
  ) as Record<CrmStage, { count: number; totalNgnMinor: number }>;

  let hotLeads = 0;
  let warmLeads = 0;
  let withEmail = 0;
  let withPhone = 0;
  let totalEstimatedNgnMinor = 0;
  let weightedForecastNgnMinor = 0;

  for (const lead of leads) {
    const stageMeta = CRM_STAGE_MAP[lead.stage] ?? CRM_STAGE_MAP.new_lead;
    byStage[stageMeta.id].count += 1;

    if (lead.priority_tier === 'Hot') hotLeads += 1;
    else if (lead.priority_tier === 'Warm') warmLeads += 1;
    if (lead.email) withEmail += 1;
    if (lead.phone || lead.whatsapp_phone) withPhone += 1;

    if (lead.currency === 'NGN' && lead.estimated_value_minor > 0) {
      byStage[stageMeta.id].totalNgnMinor += lead.estimated_value_minor;
      if (lead.stage !== 'lost') {
        totalEstimatedNgnMinor += lead.estimated_value_minor;
        weightedForecastNgnMinor += Math.round(lead.estimated_value_minor * stageMeta.probability);
      }
    }
  }

  return {
    totalLeads: leads.length,
    hotLeads,
    warmLeads,
    withEmail,
    withPhone,
    totalEstimatedNgnMinor,
    weightedForecastNgnMinor,
    byStage,
  };
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function buildCrmLeadsExportCsv(leads: readonly CrmLeadRow[]): string {
  const headers = [
    'Priority Tier',
    'Lead Score',
    'Stage',
    'Company Name',
    'BesideShop Category',
    'Contact Name',
    'Job Title',
    'Email',
    'Additional Emails',
    'Phone (+234)',
    'Website',
    'State',
    'Hub / City',
    'Estimated Value (NGN)',
    'Source',
    'Email Opt Out',
  ];

  const lines = [headers.join(',')];
  for (const l of leads) {
    lines.push(
      [
        l.priority_tier,
        l.lead_score,
        CRM_STAGE_MAP[l.stage]?.label ?? l.stage,
        l.company_name,
        l.category,
        l.contact_name,
        l.job_title,
        l.email ?? '',
        l.additional_emails,
        l.phone ?? '',
        l.website ?? '',
        l.state,
        l.hub_city,
        l.currency === 'NGN' ? Math.round(l.estimated_value_minor / 100) : '',
        l.source,
        l.email_opt_out ? 'Yes' : 'No',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
