import type { MetadataRoute } from 'next';
import { getBrand } from '@/server/brand';

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const brand = await getBrand();
  const name = brand.name;
  return {
    name,
    short_name: name.split(' ').slice(0, 2).join(' '),
    description: brand.tagline ?? 'הרגעים שלכם. המוזיקה שלנו.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f8f4ed',
    theme_color: '#f8f4ed',
    lang: 'he',
    dir: 'rtl',
    icons: [
      { src: '/icon', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/apple-icon', sizes: '180x180', type: 'image/png' },
    ],
  };
}
