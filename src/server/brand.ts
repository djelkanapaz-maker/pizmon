import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { supabaseServer } from '@/lib/supabase/server';
import { getSession } from '@/server/session';
import { brandFromCompany, DEFAULT_BRAND, type Brand } from '@/core/brand';

/** The web address this request came to, without port or "www.". */
export async function requestHost() {
  const h = await headers();
  return (h.get('x-forwarded-host') ?? h.get('host') ?? '').split(',')[0].trim().toLowerCase().split(':')[0].replace(/^www\./, '');
}

/**
 * The look for this request: the signed-in user's company, else the company whose web address this is,
 * else the platform's own brand.
 */
export const getBrand = cache(async (): Promise<Brand> => {
  const s = await getSession();
  if (s?.company) return brandFromCompany(s.company);
  return brandForHost();
});

/** The brand of the web address alone (pages that never depend on who is signed in). */
export const brandForHost = cache(async (): Promise<Brand> => {
  try {
    const db = await supabaseServer();
    const { data } = await db.rpc('brand_for_host', { p_host: await requestHost() }).maybeSingle();
    return data ? brandFromCompany(data as Parameters<typeof brandFromCompany>[0]) : DEFAULT_BRAND;
  } catch {
    return DEFAULT_BRAND;
  }
});
