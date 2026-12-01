import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { getSession } from '@/server/session';

/** Whether the signed-in user owns the platform (sees and manages every company). */
export const isPlatformAdmin = cache(async () => {
  const s = await getSession();
  if (!s) return false;
  const { data } = await (await supabaseServer()).rpc('is_platform_admin');
  return data === true;
});

export async function requirePlatform() {
  const s = await getSession();
  if (!s || !(await isPlatformAdmin())) redirect('/admin');
  return s;
}
