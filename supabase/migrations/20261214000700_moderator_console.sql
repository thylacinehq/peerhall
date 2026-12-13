-- Moderator console: one queue over chat holds and reports, takedown requests, flagged class items and flagged files,
-- one set of actions, and an append-only audit of everything a moderator opens or does.
--
--   * Only an admin (JWT app_metadata.role = admin) can call any of this; every function checks private.is_admin().
--   * The queue lists cases WITHOUT message text. A moderator sees a snapshot only by opening a case, and every
--     open is written to mod_audit (who opened what, when). That is the privacy rule: no browsing, only cases.
--   * mod_audit is append-only (a trigger refuses update and delete) and has no foreign keys, so deleting an
--     account does not rewrite history.
--   * Items and files have no status column of their own: a case is open while it has flags newer than the last
--     moderator action on it, so a fresh flag after a decision reopens it.

-- ---------- Audit ----------
create table public.mod_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null check (action in ('view', 'allow', 'remove', 'remove_strike', 'mute_24h', 'suspend', 'dismiss')),
  case_kind text not null check (case_kind in ('chat', 'takedown', 'item', 'file')),
  case_ref uuid not null,
  target_user uuid,
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default clock_timestamp()
);
create index mod_audit_case_idx on public.mod_audit (case_kind, case_ref, created_at desc);
create index mod_audit_actor_idx on public.mod_audit (actor_id, created_at desc);

create function private.mod_audit_append_only() returns trigger
language plpgsql set search_path = ''
as $$ begin raise exception 'the moderation audit is append-only' using errcode = '42501'; end $$;
revoke all on function private.mod_audit_append_only() from public, anon, authenticated;
create trigger mod_audit_no_change before update or delete on public.mod_audit
  for each row execute function private.mod_audit_append_only();
create trigger mod_audit_no_truncate before truncate on public.mod_audit
  for each statement execute function private.mod_audit_append_only();

alter table public.mod_audit enable row level security;
revoke all on public.mod_audit from anon, authenticated;
grant select on public.mod_audit to authenticated;
grant select, insert on public.mod_audit to service_role;
create policy mod_audit_admin_read on public.mod_audit for select to authenticated using ((select private.is_admin()));
-- No insert policy and no insert grant: rows are written only by the SECURITY DEFINER functions below.

