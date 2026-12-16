-- Lane 4 (privacy). Two fixes from the staging gap audit, both safe to run twice.
--
-- 1. class_stats consent (#26). Counts from a class include only people who said yes to `class_stats`, and the k rule
--    ("8 or more in the class") is checked against those people, not the whole class. A class of 6 never shows a count.
--    No per-file count ("kept by 9") is computed on the server yet; any that is added must use
--    private.in_class_stats() so a person who said no is never in it.
--
-- 2. Held messages reach a moderator (#29). Until the moderate-message Edge Function is deployed, a soft-flagged DM
--    or first message of a request stays 'pending' with nobody to look at it. Both now go into moderation_queue as a
--    'hold' at once. When the message or request leaves pending some other way (the AI check, or a moderator), its
--    open hold is closed. A moderator closing a request's hold delivers it (allowed or dismissed) or blocks it.

-- ---------- 1. class_stats ----------

-- The person's latest answer for class_stats. No row means no.
create or replace function private.in_class_stats(p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select c.granted from public.consents c
                    where c.user_id = p_user and c.kind = 'class_stats'
                    order by c.created_at desc, c.id desc limit 1), false)
$$;
revoke all on function private.in_class_stats(uuid) from public, anon, authenticated;

-- How many people in a class may be counted: members who said yes to class_stats. Null for a class the caller is not in.
create or replace function public.class_stats_members(p_class uuid) returns int
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if p_class is null or not private.is_member(p_class) then return null; end if;
  return (select count(*)::int from public.class_members m where m.class_id = p_class and private.in_class_stats(m.user_id));
end $$;
revoke all on function public.class_stats_members(uuid) from public, anon;
grant execute on function public.class_stats_members(uuid) to authenticated;

-- ---------- 2. Held messages and requests in the moderator queue ----------

alter table public.moderation_queue
  add column if not exists request_id uuid references public.message_requests (id) on delete set null;
create unique index if not exists moderation_queue_open_request_idx
  on public.moderation_queue (request_id) where status = 'open' and request_id is not null;
create index if not exists moderation_queue_request_idx on public.moderation_queue (request_id);

-- A DM that a soft rule flagged waits for review. Stranger chats ('stranger') wait for the AI check alone and are not queued.
create or replace function private.queue_held_message() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.state = 'pending' and coalesce(new.category, '') <> 'stranger' then
    insert into public.moderation_queue (message_id, conversation_id, author_id, source, reasons, snapshot)
      values (new.id, new.conversation_id, new.author_id, 'hold', array[coalesce(new.category, 'borderline')],
              jsonb_build_object('body', new.body, 'author_id', new.author_id, 'sent_at', new.created_at))
      on conflict do nothing;
  end if;
  return null;
end $$;
revoke all on function private.queue_held_message() from public, anon, authenticated;
drop trigger if exists conversation_messages_queue_held on public.conversation_messages;
create trigger conversation_messages_queue_held after insert on public.conversation_messages
  for each row execute function private.queue_held_message();

-- The message left pending or held some other way: its open hold is done.
create or replace function private.close_held_message() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.moderation_queue
     set status = case new.state when 'delivered' then 'restored' else 'removed' end, reviewed_at = now()
   where message_id = new.id and status = 'open' and source = 'hold';
  return null;
end $$;
revoke all on function private.close_held_message() from public, anon, authenticated;
drop trigger if exists conversation_messages_close_held on public.conversation_messages;
create trigger conversation_messages_close_held after update of state on public.conversation_messages
  for each row when (old.state in ('pending', 'held') and new.state in ('delivered', 'blocked'))
  execute function private.close_held_message();

-- A request whose first message a soft rule flagged goes to the queue. The recipient does not see it meanwhile.
create or replace function private.queue_held_request() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.first_state in ('pending', 'held') then
    insert into public.moderation_queue (request_id, author_id, source, reasons, snapshot)
      values (new.id, new.sender_id, 'hold', array['request'],
              jsonb_build_object('body', 'About: ' || new.topic_label || E'\n' || new.first_message,
                                 'author_id', new.sender_id, 'sent_at', new.created_at))
      on conflict do nothing;
  end if;
  return null;
end $$;
revoke all on function private.queue_held_request() from public, anon, authenticated;
drop trigger if exists message_requests_queue_held on public.message_requests;
create trigger message_requests_queue_held after insert on public.message_requests
  for each row execute function private.queue_held_request();
-- resolve_pending_request(..., 'hold') moves a request from pending to held after insert: queue it then too.
drop trigger if exists message_requests_queue_held_update on public.message_requests;
create trigger message_requests_queue_held_update after update of first_state on public.message_requests
  for each row when (old.first_state = 'pending' and new.first_state = 'held')
  execute function private.queue_held_request();

-- The request left pending or held some other way (the AI check): its open hold is done.
create or replace function private.close_held_request() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.moderation_queue
     set status = case new.first_state when 'delivered' then 'restored' else 'removed' end, reviewed_at = now()
   where request_id = new.id and status = 'open';
  return null;
end $$;
revoke all on function private.close_held_request() from public, anon, authenticated;
drop trigger if exists message_requests_close_held on public.message_requests;
create trigger message_requests_close_held after update of first_state on public.message_requests
  for each row when (old.first_state in ('pending', 'held') and new.first_state in ('delivered', 'blocked'))
  execute function private.close_held_request();

-- A moderator closed a request's hold: restored or dismissed delivers it to the recipient, removed blocks it.
-- (mod_act and admin_resolve_moderation only know about messages; this is how their decision reaches the request.)
create or replace function private.apply_request_decision() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.message_requests
     set first_state = case when new.status = 'removed' then 'blocked' else 'delivered' end
   where id = new.request_id and first_state in ('pending', 'held');
  return null;
end $$;
revoke all on function private.apply_request_decision() from public, anon, authenticated;
drop trigger if exists moderation_queue_request_decision on public.moderation_queue;
create trigger moderation_queue_request_decision after update of status on public.moderation_queue
  for each row when (old.status = 'open' and new.status <> 'open' and new.request_id is not null)
  execute function private.apply_request_decision();

-- Requests already waiting when this runs.
insert into public.moderation_queue (request_id, author_id, source, reasons, snapshot, created_at)
  select r.id, r.sender_id, 'hold', array['request'],
         jsonb_build_object('body', 'About: ' || r.topic_label || E'\n' || r.first_message, 'author_id', r.sender_id, 'sent_at', r.created_at),
         r.created_at
    from public.message_requests r
   where r.status = 'pending' and r.first_state in ('pending', 'held')
on conflict do nothing;
-- Soft-flagged DMs already waiting when this runs.
insert into public.moderation_queue (message_id, conversation_id, author_id, source, reasons, snapshot, created_at)
  select m.id, m.conversation_id, m.author_id, 'hold', array[coalesce(m.category, 'borderline')],
         jsonb_build_object('body', m.body, 'author_id', m.author_id, 'sent_at', m.created_at), m.created_at
    from public.conversation_messages m
   where m.state = 'pending' and coalesce(m.category, '') <> 'stranger'
on conflict do nothing;
