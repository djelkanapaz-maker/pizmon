// admin-users — the only place the service-role key is used.
// Creates couple / DJ accounts and returns activation links.
// Every action except `bootstrap` and the public `self_signup`, `password_reset` and `activation_*` requires the caller to be an admin of the target company.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ENV_APP_URL = Deno.env.get('APP_URL');

/** Activation links point at the company's configured app URL (companies.app_url), else the APP_URL secret. */
async function appUrlFor(companyId: string) {
  const { data } = await admin.from('companies').select('app_url, custom_domain').eq('id', companyId).maybeSingle();
  // a company on its own web address gets its links there too
  const own = data?.custom_domain ? `https://${data.custom_domain as string}` : null;
  return ((data?.app_url as string | null) ?? own ?? ENV_APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
}
/** The name a company's emails go out under: its own brand when it has one (its own logo), else פסקול. */
async function brandNameFor(companyId: string) {
  const { data } = await admin.from('companies').select('brand_name, logo_url').eq('id', companyId).maybeSingle();
  return data?.logo_url ? String(data.brand_name) : 'פסקול';
}
const BOOTSTRAP_SECRET = Deno.env.get('BOOTSTRAP_SECRET');
const SIGNUP_SECRET = Deno.env.get('SIGNUP_SECRET');
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const EMAIL_FROM = Deno.env.get('EMAIL_FROM');
/** self sign-ups wait for an admin's approval before they can sign in (SELF_SIGNUP_APPROVAL=off turns it off) */
const APPROVAL = (Deno.env.get('SELF_SIGNUP_APPROVAL') ?? 'on') !== 'off';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-bootstrap-secret, x-signup-secret, x-client-ip',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) { super(message ?? code); }
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

// ── validation helpers (deliberately tiny; inputs are also constrained by DB checks) ──
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function str(v: unknown, field: string, { required = false, max = 200 } = {}): string | null {
  if (v === undefined || v === null || v === '') {
    if (required) throw new HttpError(400, 'invalid_input', `${field} is required`);
    return null;
  }
  if (typeof v !== 'string' || v.trim().length > max) throw new HttpError(400, 'invalid_input', `${field} is invalid`);
  return v.trim();
}
function email(v: unknown, required = true): string | null {
  const e = str(v, 'email', { required, max: 254 });
  if (e && !EMAIL_RE.test(e)) throw new HttpError(400, 'invalid_input', 'email is invalid');
  return e?.toLowerCase() ?? null;
}
function uuid(v: unknown, field: string, required = true): string | null {
  const s = str(v, field, { required, max: 36 });
  if (s && !/^[0-9a-f-]{36}$/i.test(s)) throw new HttpError(400, 'invalid_input', `${field} is invalid`);
  return s;
}

async function requireAdmin(req: Request, companyId: string) {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'unauthenticated');
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'unauthenticated');
  const { data: m } = await admin.from('company_members').select('role')
    .eq('company_id', companyId).eq('user_id', data.user.id).maybeSingle();
  if (m?.role !== 'admin') throw new HttpError(403, 'admin_only');
  // a client acting as the caller, so RPCs keep their own permission checks
  const asCaller = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { user: data.user, asCaller };
}

async function requirePlatformAdmin(req: Request) {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'unauthenticated');
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'unauthenticated');
  const { data: pa } = await admin.from('platform_admins').select('user_id').eq('user_id', data.user.id).maybeSingle();
  if (!pa) throw new HttpError(403, 'platform_only');
  return data.user;
}

async function findUserByEmail(e: string) {
  // profiles mirrors auth.users emails (trigger on insert)
  const { data } = await admin.from('profiles').select('id').eq('email', e).maybeSingle();
  if (!data) return null;
  const { data: u } = await admin.auth.admin.getUserById(data.id);
  return u.user ?? null;
}

/** sha256 hex of an activation token */
async function sha256(t: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}

/**
 * Returns an activation link for a new or existing user.
 * The link carries our own random token (not a Supabase Auth email token): it does not expire, a newer link
 * doesn't cancel an older one, and link previews can't spend it. It is spent only when a password is chosen with it.
 */
async function activationLink(companyId: string, e: string, meta: Record<string, unknown>) {
  const APP_URL = await appUrlFor(companyId);
  const existing = await findUserByEmail(e);
  let userId = existing?.id;
  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({ email: e, email_confirm: true, user_metadata: meta });
    if (error || !data.user) throw new HttpError(500, 'link_failed', error?.message);
    userId = data.user.id;
  }
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...raw)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const { error } = await admin.from('activation_tokens').insert({ token_hash: await sha256(token), user_id: userId, company_id: companyId });
  if (error) throw new HttpError(500, 'link_failed', error.message);
  const link = `${APP_URL}/activate/start?t=${token}`;
  return { userId, link, type: existing ? 'recovery' : 'invite', isNew: !existing };
}

/** The open activation token for `t`, with its user (null: no such link, or already used, or a blocked login). */
async function openToken(t: unknown) {
  const s = str(t, 't', { required: true, max: 100 })!;
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(s)) return { state: 'invalid' as const };
  const { data } = await admin.from('activation_tokens').select('token_hash, user_id, used_at').eq('token_hash', await sha256(s)).maybeSingle();
  if (!data) return { state: 'invalid' as const };
  const { data: u } = await admin.auth.admin.getUserById(data.user_id as string);
  if (!u.user?.email) return { state: 'invalid' as const };
  if (data.used_at) return { state: 'used' as const, email: u.user.email };
  // a self sign-up still waiting for approval can't activate yet
  if (u.user.banned_until && Date.parse(u.user.banned_until) > Date.now()) return { state: 'pending' as const, email: u.user.email };
  return { state: 'ready' as const, email: u.user.email, userId: u.user.id, hash: data.token_hash as string };
}
/** activation_peek / activation_redeem attempts per IP in the last hour */
const tokenHits = new Map<string, number[]>();

