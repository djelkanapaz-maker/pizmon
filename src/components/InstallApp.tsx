'use client';
import { useEffect, useState } from 'react';
import { useI18n } from '@/i18n/client';
import { Button } from '@/components/ui';
import { Sheet } from '@/components/overlay';

/**
 * Chrome (Android and desktop) fires `beforeinstallprompt` once, early, often before this screen mounts.
 * INSTALL_SCRIPT runs inline in the root layout, keeps the event on window and tells us when it arrives,
 * so a tap on our own button can open the browser's install dialog.
 */
export const INSTALL_SCRIPT = `window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__installPrompt=e;window.dispatchEvent(new Event('installready'))});`
  + `window.addEventListener('appinstalled',function(){window.__installPrompt=null;window.dispatchEvent(new Event('installdone'))});`;

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
type Mode = 'loading' | 'installed' | 'prompt' | 'ios' | 'manual';
declare global { interface Window { __installPrompt?: Prompt | null } }

function detect(): Mode {
  const nav = navigator as Navigator & { standalone?: boolean };
  if (window.matchMedia('(display-mode: standalone)').matches || nav.standalone || document.documentElement.dataset.native) return 'installed';
  if (window.__installPrompt) return 'prompt';
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch points give it away
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return ios ? 'ios' : 'manual';
}

/** "Add to home screen": the real install dialog where the browser allows it, clear steps where it doesn't (iPhone). */
export function InstallApp() {
  const { m } = useI18n();
  const t = m.install;
  const [mode, setMode] = useState<Mode>('loading');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const update = () => setMode(detect());
    update();
    window.addEventListener('installready', update);
    window.addEventListener('installdone', update);
    return () => { window.removeEventListener('installready', update); window.removeEventListener('installdone', update); };
  }, []);

  if (mode === 'loading') return null;
  if (mode === 'installed') return <p className="text-sm text-paper-dim">{t.installed}</p>;

  const tap = async () => {
    const p = window.__installPrompt;
    if (mode !== 'prompt' || !p) { setOpen(true); return; }
    await p.prompt();
    const { outcome } = await p.userChoice;
    window.__installPrompt = null; // a prompt can be used only once
    setMode(outcome === 'accepted' ? 'installed' : detect());
  };
  const ios = mode === 'ios';
  const inApp = /FBAN|FBAV|Instagram|Line\/|GSA\//.test(typeof navigator === 'undefined' ? '' : navigator.userAgent);
  return (
    <>
      <p className="text-sm text-paper-dim">{t.body}</p>
      <Button full onClick={tap}>{t.button}</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t.button}>
        <div className="px-5 py-5 flex flex-col gap-4">
          {inApp && <p className="text-sm rounded-xl border border-line p-3">{t.inApp}</p>}
          <ol className="flex flex-col gap-4">
            {(ios ? [[t.ios1, <ShareIcon key="s" />], [t.ios2, <PlusIcon key="p" />], [t.ios3, null]] : [[t.and1, <DotsIcon key="d" />], [t.and2, <PlusIcon key="p" />], [t.and3, null]])
              .map(([text, icon], i) => (
                <li key={i} className="flex items-center gap-3">
                  <span className="size-8 shrink-0 grid place-items-center rounded-full bg-ember text-ink font-bold">{i + 1}</span>
                  <span className="flex-1">{text}</span>
                  {icon && <span className="size-10 shrink-0 grid place-items-center rounded-xl border border-line">{icon}</span>}
                </li>
              ))}
          </ol>
          {ios && <p className="text-sm text-paper-dim">{t.iosNote}</p>}
          <Button variant="secondary" full onClick={() => setOpen(false)}>{t.done}</Button>
        </div>
      </Sheet>
    </>
  );
}

const svg = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
function ShareIcon() { return <svg {...svg}><path d="M12 15V3M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" /></svg>; }
function PlusIcon() { return <svg {...svg}><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><path d="M12 8v8M8 12h8" /></svg>; }
function DotsIcon() { return <svg {...svg}><circle cx="12" cy="5" r="1.3" fill="currentColor" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /><circle cx="12" cy="19" r="1.3" fill="currentColor" /></svg>; }
