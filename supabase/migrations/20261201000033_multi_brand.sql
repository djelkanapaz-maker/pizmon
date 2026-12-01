-- Multi-brand: every company (a DJ or a DJ company) can carry its own logo, colours and web address, and the
-- platform owner manages all companies from one place.

-- ── brand fields on the company ──
alter table public.companies
  add column if not exists logo_url text,
  add column if not exists logo_dark_url text,
  add column if not exists icon_url text,
  add column if not exists color_primary text,
  add column if not exists color_accent text,
  add column if not exists custom_domain text;
do $$ begin
  alter table public.companies add constraint companies_color_primary_hex check (color_primary ~ '^#[0-9a-fA-F]{6}$');
  alter table public.companies add constraint companies_color_accent_hex check (color_accent ~ '^#[0-9a-fA-F]{6}$');
  alter table public.companies add constraint companies_custom_domain_host check (custom_domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$');
exception when duplicate_object then null; end $$;
-- updatable through RLS (a company's admins, and the platform owner); the address itself only by the platform owner (trigger below)
grant update (logo_url, logo_dark_url, icon_url, color_primary, color_accent, custom_domain) on public.companies to authenticated;
create unique index if not exists companies_custom_domain_key on public.companies (custom_domain) where custom_domain is not null;

-- ── platform admins (the owner of the platform) ──
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
drop policy if exists platform_admins_self on public.platform_admins;
create policy platform_admins_self on public.platform_admins for select using (user_id = auth.uid());

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;
grant execute on function public.is_platform_admin() to authenticated;

-- platform admins see and edit every company
drop policy if exists companies_platform on public.companies;
create policy companies_platform on public.companies for all using (public.is_platform_admin()) with check (public.is_platform_admin());

-- a company's own admins keep editing their settings, but the web address is set by the platform
create or replace function private.guard_company_domain() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.custom_domain is distinct from old.custom_domain and auth.uid() is not null and not public.is_platform_admin() then
    raise exception 'platform_only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_domain on public.companies;
create trigger guard_domain before update on public.companies for each row execute function private.guard_company_domain();

-- ── the brand to show before sign-in, by the web address the visitor came to ──
-- public, brand fields only; an unknown address gets the platform's own brand (company 'pizmon')
create or replace function public.brand_for_host(p_host text)
returns table (id uuid, slug text, brand_name text, brand_tagline_he text, brand_tagline_en text, logo_url text,
  logo_dark_url text, icon_url text, color_primary text, color_accent text, custom_domain text)
language sql stable security definer set search_path = public as $$
  select c.id, c.slug, c.brand_name, c.brand_tagline_he, c.brand_tagline_en, c.logo_url, c.logo_dark_url, c.icon_url,
         c.color_primary, c.color_accent, c.custom_domain
  from public.companies c
  where c.custom_domain = regexp_replace(lower(split_part(coalesce(p_host, ''), ':', 1)), '^www\.', '')
     or (c.slug = 'pizmon' and not exists (select 1 from public.companies d
           where d.custom_domain = regexp_replace(lower(split_part(coalesce(p_host, ''), ':', 1)), '^www\.', '')))
  limit 1;
$$;
grant execute on function public.brand_for_host(text) to anon, authenticated;

-- ── the platform overview ──
create or replace function public.platform_companies()
returns table (id uuid, slug text, brand_name text, custom_domain text, logo_url text, color_accent text, created_at timestamptz,
  djs bigint, couples bigint, admins bigint, pending bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'platform_only' using errcode = '42501'; end if;
  return query
    select c.id, c.slug, c.brand_name, c.custom_domain, c.logo_url, c.color_accent, c.created_at,
      (select count(*) from public.djs d where d.company_id = c.id and d.is_active),
      (select count(*) from public.wedding_events e where e.company_id = c.id),
      (select count(*) from public.company_members m where m.company_id = c.id and m.role = 'admin'),
      (select count(*) from public.wedding_events e where e.company_id = c.id and e.access_pending)
    from public.companies c order by c.created_at;
end $$;
grant execute on function public.platform_companies() to authenticated;

-- ── logo files ──
do $$
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    raise notice 'storage schema not present — skipping the brand bucket';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('brand', 'brand', true, 2097152, array['image/png', 'image/webp', 'image/jpeg', 'image/svg+xml'])
  on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  execute 'drop policy if exists brand_platform_write on storage.objects';
  execute $p$create policy brand_platform_write on storage.objects for all to authenticated
    using (bucket_id = 'brand' and public.is_platform_admin())
    with check (bucket_id = 'brand' and public.is_platform_admin())$p$;
end $$;

-- ── a new company starts with the platform's music library, moments, collections and questionnaire ──
create or replace function private.clone_company_content(p_src uuid, p_dst uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  create temp table _gm on commit drop as select g.id as old, gen_random_uuid() as new from genres g where g.company_id = p_src;
  insert into genres (id, company_id, slug, name_he, name_en, sort_order)
    select m.new, p_dst, g.slug, g.name_he, g.name_en, g.sort_order from genres g join _gm m on m.old = g.id;

  create temp table _tg on commit drop as select t.id as old, gen_random_uuid() as new from tags t where t.company_id = p_src;
  insert into tags (id, company_id, kind, slug, name_he, name_en, sort_order, is_hidden)
    select m.new, p_dst, t.kind, t.slug, t.name_he, t.name_en, t.sort_order, t.is_hidden from tags t join _tg m on m.old = t.id;

  create temp table _am on commit drop as select a.id as old, gen_random_uuid() as new from artists a where a.company_id = p_src;
  insert into artists (id, company_id, name, name_alt)
    select m.new, p_dst, a.name, a.name_alt from artists a join _am m on m.old = a.id;

  -- the library itself; songs a couple brought in stay with that couple's company
  create temp table _tm on commit drop as
    select t.id as old, gen_random_uuid() as new from music_tracks t where t.company_id = p_src and t.added_by_event is null;
  insert into music_tracks (id, company_id, title, artist_id, album, genre_id, energy, language, decade, artwork_url, provider,
      provider_track_id, preview_url, playback_url, external_url, rights_status, rights_notes, status, is_demo)
    select m.new, p_dst, t.title, am.new, t.album, gm.new, t.energy, t.language, t.decade, t.artwork_url, t.provider,
      t.provider_track_id, t.preview_url, t.playback_url, t.external_url, t.rights_status, t.rights_notes, t.status, t.is_demo
    from music_tracks t join _tm m on m.old = t.id
    left join _am am on am.old = t.artist_id left join _gm gm on gm.old = t.genre_id;
  insert into track_tags (track_id, tag_id, auto, added_rank)
    select tm.new, tg.new, x.auto, x.added_rank from track_tags x join _tm tm on tm.old = x.track_id join _tg tg on tg.old = x.tag_id;

  create temp table _mm on commit drop as select w.id as old, gen_random_uuid() as new from wedding_moments w where w.company_id = p_src;
  insert into wedding_moments (id, company_id, slug, name_he, name_en, description_he, description_en, sort_order, is_active,
      is_required, has_language_collections, allows_split)
    select m.new, p_dst, w.slug, w.name_he, w.name_en, w.description_he, w.description_en, w.sort_order, w.is_active,
      w.is_required, w.has_language_collections, w.allows_split from wedding_moments w join _mm m on m.old = w.id;
  insert into moment_tracks (moment_id, track_id, collection, sort_order)
    select mm.new, tm.new, x.collection, x.sort_order from moment_tracks x join _mm mm on mm.old = x.moment_id join _tm tm on tm.old = x.track_id;

  -- the editorial collections (not couples' or DJs' own playlists)
  create temp table _pm on commit drop as
    select p.id as old, gen_random_uuid() as new from playlists p where p.company_id = p_src and p.kind = 'editorial' and p.event_id is null and p.dj_id is null;
  insert into playlists (id, company_id, kind, title, description, purpose, status, shared_with_dj, is_featured,
      spotify_playlist_id, artwork_url, synced_at, sync_truncated, is_main)
    select m.new, p_dst, p.kind, p.title, p.description, p.purpose, p.status, p.shared_with_dj, p.is_featured,
      p.spotify_playlist_id, p.artwork_url, p.synced_at, p.sync_truncated, p.is_main from playlists p join _pm m on m.old = p.id;
  insert into playlist_tracks (playlist_id, track_id, position, status, note, source_added_at, section, source_moment_id)
    select pm.new, tm.new, x.position, x.status, x.note, x.source_added_at, x.section, mm.new
    from playlist_tracks x join _pm pm on pm.old = x.playlist_id join _tm tm on tm.old = x.track_id left join _mm mm on mm.old = x.source_moment_id;
  insert into category_sources (tag_id, playlist_id, language)
    select tg.new, pm.new, x.language from category_sources x join _tg tg on tg.old = x.tag_id join _pm pm on pm.old = x.playlist_id;

  create temp table _qm on commit drop as select q.id as old, gen_random_uuid() as new from questionnaires q where q.company_id = p_src;
  insert into questionnaires (id, company_id, name, is_active)
    select m.new, p_dst, q.name, q.is_active from questionnaires q join _qm m on m.old = q.id;
  insert into questionnaire_versions (questionnaire_id, version, definition, published_at)
    select m.new, v.version, v.definition, v.published_at from questionnaire_versions v join _qm m on m.old = v.questionnaire_id;

  insert into radio_stations (company_id, name, description, mode, stream_url, metadata_url, is_primary)
    select p_dst, r.name, r.description, r.mode, r.stream_url, r.metadata_url, r.is_primary from radio_stations r where r.company_id = p_src;
end $$;
revoke all on function private.clone_company_content(uuid, uuid) from public;

-- the edge function (service role) calls this through a public wrapper that only the service role may run
create or replace function public.platform_clone_content(p_src uuid, p_dst uuid) returns void
language sql security definer set search_path = public as $$ select private.clone_company_content(p_src, p_dst); $$;
revoke all on function public.platform_clone_content(uuid, uuid) from public, anon, authenticated;
grant execute on function public.platform_clone_content(uuid, uuid) to service_role;
