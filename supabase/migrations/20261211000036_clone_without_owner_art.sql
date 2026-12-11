-- A new company's copied collections start without the platform owner's own cover art, and its radio carries its own name.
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
    -- the covers are the platform owner's own artwork: a new company starts with generated covers in its colours
    select m.new, p_dst, p.kind, p.title, p.description, p.purpose, p.status, p.shared_with_dj, p.is_featured,
      p.spotify_playlist_id, null, p.synced_at, p.sync_truncated, p.is_main from playlists p join _pm m on m.old = p.id;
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

  -- the station carries the new company's name, not the platform's
  insert into radio_stations (company_id, name, description, mode, stream_url, metadata_url, is_primary)
    select p_dst, case when r.is_primary then 'הרדיו של ' || (select brand_name from companies where id = p_dst) else r.name end,
      r.description, r.mode, r.stream_url, r.metadata_url, r.is_primary from radio_stations r where r.company_id = p_src;
end $$;
revoke all on function private.clone_company_content(uuid, uuid) from public;
