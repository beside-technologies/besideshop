import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppMilestoneMessage,
  chatMessageSchema,
  computeOrderTimelineProgress,
  evidenceMetaSchema,
  getOrderTimelineStages,
  milestoneFormSchema,
  reorderFormSchema,
  sampleDecisionSchema,
} from '../src/lib/fulfilmentValidation.ts';

describe('Phase 9: Visual timeline stage logic (off-the-shelf vs custom production)', () => {
  it('skips sample_approval and production cleanly for off-the-shelf orders', () => {
    const stages = getOrderTimelineStages(false).map((s) => s.stage);
    expect(stages).not.toContain('sample_approval');
    expect(stages).not.toContain('production');
    expect(stages[0]).toBe('awaiting_payment');
    expect(stages[stages.length - 1]).toBe('delivered');
    expect(stages).toEqual([
      'awaiting_payment',
      'payment_review',
      'paid',
      'purchasing',
      'origin_warehouse',
      'inspection',
      'shipping',
      'customs',
      'out_for_delivery',
      'delivered',
    ]);
  });

  it('includes sample_approval and production right after purchasing for custom production orders', () => {
    const stages = getOrderTimelineStages(true).map((s) => s.stage);
    expect(stages).toContain('sample_approval');
    expect(stages).toContain('production');
    expect(stages.indexOf('sample_approval')).toBe(stages.indexOf('purchasing') + 1);
    expect(stages.indexOf('production')).toBe(stages.indexOf('sample_approval') + 1);
    expect(stages.indexOf('origin_warehouse')).toBe(stages.indexOf('production') + 1);
    expect(stages.indexOf('inspection')).toBe(stages.indexOf('origin_warehouse') + 1);
  });

  it('computes accurate progress percentages and flags cancelled/disputed orders', () => {
    const unpaid = computeOrderTimelineProgress('awaiting_payment', false);
    expect(unpaid.progressPercent).toBe(0);
    expect(unpaid.isExceptionStatus).toBe(false);

    const delivered = computeOrderTimelineProgress('delivered', false);
    expect(delivered.progressPercent).toBe(100);
    expect(delivered.currentIndex).toBe(delivered.stages.length - 1);

    const cancelled = computeOrderTimelineProgress('cancelled', true);
    expect(cancelled.isExceptionStatus).toBe(true);
    expect(cancelled.currentIndex).toBe(-1);

    const sampleOrder = computeOrderTimelineProgress('sample_approval', false);
    expect(sampleOrder.stages.map((s) => s.stage)).toContain('sample_approval');
  });
});

describe('Phase 9: Fulfilment, sample approval, reorder, and chat schemas', () => {
  it('validates milestone updates and rejects too-short titles', () => {
    expect(
      milestoneFormSchema.safeParse({
        stage: 'inspection',
        title: 'Pre-shipment quality check completed',
        summary: 'All 12 cartons counted and verified.',
      }).success
    ).toBe(true);

    expect(
      milestoneFormSchema.safeParse({
        stage: 'inspection',
        title: 'OK',
      }).success
    ).toBe(false);
  });

  it('requires detailed notes when requesting sample changes, optional when approving', () => {
    expect(sampleDecisionSchema.safeParse({ decision: 'approved', notes: '' }).success).toBe(true);
    expect(
      sampleDecisionSchema.safeParse({ decision: 'changes_requested', notes: '' }).success
    ).toBe(false);
    expect(
      sampleDecisionSchema.safeParse({
        decision: 'changes_requested',
        notes: 'Please make the handle matte black instead of gloss.',
      }).success
    ).toBe(true);
  });

  it('validates one-tap reorder payload and evidence metadata', () => {
    expect(
      reorderFormSchema.safeParse({
        quantity: 25,
        deliveryCity: 'Lagos',
        notes: 'Same specs as last shipment',
      }).success
    ).toBe(true);

    expect(
      reorderFormSchema.safeParse({
        quantity: 0,
        deliveryCity: 'Lagos',
      }).success
    ).toBe(false);

    expect(
      evidenceMetaSchema.safeParse({
        kind: 'inspection_video',
        caption: 'Factory run walkthrough',
        capturedAtIso: new Date().toISOString(),
      }).success
    ).toBe(true);

    expect(chatMessageSchema.safeParse({ body: '   ' }).success).toBe(false);
    expect(chatMessageSchema.safeParse({ body: 'When does air cargo depart?' }).success).toBe(
      true
    );
  });

  it('formats a clean WhatsApp-ready milestone update message with portal link', () => {
    const msg = buildWhatsAppMilestoneMessage({
      orderReference: 'BS-ORD-100045',
      stageLabel: 'In transit',
      title: 'Shipment departed Guangzhou hub',
      summary: 'Estimated Lagos arrival in 6 days.',
      deliveryCity: 'Lagos',
    });

    expect(msg).toContain('BS-ORD-100045');
    expect(msg).toContain('Stage: In transit');
    expect(msg).toContain('Shipment departed Guangzhou hub');
    expect(msg).toContain('https://besideshop.org/app/orders/BS-ORD-100045');
    expect(msg).not.toContain('\u2014');
  });
});