-- ---------- Flagged files ----------
create table public.file_flags (
  file_id uuid not null references public.files (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  primary key (file_id, user_id)
);
create index file_flags_user_idx on public.file_flags (user_id);
alter table public.file_flags enable row level security;
revoke all on public.file_flags from anon, authenticated;
grant select on public.file_flags to authenticated;
create policy file_flags_read on public.file_flags for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

create function public.flag_file(p_file uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); f public.files%rowtype;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  select * into f from public.files where id = p_file and taken_down_at is null
     and private.can_see(share_level, class_id, college_id, university_id, uploader_id);
  if not found then raise exception 'no such file' using errcode = 'P0002'; end if;
  if f.uploader_id = v_uid then raise exception 'you cannot flag your own file' using errcode = '22023'; end if;
  perform private.rate_limit('file_flag', v_uid::text, 20, interval '1 day');
  insert into public.file_flags (file_id, user_id, reason) values (p_file, v_uid, left(nullif(trim(p_reason), ''), 500))
    on conflict (file_id, user_id) do nothing;
end $$;
revoke all on function public.flag_file(uuid, text) from public, anon;
grant execute on function public.flag_file(uuid, text) to authenticated;

-- ---------- Which item and file cases are open ----------
create function private.mod_item_open(p_item uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.class_items i
     where i.id = p_item and i.retracted_at is null
       and exists (select 1 from public.item_flags f where f.item_id = i.id)
       and not exists (select 1 from public.mod_audit a
                        where a.case_kind = 'item' and a.case_ref = i.id and a.action <> 'view'
                          and a.created_at >= (select max(f.created_at) from public.item_flags f where f.item_id = i.id)))
$$;
create function private.mod_file_open(p_file uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.files x
     where x.id = p_file and x.taken_down_at is null
       and exists (select 1 from public.file_flags f where f.file_id = x.id)
       and not exists (select 1 from public.mod_audit a
                        where a.case_kind = 'file' and a.case_ref = x.id and a.action <> 'view'
                          and a.created_at >= (select max(f.created_at) from public.file_flags f where f.file_id = x.id)))
$$;
revoke all on function private.mod_item_open(uuid), private.mod_file_open(uuid) from public, anon, authenticated;

-- ---------- The queue: no message text, only what is needed to order and label a case ----------
create function public.mod_queue() returns table (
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
    select 'takedown', t.id, 3, t.resolve_due_at, t.created_at,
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

-- ---------- Open one case: the snapshot, who reported, the account's history. Logged. ----------
create function private.mod_history(p_user uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when p_user is null then null else jsonb_build_object(
    'id', p_user,
    'name', coalesce((select display_name from public.profiles where id = p_user), ''),
    'suspended', exists (select 1 from public.profiles where id = p_user and status = 'suspended'),
    'muted_until', (select until from public.chat_mutes where user_id = p_user and until > now()),
    'strikes_30d', (select count(*) from public.chat_strikes where user_id = p_user and created_at > now() - interval '30 days'),
    'strikes', coalesce((select jsonb_agg(jsonb_build_object('reason', s.reason, 'at', s.created_at) order by s.created_at desc)
                           from (select reason, created_at from public.chat_strikes where user_id = p_user
                                  order by created_at desc limit 10) s), '[]'::jsonb),
    'actions', coalesce((select jsonb_agg(jsonb_build_object('action', a.action, 'kind', a.case_kind, 'note', a.note, 'at', a.created_at)
                                          order by a.created_at desc)
                           from (select action, case_kind, note, created_at from public.mod_audit
                                  where target_user = p_user and action <> 'view' order by created_at desc limit 10) a), '[]'::jsonb)
  ) end
$$;
revoke all on function private.mod_history(uuid) from public, anon, authenticated;

create function public.mod_open_case(p_kind text, p_ref uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_target uuid; v_out jsonb;
  q public.moderation_queue%rowtype; m public.conversation_messages%rowtype;
  t public.takedown_requests%rowtype; f public.files%rowtype; i public.class_items%rowtype;
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  if p_kind = 'chat' then
    select * into q from public.moderation_queue where id = p_ref and status = 'open';
    if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
    v_target := q.author_id;
    select * into m from public.conversation_messages where id = q.message_id;
    v_out := jsonb_build_object('kind', 'chat', 'ref', q.id, 'source', q.source, 'reasons', q.reasons, 'created_at', q.created_at,
      'category', m.category, 'state', m.state,
      'report_count', (select count(*) from public.chat_reports c where c.message_id = q.message_id),
      'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', c.reason, 'details', c.details) order by c.created_at)
                             from public.chat_reports c where c.message_id = q.message_id), '[]'::jsonb),
      -- The message, and at most four before it. Nothing after, nothing from other conversations.
      'body', coalesce(m.body, q.snapshot ->> 'body'),
      'context', coalesce((select jsonb_agg(jsonb_build_object('who', case when x.author_id = q.author_id then 'author' else 'other' end,
                                                               'body', x.body, 'at', x.created_at) order by x.created_at)
                             from (select author_id, body, created_at from public.conversation_messages
                                    where conversation_id = m.conversation_id and created_at < m.created_at and state = 'delivered'
                                    order by created_at desc limit 4) x), '[]'::jsonb),
      'strikes_30d_at_hold', q.snapshot -> 'strikes_30d');
  elsif p_kind = 'takedown' then
    select * into t from public.takedown_requests where id = p_ref and resolved_at is null;
    if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
    select * into f from public.files where id = t.file_id;
    v_target := f.uploader_id;
    v_out := jsonb_build_object('kind', 'takedown', 'ref', t.id, 'status', t.status, 'created_at', t.created_at,
      'due_at', t.resolve_due_at, 'ack_due_at', t.ack_due_at, 'requester', t.requester_name, 'requester_email', t.requester_email,
      'reason', t.reason, 'target', t.target_description, 'file_title', f.title, 'file_kind', f.kind);
  elsif p_kind = 'item' then
    if not private.mod_item_open(p_ref) then raise exception 'no open case' using errcode = 'P0002'; end if;
    select * into i from public.class_items where id = p_ref;
    v_target := i.created_by;
    v_out := jsonb_build_object('kind', 'item', 'ref', i.id, 'title', i.title, 'item_kind', i.kind, 'body', i.source_text,
      'seen_via', i.seen_via, 'hidden', i.hidden_at is not null, 'created_at', i.created_at,
      'report_count', (select count(*) from public.item_flags where item_id = i.id),
      'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', 'flagged', 'details', f2.reason) order by f2.created_at)
                             from public.item_flags f2 where f2.item_id = i.id), '[]'::jsonb));
  elsif p_kind = 'file' then
    if not private.mod_file_open(p_ref) then raise exception 'no open case' using errcode = 'P0002'; end if;
    select * into f from public.files where id = p_ref;
    v_target := f.uploader_id;
    v_out := jsonb_build_object('kind', 'file', 'ref', f.id, 'title', f.title, 'file_kind', f.kind, 'created_at', f.created_at,
      'report_count', (select count(*) from public.file_flags where file_id = f.id),
      'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', 'flagged', 'details', f2.reason) order by f2.created_at)
                             from public.file_flags f2 where f2.file_id = f.id), '[]'::jsonb));
  else
    raise exception 'unknown case kind' using errcode = '22023';
  end if;
  insert into public.mod_audit (actor_id, action, case_kind, case_ref, target_user) values (v_actor, 'view', p_kind, p_ref, v_target);
  return v_out || jsonb_build_object('account', private.mod_history(v_target));
