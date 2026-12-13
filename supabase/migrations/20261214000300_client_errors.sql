-- Client error reports (research 2026-12-14, quality gap 3): zero running cost, no personal data.
-- The app scrubs each report before it leaves the device (no emails, numbers, URLs or query strings; file:line frames only;
-- a route PATTERN, never the real URL; no user id). This table is the second wall: the shape is enforced here too.
--   * insert-only for anon and authenticated; nobody reads through the API, the service role (dashboard, SQL) does
--   * every column is size-checked, so a hostile client cannot park megabytes here
--   * a per-key rate limit and a project-wide ceiling, both per day, via a before-insert trigger
--   * rows older than 30 days are removed by the existing maintenance function

create table public.client_errors (
  id uuid primary key default gen_random_uuid(),
  received_at timestamptz not null default now(),
  occurred_at timestamptz not null check (occurred_at > now() - interval '3 days' and occurred_at < now() + interval '1 hour'),
  source text not null check (source in ('error', 'rejection', 'boundary')),
  message text not null check (char_length(message) between 1 and 300),
  frames text[] not null default '{}' check (cardinality(frames) <= 8 and char_length(array_to_string(frames, ' ')) <= 800),
  route text not null check (char_length(route) between 1 and 80),
  app_version text not null check (char_length(app_version) between 1 and 24),
  browser text not null check (char_length(browser) between 1 and 24),
  seen int not null default 1 check (seen between 1 and 1000)
);
create index client_errors_received_idx on public.client_errors (received_at);

alter table public.client_errors enable row level security;
revoke all on public.client_errors from public, anon, authenticated;
grant insert on public.client_errors to anon, authenticated;
create policy client_errors_insert on public.client_errors for insert to anon, authenticated with check (true);
-- No select, update or delete policy: with RLS on, the API roles can do none of them.

create function private.client_errors_rate() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_key text := coalesce((select auth.uid())::text, private.client_key());
begin
  perform private.rate_limit('client_error', v_key, 200, interval '1 day');
  perform private.rate_limit('client_error_all', 'global', 5000, interval '1 day');
  return new;
end $$;
revoke all on function private.client_errors_rate() from public, anon, authenticated;
create trigger client_errors_rate before insert on public.client_errors
  for each row execute function private.client_errors_rate();

-- Retention: the existing sweeper (hourly via pg_cron, or public.run_maintenance()) also drops reports after 30 days.
create or replace function private.cleanup_rate_events(p_keep interval default interval '1 day') returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_rate bigint; v_queue bigint; v_err bigint;
begin
  delete from private.rate_events where at < now() - greatest(p_keep, interval '1 day');
  get diagnostics v_rate = row_count;
  delete from public.pending_storage_deletions where done_at is not null and done_at < now() - interval '30 days';
  get diagnostics v_queue = row_count;
  delete from public.client_errors where received_at < now() - interval '30 days';
  get diagnostics v_err = row_count;
  return v_rate + v_queue + v_err;
end $$;
revoke all on function private.cleanup_rate_events(interval) from public, anon, authenticated;
