import 'server-only';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { getBrand } from '@/server/brand';

const asDataUrl = async (url: string) => {
  const r = await fetch(url, { cache: 'force-cache' });
  if (!r.ok) throw new Error('icon fetch failed');
  const type = r.headers.get('content-type') ?? 'image/png';
  return `data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
};

/**
 * The app icon: the company's own icon, or its logo on ivory, or the פסקול icon.
 * (Satori draws PNG, JPEG and SVG; a WebP the company uploaded falls back to the platform icon.)
 */
export async function brandIcon(px: number) {
  const brand = await getBrand();
  const fallback = `data:image/png;base64,${readFileSync(join(process.cwd(), 'public/brand/paskol-icon.png')).toString('base64')}`;
  let src = fallback, pad = 0;
  try {
    if (brand.icon) src = await asDataUrl(brand.icon);
    else if (brand.custom && brand.logo) { src = await asDataUrl(brand.logo); pad = Math.round(px * 0.14); }
    if (src.startsWith('data:image/webp')) { src = fallback; pad = 0; }
  } catch { src = fallback; pad = 0; }
  return new ImageResponse(
    (
      <div style={{ width: px, height: px, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8f4ed', padding: pad }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- rendered by ImageResponse, not the browser */}
        <img src={src} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
      </div>
    ),
    { width: px, height: px },
  );
}
