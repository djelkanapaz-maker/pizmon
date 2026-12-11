'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { supabaseServer } from '@/lib/supabase/server';
import { callAdminFn } from '@/server/admin-fn';
import { isPlatformAdmin } from '@/server/platform';
import { fail, ok, type ActionResult } from '@/server/result';

const uuid = z.guid();
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().or(z.literal('')).transform((v) => v || null);
const host = z.string().trim().toLowerCase().max(253)
  .transform((v) => v.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, ''))
  .refine((v) => v === '' || /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(v), 'host')
  .transform((v) => v || null);
const url = z.string().trim().max(1000).regex(/^https:\/\/\S+$/).optional().or(z.literal('')).transform((v) => v || null);

const newCompany = z.object({
  brand_name: z.string().trim().min(1).max(60),
  admin_email: z.email().max(254),
  admin_name: z.string().trim().max(80).optional(),
  dj_name: z.string().trim().max(80).optional(),
  send_email: z.boolean().default(false),
});

/** Platform owner: opens a company with its admin login and a copy of the platform's content. */
export async function platformCreateCompany(input: unknown): Promise<ActionResult<{ companyId: string; link: string; emailSent: boolean }>> {
  if (!(await isPlatformAdmin())) return fail('platform_only');
  const p = newCompany.safeParse(input);
  if (!p.success) return fail('validation', Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), i.code])));
  const r = await callAdminFn<{ company_id: string; activation_link: string; email?: { sent?: boolean } }>('create_company', {
    ...p.data, admin_name: p.data.admin_name || undefined, dj_name: p.data.dj_name || undefined,
  });
  if (!r.ok) return fail(r.error);
  revalidatePath('/admin/platform');
  return ok({ companyId: r.data.company_id, link: r.data.activation_link, emailSent: !!r.data.email?.sent });
}

const brandInput = z.object({
  brand_name: z.string().trim().min(1).max(60),
  brand_tagline_he: z.string().trim().max(160).optional().transform((v) => v || null),
  logo_url: url, logo_dark_url: url, icon_url: url,
  color_primary: hex, color_accent: hex,
  custom_domain: host,
  default_skin: z.enum(['light', 'dark']).optional(),
});

/** Platform owner: a company's logo, colours, name and web address. */
export async function platformUpdateBrand(companyId: string, input: unknown): Promise<ActionResult> {
  if (!(await isPlatformAdmin())) return fail('platform_only');
  if (!uuid.safeParse(companyId).success) return fail('validation');
  const p = brandInput.safeParse(input);
  if (!p.success) return fail('validation', Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), i.code])));
  const db = await supabaseServer();
  const patch = { ...p.data, ...(p.data.custom_domain ? { app_url: `https://${p.data.custom_domain}` } : {}) };
  const { error } = await db.from('companies').update(patch).eq('id', companyId);
  if (error) return fail(error.code === '23505' ? 'domain_taken' : 'unknown');
  revalidatePath('/', 'layout');
  return ok(undefined);
}

const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg' };

/** Platform owner: uploads a logo or icon to the public brand bucket and returns its address. */
export async function platformUploadBrandFile(companyId: string, form: FormData): Promise<ActionResult<{ url: string }>> {
  if (!(await isPlatformAdmin())) return fail('platform_only');
  if (!uuid.safeParse(companyId).success) return fail('validation');
  const file = form.get('file');
  const kind = String(form.get('kind') ?? '');
  if (!(file instanceof File) || !['logo', 'logo-dark', 'icon'].includes(kind)) return fail('validation');
  const ext = TYPES[file.type];
  if (!ext) return fail('file_type');
  if (file.size > 2 * 1024 * 1024) return fail('file_size');
  const db = await supabaseServer();
  const path = `${companyId}/${kind}-${Date.now()}.${ext}`;
  const { error } = await db.storage.from('brand').upload(path, file, { contentType: file.type, upsert: false, cacheControl: '31536000' });
  if (error) return fail('upload_failed');
  return ok({ url: db.storage.from('brand').getPublicUrl(path).data.publicUrl });
}

/** Platform owner: a fresh one-time sign-in link for a company's admin. */
export async function platformAdminLink(companyId: string): Promise<ActionResult<{ link: string; email: string }>> {
  if (!(await isPlatformAdmin())) return fail('platform_only');
  if (!uuid.safeParse(companyId).success) return fail('validation');
  const r = await callAdminFn<{ activation_link: string; email: string }>('company_admin_link', { company_id: companyId });
  if (!r.ok) return fail(r.error);
  return ok({ link: r.data.activation_link, email: r.data.email });
}
