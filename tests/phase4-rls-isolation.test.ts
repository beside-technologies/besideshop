import { describe, it, expect, afterAll } from 'vitest';
import { createClient } from '@supabase/supabase-js';

/**
 * Live Supabase RLS & RBAC isolation test suite (guide.md Phase 4 exit test).
 * Runs automatically when SUPABASE_TEST_URL, SUPABASE_TEST_PUBLISHABLE_KEY, and
 * SUPABASE_TEST_ADMIN_KEY are supplied in the CLI environment (never VITE_ prefixed).
 */
const TEST_URL = process.env.SUPABASE_TEST_URL;
const TEST_PUBLISHABLE_KEY = process.env.SUPABASE_TEST_PUBLISHABLE_KEY;
const TEST_ADMIN_KEY = process.env.SUPABASE_TEST_ADMIN_KEY;

const hasLiveSupabase = Boolean(TEST_URL && TEST_PUBLISHABLE_KEY && TEST_ADMIN_KEY);

describe.skipIf(!hasLiveSupabase)('Phase 4 live Supabase RLS & RBAC isolation', () => {
  const createdUserIds: string[] = [];
  const createdRequestIds: string[] = [];

  const admin = hasLiveSupabase
    ? createClient(TEST_URL!, TEST_ADMIN_KEY!, { auth: { persistSession: false } })
    : null;

  afterAll(async () => {
    if (!admin) return;
    for (const rid of createdRequestIds) {
      await admin.from('requests').delete().eq('id', rid);
    }
    for (const uid of createdUserIds) {
      await admin.auth.admin.deleteUser(uid);
    }
  });

  async function createSignedInClient(email: string, password: string) {
    const { data: created, error: createErr } = await admin!.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (createErr || !created.user) throw createErr ?? new Error('User creation failed');
    createdUserIds.push(created.user.id);

    const client = createClient(TEST_URL!, TEST_PUBLISHABLE_KEY!, {
      auth: { persistSession: false },
    });
    const { error: signInErr } = await client.auth.signInWithPassword({ email, password });
    if (signInErr) throw signInErr;
    return { client, userId: created.user.id };
  }

  it('blocks anon from private tables while allowing public read of active pricing_tiers', async () => {
    const anon = createClient(TEST_URL!, TEST_PUBLISHABLE_KEY!, { auth: { persistSession: false } });

    const { data: tiers, error: tiersErr } = await anon.from('pricing_tiers').select('label, fee_minor');
    expect(tiersErr).toBeNull();
    expect((tiers ?? []).length).toBe(10);

    // Anon must be blocked (permission error or 0 rows) from all private tables
    const { data: reqs, error: reqsErr } = await anon.from('requests').select('id');
    expect(reqsErr !== null || (reqs ?? []).length === 0).toBe(true);

    const { data: suppliers, error: supErr } = await anon.from('suppliers').select('id');
    expect(supErr !== null || (suppliers ?? []).length === 0).toBe(true);

    const { data: accounts, error: acctErr } = await anon.from('payment_accounts').select('id');
    expect(acctErr !== null || (accounts ?? []).length === 0).toBe(true);
  });

  it('proves Customer A cannot read or change Customer B data and cannot escalate to staff or bank accounts', async () => {
    const stamp = Date.now();
    const custA = await createSignedInClient(`rls-a-${stamp}@example.com`, 'Passw0rd!RLS-A');
    const custB = await createSignedInClient(`rls-b-${stamp}@example.com`, 'Passw0rd!RLS-B');

    // Customer A submits a request
    const { data: reqA, error: insertErr } = await custA.client
      .from('requests')
      .insert({
        user_id: custA.userId,
        category: 'Packaging',
        title: 'Customer A jars',
        description: 'Confidential brief',
        delivery_city: 'Lagos',
      })
      .select('id, status')
      .single();

    expect(insertErr).toBeNull();
    expect(reqA?.status).toBe('submitted');
    if (reqA?.id) createdRequestIds.push(reqA.id);

    // Customer B cannot read Customer A's request
    const { data: bRead, error: bReadErr } = await custB.client
      .from('requests')
      .select('id')
      .eq('id', reqA!.id);
    expect(bReadErr).toBeNull();
    expect(bRead ?? []).toHaveLength(0);

    // Customer B cannot modify Customer A's request (RLS hides row -> 0 rows affected)
    const { data: bUpdated } = await custB.client
      .from('requests')
      .update({ status: 'accepted', title: 'Hijacked' })
      .eq('id', reqA!.id)
      .select('id');
    expect(bUpdated ?? []).toHaveLength(0);

    // Customer A cannot directly mutate their own request status either
    const { data: aUpdated } = await custA.client
      .from('requests')
      .update({ status: 'accepted' })
      .eq('id', reqA!.id)
      .select('id');
    expect(aUpdated ?? []).toHaveLength(0);

    // Admin confirms request A is completely untouched
    const { data: verified } = await admin!
      .from('requests')
      .select('status, title')
      .eq('id', reqA!.id)
      .single();
    expect(verified?.status).toBe('submitted');
    expect(verified?.title).toBe('Customer A jars');

    // Customer A cannot escalate themselves into the staff table
    const { error: staffEscErr } = await custA.client.from('staff').insert({
      user_id: custA.userId,
      email: `rls-a-${stamp}@example.com`,
      full_name: 'Self Escalation',
      role: 'owner',
    });
    expect(staffEscErr).not.toBeNull();

    // Customer A cannot insert or alter settlement bank accounts
    const { error: bankEscErr } = await custA.client.from('payment_accounts').insert({
      label: 'Fake Account',
      currency: 'NGN',
      bank_name: 'Fake Bank',
      account_name: 'Attacker',
      account_number: '0000000000',
    });
    expect(bankEscErr).not.toBeNull();

    // Customer A cannot read staff-only suppliers or payment_accounts tables
    const { data: supplierRows } = await custA.client.from('suppliers').select('id');
    expect(supplierRows ?? []).toHaveLength(0);

    const { data: bankRows } = await custA.client.from('payment_accounts').select('id');
    expect(bankRows ?? []).toHaveLength(0);
  });
});
