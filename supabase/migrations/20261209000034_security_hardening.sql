-- Security hardening (defence in depth; RLS already blocks these paths).
-- 1. visitors who are not signed in never write to tables directly: every public write goes through a checked function
do $$ declare t record; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','v','m') loop
    execute format('revoke insert, update, delete, truncate on public.%I from anon', t.relname);
  end loop;
end $$;
alter default privileges in schema public revoke insert, update, delete, truncate on tables from anon;
-- 2. the platform list is for signed-in platform owners only
revoke execute on function public.is_platform_admin() from anon, public;
revoke execute on function public.platform_companies() from anon, public;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.platform_companies() to authenticated;
-- 3. nobody but the platform owner (and the service role) ever touches the platform-admins list
revoke insert, update, delete, truncate on public.platform_admins from authenticated;
-- 4. fixed search path
alter function public.track_is_hebrew(text, text) set search_path = public;
