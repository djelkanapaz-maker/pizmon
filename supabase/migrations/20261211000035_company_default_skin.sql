-- A company can choose the look its couples and staff start with (they can still switch).
alter table public.companies add column if not exists default_skin text;
do $$ begin
  alter table public.companies add constraint companies_default_skin check (default_skin in ('light', 'dark'));
exception when duplicate_object then null; end $$;
grant update (default_skin) on public.companies to authenticated;

drop function if exists public.brand_for_host(text);
create function public.brand_for_host(p_host text)
returns table (id uuid, slug text, brand_name text, brand_tagline_he text, brand_tagline_en text, logo_url text,
  logo_dark_url text, icon_url text, color_primary text, color_accent text, custom_domain text, default_skin text)
language sql stable security definer set search_path = public as $$
  select c.id, c.slug, c.brand_name, c.brand_tagline_he, c.brand_tagline_en, c.logo_url, c.logo_dark_url, c.icon_url,
         c.color_primary, c.color_accent, c.custom_domain, c.default_skin
  from public.companies c
  where c.custom_domain = regexp_replace(lower(split_part(coalesce(p_host, ''), ':', 1)), '^www\.', '')
     or (c.slug = 'pizmon' and not exists (select 1 from public.companies d
           where d.custom_domain = regexp_replace(lower(split_part(coalesce(p_host, ''), ':', 1)), '^www\.', '')))
  limit 1;
$$;
revoke execute on function public.brand_for_host(text) from public;
grant execute on function public.brand_for_host(text) to anon, authenticated;
