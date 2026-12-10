import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCustomerOwnershipOrFilter,
  isOwnCustomerRecord,
} from '../src/lib/customerScope.ts';

const ROOT = process.cwd();

describe('Phase 19 Customer Portal strict isolation and 12-hour chat reminder reliability', () => {
  it('builds strict PostgREST ownership filters and distinguishes own records from client records', () => {
    expect(buildCustomerOwnershipOrFilter('admin-user-1', null)).toBe('user_id.eq.admin-user-1');
    expect(buildCustomerOwnershipOrFilter('admin-user-1', 'org-1')).toBe(
      'user_id.eq.admin-user-1,organization_id.eq.org-1'
    );

    // Admin viewing their own personal request -> allowed
    expect(
      isOwnCustomerRecord({ user_id: 'admin-user-1', organization_id: null }, 'admin-user-1', null)
    ).toBe(true);

    // Admin viewing ANOTHER client's request -> strictly FALSE
    expect(
      isOwnCustomerRecord({ user_id: 'client-user-99', organization_id: 'client-org-99' }, 'admin-user-1', 'admin-org-1')
    ).toBe(false);

    // Same business org member -> allowed
    expect(
      isOwnCustomerRecord({ user_id: 'colleague-2', organization_id: 'org-1' }, 'user-1', 'org-1')
    ).toBe(true);

    // Unauthenticated or null record -> FALSE
    expect(isOwnCustomerRecord(null, 'admin-user-1', null)).toBe(false);
    expect(isOwnCustomerRecord({ user_id: 'client-1', organization_id: null }, null, null)).toBe(
      false
    );
  });

  it('scopes every Customer Portal query to the signed-in user and guards customer decision UI', () => {
    const workspaceSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/app/AppWorkspacePages.tsx'),
      'utf-8'
    );
    const analyticsSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/ProcurementAnalyticsModule.tsx'),
      'utf-8'
    );
    const reqDetailSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/RequestDetailPage.tsx'),
      'utf-8'
    );
    const quotePanelSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/QuoteComparisonPanel.tsx'),
      'utf-8'
    );
    const timelineSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/OrderTimelinePanel.tsx'),
      'utf-8'
    );
    const paymentSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/portal/OrderPaymentPanel.tsx'),
      'utf-8'
    );

    // AppWorkspacePages uses buildCustomerOwnershipOrFilter across Dashboard, Requests, RequestDetail, Orders, OrderDetail, Payments, Messages
    expect(workspaceSrc).toContain('buildCustomerOwnershipOrFilter');
    expect(workspaceSrc).toContain('.or(ownerFilter)');
    expect(workspaceSrc).toContain(".eq('user_id', user?.id ?? '')");
    expect(workspaceSrc).toContain('Client requests belong in the Admin console');
    expect(workspaceSrc).toContain('Client orders belong in the Admin console');

    // ProcurementAnalyticsModule strictly scopes customer analytics queries
    expect(analyticsSrc).toContain('buildCustomerOwnershipOrFilter');
    expect(analyticsSrc).toContain('.or(ownerFilter)');

    // Defense-in-depth UI owner guards on Quote Accept/Decline, Sample Approval, and Payment Proof upload
    expect(reqDetailSrc).toContain('isOwnCustomerRecord');
    expect(reqDetailSrc).toContain('canDecideAsCustomer={isOwner}');
    expect(quotePanelSrc).toContain('canDecideAsCustomer && activeQuote.status');
    expect(timelineSrc).toContain('sample.status === \'pending\' && canActAsCustomer');
    expect(paymentSrc).toContain('canActAsCustomer &&');
  });

  it('prevents send-unread-chat-reminders from marking skipped/failed emails as sent and adds Admin manual trigger', () => {
    const fnSrc = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/send-unread-chat-reminders/index.ts'),
      'utf-8'
    );
    const overviewSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminOverviewModule.tsx'),
      'utf-8'
    );

    // Must NOT mark reminder_email_sent_at when Resend was skipped (missing API key)
    expect(fnSrc).not.toContain('if (mailRes.sent || mailRes.skipped)');
    expect(fnSrc).toContain('if (mailRes.sent)');
    expect(fnSrc).toContain('auth.admin.getUserById');
    expect(fnSrc).toContain('buildCorsHeaders');
    expect(fnSrc).toContain('authorizedByStaff');
    expect(fnSrc).toContain('skippedNoResendKey');
    expect(fnSrc).not.toContain('\u2014');

    // Admin overview detects >12h unanswered client threads and can trigger the Edge Function
    expect(overviewSrc).toContain('waitingChatReminderThreads');
    expect(overviewSrc).toContain("invoke('send-unread-chat-reminders'");
    expect(overviewSrc).toContain('Send 12h reminders now');
  });

  it('documents all 16 ERP modules and interactive simulators in the Staff Playbook', () => {
    const guideSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminGuideModule.tsx'),
      'utf-8'
    );
    const simsSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/admin/AdminGuideSimulators.tsx'),
      'utf-8'
    );

    for (const simId of [
      'erp-command-portal-isolation',
      'crm-pipeline-leads',
      'payouts-ap-wht-margin',
      'general-ledger-statements',
      'shipments-customs-landed-cost',
      'security-staff-mfa',
    ]) {
      expect(guideSrc).toContain(`'${simId}'`);
      expect(simsSrc).toContain(`'${simId}'`);
    }

    expect(guideSrc).toContain('All 16 guides');
    expect(guideSrc).toContain('Customer Portal (/app) vs Admin Console (/admin)');
    expect(guideSrc).toContain('Supplier Bid Comparison Matrix');
    expect(guideSrc).not.toContain('\u2014');
    expect(simsSrc).not.toContain('\u2014');
  });
});
