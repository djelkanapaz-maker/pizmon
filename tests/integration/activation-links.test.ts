import { describe, expect, it } from 'vitest';
import { COMPANY_ID, TEST_PASSWORD, adminClient, anonClient, fn, sql } from '../helpers/stack';

const tokenOf = (link: string) => new URL(link).searchParams.get('t')!;
const ip = () => ({ 'x-forwarded-for': `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe('activation links', () => {
  it('stay valid days later and after a newer link, until a password is chosen; both partners get a login', async () => {
    const admin = await adminClient();
    const { data: s } = await admin.auth.getSession();
    const e1 = `a-${uniq()}@test.local`, e2 = `b-${uniq()}@test.local`;
    const r = await fn('create_couple', { company_id: COMPANY_ID, partner_one_name: 'נועה', partner_two_name: 'דניאל', email: e1, email2: e2 }, s.session!.access_token);
    expect(r.status).toBe(200);
    expect(r.body.activation_link).toMatch(/\/activate\/start\?t=/);
    expect(r.body.activation_link_2).toMatch(/\/activate\/start\?t=/);
    const members = await sql('select count(*)::int n from public.couple_members where event_id = $1', [r.body.event_id]);
    expect(members[0].n).toBe(2);

    const first = tokenOf(r.body.activation_link);
    // two days pass
    await sql(`update public.activation_tokens set created_at = now() - interval '2 days'`);
    // a newer link for the same person doesn't cancel the first one
    const again = await fn('activation_link', { event_id: r.body.event_id }, s.session!.access_token);
    expect(again.status).toBe(200);
    expect((await fn('activation_peek', { t: first })).body).toMatchObject({ state: 'ready', email: e1 });

    // previews/peeks spend nothing; choosing a password does
    const done = await fn('activation_redeem', { t: first, password: TEST_PASSWORD }, undefined, ip());
    expect(done.body).toMatchObject({ state: 'done', email: e1 });
    const c = anonClient();
    expect((await c.auth.signInWithPassword({ email: e1, password: TEST_PASSWORD })).error).toBeNull();

    // every open link of that person is now closed
    expect((await fn('activation_peek', { t: first })).body.state).toBe('used');
    expect((await fn('activation_peek', { t: tokenOf(again.body.activation_link) })).body.state).toBe('used');
    expect((await fn('activation_redeem', { t: first, password: 'other-pass-123' }, undefined, ip())).body.state).toBe('used');
    // the partner's own link is untouched
    expect((await fn('activation_peek', { t: tokenOf(r.body.activation_link_2) })).body).toMatchObject({ state: 'ready', email: e2 });
  });

  it('rejects made-up tokens and short passwords', async () => {
    expect((await fn('activation_peek', { t: 'x'.repeat(43) })).body.state).toBe('invalid');
    expect((await fn('activation_peek', { t: '../../etc' })).body.state).toBe('invalid');
    expect((await fn('activation_redeem', { t: 'x'.repeat(43), password: '123' }, undefined, ip())).status).toBe(400);
  });

  it('the token table is closed to signed-in users', async () => {
    const admin = await adminClient();
    const { error, data } = await admin.from('activation_tokens').select('*');
    expect(error !== null || (data ?? []).length === 0).toBe(true);
  });
});
