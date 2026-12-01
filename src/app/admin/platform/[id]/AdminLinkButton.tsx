'use client';
import { useState, useTransition } from 'react';
import { platformAdminLink } from '@/server/actions/platform';
import { useI18n } from '@/i18n/client';
import { Button, ErrorNote } from '@/components/ui';
import { fmt } from '@/i18n/format';
import { CopyLink } from '../CopyLink';

export function AdminLinkButton({ companyId }: { companyId: string }) {
  const { m } = useI18n();
  const P = m.platform;
  const [busy, start] = useTransition();
  const [res, setRes] = useState<{ link: string; email: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="card p-5 flex flex-col gap-3">
      <Button type="button" variant="secondary" className="self-start" disabled={busy} onClick={() => start(async () => {
        setError(null);
        const r = await platformAdminLink(companyId);
        if (r.ok) setRes(r.data); else setError((P.errors as Record<string, string>)[r.error] ?? m.common.error);
      })}>{P.adminLink}</Button>
      {error && <ErrorNote>{error}</ErrorNote>}
      {res && <><p className="text-sm text-paper-dim" dir="auto">{fmt(P.adminLinkFor, { email: res.email })}</p><CopyLink value={res.link} /></>}
    </section>
  );
}
