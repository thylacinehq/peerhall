-- AI gateway: ledger, cache, spend caps and a pending queue. Switched OFF: nothing here calls a model, and the Edge
-- Function side (supabase/functions/_shared/ai) refuses every call until AI_ENABLED=1 and a <PROVIDER>_PAID_KEY secret
-- exist. Every table is service-role only (RLS on, no policy, no grant). Design notes: _shared/ai/README.md.
--
--   ai_usage   one row per call or refusal: who, which job/model, tokens, money. NEVER prompt or response text.
--   ai_cache   results, keyed by sha256(job, model, prompt version, scope, input). source_file_ids lets a takedown or a
--              deletion purge everything derived from a file (decision 2026-12-14, upload sharing defaults).
--   ai_spend   running totals per (user, job, day), (class, job, day) and (global, month), locked by ai_reserve.
--   ai_limits  one row: the global monthly cap. 0 refuses everything.
--   ai_jobs    background work (scanned pages, placement), deduplicated on (job, cache_key) while open, so a retried
--              webhook never bills twice. Holds a file id and page, never content.
--
-- Days and months are UTC. Money is micro-USD (1 USD = 1,000,000).

-- ---------- tables ----------
create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  job text not null check (length(job) <= 60),
  provider text not null check (length(provider) <= 40),
  model text not null check (length(model) <= 120),
  user_id uuid,   -- plain, no FK: the ledger outlives the account, but account erasure nulls it
  class_id uuid,  -- plain: a deleted class must not delete the money it spent
  tokens_in integer not null default 0 check (tokens_in >= 0),
  tokens_out integer not null default 0 check (tokens_out >= 0),
  cost_micros bigint not null default 0 check (cost_micros >= 0),
  reserved_micros bigint not null default 0 check (reserved_micros >= 0),
  cache_hit boolean not null default false,
  outcome text not null check (outcome in ('reserved', 'ok', 'cache_hit', 'over_cap', 'error', 'invalid_output', 'timeout'))
);
create index ai_usage_created_idx on public.ai_usage (created_at);
create index ai_usage_user_idx on public.ai_usage (user_id) where user_id is not null;
create index ai_usage_open_idx on public.ai_usage (created_at) where outcome = 'reserved';
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create table public.ai_cache (
  job text not null check (length(job) <= 60),
  cache_key text not null check (cache_key ~ '^[0-9a-f]{64}$'),
  scope text not null check (scope = 'global' or scope ~ '^[0-9a-f-]{36}$'),  -- 'global' or a class id
  result jsonb not null,
  source_file_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  primary key (job, cache_key, scope)
);
create index ai_cache_sources_idx on public.ai_cache using gin (source_file_ids);
alter table public.ai_cache enable row level security;
revoke all on public.ai_cache from anon, authenticated;

create table public.ai_spend (
  kind text not null check (kind in ('user', 'class', 'global')),
  job text not null,                       -- '*' for the global bucket
  subject uuid not null,                   -- user id, class id, or the nil uuid for global
  period date not null,                    -- the UTC day; first of the UTC month for global
  spent_micros bigint not null default 0,  -- reserved plus settled; can only go down when a reservation settles lower
  primary key (kind, job, subject, period)
);
create index ai_spend_subject_idx on public.ai_spend (subject);
alter table public.ai_spend enable row level security;
revoke all on public.ai_spend from anon, authenticated;

create table public.ai_limits (
  id boolean primary key default true check (id),
  global_monthly_micros bigint not null default 5000000 check (global_monthly_micros >= 0),  -- 5 USD until the founder raises it
  updated_at timestamptz not null default now()
);
insert into public.ai_limits default values;
alter table public.ai_limits enable row level security;
revoke all on public.ai_limits from anon, authenticated;

