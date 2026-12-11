import { notFound } from 'next/navigation';
import { requirePlatform } from '@/server/platform';
import { supabaseServer } from '@/lib/supabase/server';
import { getI18n } from '@/i18n/server';
import { PageHeader } from '@/components/ui';
import { BrandEditor, type BrandValues } from './BrandEditor';
import { AdminLinkButton } from './AdminLinkButton';

export const metadata = { title: 'Brand' };

export default async function CompanyBrandPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatform();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { m } = await getI18n();
  const { data: c } = await (await supabaseServer()).from('companies')
    .select('id, slug, brand_name, brand_tagline_he, logo_url, logo_dark_url, icon_url, color_primary, color_accent, custom_domain, default_skin').eq('id', id).maybeSingle();
  if (!c) notFound();
  return (
    <div>
      <PageHeader title={c.brand_name} sub={m.platform.brandSub} back={{ href: '/admin/platform', label: m.platform.title }} />
      <div className="gutter max-w-3xl flex flex-col gap-8 pb-16">
        <BrandEditor companyId={c.id} initial={c as BrandValues} />
        <AdminLinkButton companyId={c.id} />
      </div>
    </div>
  );
}