async function maybeEmail(to: string, subject: string, html: string, fromName?: string) {
  if (!RESEND_API_KEY || !EMAIL_FROM) return { sent: false, reason: 'email_not_configured' };
  // a company with its own brand sends under its own name (same address)
  const address = EMAIL_FROM.match(/<([^>]+)>/)?.[1] ?? EMAIL_FROM;
  const from = fromName ? `${fromName.replace(/[<>"]/g, '')} <${address}>` : EMAIL_FROM;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to, subject, html }),
  });
  return r.ok ? { sent: true } : { sent: false, reason: `email_failed_${r.status}` };
}

async function ensureMembership(db: SupabaseClient, companyId: string, userId: string, role: 'admin' | 'dj' | 'couple') {
  const { data: existing } = await db.from('company_members').select('role').eq('company_id', companyId).eq('user_id', userId).maybeSingle();
  if (existing && existing.role !== role) throw new HttpError(409, 'role_conflict', `user is already a ${existing.role} in this company`);
  if (!existing) {
    const { error } = await db.from('company_members').insert({ company_id: companyId, user_id: userId, role });
    if (error) throw new HttpError(500, 'membership_failed', error.message);
  }
}

/**
 * After a user left a couple: delete the auth user if they were only a couple login here
 * (not in any other wedding, not staff anywhere). Otherwise just drop their couple membership.
 * Returns true when the login was deleted.
 */
async function removeCoupleLogin(companyId: string, userId: string) {
  const { count: otherEvents } = await admin.from('couple_members').select('*', { count: 'exact', head: true }).eq('user_id', userId);
  const { data: roles } = await admin.from('company_members').select('company_id, role').eq('user_id', userId);
  const staff = (roles ?? []).some((r) => r.role !== 'couple');
  if ((otherEvents ?? 0) > 0) return false;
  if (staff) {
    await admin.from('company_members').delete().eq('company_id', companyId).eq('user_id', userId).eq('role', 'couple');
    return false;
  }
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) throw new HttpError(500, 'delete_user_failed', error.message);
  return true;
}

/** The account-activation email, in the couple's language and under the company's own name. */
function inviteMail(name: string, link: string, brand: string, en: boolean, staff = false) {
  const n = name.replace(/[<>&]/g, '');
  const b = brand.replace(/[<>&]/g, '');
  const subject = en ? (staff ? `Your ${b} account` : `Your wedding music space at ${b} is ready`) : (staff ? `החשבון שלכם ב${b}` : `סביבת המוזיקה של החתונה שלכם ב${b} מוכנה`);
  const hi = n ? (en ? `Hi ${n},` : `היי ${n},`) : (en ? 'Hi,' : 'היי,');
  const body = en
    ? (staff ? 'Here is your link to sign in and choose a password.' : 'Everything for planning the music of your wedding is waiting for you: songs for every moment, the music library, and your DJ. Choose a password to get started.')
    : (staff ? 'זה הקישור שלכם לכניסה ולבחירת סיסמה.' : 'כל מה שצריך כדי לתכנן את המוזיקה של החתונה מחכה לכם: שיר לכל רגע, מאגר המוזיקה והדיג׳יי שלכם. בחרו סיסמה ומתחילים.');
  const cta = en ? 'Activate my account' : 'הפעלת החשבון';
  const html = `<div dir="${en ? 'ltr' : 'rtl'}" style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#1f1f1f;max-width:520px">
<p>${hi}</p><p>${body}</p>
<p style="margin:28px 0"><a href="${link}" style="background:#1f1f1f;color:#ffffff;text-decoration:none;padding:12px 26px;border-radius:999px;display:inline-block;font-weight:bold">${cta}</a></p>
<p style="font-size:13px;color:#777">${en ? 'If the button doesn’t work, copy this link:' : 'אם הכפתור לא עובד, העתיקו את הקישור:'}<br><a href="${link}" style="color:#777;word-break:break-all">${link}</a></p>
<p>${b}</p></div>`;
  return { subject, html };
}