describe('Phase 9: SQL migration, Edge Function, and UI integrity guards', () => {
  const root = process.cwd();

  it('Phase 9 SQL migration enables Realtime, blocks unpaid fulfilment, and enforces ownership', () => {
    const sqlPath = path.join(
      root,
      'supabase',
      'migrations',
      '202612050004_phase9_fulfilment_realtime.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('supabase_realtime');
    expect(sql).toContain("'messages'");
    expect(sql).toContain("'notifications'");
    expect(sql).toContain("'order_milestones'");
    expect(sql).toContain("'evidence'");
    expect(sql).toContain("'sample_approvals'");
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.record_order_milestone');
    expect(sql).toContain("IF v_order.status IN ('awaiting_payment', 'payment_review')");
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.open_sample_approval_round');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.respond_to_sample_approval');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.reorder_from_order');
    expect(sql).toContain('trg_messages_notify_customer');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.record_order_milestone');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.reorder_from_order');
    expect(sql).not.toContain('\u2014');
  });

  it('notify-milestone-event Edge Function verifies JWT, enforces staff RBAC, and is in config.toml', () => {
    const fnPath = path.join(root, 'supabase', 'functions', 'notify-milestone-event', 'index.ts');
    const fnCode = fs.readFileSync(fnPath, 'utf8');
    const configToml = fs.readFileSync(path.join(root, 'supabase', 'config.toml'), 'utf8');

    expect(fnCode).toContain("authHeader.startsWith('Bearer ')");
    expect(fnCode).toContain("['owner', 'admin', 'sourcing_agent']");
    expect(fnCode).toContain('renderBesideShopEmailHtml');
    expect(fnCode).not.toContain('\u2014');
    expect(configToml).toContain('[functions.notify-milestone-event]');
  });

  it('OrderChatPanel uses Supabase Realtime, retryable delivery states, and zero fake Online presence', () => {
    const chatCode = fs.readFileSync(
      path.join(root, 'src', 'components', 'portal', 'OrderChatPanel.tsx'),
      'utf8'
    );

    expect(chatCode).toContain('postgres_changes');
    expect(chatCode).toContain('removeChannel');
    expect(chatCode).toContain('Sending...');
    expect(chatCode).toContain('Retry');
    expect(chatCode).toContain("purpose: 'chat_attachment'");
    expect(chatCode).toContain("purpose: 'chat'");
    expect(chatCode).not.toMatch(/\bOnline\b/);
    expect(chatCode).not.toContain('\u2014');
  });

  it('OrderTimelinePanel wires sample approvals, dated signed evidence downloads, and one-tap reorder', () => {
    const timelineCode = fs.readFileSync(
      path.join(root, 'src', 'components', 'portal', 'OrderTimelinePanel.tsx'),
      'utf8'
    );

    expect(timelineCode).toContain("rpc('respond_to_sample_approval'");
    expect(timelineCode).toContain("rpc('reorder_from_order'");
    expect(timelineCode).toContain("table: 'evidence'");
    expect(timelineCode).toContain('motion-reduce:transition-none');
    expect(timelineCode).not.toContain('\u2014');
  });

  it('AppLayout subscribes to live notifications with polite toast and unread badge', () => {
    const layoutCode = fs.readFileSync(path.join(root, 'src', 'layouts', 'AppLayout.tsx'), 'utf8');

    expect(layoutCode).toContain('postgres_changes');
    expect(layoutCode).toContain("table: 'notifications'");
    expect(layoutCode).toContain('aria-live="polite"');
    expect(layoutCode).toContain('removeChannel');
    expect(layoutCode).not.toContain('\u2014');
  });
});
