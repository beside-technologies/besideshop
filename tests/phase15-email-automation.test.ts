import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  createSignedUploadPayload,
  validateUploadRequest,
} from '../supabase/functions/_shared/cloudinary.ts';
import {
  isSpreadsheetAttachment,
  isVideoAttachment,
  normalizeClientMimeType,
} from '../src/lib/storage.ts';
import { canAccessAdminRoute } from '../src/lib/rbac.ts';

const ROOT = process.cwd();

describe('Phase 15 automated lifecycle emails and 12-hour chat reminders', () => {
  it('adds reminder_email_sent_at column and partial index on public.messages in SQL migration 0008', () => {
    const sql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/202612050008_chat_email_reminders.sql'),
      'utf-8'
    );
    expect(sql).toContain('ALTER TABLE public.messages');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS reminder_email_sent_at timestamptz');
    expect(sql).toContain('idx_messages_unread_staff_reminders');
    expect(sql).toContain('WHERE sender_is_staff = true AND reminder_email_sent_at IS NULL');
    expect(sql).not.toContain('\u2014');
  });

  it('configures notify-order-created, notify-kyb-reviewed, and send-unread-chat-reminders with strict auth and Resend templates', () => {
    const orderMail = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/notify-order-created/index.ts'),
      'utf-8'
    );
    expect(orderMail).toContain("authHeader.startsWith('Bearer ')");
    expect(orderMail).toContain('SUPABASE_ANON_KEY');
    expect(orderMail).toContain('renderBesideShopEmailHtml');
    expect(orderMail).toContain('sendResendEmail');
    expect(orderMail).toContain('bank_name');
    expect(orderMail).toContain('account_number');
    expect(orderMail).toContain('BesideShop, a product of the BesideBanq group.');
    expect(orderMail).not.toContain('\u2014');

    const kybMail = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/notify-kyb-reviewed/index.ts'),
      'utf-8'
    );
    expect(kybMail).toContain("['owner', 'admin', 'compliance']");
    expect(kybMail).toContain('renderBesideShopEmailHtml');
    expect(kybMail).toContain('review_notes');
    expect(kybMail).toContain('BesideShop, a product of the BesideBanq group.');
    expect(kybMail).not.toContain('\u2014');

    const chatReminder = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/send-unread-chat-reminders/index.ts'),
      'utf-8'
    );
    expect(chatReminder).toContain('const REMINDER_DELAY_HOURS = 12;');
    expect(chatReminder).toContain('constantTimeEquals');
    expect(chatReminder).toContain('x-cron-secret');
    expect(chatReminder).toContain('Unauthorized cron caller');
    expect(chatReminder).toContain('reminder_email_sent_at');
    expect(chatReminder).toContain("eq('sender_is_staff', false)");
    expect(chatReminder).toContain('renderBesideShopEmailHtml');
    expect(chatReminder).not.toContain('\u2014');

    const configToml = fs.readFileSync(path.join(ROOT, 'supabase/config.toml'), 'utf-8');
    expect(configToml).toContain('[functions.notify-order-created]');
    expect(configToml).toContain('[functions.notify-kyb-reviewed]');
    expect(configToml).toContain('[functions.send-unread-chat-reminders]');
  });

  it('wires QuoteComparisonPanel and AdminVerificationsModule to invoke the new email Edge Functions', () => {
    const quotePanel = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/QuoteComparisonPanel.tsx'),
      'utf-8'
    );
    expect(quotePanel).toContain("invoke('notify-order-created'");

    const kybAdmin = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminVerificationsModule.tsx'),
      'utf-8'
    );
    expect(kybAdmin).toContain("invoke('notify-kyb-reviewed'");
  });

  it('allows macro-free Excel (.xlsx, .xls) and CSV uploads in requests and chat while blocking .xlsm and KYB spreadsheets', async () => {
    const xlsxCheck = validateUploadRequest({
      purpose: 'request_reference',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      byteSize: 45_000,
      filename: 'bulk-sku-list.xlsx',
    });
    expect(xlsxCheck.ok).toBe(true);
    if (xlsxCheck.ok) {
      expect(xlsxCheck.resourceType).toBe('raw');
    }

    // Windows browser often sends empty mime or text/plain for CSV
    const csvWindowsCheck = validateUploadRequest({
      purpose: 'chat_attachment',
      mimeType: '',
      byteSize: 12_000,
      filename: 'packing-breakdown.csv',
    });
    expect(csvWindowsCheck.ok).toBe(true);

    // Macro-enabled spreadsheets must stay strictly blocked
    const xlsmCheck = validateUploadRequest({
      purpose: 'request_reference',
      mimeType: 'application/vnd.ms-excel.sheet.macroEnabled.12',
      byteSize: 20_000,
      filename: 'macros.xlsm',
    });
    expect(xlsmCheck.ok).toBe(false);

    // Spreadsheets remain blocked on official KYB and payment receipt uploads
    const kybSheet = validateUploadRequest({
      purpose: 'kyb_document',
      mimeType: 'text/csv',
      byteSize: 5_000,
      filename: 'cac.csv',
    });
    expect(kybSheet.ok).toBe(false);

    const signedSheet = await createSignedUploadPayload({
      cloudName: 'besideshop-demo',
      apiKey: '1234567890',
      apiSecret: 'unit-test-secret-not-real',
      purpose: 'request_reference',
      recordId: 'req-1001',
      filename: 'boq.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      byteSize: 42_000,
      nowSeconds: 1733330000,
      uniqueToken: 'sheet123',
    });
    expect(signedSheet.resourceType).toBe('raw');
    expect(signedSheet.publicId).toBe('sheet123.xlsx');
    expect(signedSheet.allowedFormats).toBe('');

    expect(isSpreadsheetAttachment('order-list.xlsx')).toBe(true);
    expect(isSpreadsheetAttachment('sku-grid.csv')).toBe(true);
    expect(isSpreadsheetAttachment('photo.jpg', 'image/jpeg')).toBe(false);
    expect(normalizeClientMimeType({ name: 'items.csv', type: '' })).toBe('text/csv');
  });

  it('allows up to 50 MB videos in chat while capping non-video chat files at 10 MB and wiring /admin/guide RBAC', async () => {
    const chatMp4 = validateUploadRequest({
      purpose: 'chat_attachment',
      mimeType: 'video/mp4',
      byteSize: 48 * 1024 * 1024,
      filename: 'factory-machine-demo.mp4',
    });
    expect(chatMp4.ok).toBe(true);
    if (chatMp4.ok) {
      expect(chatMp4.resourceType).toBe('video');
      expect(chatMp4.maxBytes).toBe(50 * 1024 * 1024);
    }

    // Over 50 MB video must fail
    const hugeVideo = validateUploadRequest({
      purpose: 'chat_attachment',
      mimeType: 'video/quicktime',
      byteSize: 55 * 1024 * 1024,
      filename: 'too-large.mov',
    });
    expect(hugeVideo.ok).toBe(false);

    // Non-video chat attachments stay capped at 10 MB
    const hugePdf = validateUploadRequest({
      purpose: 'chat_attachment',
      mimeType: 'application/pdf',
      byteSize: 15 * 1024 * 1024,
      filename: 'heavy-catalog.pdf',
    });
    expect(hugePdf.ok).toBe(false);

    // Videos remain blocked on KYB and payment proof uploads
    const kybVideo = validateUploadRequest({
      purpose: 'kyb_document',
      mimeType: 'video/mp4',
      byteSize: 5 * 1024 * 1024,
      filename: 'clip.mp4',
    });
    expect(kybVideo.ok).toBe(false);

    const signedWebm = await createSignedUploadPayload({
      cloudName: 'besideshop-demo',
      apiKey: '1234567890',
      apiSecret: 'unit-test-secret-not-real',
      purpose: 'chat_attachment',
      recordId: 'req-2026',
      filename: 'sample-clip.webm',
      mimeType: '',
      byteSize: 12 * 1024 * 1024,
      nowSeconds: 1733330000,
      uniqueToken: 'vid123',
    });
    expect(signedWebm.resourceType).toBe('video');
    expect(signedWebm.allowedFormats).toContain('webm');
    expect(signedWebm.maxBytes).toBe(50 * 1024 * 1024);

    expect(isVideoAttachment('demo.mp4')).toBe(true);
    expect(isVideoAttachment('sample.mov')).toBe(true);
    expect(isVideoAttachment('clip.webm')).toBe(true);
    expect(isVideoAttachment('quote.pdf', 'application/pdf')).toBe(false);
    expect(normalizeClientMimeType({ name: 'demo.mp4', type: '' })).toBe('video/mp4');

    const sql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/202612060002_chat_video_50mb.sql'),
      'utf-8'
    );
    expect(sql).toContain('52428800');
    expect(sql).not.toContain('\u2014');

    const vercelConfig = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf-8');
    expect(vercelConfig).toContain("media-src 'self' blob: https://res.cloudinary.com https://api.cloudinary.com");

    // Staff Playbook route (/admin/guide) accessible to all 6 staff roles, denied to non-staff
    for (const role of ['owner', 'admin', 'sourcing_agent', 'finance', 'compliance', 'support'] as const) {
      expect(canAccessAdminRoute(role, '/admin/guide')).toBe(true);
    }
    expect(canAccessAdminRoute(null, '/admin/guide')).toBe(false);

    const guide = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminGuideModule.tsx'),
      'utf-8'
    );
    expect(guide).toContain('Admin & Owner Playbook');
    expect(guide).toContain('STAFF_ROLE_DEFINITIONS');
    expect(guide).toContain('AdminGuideSimulator');
    expect(guide).not.toContain('\u2014');

    const sims = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminGuideSimulators.tsx'),
      'utf-8'
    );
    for (const simId of [
      'requests-inquiries',
      'quotes-margins',
      'payments-receipts',
      'invoices-nrs-tax',
      'orders-milestones-tracking',
      'samples-qc-videos',
      'chat-video-clips',
      'suppliers-vault',
      'kyb-verification',
      'pricing-analytics-staff-audit',
    ]) {
      expect(sims).toContain(`'${simId}'`);
    }
    expect(sims).not.toContain('\u2014');
  });
});
