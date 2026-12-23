'use client';
import { useState } from 'react';
import { useI18n } from '@/i18n/client';
import { useHydrated } from '@/components/useHydrated';
import { Button, ErrorNote, Field, Input } from '@/components/ui';
import { redeemActivation } from '@/server/actions/activation';

/** Choose a password straight from a (non-expiring) activation link. */
export function TokenActivateForm({ t }: { t: string }) {
  const { m } = useI18n();
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const pw = String(f.get('password') ?? '');
    if (pw.length < 8) return setError(m.auth.passwordWeak);
    if (pw !== String(f.get('confirm') ?? '')) return setError(m.auth.passwordMismatch);
    setBusy(true); setError(null);
    const r = await redeemActivation(t, pw);
    if (!r.ok) { setBusy(false); setError(r.error === 'rate_limited' ? m.auth.rateLimited : r.error === 'weak_password' ? m.auth.passwordWeak : m.common.error); return; }
    // auth cookies changed (or the link was already used): a full navigation re-reads everything
    window.location.assign(r.data.state === 'done' ? '/' : r.data.state === 'used' ? '/login?activated=1' : '/login?error=link');
  }

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Field label={m.auth.newPassword} hint={m.auth.passwordRule} htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required dir="ltr" />
      </Field>
      <Field label={m.auth.confirmPassword} htmlFor="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required dir="ltr" />
      </Field>
      <Button type="submit" size="lg" full disabled={busy || !hydrated}>{busy ? m.common.saving : m.auth.setPassword}</Button>
    </form>
  );
}
