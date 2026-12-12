-- Function privileges: nothing is callable by default (research 2026-12-13, item 5).
-- Postgres grants EXECUTE on every new function to PUBLIC, and Supabase's defaults grant it to anon and authenticated
-- too. Earlier migrations revoked by hand, function by function; the next one might forget. Now:
--   1. new functions created by the migration role start with no EXECUTE for PUBLIC, anon or authenticated;
--      each migration must GRANT what it means to expose. (Helpers in private that policies call need
--      "grant execute ... to authenticated" too: a missing grant fails loudly, never opens a hole.)
--   2. every existing function in public is swept: PUBLIC and anon lose EXECUTE; authenticated and service_role keep it
--      where authenticated had it (so nothing changes for signed-in users); anon gets back only the allowlist below.
-- The test in tests/security2.test.js lists what anon can execute and fails if it differs from the allowlist.

alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

do $$
declare
  f record;
  v_anon text[] := array['peek_class', 'search_all', 'pages_for_topic_key'];
  v_auth boolean;
begin
  for f in
    select p.oid, p.proname, p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')  -- not from an extension
  loop
    v_auth := has_function_privilege('authenticated', f.oid, 'execute');
    execute format('revoke all on function %s from public, anon', f.sig);
    if v_auth then execute format('grant execute on function %s to authenticated', f.sig); end if;
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname = any (v_anon) then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
end $$;
