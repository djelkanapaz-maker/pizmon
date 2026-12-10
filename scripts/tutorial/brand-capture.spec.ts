// Captures the app dressed in another company's brand, for a sales pitch, from the LOCAL stack.
// BRAND_CFG points at a JSON file: { name, domain, primary, accent, logo, logoDark?, djs: [{ name, photo?, bio? }],
// couple: [p1, p2], venue, city, out }. Image paths are local files, served to the browser under https://brand.assets/.
import { test, expect, type Page, type Locator } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { adminClient, activate, fn, sql, token, TEST_PASSWORD } from '../../tests/helpers/stack';

type Cfg = {
  name: string; domain: string; primary: string; accent: string; logo: string; logoDark?: string; skin?: 'dark' | 'light';
  djs: { name: string; photo?: string; bio?: string }[]; couple: [string, string]; venue: string; city: string; out: string;
};
const cfg: Cfg = JSON.parse(readFileSync(process.env.BRAND_CFG!, 'utf8'));
const OUT = cfg.out;
mkdirSync(OUT, { recursive: true });
const PORT = new URL(process.env.E2E_BASE_URL ?? 'http://localhost:3000').port || '3000';
const HOST = `http://${cfg.domain}:${PORT}`;
const asset = (f?: string) => (f ? `https://brand.assets/${basename(f)}` : null);
const files = new Map<string, string>();
for (const f of [cfg.logo, cfg.logoDark, ...cfg.djs.map((d) => d.photo)]) if (f) files.set(basename(f), f);

type Shot = { id: string; file: string; kind: 'mobile' | 'desktop'; vw: number; vh: number };
const shots: Shot[] = [];
const failures: string[] = [];
const settle = (p: Page) => p.waitForLoadState('networkidle').catch(() => undefined);
async function snap(page: Page, id: string, focus?: Locator, kind: Shot['kind'] = 'mobile') {
  await page.waitForTimeout(600);
  await page.addStyleTag({ content: 'div[aria-live="polite"].fixed{display:none!important} nextjs-portal{display:none!important} .splash{display:none!important}' }).catch(() => undefined);
  if (focus) { await focus.first().scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => undefined); await page.waitForTimeout(300); }
  const file = `${OUT}/${id}.png`;
  await page.screenshot({ path: file });
  const vp = page.viewportSize()!;
  shots.push({ id, file, kind, vw: vp.width, vh: vp.height });
}
async function step(name: string, f: () => Promise<void>) {
  try { await f(); } catch (e) { failures.push(`${name}: ${(e as Error).message.split('\n')[0]}`); }
}
// album covers can't load offline: a stand-in in the brand's own colours
function art(url: string) {
  let h = 0; for (const ch of url) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pal = [[cfg.accent, '#1c1c1c'], ['#2a2a2a', cfg.accent], ['#3a3a3a', '#111111'], [cfg.accent, '#6b3000'], ['#e9e3da', cfg.accent]];
  const [a, b] = pal[h % pal.length];
  const r = 20 + (h % 50);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="150" cy="150" r="${70 + r}" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2"/><circle cx="150" cy="150" r="${30 + r / 3}" fill="#fff" fill-opacity=".16"/></svg>`;
}
async function prep(ctx: import('@playwright/test').BrowserContext) {
  await ctx.route(/spotifycdn\.com|scdn\.co|i\.ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: art(r.request().url()) }));
  await ctx.route('https://brand.assets/**', (r) => {
    const f = files.get(r.request().url().split('/').pop() ?? '');
    return f ? r.fulfill({ status: 200, contentType: f.endsWith('.png') ? 'image/png' : 'image/jpeg', body: readFileSync(f) }) : r.fulfill({ status: 404 });
  });
  await ctx.addCookies([{ name: 'paskol_skin', value: cfg.skin ?? 'dark', domain: cfg.domain, path: '/' }]);
}

test.setTimeout(1_500_000);
test.use({ actionTimeout: 10_000, navigationTimeout: 30_000 });