/** self_signup attempts per client IP in the last hour (per function instance; a light brake on abuse). */
const signupHits = new Map<string, number[]>();
/** password_reset requests per IP and per email in the last hour */
const resetHits = new Map<string, number[]>();
function brake(map: Map<string, number[]>, key: string, max: number) {
  const now = Date.now();
  const hits = (map.get(key) ?? []).filter((t) => now - t < 3_600_000);
  if (hits.length >= max) return false;
  map.set(key, [...hits, now]);
  return true;
}
/** the visitor's IP, as forwarded by the web app's server action (with the shared secret) or seen directly */
async function clientIp(req: Request) {
  const presented = req.headers.get('x-signup-secret') ?? '';
  const trusted = !!presented && (presented === SIGNUP_SECRET
    || (await admin.rpc('check_app_secret', { p_name: 'signup', p_secret: presented })).data === true);
  return (trusted && req.headers.get('x-client-ip')) || (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
}

// ── actions ──
type Body = Record<string, unknown>;
const actions: Record<string, (req: Request, b: Body) => Promise<unknown>> = {
  async bootstrap(req, b) {
    const slug = str(b.company_slug, 'company_slug', { required: true })!;
    const e = email(b.email)!;
    const { data: company } = await admin.from('companies').select('id').eq('slug', slug).maybeSingle();
    const presented = req.headers.get('x-bootstrap-secret') ?? '';
    if (!company || !presented) throw new HttpError(403, 'forbidden');
    // either the BOOTSTRAP_SECRET function secret, or a one-time token stored (hashed) in private.bootstrap_tokens
    const envOk = !!BOOTSTRAP_SECRET && presented === BOOTSTRAP_SECRET;
    const tokenOk = envOk ? false : (await admin.rpc('consume_bootstrap_token', { p_token: presented, p_company: company.id })).data === true;
    if (!envOk && !tokenOk) throw new HttpError(403, 'forbidden');
    const { count } = await admin.from('company_members').select('*', { count: 'exact', head: true })
      .eq('company_id', company.id).eq('role', 'admin');
    if ((count ?? 0) > 0) throw new HttpError(409, 'already_bootstrapped');
    const { userId, link } = await activationLink(company.id, e, { full_name: str(b.full_name, 'full_name') });
    await ensureMembership(admin, company.id, userId, 'admin');
    return { company_id: company.id, user_id: userId, activation_link: link };
  },

  async create_couple(req, b) {
    const companyId = uuid(b.company_id, 'company_id')!;
    const { user, asCaller } = await requireAdmin(req, companyId);
    const e = email(b.email)!;
    // the other partner's email (optional): a login of their own, invited together
    const e2 = email(b.email2, false);
    if (e2 && e2 === e) throw new HttpError(400, 'invalid_input', 'the two emails are the same');
    const p1 = str(b.partner_one_name, 'partner_one_name', { required: true, max: 80 })!;
    const p2 = str(b.partner_two_name, 'partner_two_name', { max: 80 });
    const guest = b.guest_count === undefined || b.guest_count === null || b.guest_count === '' ? null : Number(b.guest_count);
    if (guest !== null && (!Number.isInteger(guest) || guest < 1 || guest > 5000)) throw new HttpError(400, 'invalid_input', 'guest_count is invalid');
    const date = str(b.wedding_date, 'wedding_date', { max: 10 });
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'invalid_input', 'wedding_date is invalid');

    for (const addr of [e, e2]) {
      if (!addr) continue;
      const existing = await findUserByEmail(addr);
      if (!existing) continue;
      const { data: m } = await admin.from('company_members').select('role').eq('company_id', companyId).eq('user_id', existing.id).maybeSingle();
      if (m && m.role !== 'couple') throw new HttpError(409, 'role_conflict', `this email already belongs to a ${m.role}`);
      if (addr === e2) {
        const { data: other } = await admin.from('couple_members').select('event_id').eq('user_id', existing.id).limit(1).maybeSingle();
        if (other) throw new HttpError(409, 'already_in_other_event');
      }
    }
    const { data: ev, error } = await admin.from('wedding_events').insert({
      company_id: companyId, partner_one_name: p1,
      partner_two_name: p2,
      wedding_date: date, venue_name: str(b.venue_name, 'venue_name', { max: 120 }),
      venue_city: str(b.venue_city, 'venue_city', { max: 80 }), guest_count: guest,
      invite_email: e, created_by: user.id,
    }).select('id').single();
    if (error) throw new HttpError(400, 'create_failed', error.message);

    try {
      const { userId, link } = await activationLink(companyId, e, { full_name: p1, locale: b.locale === 'en' ? 'en' : 'he' });
      await ensureMembership(admin, companyId, userId, 'couple');
      const { error: cmErr } = await admin.from('couple_members').insert({ event_id: ev.id, user_id: userId });
      if (cmErr) throw new HttpError(500, 'membership_failed', cmErr.message);
      let second: { userId: string; link: string } | null = null;
      if (e2) {
        second = await activationLink(companyId, e2, { full_name: p2 ?? '', locale: b.locale === 'en' ? 'en' : 'he' });
        await ensureMembership(admin, companyId, second.userId, 'couple');
        const { error: cm2 } = await admin.from('couple_members').insert({ event_id: ev.id, user_id: second.userId });
        if (cm2) throw new HttpError(500, 'membership_failed', cm2.message);
      }

      let assignment = null;
      let djId = uuid(b.dj_id, 'dj_id', false);
      let confirm = false;
      if (!djId) {
        // a one-DJ business: every couple is that DJ's couple, confirmed from the start
        const { data: solo } = await admin.from('djs').select('id').eq('company_id', companyId).eq('is_active', true).eq('kind', 'dj').limit(2);
        if (solo?.length === 1) { djId = solo[0].id as string; confirm = true; }
      }
      if (djId) {
        const { data, error: aErr } = await asCaller.rpc('admin_assign_dj', { p_event: ev.id, p_dj: djId, p_confirm: confirm });
        if (aErr) throw new HttpError(400, 'assign_failed', aErr.message);
        assignment = data;
      }
      await admin.from('activity_events').insert({ company_id: companyId, event_id: ev.id, actor_id: user.id,
        type: 'couple_created', entity_type: 'wedding_event', entity_id: ev.id, staff_only: true, payload: {} });
      const brand = await brandNameFor(companyId);
      // each partner gets their own email with their own link (each chooses their own password)
      const mail = inviteMail(p1, link, brand, b.locale === 'en');
      const email_result = b.send_email ? await maybeEmail(e, mail.subject, mail.html, brand) : { sent: false, reason: 'not_requested' };
      let email_result_2 = null;
      if (second && e2) {
        const mail2 = inviteMail(p2 ?? '', second.link, brand, b.locale === 'en');
        email_result_2 = b.send_email ? await maybeEmail(e2, mail2.subject, mail2.html, brand) : { sent: false, reason: 'not_requested' };
      }
      return { event_id: ev.id, user_id: userId, activation_link: link, assignment, email: email_result,
        user_id_2: second?.userId ?? null, activation_link_2: second?.link ?? null, email_2: email_result_2 };
    } catch (err) {
      // keep the system consistent: no orphan event without a login
      await admin.from('wedding_events').delete().eq('id', ev.id);
      throw err;
    }
  },

  /**
   * Public: a couple signs up for free (paskol.app). Creates the login (password, no email round-trip),
   * a wedding with signup_source 'self' and its lead details, and tells the company's admins.
   */
  async self_signup(req, b) {
    if (typeof b.website === 'string' && b.website.trim()) throw new HttpError(400, 'invalid_input'); // honeypot
    // the web app's server action forwards the visitor's IP with the shared SIGNUP_SECRET; anyone else is keyed by their own IP
    const presented = req.headers.get('x-signup-secret') ?? '';
    const trusted = !!presented && (presented === SIGNUP_SECRET
      || (await admin.rpc('check_app_secret', { p_name: 'signup', p_secret: presented })).data === true);
    const ip = (trusted && req.headers.get('x-client-ip')) || (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
    const now = Date.now();
    const hits = (signupHits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
    const all = (signupHits.get('*') ?? []).filter((t) => now - t < 3_600_000);
    if (hits.length >= 6 || all.length >= 300) throw new HttpError(429, 'rate_limited');
    signupHits.set(ip, [...hits, now]);
    signupHits.set('*', [...all, now]);

    // the company whose web address the couple signed up on, else the platform's own
    const host = typeof b.host === 'string' ? b.host.toLowerCase().split(':')[0].replace(/^www\./, '').slice(0, 253) : '';
    const { data: byHost } = host ? await admin.from('companies').select('id').eq('custom_domain', host).maybeSingle() : { data: null };
    const slug = Deno.env.get('SELF_SIGNUP_COMPANY') ?? 'pizmon';
    const { data: company } = byHost ? { data: byHost } : await admin.from('companies').select('id').eq('slug', slug).maybeSingle();
    if (!company) throw new HttpError(503, 'signup_closed');
    const e = email(b.email)!;
    const password = typeof b.password === 'string' ? b.password : '';
    if (password.length < 8 || password.length > 72) throw new HttpError(400, 'invalid_input', 'password is invalid');
    const p1 = str(b.partner_one_name, 'partner_one_name', { required: true, max: 80 })!;
    const phone = str(b.phone, 'phone', { required: true, max: 20 })!;
    if (!/^\+?[0-9 ()-]{7,20}$/.test(phone)) throw new HttpError(400, 'invalid_input', 'phone is invalid');
    const date = str(b.wedding_date, 'wedding_date', { max: 10 });
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'invalid_input', 'wedding_date is invalid');
    const guest = b.guest_count === undefined || b.guest_count === null || b.guest_count === '' ? null : Number(b.guest_count);
    if (guest !== null && (!Number.isInteger(guest) || guest < 1 || guest > 5000)) throw new HttpError(400, 'invalid_input', 'guest_count is invalid');
    if (typeof b.has_dj !== 'boolean') throw new HttpError(400, 'invalid_input', 'has_dj is required');
    if (await findUserByEmail(e)) throw new HttpError(409, 'email_exists');

    const { data: created, error: uErr } = await admin.auth.admin.createUser({
      email: e, password, email_confirm: true, user_metadata: { full_name: p1, locale: b.locale === 'en' ? 'en' : 'he' },
      // no sign-in until the admin approves the couple (approve_signup lifts this)
      ...(APPROVAL ? { ban_duration: '876000h' } : {}),
    });
    if (uErr || !created.user) throw new HttpError(uErr?.status === 422 ? 409 : 500, uErr?.status === 422 ? 'email_exists' : 'signup_failed', uErr?.message);
    const userId = created.user.id;
    const { data: ev, error } = await admin.from('wedding_events').insert({
      company_id: company.id, partner_one_name: p1,
      partner_two_name: str(b.partner_two_name, 'partner_two_name', { max: 80 }),
      wedding_date: date, venue_name: str(b.venue_name, 'venue_name', { max: 120 }),
      venue_city: str(b.venue_city, 'venue_city', { max: 80 }), guest_count: guest,
      invite_email: e, created_by: userId, signup_source: 'self', phone,
      has_dj: b.has_dj, other_dj_name: b.has_dj ? str(b.other_dj_name, 'other_dj_name', { max: 120 }) : null,
      contact_consent: b.contact_consent === true, access_pending: APPROVAL,
    }).select('id').single();
    if (error) { await admin.auth.admin.deleteUser(userId); throw new HttpError(400, 'create_failed', error.message); }
    try {
      await ensureMembership(admin, company.id, userId, 'couple');
      const { error: cmErr } = await admin.from('couple_members').insert({ event_id: ev.id, user_id: userId });
      if (cmErr) throw new HttpError(500, 'membership_failed', cmErr.message);
      const { error: lErr } = await admin.from('event_leads').insert({ event_id: ev.id, company_id: company.id, status: 'new',
        source: typeof b.source === 'string' ? b.source.replace(/[^\w .:/-]/g, '').slice(0, 120) || null : null });
      if (lErr) throw new HttpError(500, 'lead_failed', lErr.message);
    } catch (err) {
      await admin.from('wedding_events').delete().eq('id', ev.id);
      await admin.auth.admin.deleteUser(userId);
      throw err;
    }
    await admin.from('activity_events').insert({ company_id: company.id, event_id: ev.id, actor_id: userId,
      type: 'couple_self_signup', entity_type: 'wedding_event', entity_id: ev.id, staff_only: true, payload: { has_dj: b.has_dj } });
    const { data: admins } = await admin.from('company_members').select('user_id').eq('company_id', company.id).eq('role', 'admin');
    const names = [p1, str(b.partner_two_name, 'partner_two_name', { max: 80 })].filter(Boolean).join(' & ');
    const noDj = b.has_dj ? '' : ' · עוד לא סגרו DJ';
    await admin.from('notifications').insert((admins ?? []).map((a: { user_id: string }) => ({
      user_id: a.user_id, company_id: company.id, event_id: ev.id, type: APPROVAL ? 'signup_pending' : 'lead_new',
      title_he: APPROVAL ? `הרשמה חדשה ממתינה לאישור: ${names}${noDj}` : `ליד חדש: ${names}${noDj}`,
      title_en: APPROVAL ? `New sign-up waiting for approval: ${names}` : `New lead: ${names}${b.has_dj ? '' : ' · no DJ yet'}`,
      link: APPROVAL ? '/admin/leads?f=pending' : '/admin/leads',
    })));
    if (APPROVAL) {
      const APP_URL = await appUrlFor(company.id);
      // and an email to each admin, when email is configured
      const esc = (v: unknown) => String(v ?? '').replace(/[<>&]/g, '');
      const brandName = await brandNameFor(company.id);
      const html = `<div dir="rtl" style="font-family:Arial,sans-serif"><p><b>הרשמה חדשה ל${esc(brandName)} ממתינה לאישור</b></p>
        <p>${esc(names)}<br>טלפון: ${esc(phone)}<br>אימייל: ${esc(e)}<br>תאריך: ${esc(date ?? 'עוד לא נקבע')}${b.venue_name ? `<br>מקום: ${esc(b.venue_name)}` : ''}<br>דיג׳יי: ${b.has_dj ? esc(b.other_dj_name ?? 'יש') : 'עוד לא סגרו'}</p>
        <p><a href="${APP_URL}/admin/leads?f=pending">לאישור או דחייה</a></p></div>`;
      for (const a of admins ?? []) {
        const { data: u } = await admin.auth.admin.getUserById((a as { user_id: string }).user_id);
        if (u?.user?.email) await maybeEmail(u.user.email, `הרשמה חדשה ממתינה לאישור: ${names}`, html, brandName);
      }
    }
    return { event_id: ev.id };
  },

  /**
   * Public: "forgot password". Sends our own reset link (token_hash → /auth/confirm → a button → choose a password),
   * which works in any browser the email is opened in and survives link previews. Same answer whether or not
   * the email exists. When email sending isn't configured, says so and the web app falls back to Supabase's own email.
   */
  async password_reset(req, b) {
    if (!RESEND_API_KEY || !EMAIL_FROM) return { fallback: true };
    const e = email(b.email)!;
    const ip = await clientIp(req);
    if (!brake(resetHits, `ip:${ip}`, 10) || !brake(resetHits, `e:${e}`, 3)) throw new HttpError(429, 'rate_limited');
    const user = await findUserByEmail(e);
    // no account, or a sign-up still waiting for approval: answer the same, send nothing
    if (!user || (user.banned_until && Date.parse(user.banned_until) > Date.now())) return { ok: true };
    const { data: m } = await admin.from('company_members').select('company_id').eq('user_id', user.id).limit(1).maybeSingle();
    const companyId = (m?.company_id as string | undefined) ?? (await admin.from('companies').select('id').eq('slug', Deno.env.get('SELF_SIGNUP_COMPANY') ?? 'pizmon').maybeSingle()).data?.id;
    if (!companyId) return { ok: true };
    const { link } = await activationLink(companyId, e, {});
    const name = String(user.user_metadata?.full_name ?? '').replace(/[<>&]/g, '');
    const he = user.user_metadata?.locale !== 'en';
    const brandName = (await brandNameFor(companyId)).replace(/[<>&]/g, '');
    const brandEn = brandName === 'פסקול' ? 'Paskol' : brandName;
    const r = await maybeEmail(e, he ? `איפוס סיסמה ל${brandName}` : `Reset your ${brandEn} password`, he
      ? `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:16px"><p>היי${name ? ` ${name}` : ''},</p><p>ביקשתם לאפס את הסיסמה ל${brandName}. לחצו על הכפתור כדי לבחור סיסמה חדשה:</p>
         <p><a href="${link}" style="display:inline-block;background:#1f1f1f;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">בחירת סיסמה חדשה</a></p>
         <p style="color:#777;font-size:13px">אם לא ביקשתם, אפשר להתעלם מההודעה הזאת.</p></div>`
      : `<p>Hi${name ? ` ${name}` : ''},</p><p>You asked to reset your ${brandEn} password. Choose a new one here:</p><p><a href="${link}">${link}</a></p><p>If you didn't ask, ignore this email.</p>`, brandName);
    return r.sent ? { ok: true } : { fallback: true };
  },

  /** Lets a self-signed-up couple in: lifts the sign-in block on their logins and tells them. */
  async approve_signup(req, b) {
    const eventId = uuid(b.event_id, 'event_id')!;
    const { data: ev } = await admin.from('wedding_events').select('id, company_id, partner_one_name, invite_email, access_pending').eq('id', eventId).maybeSingle();
    if (!ev) throw new HttpError(404, 'event_not_found');
    const { user } = await requireAdmin(req, ev.company_id);
    const { data: members } = await admin.from('couple_members').select('user_id').eq('event_id', eventId);
    for (const mbr of members ?? []) {
      const { error } = await admin.auth.admin.updateUserById(mbr.user_id as string, { ban_duration: 'none' });
      if (error) throw new HttpError(500, 'approve_failed', error.message);
    }
    await admin.from('wedding_events').update({ access_pending: false }).eq('id', eventId);
    await admin.from('activity_events').insert({ company_id: ev.company_id, event_id: eventId, actor_id: user.id,
      type: 'couple_approved', entity_type: 'wedding_event', entity_id: eventId, staff_only: true, payload: {} });
    const APP_URL = await appUrlFor(ev.company_id);
    const name = String(ev.partner_one_name ?? '').replace(/[<>&]/g, '');
    const brandName = (await brandNameFor(ev.company_id)).replace(/[<>&]/g, '');
    const email_result = ev.access_pending && ev.invite_email
      ? await maybeEmail(ev.invite_email, `ההרשמה שלכם ל${brandName} אושרה`,
        `<div dir="rtl" style="font-family:Arial,sans-serif"><p>היי ${name},</p><p>ההרשמה שלכם ל${brandName} אושרה, אפשר להתחבר עם האימייל והסיסמה שבחרתם:</p><p><a href="${APP_URL}/login">${APP_URL}/login</a></p><p>${brandName === 'פסקול' ? 'אלקנה פז' : brandName}</p></div>`, brandName)
      : { sent: false, reason: 'not_needed' };
    return { approved: eventId, email: email_result };
  },

  /**
   * Platform owner: opens a new company (a DJ or a DJ company) with its own admin login, a copy of the platform's
   * music library, moments, collections and questionnaire, and optionally its brand and web address.
   */
  async create_company(req, b) {
    await requirePlatformAdmin(req);
    const name = str(b.brand_name, 'brand_name', { required: true, max: 60 })!;
    const e = email(b.admin_email)!;
    const adminName = str(b.admin_name, 'admin_name', { max: 80 });
    const djName = str(b.dj_name, 'dj_name', { max: 80 });
    const hex = (v: unknown, f: string) => { const x = str(v, f, { max: 7 }); if (x && !/^#[0-9a-fA-F]{6}$/.test(x)) throw new HttpError(400, 'invalid_input', `${f} is invalid`); return x; };
    const primary = hex(b.color_primary, 'color_primary'), accent = hex(b.color_accent, 'color_accent');
    const domain = str(b.custom_domain, 'custom_domain', { max: 253 })?.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '') || null;
    if (domain && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) throw new HttpError(400, 'invalid_input', 'custom_domain is invalid');
    const base = (str(b.slug, 'slug', { max: 40 }) ?? name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'co';
    const { data: taken } = await admin.from('companies').select('slug').like('slug', `${base}%`);
    const used = new Set((taken ?? []).map((c: { slug: string }) => c.slug));
    let slug = base;
    for (let i = 2; used.has(slug); i++) slug = `${base}-${i}`;
    const existing = await findUserByEmail(e);
    if (existing) {
      const { data: m } = await admin.from('company_members').select('role').eq('user_id', existing.id).limit(1).maybeSingle();
      if (m) throw new HttpError(409, 'email_in_use', `this email already belongs to a ${m.role}`);
    }
    const { data: template } = await admin.from('companies').select('id, app_url, assignment_policy, couple_selection_requires_approval, default_locale')
      .eq('slug', Deno.env.get('SELF_SIGNUP_COMPANY') ?? 'pizmon').maybeSingle();
    const { data: co, error } = await admin.from('companies').insert({
      slug, brand_name: name, brand_tagline_he: str(b.tagline, 'tagline', { max: 120 }),
      assignment_policy: template?.assignment_policy ?? 'company_assigned',
      couple_selection_requires_approval: template?.couple_selection_requires_approval ?? false,
      default_locale: template?.default_locale ?? 'he', contact_email: e,
      app_url: domain ? `https://${domain}` : template?.app_url ?? null,
      custom_domain: domain, color_primary: primary, color_accent: accent,
      logo_url: str(b.logo_url, 'logo_url', { max: 1000 }), logo_dark_url: str(b.logo_dark_url, 'logo_dark_url', { max: 1000 }),
    }).select('id').single();
    if (error) throw new HttpError(error.code === '23505' ? 409 : 400, error.code === '23505' ? 'domain_taken' : 'create_failed', error.message);
    try {
      if (template && b.clone_content !== false) {
        const { error: cErr } = await admin.rpc('platform_clone_content', { p_src: template.id, p_dst: co.id });
        if (cErr) throw new HttpError(500, 'clone_failed', cErr.message);
      }
      const { userId, link } = await activationLink(co.id, e, { full_name: adminName ?? name, locale: 'he' });
      await ensureMembership(admin, co.id, userId, 'admin');
      // the company's DJ profile (a solo DJ is both the admin and the DJ couples see)
      if (djName) await admin.from('djs').insert({ company_id: co.id, display_name: djName, slug: djName.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50) || 'dj', kind: 'dj' });
      const safe = name.replace(/[<>&]/g, '');
      const email_result = b.send_email
        ? await maybeEmail(e, `ממשק הניהול של ${safe} מוכן`,
          `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:16px"><p>היי${adminName ? ` ${adminName.replace(/[<>&]/g, '')}` : ''},</p><p>ממשק הניהול של ${safe} מוכן. לחצו כדי לבחור סיסמה ולהיכנס:</p><p><a href="${link}" style="display:inline-block;background:#1f1f1f;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">כניסה לממשק הניהול</a></p></div>`, name)
        : { sent: false, reason: 'not_requested' };
      return { company_id: co.id, slug, activation_link: link, email: email_result };
    } catch (err) {
      // no half-made company
      await admin.from('companies').delete().eq('id', co.id);
      throw err;
    }
  },

  /** Platform owner: a new activation link for a company's admin (lost the first one). */
  async company_admin_link(req, b) {
    await requirePlatformAdmin(req);
    const companyId = uuid(b.company_id, 'company_id')!;
    const { data: m } = await admin.from('company_members').select('user_id').eq('company_id', companyId).eq('role', 'admin').order('created_at').limit(1).maybeSingle();
    if (!m) throw new HttpError(404, 'no_admin');
    const { data: u } = await admin.auth.admin.getUserById(m.user_id as string);
    if (!u.user?.email) throw new HttpError(404, 'no_email');
    const { link } = await activationLink(companyId, u.user.email, {});
    return { activation_link: link, email: u.user.email };
  },

  async add_partner(req, b) {
    const eventId = uuid(b.event_id, 'event_id')!;
    const { data: ev } = await admin.from('wedding_events').select('id, company_id, partner_two_name').eq('id', eventId).maybeSingle();
    if (!ev) throw new HttpError(404, 'event_not_found');
    await requireAdmin(req, ev.company_id);
    const e = email(b.email)!;
    const { userId, link } = await activationLink(ev.company_id, e, { full_name: ev.partner_two_name ?? '' });
    await ensureMembership(admin, ev.company_id, userId, 'couple');
    const { data: other } = await admin.from('couple_members').select('event_id').eq('user_id', userId).neq('event_id', eventId).maybeSingle();
    if (other) throw new HttpError(409, 'already_in_other_event');
    await admin.from('couple_members').upsert({ event_id: eventId, user_id: userId }, { onConflict: 'event_id,user_id' });
    return { user_id: userId, activation_link: link };
  },

  /** Deletes a wedding (everything attached to it cascades) and the couple's logins. */
  async delete_couple(req, b) {
    const eventId = uuid(b.event_id, 'event_id')!;
    const { data: ev } = await admin.from('wedding_events').select('id, company_id').eq('id', eventId).maybeSingle();
    if (!ev) throw new HttpError(404, 'event_not_found');
    await requireAdmin(req, ev.company_id);
    const { data: members } = await admin.from('couple_members').select('user_id').eq('event_id', eventId);
    const { error } = await admin.from('wedding_events').delete().eq('id', eventId);
    if (error) throw new HttpError(400, 'delete_failed', error.message);
    const removed: string[] = [];
    for (const mbr of members ?? []) if (await removeCoupleLogin(ev.company_id, mbr.user_id as string)) removed.push(mbr.user_id as string);
    return { deleted: eventId, removed_users: removed.length };
  },

  /** Removes one login from a couple (e.g. a wrong email). The wedding itself stays. */
  async remove_couple_login(req, b) {
    const eventId = uuid(b.event_id, 'event_id')!;
    const userId = uuid(b.user_id, 'user_id')!;
    const { data: ev } = await admin.from('wedding_events').select('id, company_id').eq('id', eventId).maybeSingle();
    if (!ev) throw new HttpError(404, 'event_not_found');
    await requireAdmin(req, ev.company_id);
    const { data: cm } = await admin.from('couple_members').select('user_id').eq('event_id', eventId).eq('user_id', userId).maybeSingle();
    if (!cm) throw new HttpError(404, 'not_a_member');
    const { error } = await admin.from('couple_members').delete().eq('event_id', eventId).eq('user_id', userId);
    if (error) throw new HttpError(400, 'delete_failed', error.message);
    await removeCoupleLogin(ev.company_id, userId);
    return { removed: userId };
  },

  /** Public: what an activation link leads to (ready / used / pending / invalid) and the account's email. Spends nothing. */
  async activation_peek(req, b) {
    if (!brake(tokenHits, `peek:${await clientIp(req)}`, 120)) throw new HttpError(429, 'rate_limited');
    const t = await openToken(b.t);
    return { state: t.state, email: 'email' in t ? t.email : null };
  },

  /** Public: choose a password with an activation link. Closes every open link of that user. */
  async activation_redeem(req, b) {
    if (!brake(tokenHits, `redeem:${await clientIp(req)}`, 30)) throw new HttpError(429, 'rate_limited');
    const password = typeof b.password === 'string' ? b.password : '';
    if (password.length < 8 || password.length > 72) throw new HttpError(400, 'weak_password');
    const t = await openToken(b.t);
    if (t.state !== 'ready') return { state: t.state, email: 'email' in t ? t.email : null };
    const { error } = await admin.auth.admin.updateUserById(t.userId, { password, email_confirm: true });
    if (error) throw new HttpError(400, error.code === 'weak_password' ? 'weak_password' : 'update_failed', error.message);
    await admin.from('activation_tokens').update({ used_at: new Date().toISOString() }).eq('user_id', t.userId).is('used_at', null);
    return { state: 'done', email: t.email };
  },

  async activation_link(req, b) {
    const eventId = uuid(b.event_id, 'event_id', false);
    const djId = uuid(b.dj_id, 'dj_id', false);
    let companyId: string; let e: string | null = null;
    if (eventId) {
      const { data: ev } = await admin.from('wedding_events').select('company_id, invite_email').eq('id', eventId).maybeSingle();
      if (!ev) throw new HttpError(404, 'event_not_found');
      companyId = ev.company_id; e = ev.invite_email;
    } else if (djId) {
      const { data: dj } = await admin.from('djs').select('company_id, user_id').eq('id', djId).maybeSingle();
      if (!dj?.user_id) throw new HttpError(404, 'dj_has_no_account');
      companyId = dj.company_id;
      const { data: u } = await admin.auth.admin.getUserById(dj.user_id);
      e = u.user?.email ?? null;
    } else throw new HttpError(400, 'invalid_input', 'event_id or dj_id required');
    await requireAdmin(req, companyId);
    if (!e) throw new HttpError(404, 'no_email');
    const { link, type } = await activationLink(companyId, e, {});
    const brand = await brandNameFor(companyId);
    const mail = inviteMail('', link, brand, false, !!djId);
    const email_result = b.send_email ? await maybeEmail(e, mail.subject, mail.html, brand) : { sent: false, reason: 'not_requested' };
    return { activation_link: link, type, email: email_result };
  },

  async create_dj(req, b) {
    const companyId = uuid(b.company_id, 'company_id')!;
    await requireAdmin(req, companyId);
    const name = str(b.display_name, 'display_name', { required: true, max: 80 })!;
    const base = (str(b.slug, 'slug', { max: 60 }) ?? name).toLowerCase().normalize('NFKD')
      .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50) || crypto.randomUUID().slice(0, 8);
    const { data: taken } = await admin.from('djs').select('slug').eq('company_id', companyId).like('slug', `${base}%`);
    const used = new Set((taken ?? []).map((d: { slug: string }) => d.slug));
    let slug = base;
    for (let i = 2; used.has(slug); i++) slug = `${base}-${i}`;
    const specialties = Array.isArray(b.specialties) ? b.specialties.filter((s) => typeof s === 'string').slice(0, 12) : [];
    const e = email(b.email, false);
    let userId: string | null = null; let link: string | null = null;
    if (e) {
      const existing = await findUserByEmail(e);
      if (existing) {
        const { data: m } = await admin.from('company_members').select('role').eq('company_id', companyId).eq('user_id', existing.id).maybeSingle();
        if (m && m.role === 'couple') throw new HttpError(409, 'role_conflict', 'this email belongs to a couple');
      }
      const res = await activationLink(companyId, e, { full_name: name });
      userId = res.userId; link = res.link;
      await ensureMembership(admin, companyId, res.userId, 'dj');
    }
    const { data: dj, error } = await admin.from('djs').insert({
      company_id: companyId, user_id: userId, display_name: name, slug,
      bio_he: str(b.bio_he, 'bio_he', { max: 5000 }), bio_en: str(b.bio_en, 'bio_en', { max: 5000 }),
      specialties,
    }).select('id').single();
    if (error) throw new HttpError(400, 'create_failed', error.message);
    return { dj_id: dj.id, user_id: userId, activation_link: link };
  },

  async link_dj_account(req, b) {
    const djId = uuid(b.dj_id, 'dj_id')!;
    const { data: dj } = await admin.from('djs').select('company_id, user_id, display_name').eq('id', djId).maybeSingle();
    if (!dj) throw new HttpError(404, 'dj_not_found');
    await requireAdmin(req, dj.company_id);
    if (dj.user_id) throw new HttpError(409, 'already_linked');
    const e = email(b.email)!;
    const { userId, link } = await activationLink(dj.company_id, e, { full_name: dj.display_name });
    await ensureMembership(admin, dj.company_id, userId, 'dj');
    const { error } = await admin.from('djs').update({ user_id: userId }).eq('id', djId);
    if (error) throw new HttpError(400, 'link_failed', error.message);
    return { user_id: userId, activation_link: link };
  },
};

const handler = async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  try {
    const body = (await req.json().catch(() => ({}))) as Body;
    const fn = actions[String(body.action ?? '')];
    if (!fn) throw new HttpError(400, 'unknown_action');
    return json(200, await fn(req, body));
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.code, message: e.message });
    console.error('admin-users failure', e instanceof Error ? e.message : 'unknown');
    return json(500, { error: 'internal_error' });
  }
};

// LOCAL_FUNCTIONS_PORT is only set by scripts/local-stack; the hosted runtime picks its own port.
const localPort = Deno.env.get('LOCAL_FUNCTIONS_PORT');
if (localPort) Deno.serve({ port: Number(localPort) }, handler);
else Deno.serve(handler);
