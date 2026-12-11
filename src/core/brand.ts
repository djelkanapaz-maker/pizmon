// A company's look: name, logo, colours. The platform's own brand (פסקול) is the default; a company with its own
// logo or colours (see the platform screen) replaces it for its admins, DJs and couples, and on its own web address.

export type Brand = {
  companyId: string | null;
  name: string;
  tagline: string | null;
  /** null = the platform's own logo and opening animation */
  logo: string | null;
  logoDark: string | null;
  icon: string | null;
  primary: string | null;
  accent: string | null;
  /** the look a new user starts with (they can still switch) */
  skin: 'light' | 'dark';
  /** true when the company has its own logo (the פסקול marks and landing page are not shown) */
  custom: boolean;
};

export const PLATFORM_NAME = process.env.NEXT_PUBLIC_BRAND_NAME ?? 'פסקול';
export const PLATFORM_SLUG = 'pizmon';

export const DEFAULT_BRAND: Brand = {
  companyId: null, name: PLATFORM_NAME, tagline: null, logo: null, logoDark: null, icon: null, primary: null, accent: null, skin: 'light', custom: false,
};

type CompanyBrandRow = {
  id: string; slug?: string; brand_name: string; brand_tagline_he?: string | null;
  logo_url?: string | null; logo_dark_url?: string | null; icon_url?: string | null;
  color_primary?: string | null; color_accent?: string | null; default_skin?: string | null;
};

export function brandFromCompany(c: CompanyBrandRow | null | undefined): Brand {
  if (!c) return DEFAULT_BRAND;
  const custom = !!c.logo_url;
  return {
    companyId: c.id,
    // the platform company keeps the platform's name (its row may say "Paskol" in Latin letters)
    name: custom || c.slug !== PLATFORM_SLUG ? c.brand_name : PLATFORM_NAME,
    tagline: c.brand_tagline_he ?? null,
    logo: c.logo_url ?? null,
    logoDark: c.logo_dark_url ?? null,
    icon: c.icon_url ?? null,
    primary: c.color_primary ?? null,
    accent: c.color_accent ?? null,
    skin: c.default_skin === 'dark' ? 'dark' : 'light',
    custom,
  };
}

// ── colours ──
const HEX = /^#[0-9a-f]{6}$/i;
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c: number[]) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
/** a mixed toward b by t (0..1) */
export const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
/** relative luminance 0..1 */
export const luminance = (h: string) => {
  const [r, g, b] = rgb(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The CSS that re-colours the app for a company: primary = buttons and selected states, accent = highlights. */
export function brandCss(b: Pick<Brand, 'primary' | 'accent'>): string {
  const P = b.primary && HEX.test(b.primary) ? b.primary : null;
  const A = b.accent && HEX.test(b.accent) ? b.accent : null;
  if (!P && !A) return '';
  const light: string[] = [];
  const dark: string[] = [];
  if (P) light.push(`--color-ember:${P}`, `--color-ember-deep:${mix(P, '#000000', 0.35)}`);
  if (A) {
    light.push(`--color-champagne:${A}`, `--color-crimson:${mix(A, '#000000', 0.15)}`, `--color-crimson-deep:${mix(A, '#000000', 0.35)}`, `--color-gold:${mix(A, '#000000', 0.45)}`);
    // dark skin: the accent leads (buttons, selection), lightened so it reads on black
    const D = luminance(A) < 0.08 ? mix(A, '#ffffff', 0.35) : A;
    dark.push(`--color-ember:${D}`, `--color-ember-deep:${mix(D, '#000000', 0.3)}`, `--color-champagne:${D}`,
      `--color-crimson:${mix(D, '#ffffff', 0.2)}`, `--color-crimson-deep:${mix(D, '#ffffff', 0.45)}`, `--color-gold:${mix(D, '#ffffff', 0.55)}`,
      `--violet-3d:linear-gradient(180deg,${mix(D, '#ffffff', 0.25)} 0%,${D} 48%,${mix(D, '#000000', 0.3)} 100%)`,
      `--violet-3d-soft:linear-gradient(180deg,${mix(D, '#000000', 0.6)} 0%,${mix(D, '#000000', 0.72)} 100%)`,
      `--glow:${rgb(D).join(' ')}`, `--poster:${mix(D, '#000000', 0.35)}`, `--pill-line:${mix(D, '#000000', 0.55)}`,
      `--cover-a:${mix(D, '#000000', 0.45)}`, `--cover-b:${mix(D, '#000000', 0.8)}`, `--cover-ink:${mix(D, '#ffffff', 0.7)}`, `--cover-ring:${mix(D, '#ffffff', 0.45)}`);
  }
  return `:root{${light.join(';')}}${dark.length ? `:root[data-skin='dark']{${dark.join(';')}}` : ''}`;
}
