'use client';
import { useState } from 'react';
import { useI18n } from '@/i18n/client';

/** A one-time link shown in full, with a copy button. */
export function CopyLink({ value }: { value: string }) {
  const { m } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2 items-stretch">
      <input readOnly value={value} dir="ltr" className="flex-1 min-w-0 h-10 rounded-xl border border-line bg-ink-2 px-3 text-xs" onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="h-10 px-4 rounded-full bg-paper text-ink text-sm font-bold" onClick={async () => {
        try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* the field is selectable */ }
      }}>{copied ? m.platform.copied : m.platform.copy}</button>
    </div>
  );
}