test('brand pitch capture', async ({ browser }) => {
  const platform = await adminClient();
  await sql(`insert into public.platform_admins (user_id) select id from auth.users where email = 'admin@wmc.test' on conflict do nothing`);
  // the template company gets the demo library first, so the new company starts with it
  await sql(readFileSync('scripts/tutorial/demo-library.sql', 'utf8')).catch((e) => failures.push('library: ' + e.message));
  await sql(readFileSync('scripts/tutorial/demo-playlists.sql', 'utf8')).catch((e) => failures.push('playlists: ' + e.message));
  await sql(`update public.companies set custom_domain = null where custom_domain = $1`, [cfg.domain]);

  const adminEmail = `office-${Date.now() % 100000}@brand.test`;
  const co = await fn('create_company', { brand_name: cfg.name, admin_email: adminEmail, dj_name: cfg.djs[0].name, custom_domain: cfg.domain,
    color_primary: cfg.primary, color_accent: cfg.accent, logo_url: asset(cfg.logo), logo_dark_url: asset(cfg.logoDark ?? cfg.logo) }, await token(platform));
  expect(co.status).toBe(200);
  const companyId = co.body.company_id as string;
  const officeClient = await activate(co.body.activation_link as string);
  await sql(`update public.radio_stations set name = $2 where company_id = $1 and is_primary`, [companyId, `הרדיו של ${cfg.name}`]).catch(() => undefined);

  // the DJ team (the first one already exists), with photos and a short bio
  for (const [i, d] of cfg.djs.entries()) {
    if (i === 0) await sql(`update public.djs set photo_url = $3, bio_he = $4, sort_order = 0 where company_id = $1 and display_name = $2`, [companyId, d.name, asset(d.photo), d.bio ?? null]);
    else await sql(`insert into public.djs (company_id, display_name, slug, photo_url, bio_he, kind, sort_order) values ($1, $2, $3, $4, $5, 'dj', $6)`,
      [companyId, d.name, d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), asset(d.photo), d.bio ?? null, i]);
  }
  const [dj0] = await sql<{ id: string }>(`select id from public.djs where company_id = $1 and display_name = $2`, [companyId, cfg.djs[0].name]);
  const link = await fn('link_dj_account', { dj_id: dj0.id, email: `dj-${Date.now() % 100000}@brand.test` }, await token(officeClient));
  if (link.status === 200) await activate(link.body.activation_link);
  await sql(`insert into private.google_connections (dj_id, token_cipher, google_email) values ($1, 'fake', 'dj@brand.test') on conflict (dj_id) do nothing`, [dj0.id]).catch((e) => failures.push('google: ' + e.message));
  await sql(`insert into public.content_items (company_id, kind, title, creator_dj_id, status, is_featured, published_at, media_url)
    select $1, 'mix', t, $2, 'published', true, now() - (o || ' days')::interval, 'https://example.com/mix.mp3'
    from (values ($3::text, 1), ($4::text, 2)) v(t, o)`, [companyId, dj0.id, `WEDDING DANCEFLOOR 2026 - MIXED BY ${cfg.djs[0].name.toUpperCase()}`, `${cfg.name.toUpperCase()} - SUMMER SESSIONS`]).catch((e) => failures.push('mixes: ' + e.message));

  const wedding = new Date(Date.now() + 41 * 86_400_000).toISOString().slice(0, 10);
  const created = await fn('create_couple', {
    company_id: companyId, partner_one_name: cfg.couple[0], partner_two_name: cfg.couple[1], email: `couple-${Date.now() % 100000}@brand.test`,
    wedding_date: wedding, venue_name: cfg.venue, venue_city: cfg.city, guest_count: 380, locale: 'he', dj_id: dj0.id,
  }, await token(officeClient));
  expect(created.status).toBe(200);
  const eventId = created.body.event_id as string;
  await sql(`update public.dj_assignments set status = 'confirmed' where event_id = $1`, [eventId]).catch(() => undefined);

  // ── the couple, on the company's own address ──
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'he-IL', baseURL: HOST });
  await prep(ctx);
  const c = await ctx.newPage();
  await step('login', async () => { await c.goto('/login'); await settle(c); await snap(c, 'c01-login'); });
  const act = new URL(created.body.activation_link as string);
  await c.goto(`${HOST}${act.pathname}${act.search}${act.hash}`); await settle(c);
  await c.waitForURL('**/activate/start?**').catch(() => undefined); await settle(c);
  await c.getByRole('button', { name: 'המשך לבחירת סיסמה' }).click();
  await c.waitForURL('**/activate'); await settle(c);
  await c.locator('#password').fill(TEST_PASSWORD);
  await c.locator('#confirm').fill(TEST_PASSWORD);
  await c.locator('form button[type=submit]').click();
  await c.waitForURL((u) => !u.pathname.startsWith('/activate')); await settle(c);

  await step('onboarding', async () => {
    await c.getByRole('radio', { name: (cfg.skin ?? 'dark') === 'dark' ? /כהה/ : /בהיר/ }).click().catch(() => undefined);
    await c.waitForTimeout(1200);
    await snap(c, 'c02-welcome');
    await c.getByRole('button', { name: 'מתחילים' }).click(); await settle(c);
    const ok = c.getByRole('button', { name: /אישור הדיג/ });
    if (await ok.isVisible().catch(() => false)) { await ok.click(); await settle(c); }
    await c.getByText('הדיג׳יי שלכם מאושר').first().waitFor({ timeout: 8000 }).catch(() => undefined);
    await snap(c, 'c03-dj');
    await c.getByRole('button', { name: 'המשך', exact: true }).click(); await settle(c);
    await c.locator('#cultural').fill('חצי מהאורחים ממשפחה מרוקאית, ואנחנו מאוד אוהבים האוס ודיסקו.');
    await c.getByRole('button', { name: 'כניסה לסביבה שלנו' }).click();
    await c.waitForURL('**/home'); await settle(c);
  });
  const later = async () => {
    const l = c.getByRole('button', { name: 'אחר כך' });
    if (await l.first().isVisible({ timeout: 2500 }).catch(() => false)) { await l.first().click(); await c.waitForTimeout(500); }
  };

  await step('questionnaire', async () => {
    await c.goto('/wedding/questionnaire/personality'); await settle(c);
    for (const g of ['האוס', 'דיסקו ופאנק', 'פופ ישראלי', 'מזרחית וים תיכונית']) await c.getByRole('button', { name: g, exact: true }).first().click().catch(() => undefined);
    await c.waitForTimeout(800);
    await snap(c, 'c10-genres');
  });
  await step('moments', async () => {
    await c.goto('/wedding/moments'); await settle(c);
    await snap(c, 'c05-moments');
    await c.goto('/wedding/moments/chuppah-entrance'); await settle(c);
    await snap(c, 'c06-chuppah');
    await c.getByRole('button', { name: 'שני שירים: לחתן ולכלה' }).first().click(); await settle(c); await c.waitForTimeout(800);
    await c.getByRole('button', { name: 'בחירה', exact: true }).first().click();
    await c.getByRole('dialog').getByRole('button', { name: 'לחתן' }).click(); await settle(c); await c.waitForTimeout(1500);
    await c.getByRole('button', { name: 'בחירה', exact: true }).nth(1).click();
    await c.getByRole('dialog').getByRole('button', { name: 'לכלה' }).click(); await settle(c); await c.waitForTimeout(1500);
    await c.evaluate(() => window.scrollTo(0, 0));
    await snap(c, 'c07-chosen');
  });
  await step('library', async () => {
    await c.goto('/discover'); await settle(c);
    await snap(c, 'c08-library');
    await c.getByRole('link', { name: /קבלת פנים ישראלי/ }).first().click(); await settle(c);
    const plus = c.getByRole('button', { name: /הוספה לפלייליסט שלנו:/ });
    for (let i = 0; i < 3; i++) { await plus.nth(0).click(); await c.waitForTimeout(800); }
    await c.evaluate(() => window.scrollTo(0, 0));
    await snap(c, 'c09-collection');
    await c.goto('/discover'); await settle(c);
    await c.getByRole('link', { name: /Top Dancefloor Hits/ }).first().click(); await settle(c);
    for (let i = 0; i < 4; i++) { await c.getByRole('button', { name: /הוספה לפלייליסט שלנו:/ }).nth(0).click(); await c.waitForTimeout(800); }
  });
  await step('playlist', async () => { await c.goto('/wedding/playlists'); await settle(c); await snap(c, 'c11-playlist'); });
  await step('recommendation', async () => {
    const [t] = await sql<{ id: string }>(`select id from public.music_tracks where company_id = $1 and title ilike '%September%' limit 1`, [companyId]);
    const [dj] = await sql<{ user_id: string }>(`select user_id from public.djs where id = $1`, [dj0.id]);
    if (t && dj?.user_id) await sql(`insert into public.dj_recommendations (event_id, dj_id, track_id, message, created_by) values ($1, $2, $3, 'מושלם לקבלת הפנים!', $4)`, [eventId, dj0.id, t.id, dj.user_id]);
    await c.goto('/wedding/recommendations'); await settle(c);
    await snap(c, 'c12-recs');
  });
  await step('meeting', async () => {
    await c.goto('/wedding/meeting'); await settle(c);
    await snap(c, 'c13-meeting-0');
    const free = c.locator('[role=grid] button:not([disabled])');
    if (!(await free.first().isVisible({ timeout: 4000 }).catch(() => false))) { await c.getByRole('button', { name: 'החודש הבא' }).click().catch(() => undefined); await settle(c); }
    await free.first().waitFor({ timeout: 8000 }); await free.last().click(); await c.waitForTimeout(700);
    await snap(c, 'c13-meeting', c.getByRole('button', { name: /^1[0-9]:[03]0$/ }).first());
  });
  await step('brief', async () => {
    await c.goto('/wedding/brief'); await settle(c);
    await snap(c, 'c14-brief');
  });
  await step('radio', async () => { await c.goto('/radio'); await settle(c); await snap(c, 'c15-radio'); });
  await step('home', async () => {
    await c.goto('/home'); await settle(c); await c.waitForTimeout(1500); await later();
    await c.evaluate(() => window.scrollTo(0, 0));
    await snap(c, 'c04-home');
    await c.mouse.wheel(0, 650); await c.waitForTimeout(600);
    await snap(c, 'c04-home-2');
  });

  // ── the office (company admin), desktop ──
  await step('office', async () => {
    const actx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'he-IL', baseURL: HOST });
    await prep(actx);
    const a = await actx.newPage();
    await a.goto('/login'); await settle(a);
    await a.locator('#email').fill(adminEmail);
    await a.locator('#password').fill(TEST_PASSWORD);
    await a.locator('form button[type=submit]').click();
    await a.waitForURL('**/admin**'); await settle(a);
    await snap(a, 'a01-overview', undefined, 'desktop');
    for (const [p, id] of [['/admin/couples', 'a02-couples'], [`/admin/couples/${eventId}`, 'a03-couple'], ['/admin/djs', 'a04-djs'],
      ['/admin/playlists', 'a05-playlists'], ['/admin/moments', 'a06-moments'], ['/admin/catalog', 'a07-catalog'], ['/admin/leads', 'a08-leads']] as const) {
      await a.goto(p); await settle(a); await snap(a, id, undefined, 'desktop');
    }
    await actx.close();
  });

  writeFileSync(`${OUT}.json`, JSON.stringify(shots, null, 1));
  writeFileSync(`${OUT}-failures.txt`, failures.join('\n'));
});
