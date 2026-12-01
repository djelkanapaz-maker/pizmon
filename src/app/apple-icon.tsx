import { brandIcon } from '@/server/brand-icon';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

/** The home-screen icon of the company (see src/server/brand-icon.tsx). */
export default function AppleIcon() {
  return brandIcon(180);
}
