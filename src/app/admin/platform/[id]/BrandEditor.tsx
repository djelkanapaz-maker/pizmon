'use client';
import { useMemo, useRef, useState, useTransition } from 'react';
import { platformUpdateBrand, platformUploadBrandFile } from '@/server/actions/platform';
import { useI18n } from '@/i18n/client';
import { useToast } from '@/components/overlay';
import { Button, ErrorNote, Field, Input } from '@/components/ui';
import { fmt } from '@/i18n/format';
import { mix } from '@/core/brand';

export type BrandValues = {
  brand_name: string; brand_tagline_he: string | null; logo_url: string | null; logo_dark_url: string | null; icon_url: string | null;
  color_primary: string | null; color_accent: string | null; custom_domain: string | null; default_skin: 'light' | 'dark' | null;
};
type Kind = 'logo' | 'logo-dark' | 'icon';
const KEY: Record<Kind, 'logo_url' | 'logo_dark_url' | 'icon_url'> = { logo: 'logo_url', 'logo-dark': 'logo_dark_url', icon: 'icon_url' };

export function BrandEditor({ companyId, initial }: { companyId: string; initial: BrandValues }) {
  const { m } = useI18n();
  const P = m.platform;
  const toast = useToast();
  const [v, setV] = useState<BrandValues>(initial);
  const [busy, start] = useTransition();
  const [uploading, setUploading] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const errText = (code: string) => (P.errors as Record<string, string>)[code] ?? (m.errors as Record<string, string>)[code] ?? m.common.error;
  const set = <K extends keyof BrandValues>(k: K, val: BrandValues[K]) => setV((o) => ({ ...o, [k]: val }));
  const primary = v.color_primary ?? '#1f1f1f';
  const accent = v.color_accent ?? '#d7c3a6';
  const dark = useMemo(() => mix(accent, '#000000', 0.45), [accent]);

  const upload = (kind: Kind, file: File) => {
    setError(null); setUploading(kind);
    const form = new FormData(); form.set('file', file); form.set('kind', kind);
    platformUploadBrandFile(companyId, form).then((r) => {
      setUploading(null);
      if (r.ok) set(KEY[kind], r.data.url); else setError(errText(r.error));
    });
  };

  const fileRow = (kind: Kind, label: string, hint: string) => (
    <FileField key={kind} label={label} hint={hint} value={v[KEY[kind]]} busy={uploading === kind}
      onFile={(f) => upload(kind, f)} onUrl={(u) => set(KEY[kind], u || null)} labels={{ upload: P.upload, orUrl: P.orUrl, remove: P.remove }} dark={kind === 'logo-dark'} />
  );

  return (
    <form className="flex flex-col gap-6" noValidate onSubmit={(e) => {
      e.preventDefault(); setError(null);
      start(async () => {
        const r = await platformUpdateBrand(companyId, { ...v, brand_tagline_he: v.brand_tagline_he ?? '', logo_url: v.logo_url ?? '', logo_dark_url: v.logo_dark_url ?? '',
          icon_url: v.icon_url ?? '', color_primary: v.color_primary ?? '', color_accent: v.color_accent ?? '', custom_domain: v.custom_domain ?? '', default_skin: v.default_skin ?? 'light' });
        if (r.ok) toast(P.saved, 'ok'); else setError(errText(r.fields?.custom_domain ? 'validation' : r.error));
      });
    }}>
      {error && <ErrorNote>{error}</ErrorNote>}
      <section className="card p-5 flex flex-col gap-4">
        <h2 className="display text-xl">{P.brandTitle}</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label={P.name} htmlFor="b-name" required><Input id="b-name" value={v.brand_name} onChange={(e) => set('brand_name', e.target.value)} maxLength={60} dir="auto" /></Field>
          <Field label={P.tagline} htmlFor="b-tag"><Input id="b-tag" value={v.brand_tagline_he ?? ''} onChange={(e) => set('brand_tagline_he', e.target.value || null)} maxLength={160} dir="rtl" /></Field>
        </div>
        {fileRow('logo', P.logo, P.logoHint)}
        {fileRow('logo-dark', P.logoDark, P.logoDarkHint)}
        {fileRow('icon', P.icon, P.iconHint)}
        <div className="grid sm:grid-cols-2 gap-4">
          <ColorField id="b-primary" label={P.primary} hint={P.primaryHint} value={v.color_primary} fallback="#1f1f1f" onChange={(c) => set('color_primary', c)} />
          <ColorField id="b-accent" label={P.accent} hint={P.accentHint} value={v.color_accent} fallback="#d7c3a6" onChange={(c) => set('color_accent', c)} />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="label mb-2">{P.defaultSkin}</legend>
          <div className="flex gap-2" role="radiogroup">
            {(['light', 'dark'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={(v.default_skin ?? 'light') === k} onClick={() => set('default_skin', k)}
                className={`rounded-full border px-5 py-2 text-sm font-bold ${(v.default_skin ?? 'light') === k ? 'bg-ember text-ink border-transparent' : 'border-line'}`}>
                {m.skin[k]}
              </button>
            ))}
          </div>
          <p className="text-xs text-paper-dim">{P.defaultSkinHint}</p>
        </fieldset>
      </section>

      <section className="card p-5 flex flex-col gap-3" aria-labelledby="b-prev">
        <h2 id="b-prev" className="display text-xl">{P.preview}</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          {[false, true].map((isDark) => (
            <div key={String(isDark)} className="rounded-2xl p-5 flex flex-col items-center gap-4 border" style={{ background: isDark ? '#000' : '#f8f4ed', borderColor: isDark ? '#2b2934' : '#e4dacb' }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- the company's logo, as uploaded */}
              {(isDark ? v.logo_dark_url ?? v.logo_url : v.logo_url) ? <img src={(isDark ? v.logo_dark_url ?? v.logo_url : v.logo_url)!} alt="" className="h-16 w-auto max-w-[80%] object-contain" />
                : <span className="display text-2xl" style={{ color: isDark ? '#fff' : '#1f1f1f' }}>{v.brand_name}</span>}
              {v.brand_tagline_he && <span className="text-xs font-bold" style={{ color: isDark ? '#a9a5bb' : '#6f6457' }}>{v.brand_tagline_he}</span>}
              <span className="flex gap-2 items-center">
                <span className="h-9 px-4 rounded-full inline-flex items-center text-sm font-bold" style={{ background: isDark ? accent : primary, color: isDark ? '#fff' : '#f8f4ed' }}>{P.previewBtn}</span>
                <span className="h-7 px-3 rounded-full inline-flex items-center text-xs font-bold" style={{ background: isDark ? '#1b1a21' : '#fff', color: isDark ? mix(accent, '#ffffff', 0.45) : dark, border: `1px solid ${accent}` }}>{P.previewChip}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="card p-5 flex flex-col gap-3">
        <Field label={P.domain} htmlFor="b-domain" hint={P.domainHint}>
          <Input id="b-domain" value={v.custom_domain ?? ''} onChange={(e) => set('custom_domain', e.target.value.trim().toLowerCase() || null)} placeholder={P.domainPh} dir="ltr" />
        </Field>
        {v.custom_domain && (
          <div className="text-sm text-paper-dim leading-relaxed">
            <p className="font-bold text-paper">{P.dnsTitle}</p>
            <p dir="auto">{fmt(P.dnsSub, { host: v.custom_domain })}</p>
            <p>{P.dnsApex}</p>
            <p>{P.dnsLast}</p>
          </div>
        )}
      </section>
      <Button type="submit" size="lg" disabled={busy || !!uploading || !v.brand_name.trim()} className="self-start">{P.save}</Button>
    </form>
  );
}

function ColorField({ id, label, hint, value, fallback, onChange }: { id: string; label: string; hint: string; value: string | null; fallback: string; onChange: (c: string | null) => void }) {
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <div className="flex items-center gap-2">
        <input id={id} type="color" value={value ?? fallback} onChange={(e) => onChange(e.target.value)} className="h-11 w-14 rounded-xl border border-line bg-ink-2 p-1 cursor-pointer" />
        <Input value={value ?? ''} onChange={(e) => onChange(/^#[0-9a-fA-F]{6}$/.test(e.target.value) ? e.target.value : e.target.value ? value : null)} placeholder={fallback} dir="ltr" className="w-32" aria-label={label} />
      </div>
    </Field>
  );
}

function FileField({ label, hint, value, busy, onFile, onUrl, labels, dark }: {
  label: string; hint: string; value: string | null; busy: boolean; onFile: (f: File) => void; onUrl: (u: string) => void;
  labels: { upload: string; orUrl: string; remove: string }; dark?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <Field label={label} hint={hint}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="h-16 w-28 rounded-xl border border-line grid place-items-center overflow-hidden" style={{ background: dark ? '#000' : '#f8f4ed' }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the uploaded file */}
          {value ? <img src={value} alt="" className="max-h-[80%] max-w-[85%] object-contain" /> : <span className="text-xs text-paper-dim">—</span>}
        </span>
        <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
        <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => ref.current?.click()}>{busy ? '…' : labels.upload}</Button>
        {value && <Button type="button" variant="ghost" size="sm" onClick={() => onUrl('')}>{labels.remove}</Button>}
      </div>
      <Input className="mt-2" value={value ?? ''} onChange={(e) => onUrl(e.target.value.trim())} placeholder={labels.orUrl} dir="ltr" aria-label={`${label}: ${labels.orUrl}`} />
    </Field>
  );
}
