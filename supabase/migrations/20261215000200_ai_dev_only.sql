-- Dev-only AI jobs (founder decision 2026-12-15): a job flagged devOnly in supabase/functions/_shared/ai/jobs.ts runs
-- on the founder's Gemini FREE-tier key, for team members only. Google may train on free-tier prompts and let people
-- read them, so no real student's content may ever reach it. Two service-role functions back that up:
--
--   ai_is_team(uid)       the team check callAI makes before a devOnly job. It asks private.is_team(uid), which
--                         arrives with branch feat/team-roles. Until that function exists this returns false for
--                         everyone, so a devOnly job is refused ('not_team') instead of reaching anyone by accident.
--   ai_reserve_calls(..)  caps for a job that costs 0 USD: counts calls per user per UTC day and per job per UTC day,
--                         serialised on an advisory lock so parallel calls cannot overshoot. The call is logged in
--                         ai_usage like any other and settled with ai_settle (at 0 micros).

create function public.ai_is_team(p_user uuid) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare v boolean;
begin
  if p_user is null then return false; end if;
  -- Looked up by name at run time: this migration must not depend on feat/team-roles being merged first.
  if to_regprocedure('private.is_team(uuid)') is null then return false; end if;
  execute 'select private.is_team($1)' into v using p_user;
  return coalesce(v, false);
end $$;
revoke all on function public.ai_is_team(uuid) from public, anon, authenticated;
grant execute on function public.ai_is_team(uuid) to service_role;

create function public.ai_reserve_calls(
  p_job text, p_provider text, p_model text, p_user uuid, p_class uuid, p_user_daily_calls integer, p_job_daily_calls integer
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_since timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  v_mine integer;
  v_all integer;
  v_id uuid;
begin
  if p_user is null then raise exception 'a counted job needs a user'; end if;
  -- One queue per job: the count and the insert below happen as one step.
  perform pg_advisory_xact_lock(hashtext('ai_reserve_calls:' || p_job));
  select count(*) filter (where u.user_id = p_user), count(*) into v_mine, v_all
    from public.ai_usage u
   where u.job = p_job and u.created_at >= v_since and u.outcome not in ('over_cap', 'cache_hit');
  if v_mine >= coalesce(p_user_daily_calls, 0) or v_all >= coalesce(p_job_daily_calls, 0) then
    insert into public.ai_usage (job, provider, model, user_id, class_id, outcome)
    values (p_job, p_provider, p_model, p_user, p_class, 'over_cap');
    return null;
  end if;
  insert into public.ai_usage (job, provider, model, user_id, class_id, reserved_micros, outcome)
  values (p_job, p_provider, p_model, p_user, p_class, 0, 'reserved')
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.ai_reserve_calls(text, text, text, uuid, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.ai_reserve_calls(text, text, text, uuid, uuid, integer, integer) to service_role;
