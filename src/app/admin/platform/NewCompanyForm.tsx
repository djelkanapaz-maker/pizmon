'use client';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { platformCreateCompany } from '@/server/actions/platform';
import { useI18n } from '@/i18n/client';
import { Button, ErrorNote, Field, Input } from '@/components/ui';
import { CopyLink } from './CopyLink';

export function NewCompanyForm() {
  const { m } = useI18n();
  const P = m.platform;
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ companyId: string; link: string; emailSent: boolean } | null>(null);
  const errText = (code: string) => (P.errors as Record<string, string>)[code] ?? (m.errors as Record<string, string>)[code] ?? m.common.error;
  return (
    <form className="card p-5 flex flex-col gap-4" noValidate onSubmit={(e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
      setError(null);
      start(async () => {
        const r = await platformCreateCompany({ brand_name: f.brand_name, admin_email: f.admin_email, admin_name: f.admin_name, dj_name: f.dj_name, send_email: f.send_email === 'on' });
        if (!r.ok) { setError(errText(r.error)); return; }
        setDone(r.data);
        (e.target as HTMLFormElement).reset();
      });
    }}>
      {error && <ErrorNote>{error}</ErrorNote>}
      {done && (
        <div className="rounded-2xl border border-line bg-ink p-4 flex flex-col gap-2" role="status">
          <p className="font-bold">{P.created}</p>
          <p className="text-sm text-paper-dim">{P.createdLink}</p>
          <CopyLink value={done.link} />
          {done.emailSent && <p className="text-sm text-paper-dim">{P.emailed}</p>}
          <Link href={`/admin/platform/${done.companyId}`} className="text-sm font-bold underline underline-offset-4 self-start">{P.open}</Link>
        </div>
      )}
      <Field label={P.name} htmlFor="co-name" required><Input id="co-name" name="brand_name" required maxLength={60} placeholder={P.namePh} dir="auto" /></Field>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label={P.adminEmail} htmlFor="co-email" required><Input id="co-email" name="admin_email" type="email" required dir="ltr" /></Field>
        <Field label={P.adminName} htmlFor="co-admin"><Input id="co-admin" name="admin_name" maxLength={80} dir="auto" /></Field>
      </div>
      <Field label={P.djName} htmlFor="co-dj" hint={P.djNameHint}><Input id="co-dj" name="dj_name" maxLength={80} dir="auto" /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="send_email" defaultChecked className="size-5 accent-[var(--color-ember)]" />{P.sendEmail}</label>
      <Button type="submit" disabled={busy} className="self-start">{busy ? P.creating : P.create}</Button>
    </form>
  );
}
