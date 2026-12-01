import { brandIcon } from '@/server/brand-icon';

export const size = { width: 512, height: 512 };
export const contentType = 'image/png';

/** The app icon of the company (see src/server/brand-icon.tsx). */
export default function Icon() {
  return brandIcon(512);
}
