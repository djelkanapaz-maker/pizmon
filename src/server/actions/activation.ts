'use server';
import { headers } from 'next/headers';
import { publicEnv } from '@/lib/env';
import { supabaseServer } from '@/lib/supabase/server';
import { fail, ok, type ActionResult } from '@/server/result';

export type LinkState = 'ready' | 'used' | 'pending' | 'invalid';

/** Calls the admin-users edge function's public activation actions, forwarding the visitor's IP for its rate limit. */
async function call(action: 'activation_peek' | 'activation_redeem', body: Record<string, unknown>) {
  const h = await headers();
  const ip = (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || '';
  const r = await fetch(`${publicEnv.supabaseUrl}/functions/v1/admin-users`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json', apikey: publicEnv.supabaseAnonKey,
      ...(process.env.SIGNUP_SECRET ? { 'x-signup-secret': process.env.SIGNUP_SECRET, 'x-client-ip': ip } : {}),
    },
    body: JSON.stringify({ action, ...body }),
    cache: 'no-store',
  });
  return { status: r.status, json: (await r.json().catch(() => ({}))) as { state?: string; email?: string | null; error?: string } };
}

/** What an activation link leads to. Spends nothing, so link previews are harmless. */
export async function peekActivation(t: string): Promise<{ state: LinkState; email: string | null }> {
  try {
    const { json } = await call('activation_peek', { t });
    const state = (['ready', 'used', 'pending'].includes(json.state ?? '') ? json.state : 'invalid') as LinkState;
    return { state, email: json.email ?? null };
  } catch {
    return { state: 'invalid', email: null };
  }
}

/** Chooses the account's password with the link, then signs the visitor in. */
export async function redeemActivation(t: string, password: string): Promise<ActionResult<{ state: LinkState | 'done' }>> {
  if (typeof t !== 'string' || typeof password !== 'string') return fail('validation');
  if (password.length < 8 || password.length > 72) return fail('weak_password');
  try {
    const { status, json } = await call('activation_redeem', { t, password });
    if (status === 429) return fail('rate_limited');
    if (json.error === 'weak_password') return fail('weak_password');
    if (status !== 200) return fail('unknown');
    if (json.state !== 'done') return ok({ state: (['used', 'pending'].includes(json.state ?? '') ? json.state : 'invalid') as LinkState });
    const db = await supabaseServer();
    const { error } = await db.auth.signInWithPassword({ email: json.email!, password });
    if (error) return fail('unknown');
    return ok({ state: 'done' });
  } catch {
    return fail('network');
  }
}
