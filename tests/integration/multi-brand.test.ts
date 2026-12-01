// The platform owner opens companies, each with its own admin, content, brand and web address.
import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { activate, adminClient, anonClient, COMPANY_ID, fn, signIn, sql, TEST_PASSWORD, token, uniq } from '../helpers/stack';

const host = () => `co-${randomUUID().slice(0, 8)}.example.com`;

async function platformAdmin() {
  const a = await adminClient();
  await sql(`insert into public.platform_admins (user_id) select id from auth.users where email = 'admin@wmc.test' on conflict do nothing`);
  return a;
}

describe('multi-brand companies', () => {
  it('only the platform owner opens a company; it starts with its own copy of the content', async () => {
    const owner = await platformAdmin();
    const adminEmail = uniq('co-admin');
    const domain = host();
    // a plain company admin may not
    await sql(`delete from public.platform_admins where user_id = (select id from auth.users where email = 'admin@wmc.test')`);
    expect((await fn('create_company', { brand_name: 'X', admin_email: uniq('x') }, await token(owner))).status).toBe(403);
    await sql(`insert into public.platform_admins (user_id) select id from auth.users where email = 'admin@wmc.test'`);

    const r = await fn('create_company', { brand_name: 'Sound Pro', admin_email: adminEmail, dj_name: 'DJ Noam', custom_domain: domain,
      color_primary: '#0b3d5c', color_accent: '#e07a2f' }, await token(owner));
    expect(r.status).toBe(200);
    const id = r.body.company_id as string;
    const [counts] = await sql<{ tracks: string; src: string; moments: string; playlists: string; djs: string }>(`select
      (select count(*) from music_tracks where company_id = $1) tracks,
      (select count(*) from music_tracks where company_id = $2 and added_by_event is null) src,
      (select count(*) from wedding_moments where company_id = $1) moments,
      (select count(*) from playlists where company_id = $1 and kind = 'editorial') playlists,
      (select count(*) from djs where company_id = $1) djs`, [id, COMPANY_ID]);
    expect(counts.tracks).toBe(counts.src);
    expect(Number(counts.moments)).toBeGreaterThan(0);
    expect(Number(counts.djs)).toBe(1);

    // its admin signs in and sees only their own company
    const admin = await activate(r.body.activation_link as string);
    const { data: cos } = await admin.from('companies').select('id');
    expect((cos ?? []).map((c) => c.id)).toEqual([id]);
    expect((await admin.rpc('platform_companies')).error).not.toBeNull();
    // and cannot move the company to another web address
    expect((await admin.from('companies').update({ custom_domain: host() }).eq('id', id)).error).not.toBeNull();
    // but the platform owner can
    expect((await owner.from('companies').update({ color_accent: '#112233' }).eq('id', id)).error).toBeNull();

    // the brand of its address, for visitors who are not signed in
    const { data: brand } = await anonClient().rpc('brand_for_host', { p_host: `www.${domain}` }).single();
    expect(brand).toMatchObject({ id, brand_name: 'Sound Pro', color_primary: '#0b3d5c' });
    const { data: other } = await anonClient().rpc('brand_for_host', { p_host: 'unknown.example.org' }).single();
    expect((other as { slug: string }).slug).toBe('pizmon');

    // a couple who signs up on the company's address joins that company
    const email = uniq('co-couple');
    const s = await fn('self_signup', { email, password: TEST_PASSWORD, partner_one_name: 'שירה', partner_two_name: 'עידו', phone: '050-7654321',
      wedding_date: '2027-08-01', venue_name: 'גן', has_dj: false, contact_consent: true, host: domain }, undefined, { 'x-forwarded-for': `10.9.${Math.floor(Math.random() * 250)}.1` });
    expect(s.status).toBe(200);
    const [ev] = await sql<{ company_id: string }>('select company_id from wedding_events where id = $1', [s.body.event_id]);
    expect(ev.company_id).toBe(id);
    // its admin approves, the couple signs in
    expect((await fn('approve_signup', { event_id: s.body.event_id }, await token(admin))).status).toBe(200);
    await signIn(email);
  });
});
