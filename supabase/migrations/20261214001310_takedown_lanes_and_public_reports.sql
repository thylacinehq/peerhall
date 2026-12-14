-- Takedown lanes and reports from people with no account (who-sees-what audit, 2026-12-14).
--
--   1. Two new lanes beside 'general' and 'copyright':
--        'urgent'     reasons intimate | impersonation | personal ("about me"). Act within 2 hours. When a signed-in
--                     person names a file they can see, that one file is hidden at once (at most 3 such hides per
--                     person per day; past that the report still lands, without the hide).
--        'government' reason government (an order from a government agency or a court). Act within 3 hours.
--      hide_due_at is the "act by" time in every lane but 'general'. Copyright stays 36 hours and is never hidden
--      automatically: only an admin hides it (admin_hide_for_takedown).
--      The numbers live in prototype/src/data/legal-rules.ts too (URGENT_HIDE_HOURS, GOVERNMENT_ACT_HOURS) and a test
--      keeps them equal.
--   2. takedown_requests.channel: 'account' (a signed-in person, the only thing a client insert can be) or 'public'
--      (the signed-out form, through the report-public Edge Function and public.report_public). A public report NEVER
--      hides anything by itself, whatever its lane; it only sets the deadline for a person to look.
--   3. public.report_public: service_role only. Per-caller limit 5 an hour (the key is a hash the Edge Function makes
--      from the caller's address, never the address itself) and a global ceiling of 200 a day.
-- Not legal advice.

-- ---------- 1 and 2. Columns ----------
alter table public.takedown_requests drop constraint takedown_requests_lane_check;
alter table public.takedown_requests add constraint takedown_requests_lane_check
  check (lane in ('general', 'copyright', 'urgent', 'government'));
-- An upheld report keeps its lane on the removal record (only 'copyright' removals count as strikes).
alter table public.file_removals drop constraint file_removals_lane_check;
alter table public.file_removals add constraint file_removals_lane_check
  check (lane in ('general', 'copyright', 'urgent', 'government'));
alter table public.takedown_requests
  add column channel text not null default 'account' check (channel in ('account', 'public'));
-- A client insert is always 'account' (no insert grant on channel); a public row has no requester id.
alter table public.takedown_requests
  add constraint takedown_public_has_no_requester check (channel = 'account' or requester_id is null);

create function private.urgent_hide_hours() returns interval
language sql immutable set search_path = '' as $$ select interval '2 hours' $$;
create function private.government_act_hours() returns interval
language sql immutable set search_path = '' as $$ select interval '3 hours' $$;
revoke all on function private.urgent_hide_hours() from public, anon, authenticated;
revoke all on function private.government_act_hours() from public, anon, authenticated;

-- The lane, from the reason id on the first line of `reason` (mappers.takedownInsert). Staff entering a complaint as
-- service_role may set lane = 'copyright' directly, as before.
create or replace function private.takedown_lane() returns trigger
language plpgsql set search_path = ''
as $$
declare v_head text := lower(split_part(new.reason, E'\n', 1));
begin
  if v_head = 'government' or new.lane = 'government' then
    new.lane := 'government';
    new.hide_due_at := new.created_at + private.government_act_hours();
  elsif v_head in ('intimate', 'impersonation', 'personal') or new.lane = 'urgent' then
    new.lane := 'urgent';
    new.hide_due_at := new.created_at + private.urgent_hide_hours();
  elsif new.file_id is not null and (new.lane = 'copyright' or v_head = 'copyright') then
    new.lane := 'copyright';
    new.hide_due_at := new.created_at + interval '36 hours';
  else
    new.lane := 'general';
    new.hide_due_at := null;
  end if;
  return new;
end $$;
revoke all on function private.takedown_lane() from public, anon, authenticated;
-- takedown_lane runs as the caller and calls these two.
grant execute on function private.urgent_hide_hours(), private.government_act_hours() to authenticated, service_role;

-- Urgent lane, signed in, names a file the reporter can see: hide that one file now. Runs after takedown_lane
-- (triggers fire in name order). Security definer so it can set taken_down_at; it checks everything itself.
create function private.takedown_urgent_hide() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_now timestamptz := now();
begin
  if new.lane <> 'urgent' or new.channel <> 'account' or new.file_id is null
     or v_uid is null or new.requester_id is distinct from v_uid then
    return new;
  end if;
  if not exists (select 1 from public.files f where f.id = new.file_id and f.taken_down_at is null
                   and private.can_see(f.share_level, f.class_id, f.college_id, f.university_id, f.uploader_id)) then
    return new;
  end if;
  -- At most 3 instant hides per person per day. A count, not rate_check: going over must not lose the report.
  if (select count(*) from private.rate_events where bucket = 'urgent_hide' and key = v_uid::text
        and at > v_now - interval '1 day') >= 3 then
    return new;
  end if;
  perform private.rate_note('urgent_hide', v_uid::text);
  update public.files set taken_down_at = coalesce(taken_down_at, v_now) where id = new.file_id;
  new.hidden_at := v_now;
  new.acknowledged_at := coalesce(new.acknowledged_at, v_now);
  new.status := 'in_review';
  return new;
end $$;
revoke all on function private.takedown_urgent_hide() from public, anon, authenticated;
create trigger takedown_urgent_hide before insert on public.takedown_requests
  for each row execute function private.takedown_urgent_hide();

-- The freeze also covers the channel.
create or replace function private.freeze_takedown() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at
     or new.ack_due_at is distinct from old.ack_due_at or new.resolve_due_at is distinct from old.resolve_due_at
     or new.lane is distinct from old.lane or new.hide_due_at is distinct from old.hide_due_at
     or new.channel is distinct from old.channel
     or (old.hidden_at is not null and new.hidden_at is distinct from old.hidden_at)
     or new.reason is distinct from old.reason or new.target_description is distinct from old.target_description
     or (new.file_id is distinct from old.file_id and new.file_id is not null)
     or (new.requester_id is distinct from old.requester_id and new.requester_id is not null)
     or (new.requester_id is not null and (new.requester_name is distinct from old.requester_name
                                           or new.requester_email is distinct from old.requester_email)) then
    raise exception 'takedown record fields are immutable' using errcode = '42501';
  end if;
  if old.resolved_at is not null and (new.status is distinct from old.status or new.resolved_at is distinct from old.resolved_at
       or new.resolution_note is distinct from old.resolution_note or new.acknowledged_at is distinct from old.acknowledged_at
       or new.hidden_at is distinct from old.hidden_at) then
    raise exception 'a closed takedown record is final' using errcode = '42501';
  end if;
  return new;
end $$;

-- ---------- 3. Reports from the signed-out form ----------
-- p_key: an opaque per-caller key (the Edge Function hashes the address). p_file: the file the report started from,
-- if any; an unknown id is dropped (the title stays in p_target). Returns the new report's id.
create function public.report_public(
  p_key text, p_name text, p_email text, p_target text, p_reason text, p_file uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_file uuid;
begin
  if coalesce(trim(p_key), '') = '' or char_length(p_key) > 128 then
    raise exception 'missing caller key' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'say who you are in 1 to 120 characters' using errcode = '22023';
  end if;
  if trim(coalesce(p_email, '')) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(p_email) > 254 then
    raise exception 'give an email address we can write to' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_target, ''))) not between 3 and 300 then
    raise exception 'say which file or page in 3 to 300 characters' using errcode = '22023';
  end if;
  if char_length(coalesce(p_reason, '')) not between 1 and 4100 then
    raise exception 'the reason is too long' using errcode = '22023';
  end if;
  perform private.rate_limit('report_public_all', 'global', 200, interval '1 day');
  perform private.rate_limit('report_public', p_key, 5, interval '1 hour');
  select f.id into v_file from public.files f where f.id = p_file;
  insert into public.takedown_requests (requester_id, requester_name, requester_email, file_id, target_description, reason, channel)
    values (null, trim(p_name), lower(trim(p_email)), v_file, trim(p_target), p_reason, 'public')
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.report_public(text, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.report_public(text, text, text, text, text, uuid) to service_role;

-- ---------- Moderator queue: every lane but 'general' is due at its act-by time until something is hidden ----------
create or replace function public.mod_queue() returns table (
  kind text, ref uuid, severity int, due_at timestamptz, created_at timestamptz,
  label text, reasons text[], report_count int, category text, source text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  return query
  with chat as (
    select 'chat'::text k, q.id r,
           case when q.source = 'strikes' or q.reasons && array['sexual', 'hate', 'harassment']
                  or (select count(*) from public.chat_reports c where c.message_id = q.message_id) >= 3 then 3
                when q.source = 'hold' then 2 else 1 end s,
           null::timestamptz d, q.created_at c, null::text l, q.reasons rs,
           (select count(*)::int from public.chat_reports c where c.message_id = q.message_id) n,
           (select m.category from public.conversation_messages m where m.id = q.message_id) cat, q.source src
      from public.moderation_queue q where q.status = 'open'),
  tk as (
    select 'takedown', t.id, 3,
           case when t.lane <> 'general' and t.hidden_at is null then t.hide_due_at else t.resolve_due_at end,
           t.created_at,
           coalesce((select f.title from public.files f where f.id = t.file_id), left(t.target_description, 80)),
           array[left(t.reason, 80)], 0, null::text, t.status
      from public.takedown_requests t where t.resolved_at is null),
  it as (
    select 'item', i.id, least(3, greatest(1, i.flag_count)), null::timestamptz,
           (select min(f.created_at) from public.item_flags f where f.item_id = i.id),
           i.title, array(select distinct f.reason from public.item_flags f where f.item_id = i.id and f.reason is not null limit 5),
           (select count(*)::int from public.item_flags f where f.item_id = i.id), null::text,
           case when i.hidden_at is null then 'flagged' else 'hidden' end
      from public.class_items i where private.mod_item_open(i.id)),
  fl as (
    select 'file', x.id, least(3, greatest(1, 1 + (select count(*)::int from public.file_flags f where f.file_id = x.id) / 2)),
           null::timestamptz, (select min(f.created_at) from public.file_flags f where f.file_id = x.id),
           x.title, array(select distinct f.reason from public.file_flags f where f.file_id = x.id and f.reason is not null limit 5),
           (select count(*)::int from public.file_flags f where f.file_id = x.id), null::text, 'flagged'
      from public.files x where private.mod_file_open(x.id))
  select u.* from (select * from chat union all select * from tk union all select * from it union all select * from fl) u
   order by (u.d is null), u.d, u.s desc, u.c;
end $$;
revoke all on function public.mod_queue() from public, anon;
grant execute on function public.mod_queue() to authenticated;
