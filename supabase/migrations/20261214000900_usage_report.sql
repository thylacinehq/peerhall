-- Free-tier usage watchdog. One service-role-only function the daily GitHub Action calls; its query also
-- keeps the free project from auto-pausing. Returns numbers only, never rows or emails.
--   * email counts come from auth.audit_log_entries (GoTrue's own log of mail-sending actions). If that table
--     is missing or unreadable they are null, never an error.
--   * r2_bytes is the sum of files.size_bytes for r2: files, an estimate (orphaned objects are not counted).
create or replace function public.usage_report()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today int;
  v_month int;
  v_actions constant text[] := array['user_confirmation_requested', 'user_recovery_requested', 'user_invited',
    'user_reauthenticate_requested', 'user_signedup_otp', 'magiclink', 'otp'];
begin
  begin
    if to_regclass('auth.audit_log_entries') is not null then
      execute $q$select count(*) filter (where created_at >= date_trunc('day', now()))::int,
                        count(*) filter (where created_at >= date_trunc('month', now()))::int
                 from auth.audit_log_entries
                 where created_at >= date_trunc('month', now()) and payload->>'action' = any($1)$q$
        into v_today, v_month using v_actions;
    end if;
  exception when others then
    v_today := null; v_month := null;
  end;

  return jsonb_build_object(
    'generated_at', now(),
    'db_bytes', pg_database_size(current_database()),
    'r2_bytes', (select coalesce(sum(size_bytes), 0)::bigint from public.files where storage_path like 'r2:%'),
    'files', (select count(*)::int from public.files),
    'profiles', (select count(*)::int from public.profiles),
    'new_users_30d', (select count(*)::int from auth.users where created_at >= now() - interval '30 days'),
    'mau_30d', (select count(distinct id)::int from auth.users where last_sign_in_at >= now() - interval '30 days'),
    'emails_today', v_today,
    'emails_month', v_month,
    'client_errors_24h', (select count(*)::int from public.client_errors where received_at >= now() - interval '24 hours'),
    'rate_events', (select count(*)::int from private.rate_events)
  );
end;
$$;

revoke all on function public.usage_report() from public, anon, authenticated;
grant execute on function public.usage_report() to service_role;