end $$;
revoke all on function public.mod_open_case(text, uuid) from public, anon;
grant execute on function public.mod_open_case(text, uuid) to authenticated;

-- ---------- Act on a case ----------
-- allow    deliver or restore; a takedown is rejected (the file stays up)
-- remove   take it down, no strike
-- remove_strike   take it down and give the author a strike (three in 30 days mute chat for a day)
-- mute_24h take it down and pause the author's chat for 24 hours
-- suspend  take it down, strike, suspend the account; a note is required
-- dismiss  the report was wrong: leave it as it was (a hidden chat message comes back)
create function public.mod_act(p_kind text, p_ref uuid, p_action text, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_remove boolean := p_action in ('remove', 'remove_strike', 'mute_24h', 'suspend');
  v_target uuid; v_msg uuid;
  q public.moderation_queue%rowtype; t public.takedown_requests%rowtype;
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  if p_kind not in ('chat', 'takedown', 'item', 'file') then raise exception 'unknown case kind' using errcode = '22023'; end if;
  if p_action not in ('allow', 'remove', 'remove_strike', 'mute_24h', 'suspend', 'dismiss') then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if p_action = 'suspend' and v_note is null then raise exception 'a note is required to suspend' using errcode = '22023'; end if;
  if char_length(v_note) > 1000 then raise exception 'the note is too long' using errcode = '22023'; end if;

  if p_kind = 'chat' then
    select * into q from public.moderation_queue where id = p_ref and status = 'open' for update;
    if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
    v_target := q.author_id; v_msg := q.message_id;
    if v_msg is null and p_action in ('allow', 'remove', 'remove_strike') then
      raise exception 'this case is about an account, not a message' using errcode = '22023';
    end if;
    if v_msg is not null then
      if v_remove then
        update public.conversation_messages set state = 'blocked', hidden = true, category = coalesce(category, 'reported') where id = v_msg;
      elsif p_action = 'allow' then
        update public.conversation_messages set state = 'delivered', hidden = false where id = v_msg;
      else
        update public.conversation_messages set hidden = false where id = v_msg and state = 'delivered';
      end if;
    end if;
    update public.moderation_queue
       set status = case when p_action = 'allow' then 'restored' when p_action = 'dismiss' then 'dismissed' else 'removed' end,
           reviewed_by = v_actor, reviewed_at = now()
     where id = q.id;
  elsif p_kind = 'takedown' then
    select * into t from public.takedown_requests where id = p_ref and resolved_at is null for update;
    if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
    select uploader_id into v_target from public.files where id = t.file_id;
    perform public.admin_resolve_takedown(t.id, v_remove, v_note);
  elsif p_kind = 'item' then
    if not private.mod_item_open(p_ref) then raise exception 'no open case' using errcode = 'P0002'; end if;
    select created_by into v_target from public.class_items where id = p_ref;
    if v_remove then update public.class_items set retracted_at = now(), updated_at = now() where id = p_ref;
    elsif p_action = 'allow' then update public.class_items set hidden_at = null, updated_at = now() where id = p_ref;
    end if;
  else
    if not private.mod_file_open(p_ref) then raise exception 'no open case' using errcode = 'P0002'; end if;
    select uploader_id into v_target from public.files where id = p_ref;
    if v_remove then update public.files set taken_down_at = now() where id = p_ref; end if;
  end if;

  if p_action in ('remove_strike', 'suspend') then
    perform private.chat_add_strike(v_target, 'removed', v_msg);
  end if;
  if p_action = 'mute_24h' then
    if v_target is null then raise exception 'no account to mute' using errcode = '22023'; end if;
    insert into public.chat_mutes (user_id, until, reason) values (v_target, now() + interval '24 hours', 'moderator')
      on conflict (user_id) do update set until = greatest(public.chat_mutes.until, excluded.until);
  end if;
  if p_action = 'suspend' then
    if v_target is null then raise exception 'no account to suspend' using errcode = '22023'; end if;
    perform public.admin_set_user_status(v_target, 'suspended');
  end if;

  insert into public.mod_audit (actor_id, action, case_kind, case_ref, target_user, note)
    values (v_actor, p_action, p_kind, p_ref, v_target, v_note);
end $$;
revoke all on function public.mod_act(text, uuid, text, text) from public, anon;
grant execute on function public.mod_act(text, uuid, text, text) to authenticated;
