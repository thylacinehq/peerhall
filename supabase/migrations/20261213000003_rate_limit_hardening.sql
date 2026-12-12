-- Rate limiting, second pass (research 2026-12-13, item 3).
--   * peek_class counted misses per first X-Forwarded-For entry. That entry is the one a client can forge unless the
--     platform overwrites it (to verify on the real project, see README), so a forged key means unlimited guessing and
--     unbounded rate_events growth. Add a GLOBAL ceiling on misses that ignores the key: 300 per 10 minutes for the
--     whole project, then every anonymous peek is refused until the window drains.
--   * rate_events had no sweeper (a bucket+key only cleaned itself). private.cleanup_rate_events() deletes old rows
--     and finished storage-queue rows; pg_cron runs it hourly when the extension exists, else call
--     public.run_maintenance() from any scheduler with the service role.

create or replace function public.peek_class(p_code text)
returns table (institution text, programme text, term_label text, group_name text, member_count bigint)
language plpgsql security definer set search_path = ''
as $$
declare v_key text := private.client_key();
begin
  perform private.rate_check('peek_miss_all', 'global', 300, interval '10 minutes');
  perform private.rate_check('peek_miss', v_key, 20, interval '10 minutes');
  return query
    select col.name, p.name, 'S' || c.semester::text, c.division,
           (select count(*) from public.class_members m where m.class_id = c.id)
      from public.class_join_codes j
      join public.classes c on c.id = j.class_id
      join public.colleges col on col.id = c.college_id
      join public.programs p on p.id = c.program_id
     where lower(j.code) = lower(trim(p_code)) and j.expires_at > now();
  if not found then
    perform private.rate_note('peek_miss', v_key);
    perform private.rate_note('peek_miss_all', 'global');
  end if;
end $$;
revoke all on function public.peek_class(text) from public;
grant execute on function public.peek_class(text) to anon, authenticated;

create function private.cleanup_rate_events(p_keep interval default interval '1 day') returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_rate bigint; v_queue bigint;
begin
  delete from private.rate_events where at < now() - greatest(p_keep, interval '1 day');
  get diagnostics v_rate = row_count;
  delete from public.pending_storage_deletions where done_at is not null and done_at < now() - interval '30 days';
  get diagnostics v_queue = row_count;
  return v_rate + v_queue;
end $$;
revoke all on function private.cleanup_rate_events(interval) from public, anon, authenticated;

create function public.run_maintenance() returns bigint
language sql security definer set search_path = ''
as $$ select private.cleanup_rate_events() $$;
revoke all on function public.run_maintenance() from public, anon, authenticated;
grant execute on function public.run_maintenance() to service_role;

-- pg_cron, only where the extension is installable (hosted Supabase: yes; PGlite and a bare local Postgres: no).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('peerhall-maintenance', '17 * * * *', 'select private.cleanup_rate_events()');
  end if;
exception when others then
  raise notice 'pg_cron not scheduled (%): call public.run_maintenance() from a scheduler instead', sqlerrm;
end $$;
