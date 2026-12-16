-- Moderator console, second pass (staging gap audit #31, #44). Idempotent: safe to run twice.
--
--   1. mod_queue also returns each takedown's lane ('urgent' 2 h, 'government' 3 h, 'copyright' 36 h, 'general'
--      7 days) and when its file was hidden, so the console shows the real deadline instead of one fixed sentence.
--      The return type grows, so the function is dropped and made again (with its grants).
--   2. mod_open_case adds the takedown fields the console was missing: lane, act-by time, hidden time, channel
--      (signed in or the public form), the named target, and whether a file is named at all.
--   3. mod_act:
--        * a takedown never gives a chat strike. Copyright strikes live on file_removals (3 turn uploads off); a
--          chat strike would also count toward a chat mute, which has nothing to do with a file. So 'remove_strike'
--          and 'mute_24h' are refused on a takedown, and 'suspend' on a takedown suspends without a chat strike.
--        * 'dismiss' on a flagged notice puts it back (clears hidden_at), the same as on a reported chat message.
--          Before, a notice hidden by flags stayed hidden after the moderator said the flags were wrong.
-- Clients keep working without this migration: the console falls back to reading the lane from the reason's first
-- line, and the old mod_act still runs (with the old strike behaviour).

-- ---------- 1. The queue ----------
drop function if exists public.mod_queue();
create function public.mod_queue() returns table (
  kind text, ref uuid, severity int, due_at timestamptz, created_at timestamptz,
  label text, reasons text[], report_count int, category text, source text, lane text, hidden_at timestamptz)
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
           (select m.category from public.conversation_messages m where m.id = q.message_id) cat, q.source src,
           null::text ln, null::timestamptz h
      from public.moderation_queue q where q.status = 'open'),
  tk as (
    select 'takedown', t.id, 3,
           case when t.lane <> 'general' and t.hidden_at is null then t.hide_due_at else t.resolve_due_at end,
           t.created_at,
           coalesce((select f.title from public.files f where f.id = t.file_id), left(t.target_description, 80)),
           array[left(t.reason, 80)], 0, null::text, t.status, t.lane, t.hidden_at
      from public.takedown_requests t where t.resolved_at is null),
  it as (
    select 'item', i.id, least(3, greatest(1, i.flag_count)), null::timestamptz,
           (select min(f.created_at) from public.item_flags f where f.item_id = i.id),
           i.title, array(select distinct f.reason from public.item_flags f where f.item_id = i.id and f.reason is not null limit 5),
           (select count(*)::int from public.item_flags f where f.item_id = i.id), null::text,
           case when i.hidden_at is null then 'flagged' else 'hidden' end, null::text, i.hidden_at
      from public.class_items i where private.mod_item_open(i.id)),
  fl as (
    select 'file', x.id, least(3, greatest(1, 1 + (select count(*)::int from public.file_flags f where f.file_id = x.id) / 2)),
           null::timestamptz, (select min(f.created_at) from public.file_flags f where f.file_id = x.id),
           x.title, array(select distinct f.reason from public.file_flags f where f.file_id = x.id and f.reason is not null limit 5),
           (select count(*)::int from public.file_flags f where f.file_id = x.id), null::text, 'flagged', null::text, null::timestamptz
      from public.files x where private.mod_file_open(x.id))
  select u.* from (select * from chat union all select * from tk union all select * from it union all select * from fl) u
   order by (u.d is null), u.d, u.s desc, u.c;
end $$;
revoke all on function public.mod_queue() from public, anon;
grant execute on function public.mod_queue() to authenticated;

-- ---------- 2. Open one case ----------
create or replace function public.mod_open_case(p_kind text, p_ref uuid) returns jsonb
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
      'reason', t.reason, 'target', t.target_description, 'file_title', f.title, 'file_kind', f.kind,
      'lane', t.lane, 'hide_due_at', t.hide_due_at, 'hidden_at', t.hidden_at, 'channel', t.channel,
      'has_file', t.file_id is not null);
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

