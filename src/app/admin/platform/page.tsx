import Link from 'next/link';
import { requirePlatform } from '@/server/platform';
import { supabaseServer } from '@/lib/supabase/server';
import { getI18n } from '@/i18n/server';
import { fmt, formatDate } from '@/i18n/format';
import { Badge, PageHeader } from '@/components/ui';
import { NewCompanyForm } from './NewCompanyForm';

export const metadata = { title: 'Platform' };

type Row = { id: string; slug: string; brand_name: string; custom_domain: string | null; logo_url: string | null; color_accent: string | null;
  created_at: string; djs: number; couples: number; admins: number; pending: number };

export default async function PlatformPage() {
  const s = await requirePlatform();
  const { m, locale } = await getI18n();
  const P = m.platform;
  const { data } = await (await supabaseServer()).rpc('platform_companies');
  const rows = (data ?? []) as Row[];
  return (
    <div>
      <PageHeader title={P.title} sub={P.sub} />
      <ul className="gutter grid md:grid-cols-2 gap-3 mb-10">
        {rows.map((c) => (
          <li key={c.id}>
            <Link href={`/admin/platform/${c.id}`} className="card p-5 flex items-center gap-4 hover:border-paper-dim h-full">
              <span className="size-16 shrink-0 rounded-2xl border border-line bg-ink grid place-items-center overflow-hidden" style={c.color_accent ? { borderColor: c.color_accent } : undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element -- the company's own logo */}
                {c.logo_url || c.slug === 'pizmon' ? <img src={c.logo_url ?? '/brand/paskol-logo-sm.webp'} alt="" className="max-w-[80%] max-h-[80%] object-contain" /> : <span className="display text-xl" aria-hidden>{c.brand_name.slice(0, 1)}</span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className="display text-lg block truncate" dir="auto">{c.brand_name}</span>
                <span className="text-xs text-paper-dim block truncate" dir="ltr">{c.custom_domain ?? c.slug}</span>
                <span className="mt-2 flex flex-wrap gap-1.5">
                  {c.id === s.company?.id && <Badge tone="ember">{P.own}</Badge>}
                  <Badge>{fmt(P.djs, { count: c.djs })}</Badge>
                  <Badge>{fmt(P.couples, { count: c.couples })}</Badge>
                  {c.pending > 0 && <Badge tone="gold">{fmt(P.pending, { count: c.pending })}</Badge>}
                  {!c.logo_url && c.slug !== 'pizmon' && <Badge tone="neutral">{P.noBrand}</Badge>}
                </span>
              </span>
              <span className="text-xs text-paper-dim self-start">{formatDate(c.created_at.slice(0, 10), locale)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <section className="gutter max-w-2xl mb-16" aria-labelledby="new-co">
        <h2 id="new-co" className="display text-2xl">{P.newTitle}</h2>
        <p className="text-paper-dim text-sm mt-1 mb-5">{P.newSub}</p>
        <NewCompanyForm />
      </section>
    </div>
  );
}