create table public.ai_jobs (
  id uuid primary key default gen_random_uuid(),
  job text not null check (length(job) <= 60),
  cache_key text not null check (cache_key ~ '^[0-9a-f]{64}$'),
  file_id uuid,       -- the payload is a reference (file and page), never the content
  page integer check (page > 0),
  class_id uuid,
  status text not null default 'pending' check (status in ('pending', 'running', 'done', 'failed')),
  attempts integer not null default 0,
  last_error text check (length(last_error) <= 80),  -- an error class, never content
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index ai_jobs_open_key on public.ai_jobs (job, cache_key) where status in ('pending', 'running');
create index ai_jobs_claim_idx on public.ai_jobs (created_at) where status in ('pending', 'running');
create index ai_jobs_file_idx on public.ai_jobs (file_id) where file_id is not null;
alter table public.ai_jobs enable row level security;
revoke all on public.ai_jobs from anon, authenticated;

-- ---------- spend control ----------
-- Reserve the worst-case cost before a model call. Locks the (up to three) spend rows in one fixed order, so parallel
-- reservations queue on the lock and each one sees the totals the previous one left: no overshoot, no deadlock.
-- Returns the ai_usage id to settle, or NULL when a cap would be exceeded (the refusal is logged as 'over_cap').
create function public.ai_reserve(
  p_job text, p_provider text, p_model text, p_user uuid, p_class uuid, p_reserve_micros bigint,
  p_user_daily_micros bigint, p_class_daily_micros bigint
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_month date := date_trunc('month', (now() at time zone 'utc'))::date;
  v_nil constant uuid := '00000000-0000-0000-0000-000000000000';
  v_global bigint;
  r record;
  v_ok boolean := true;
  v_id uuid;
begin
  if p_reserve_micros is null or p_reserve_micros < 0 then raise exception 'bad reservation'; end if;
  select global_monthly_micros into v_global from public.ai_limits where id;
  if v_global is null then v_global := 0; end if;  -- no limits row: refuse everything

  insert into public.ai_spend (kind, job, subject, period) values ('global', '*', v_nil, v_month) on conflict do nothing;
  if p_user is not null then
    insert into public.ai_spend (kind, job, subject, period) values ('user', p_job, p_user, v_day) on conflict do nothing;
  end if;
  if p_class is not null then
    insert into public.ai_spend (kind, job, subject, period) values ('class', p_job, p_class, v_day) on conflict do nothing;
  end if;

  for r in
    select s.kind, s.spent_micros from public.ai_spend s
     where (s.kind = 'global' and s.job = '*' and s.subject = v_nil and s.period = v_month)
        or (p_user is not null and s.kind = 'user' and s.job = p_job and s.subject = p_user and s.period = v_day)
        or (p_class is not null and s.kind = 'class' and s.job = p_job and s.subject = p_class and s.period = v_day)
     order by s.kind, s.job, s.subject, s.period
     for update
  loop
    if (r.kind = 'global' and r.spent_micros + p_reserve_micros > v_global)
       or (r.kind = 'user' and r.spent_micros + p_reserve_micros > coalesce(p_user_daily_micros, 0))
       or (r.kind = 'class' and r.spent_micros + p_reserve_micros > coalesce(p_class_daily_micros, 0)) then
      v_ok := false;
    end if;
  end loop;

  if not v_ok then
    insert into public.ai_usage (job, provider, model, user_id, class_id, outcome)
    values (p_job, p_provider, p_model, p_user, p_class, 'over_cap');
    return null;
  end if;

  update public.ai_spend s set spent_micros = s.spent_micros + p_reserve_micros
   where (s.kind = 'global' and s.job = '*' and s.subject = v_nil and s.period = v_month)
      or (p_user is not null and s.kind = 'user' and s.job = p_job and s.subject = p_user and s.period = v_day)
      or (p_class is not null and s.kind = 'class' and s.job = p_job and s.subject = p_class and s.period = v_day);

  insert into public.ai_usage (job, provider, model, user_id, class_id, reserved_micros, outcome)
  values (p_job, p_provider, p_model, p_user, p_class, p_reserve_micros, 'reserved')
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.ai_reserve(text, text, text, uuid, uuid, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.ai_reserve(text, text, text, uuid, uuid, bigint, bigint, bigint) to service_role;

-- Settle a reservation to what the call really cost: the buckets it was charged to move by (actual - reserved).
-- Idempotent: a second settle of the same id does nothing. If the real cost is above the reservation the extra is
-- charged too (the cap may then be passed by that one overrun); a bucket never drops below zero.
create function public.ai_settle(p_usage uuid, p_tokens_in integer, p_tokens_out integer, p_cost_micros bigint, p_outcome text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  u public.ai_usage;
  v_delta bigint;
  v_day date;
  v_month date;
begin
  if p_outcome not in ('ok', 'error', 'invalid_output', 'timeout') then raise exception 'bad outcome'; end if;
  select * into u from public.ai_usage where id = p_usage and outcome = 'reserved' for update;
  if not found then return; end if;
  v_delta := greatest(coalesce(p_cost_micros, 0), 0) - u.reserved_micros;
  v_day := (u.created_at at time zone 'utc')::date;
  v_month := date_trunc('month', (u.created_at at time zone 'utc'))::date;
  update public.ai_spend s set spent_micros = greatest(s.spent_micros + v_delta, 0)
   where (s.kind = 'global' and s.job = '*' and s.subject = '00000000-0000-0000-0000-000000000000' and s.period = v_month)
      or (u.user_id is not null and s.kind = 'user' and s.job = u.job and s.subject = u.user_id and s.period = v_day)
      or (u.class_id is not null and s.kind = 'class' and s.job = u.job and s.subject = u.class_id and s.period = v_day);
  update public.ai_usage
     set tokens_in = greatest(coalesce(p_tokens_in, 0), 0), tokens_out = greatest(coalesce(p_tokens_out, 0), 0),
         cost_micros = greatest(coalesce(p_cost_micros, 0), 0), outcome = p_outcome
   where id = p_usage;
end $$;
revoke all on function public.ai_settle(uuid, integer, integer, bigint, text) from public, anon, authenticated;
grant execute on function public.ai_settle(uuid, integer, integer, bigint, text) to service_role;

-- A cache hit or a refusal that never reserved: a zero-cost ledger line.
create function public.ai_record(p_job text, p_provider text, p_model text, p_user uuid, p_class uuid, p_outcome text)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.ai_usage (job, provider, model, user_id, class_id, cache_hit, outcome)
  values (p_job, p_provider, p_model, p_user, p_class, p_outcome = 'cache_hit', p_outcome)
$$;
revoke all on function public.ai_record(text, text, text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.ai_record(text, text, text, uuid, uuid, text) to service_role;

-- ---------- cache ----------
-- Store a result only while every source file is still live. FOR SHARE on the file rows closes the race with a
-- takedown: a takedown that commits first is seen here (nothing stored); one that comes after waits for this insert
-- and its purge trigger then deletes the row. Returns false when a source is gone.
create function public.ai_cache_put(p_job text, p_key text, p_scope text, p_result jsonb, p_sources uuid[])
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_live integer;
begin
  p_sources := coalesce(p_sources, '{}');
  select count(*) into v_live from (
    select f.id from public.files f
     where f.id = any (p_sources) and f.taken_down_at is null
     for share
  ) live;
  if v_live < (select count(distinct s) from unnest(p_sources) s) then return false; end if;
  insert into public.ai_cache (job, cache_key, scope, result, source_file_ids)
  values (p_job, p_key, p_scope, p_result, p_sources)
  on conflict (job, cache_key, scope) do update set result = excluded.result, source_file_ids = excluded.source_file_ids,
                                                  created_at = now();
  return true;
end $$;
revoke all on function public.ai_cache_put(text, text, text, jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.ai_cache_put(text, text, text, jsonb, uuid[]) to service_role;

create function public.ai_cache_get(p_job text, p_key text, p_scope text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select c.result from public.ai_cache c where c.job = p_job and c.cache_key = p_key and c.scope = p_scope
$$;
revoke all on function public.ai_cache_get(text, text, text) from public, anon, authenticated;
grant execute on function public.ai_cache_get(text, text, text) to service_role;

-- ---------- purge on takedown or deletion ----------
-- A file hidden after a report, removed, or deleted (by its uploader, account erasure, or a takedown) loses every
-- cached AI output built from it, and its open queue rows are failed. Restoring a file does not bring them back;
-- they are rebuilt on demand.
create function private.ai_purge_file() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid := coalesce(old.id, new.id);
begin
  delete from public.ai_cache where source_file_ids @> array[v_id];
  update public.ai_jobs set status = 'failed', last_error = 'file_removed', updated_at = now()
   where file_id = v_id and status in ('pending', 'running');
  return null;
end $$;
revoke all on function private.ai_purge_file() from public, anon, authenticated;
create trigger files_ai_purge_takedown after update of taken_down_at on public.files
  for each row when (new.taken_down_at is not null and old.taken_down_at is null)
  execute function private.ai_purge_file();
create trigger files_ai_purge_delete after delete on public.files
  for each row execute function private.ai_purge_file();

-- ---------- pending queue ----------
-- Enqueue once: a second enqueue of the same (job, cache_key) while one is open returns the open row's id.
create function public.ai_enqueue(p_job text, p_key text, p_file uuid, p_page integer, p_class uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  insert into public.ai_jobs (job, cache_key, file_id, page, class_id)
  values (p_job, p_key, p_file, p_page, p_class)
  on conflict (job, cache_key) where status in ('pending', 'running') do nothing
  returning id into v_id;
  if v_id is null then
    select j.id into v_id from public.ai_jobs j
     where j.job = p_job and j.cache_key = p_key and j.status in ('pending', 'running');
  end if;
  return v_id;
end $$;
revoke all on function public.ai_enqueue(text, text, uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.ai_enqueue(text, text, uuid, integer, uuid) to service_role;

-- Claim up to p_limit rows. A row left 'running' for 10 minutes (a sweeper that died) is claimable again; one that has
-- used all its attempts is failed instead. SKIP LOCKED: two sweepers never take the same row.
create function public.ai_claim_jobs(p_limit integer, p_max_attempts integer default 3) returns setof public.ai_jobs
language plpgsql security definer set search_path = ''
as $$
begin
  update public.ai_jobs set status = 'failed', last_error = 'attempts', updated_at = now()
   where status = 'running' and locked_at < now() - interval '10 minutes' and attempts >= p_max_attempts;
  return query
  with claimed as (
    update public.ai_jobs j set status = 'running', attempts = j.attempts + 1, locked_at = now(), updated_at = now()
     where j.id in (
       select c.id from public.ai_jobs c
        where c.status = 'pending' or (c.status = 'running' and c.locked_at < now() - interval '10 minutes')
        order by c.created_at
        limit greatest(least(p_limit, 100), 0)
        for update skip locked)
    returning j.*)
  select * from claimed;
end $$;
revoke all on function public.ai_claim_jobs(integer, integer) from public, anon, authenticated;
grant execute on function public.ai_claim_jobs(integer, integer) to service_role;

-- p_status: 'done'; 'retry' (counts an attempt, failed once attempts run out); 'release' (AI off or over a cap: back
-- to pending without using an attempt); 'failed'. Only a row that is still running moves.
create function public.ai_finish_job(p_id uuid, p_status text, p_error text default null, p_max_attempts integer default 3)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_status not in ('done', 'retry', 'release', 'failed') then raise exception 'bad status'; end if;
  update public.ai_jobs j
     set status = case p_status
                    when 'done' then 'done'
                    when 'failed' then 'failed'
                    when 'release' then 'pending'
                    else case when j.attempts >= p_max_attempts then 'failed' else 'pending' end
                  end,
         attempts = case when p_status = 'release' then greatest(j.attempts - 1, 0) else j.attempts end,
         last_error = left(p_error, 80), locked_at = null, updated_at = now()
   where j.id = p_id and j.status = 'running';
end $$;
revoke all on function public.ai_finish_job(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.ai_finish_job(uuid, text, text, integer) to service_role;

-- Schedule (DISABLED until AI is switched on and a provider adapter exists). To enable, with pg_cron and pg_net:
--   select cron.schedule('ai-sweeper', '* * * * *', $$
--     select net.http_post(
--       url := 'https://<project-ref>.supabase.co/functions/v1/ai-sweeper',
--       headers := jsonb_build_object('content-type', 'application/json',
--                    'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'anon_key'),
--                    'x-sweeper-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'ai_sweeper_secret')),
--       body := '{}'::jsonb) $$);

-- ---------- account erasure ----------
-- The ledger keeps the money but forgets the person; their spend buckets go.
create function private.ai_forget_user(p_user uuid) returns void
language sql security definer set search_path = ''
as $$
  update public.ai_usage set user_id = null where user_id = p_user;
  delete from public.ai_spend where kind = 'user' and subject = p_user;
$$;
revoke all on function private.ai_forget_user(uuid) from public, anon, authenticated;

create or replace function public.erase_account_data(p_user uuid, p_delete_shared boolean default false) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.erase_user_data(p_user, coalesce(p_delete_shared, false));
  perform private.ai_forget_user(p_user);
end $$;

-- Belt and braces: any path that deletes the auth user (private.erase_user, the dashboard) forgets them too.
create function private.ai_forget_deleted_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.ai_forget_user(old.id);
  return old;
end $$;
revoke all on function private.ai_forget_deleted_user() from public, anon, authenticated;
create trigger ai_forget_on_user_delete after delete on auth.users
  for each row execute function private.ai_forget_deleted_user();