-- ---------- 3. Act on a case ----------
create or replace function public.mod_act(p_kind text, p_ref uuid, p_action text, p_note text default null) returns void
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
  -- A complaint about a file is not chat behaviour: no chat strike, no chat mute from here.
  if p_kind = 'takedown' and p_action in ('remove_strike', 'mute_24h') then
    raise exception 'a takedown does not give chat strikes or mutes' using errcode = '22023';
  end if;

  if p_kind = 'chat' then
    select * into q from public.moderation_queue where id = p_ref and status = 'open' for update;
    if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
    v_target := q.author_id; v_msg := q.message_id;
    -- A held message request (migration 20261217000400 adds request_id) is about a message too: closing the case
    -- delivers or blocks the request through that migration's trigger. Read as jsonb so this runs without it.
    if v_msg is null and (to_jsonb(q) ->> 'request_id') is null and p_action in ('allow', 'remove', 'remove_strike') then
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
    -- Allow and dismiss both put a notice that flags hid back in the class.
    elsif p_action in ('allow', 'dismiss') then update public.class_items set hidden_at = null, updated_at = now() where id = p_ref;
    end if;
  else
    if not private.mod_file_open(p_ref) then raise exception 'no open case' using errcode = 'P0002'; end if;
    select uploader_id into v_target from public.files where id = p_ref;
    if v_remove then update public.files set taken_down_at = now() where id = p_ref; end if;
  end if;

  if p_action in ('remove_strike', 'suspend') and p_kind <> 'takedown' then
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

-- ---------- 4. Objections: opened through an audited call, and closed without a restore ----------
-- Opening an objection used to read file_removals directly: the uploader's text and id reached the moderator with no
-- 'view' row, the only case kind that skipped the audit. mod_open_objection writes it (case_kind 'takedown', the same
-- ref admin_restore_file uses). And an objection could only end in a restore, so one where the file must stay down (a
-- court order came in, or the moderator decides the objection fails) sat in the queue for good. mod_keep_down closes
-- it with a required note; the file stays down and its hash block stays. A later restore still works (a court can
-- side with the uploader after all). Clients without this part fall back to the direct read and offer only Restore.
alter table public.file_removals add column if not exists kept_down_at timestamptz;
alter table public.file_removals add column if not exists kept_down_note text;
alter table public.file_removals drop constraint if exists file_removals_kept_down_check;
alter table public.file_removals add constraint file_removals_kept_down_check check (
  (kept_down_at is null or (objected_at is not null and kept_down_note is not null))
  and (kept_down_note is null or char_length(kept_down_note) between 1 and 1000));

alter table public.mod_audit drop constraint if exists mod_audit_action_check;
alter table public.mod_audit add constraint mod_audit_action_check
  check (action in ('view', 'allow', 'remove', 'remove_strike', 'mute_24h', 'suspend', 'dismiss', 'hide', 'restore', 'keep_down'));

create or replace function public.mod_open_objection(p_removal uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare r public.file_removals%rowtype;
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  select * into r from public.file_removals
   where id = p_removal and objected_at is not null and restored_at is null and kept_down_at is null;
  if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
  insert into public.mod_audit (actor_id, action, case_kind, case_ref, target_user, note)
    values ((select auth.uid()), 'view', 'takedown', coalesce(r.takedown_id, r.id), r.uploader_id, 'objection');
  return jsonb_build_object('kind', 'objection', 'ref', r.id, 'lane', r.lane, 'removed_at', r.removed_at,
    'objected_at', r.objected_at, 'objection', r.objection, 'restore_from', r.objected_at + private.restore_wait(),
    'file_title', (select f.title from public.files f where f.id = r.file_id),
    'account', private.mod_history(r.uploader_id));
end $$;
revoke all on function public.mod_open_objection(uuid) from public, anon;
grant execute on function public.mod_open_objection(uuid) to authenticated;

create or replace function public.mod_keep_down(p_removal uuid, p_note text) returns void
language plpgsql security definer set search_path = ''
as $$
declare r public.file_removals%rowtype; v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  if v_note is null then raise exception 'a note is required to keep the file down' using errcode = '22023'; end if;
  if char_length(v_note) > 1000 then raise exception 'the note is too long' using errcode = '22023'; end if;
  select * into r from public.file_removals
   where id = p_removal and objected_at is not null and restored_at is null and kept_down_at is null for update;
  if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
  update public.file_removals set kept_down_at = now(), kept_down_note = v_note where id = r.id;
  insert into public.mod_audit (actor_id, action, case_kind, case_ref, target_user, note)
    values ((select auth.uid()), 'keep_down', 'takedown', coalesce(r.takedown_id, r.id), r.uploader_id, v_note);
end $$;
revoke all on function public.mod_keep_down(uuid, text) from public, anon;
grant execute on function public.mod_keep_down(uuid, text) to authenticated;
