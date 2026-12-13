-- Chat moderation, message requests, blocks, reports, strikes. Extends 0004_chat and 0104_group_membership.
--
-- Messages are stored server-side (not end-to-end) so moderation, reports and multi-device sync work. The privacy page says so.
-- Every message passes private.chat_screen() in a BEFORE INSERT trigger. The client runs the same kind of rules first
-- (prototype/src/chat/moderation-rules.ts) for instant feedback, but the server never trusts it.
--   clear hit                      -> state 'blocked' (author sees the reason, recipient never sees it)
--   stranger chat or a soft hit    -> state 'pending' until the moderate-message Edge Function (AI check) decides
--   otherwise                      -> state 'delivered'
-- A trusted caller (the table owner, service_role, or a SECURITY DEFINER function here) may set the state itself.

-- ---------- Message moderation columns ----------
alter table public.conversation_messages
  add column state text not null default 'delivered' check (state in ('pending', 'delivered', 'held', 'blocked')),
  add column category text,
  add column hidden boolean not null default false,
  add column media_kind text check (media_kind in ('image', 'file')),
  add column moderated_at timestamptz;
create index conversation_messages_state_idx on public.conversation_messages (state) where state in ('pending', 'held');

-- ---------- Blocks ----------
create table public.chat_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index chat_blocks_blocked_idx on public.chat_blocks (blocked_id);
alter table public.chat_blocks enable row level security;
revoke all on public.chat_blocks from anon, authenticated;
grant select, insert, delete on public.chat_blocks to authenticated;
create policy chat_blocks_read on public.chat_blocks for select to authenticated using (blocker_id = (select auth.uid()));
create policy chat_blocks_insert on public.chat_blocks for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy chat_blocks_delete on public.chat_blocks for delete to authenticated using (blocker_id = (select auth.uid()));

create function private.is_blocked_between(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.chat_blocks
                  where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a))
$$;
revoke all on function private.is_blocked_between(uuid, uuid) from public, anon;
grant execute on function private.is_blocked_between(uuid, uuid) to authenticated;

-- ---------- Strikes and mutes ----------
create table public.chat_strikes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text not null,
  message_id uuid,
  created_at timestamptz not null default now()
);
create index chat_strikes_user_idx on public.chat_strikes (user_id, created_at desc);
create table public.chat_mutes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  until timestamptz not null,
  reason text not null default 'strikes'
);
alter table public.chat_strikes enable row level security;
alter table public.chat_mutes enable row level security;
revoke all on public.chat_strikes, public.chat_mutes from anon, authenticated;
grant select on public.chat_mutes to authenticated;
create policy chat_mutes_read on public.chat_mutes for select to authenticated using (user_id = (select auth.uid()));
-- chat_strikes: no policy and no grant. Only the server reads or writes it.

-- ---------- Moderator queue and reports ----------
create table public.moderation_queue (
  id uuid primary key default gen_random_uuid(),
  message_id uuid references public.conversation_messages (id) on delete set null,
  conversation_id uuid,
  author_id uuid references auth.users (id) on delete set null,
  source text not null check (source in ('report', 'hold', 'strikes')),
  reasons text[] not null default '{}',
  snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'removed', 'restored', 'dismissed')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index moderation_queue_open_message_idx on public.moderation_queue (message_id) where status = 'open' and message_id is not null;
create unique index moderation_queue_open_strikes_idx on public.moderation_queue (author_id) where status = 'open' and source = 'strikes';
create index moderation_queue_status_idx on public.moderation_queue (status, created_at);
create index moderation_queue_author_idx on public.moderation_queue (author_id);
create index moderation_queue_reviewed_by_idx on public.moderation_queue (reviewed_by);

create table public.chat_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid references public.conversation_messages (id) on delete set null,
  conversation_id uuid not null,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('spam', 'contact_details', 'harassment', 'sexual', 'hate', 'off_topic', 'other')),
  details text check (char_length(details) <= 500),
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  unique (message_id, reporter_id)
);
create index chat_reports_reporter_idx on public.chat_reports (reporter_id);
create index chat_reports_message_idx on public.chat_reports (message_id);
alter table public.moderation_queue enable row level security;
alter table public.chat_reports enable row level security;
revoke all on public.moderation_queue, public.chat_reports from anon, authenticated;
grant select on public.moderation_queue to authenticated;
grant select on public.chat_reports to authenticated;
create policy moderation_queue_admin on public.moderation_queue for select to authenticated using (private.is_admin());
create policy chat_reports_own on public.chat_reports for select to authenticated using (reporter_id = (select auth.uid()));
create policy chat_reports_admin on public.chat_reports for select to authenticated using (private.is_admin());

-- ---------- The rules (server copy of src/chat/moderation-rules.ts, the part that must never be skipped) ----------
create table private.chat_terms (
  id serial primary key,
  category text not null check (category in ('abuse', 'sexual', 'romance')),
  pattern text not null  -- POSIX regex, matched case-insensitively
);
insert into private.chat_terms (category, pattern) values
  ('abuse',   '\m(fuck(ing|er)?|shit|bitch|bastard|asshole|dickhead|slut|whore|retard(ed)?|idiot|stupid fool|kill yourself|kys)\M'),
  ('abuse',   '\m(madarchod|behenchod|bhenchod|chutiya|gandu|harami|randi|kutta|kuttiyude|myre|poori ?mone|thendi|patti ?mone)\M'),
  ('sexual',  '\m(sexy|nude|nudes|naked|boobs|horny|porn|xxx|blowjob|pussy|dick|cock|sext(ing)?|hookup|hook up)\M'),
  ('romance', '\m(i love you|love you|luv u|be my (girlfriend|boyfriend|gf|bf|valentine)|you are (so |very )?(hot|cute|beautiful|sexy|pretty)|you.re (so |very )?(hot|cute|beautiful|sexy|pretty)|miss you|date me|go out with me|have a crush|crush on you|send (me )?(a )?(pic|photo|selfie)s?)\M');
revoke all on private.chat_terms from anon, authenticated;

create function private.chat_both_replied(p_conv uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select count(distinct author_id) from public.conversation_messages
           where conversation_id = p_conv and state = 'delivered' and not hidden) >= 2
$$;
revoke all on function private.chat_both_replied(uuid) from public, anon;
grant execute on function private.chat_both_replied(uuid) to authenticated;

-- Returns 'ok', 'soft|<why>' or 'blocked|<category>'. links_ok: both people have already replied.
create function private.chat_screen(p_body text, p_links_ok boolean) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_b text := lower(coalesce(p_body, ''));
  t record;
begin
  -- Contact details: phone numbers in digits (10 or more with spaces, dots, dashes or brackets between them),
  -- numbers spelled out, e-mail addresses, handles and the apps people use to move a chat away from here.
  if v_b ~ '(\+?[0-9][ .()-]{0,3}){10,}'
     or v_b ~ '(\m(zero|oh|one|two|three|four|five|six|seven|eight|nine|double|triple)\M[ ,.-]*){7,}'
     or v_b ~ '[a-z0-9._%+-]+\s*(@|\(at\)|\[at\])\s*[a-z0-9-]+\s*(\.|\(dot\)|\mdot\M)\s*[a-z]{2,}'
     or v_b ~ '\m(at)\M\s*(gmail|yahoo|outlook|hotmail|icloud|proton)\M'
     or v_b ~ '(^|[^a-z0-9])@[a-z0-9_.]{3,}'
     or v_b ~ '\m(insta|instagram|snap|snapchat|whatsapp|whats app|wa\.me|telegram|discord|signal app|dm me|text me|call me|my number|ping me on)\M' then
    return 'blocked|contact';
  end if;
  -- External links: not allowed until both people have replied; after that they go to the AI check.
  if v_b ~ '(https?://|www\.|\m[a-z0-9-]+\.(com|in|me|io|net|org|co|ly|gl|app|xyz|link|ai)\M)' then
    return case when p_links_ok then 'soft|link' else 'blocked|link' end;
  end if;
  for t in select category, pattern from private.chat_terms loop
    if v_b ~* t.pattern then return 'blocked|' || t.category; end if;
  end loop;
  if v_b ~ '\m(meet ?up|sex|video call|relationship|girlfriend|boyfriend|alone|hang ?out|come over|where do you live|your address|how old are you|are you single)\M' then
    return 'soft|borderline';
  end if;
  return 'ok';
end $$;
revoke all on function private.chat_screen(text, boolean) from public, anon;
grant execute on function private.chat_screen(text, boolean) to authenticated;

-- ---------- Strikes: three in 30 days -> a 24 hour chat mute and a review item ----------
create function private.chat_add_strike(p_user uuid, p_reason text, p_message uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_user is null then return; end if;
  insert into public.chat_strikes (user_id, reason, message_id) values (p_user, p_reason, p_message);
  if (select count(*) from public.chat_strikes where user_id = p_user and created_at > now() - interval '30 days') >= 3 then
    insert into public.chat_mutes (user_id, until, reason) values (p_user, now() + interval '24 hours', 'strikes')
      on conflict (user_id) do update set until = greatest(public.chat_mutes.until, excluded.until);
    insert into public.moderation_queue (author_id, source, reasons, snapshot)
      values (p_user, 'strikes', array[p_reason], jsonb_build_object('strikes_30d',
        (select count(*) from public.chat_strikes where user_id = p_user and created_at > now() - interval '30 days')))
      on conflict do nothing;
  end if;
end $$;
revoke all on function private.chat_add_strike(uuid, text, uuid) from public, anon;
grant execute on function private.chat_add_strike(uuid, text, uuid) to authenticated;  -- the screen trigger runs as the caller; private is not exposed to the API

create function private.chat_is_muted(p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.chat_mutes where user_id = p_user and until > now()) $$;
revoke all on function private.chat_is_muted(uuid) from public, anon;
grant execute on function private.chat_is_muted(uuid) to authenticated;

-- Mute check and a flood limit (30 a minute) for one author. Raises; the caller's insert is rolled back.
create function private.chat_gate(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if private.chat_is_muted(p_user) then raise exception 'chat is paused for a day' using errcode = 'PH203'; end if;
  perform private.rate_limit('chat_msg', p_user::text, 30, interval '1 minute');
end $$;
revoke all on function private.chat_gate(uuid) from public, anon;
grant execute on function private.chat_gate(uuid) to authenticated;

-- ---------- The gate on every message ----------
-- Not SECURITY DEFINER on purpose: current_user tells a client insert ('authenticated') from a trusted one.
create function private.screen_message() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_kind text; v_other uuid; v_stranger boolean := false; v_both boolean; v_res text; v_cat text;
begin
  if current_user not in ('authenticated', 'anon') then
    -- Trusted insert (the owner, service_role, or a function in this file that has already screened the text).
    new.moderated_at := coalesce(new.moderated_at, now());
    return new;
  end if;
  if new.author_id is null then raise exception 'a message needs an author' using errcode = '23502'; end if;
  perform private.chat_gate(new.author_id);

  select kind into v_kind from public.conversations where id = new.conversation_id;
  if v_kind = 'dm' then
    select user_id into v_other from public.conversation_members
     where conversation_id = new.conversation_id and user_id <> new.author_id limit 1;
    v_stranger := v_other is not null and not private.shares_class(new.author_id, v_other);
  end if;
  v_both := private.chat_both_replied(new.conversation_id);

  if new.media_kind is not null and not v_both then
    raise exception 'pictures and files open once you have both replied' using errcode = 'PH201';
  end if;

  v_res := private.chat_screen(new.body, v_both);
  new.moderated_at := now();
  new.hidden := false;
  new.category := null;
  if v_res like 'blocked|%' then
    new.state := 'blocked';
    new.category := split_part(v_res, '|', 2);
    if new.category not in ('contact', 'link') then
      perform private.chat_add_strike(new.author_id, new.category, new.id);
    end if;
  elsif v_res like 'soft|%' then
    new.state := 'pending';
    new.category := split_part(v_res, '|', 2);
  elsif v_stranger then
    new.state := 'pending';
    new.category := 'stranger';
  else
    new.state := 'delivered';
  end if;

  -- Someone who blocked the author never sees the message, and the author is not told.
  if v_other is not null and private.is_blocked_between(new.author_id, v_other) then
    new.hidden := true;
  end if;
  return new;
end $$;
create trigger conversation_messages_screen before insert on public.conversation_messages
  for each row execute function private.screen_message();

-- Messages: members read delivered ones; an author also reads their own held or blocked ones.
drop policy conv_messages_read on public.conversation_messages;
create policy conv_messages_read on public.conversation_messages for select to authenticated
  using (private.is_conv_member(conversation_id)
         and ((state = 'delivered' and not hidden) or author_id = (select auth.uid())));
drop policy conv_messages_insert on public.conversation_messages;
create policy conv_messages_insert on public.conversation_messages for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_conv_member(conversation_id) and private.is_active());

-- A DM can only be opened between people who share a class (or through an accepted request, below).
drop policy conv_members_insert on public.conversation_members;
create policy conv_members_insert on public.conversation_members for insert to authenticated
  with check (
    exists (select 1 from public.conversations c
             where c.id = conversation_id and c.created_by = (select auth.uid())
               and (user_id = (select auth.uid())
                    or (private.shares_class((select auth.uid()), user_id)
                        and not private.is_blocked_between((select auth.uid()), user_id))))
  );

-- ---------- Message requests (anyone who is not a classmate) ----------
create table public.message_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  topic_kind text not null check (topic_kind in ('node', 'file', 'question')),
  topic_ref text not null check (char_length(topic_ref) between 1 and 200),
  topic_label text not null check (char_length(topic_label) between 1 and 120),
  first_message text not null check (char_length(first_message) between 1 and 500),
  first_state text not null default 'pending' check (first_state in ('pending', 'delivered', 'held', 'blocked')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'blocked')),
  conversation_id uuid references public.conversations (id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (sender_id <> recipient_id)
);
create unique index message_requests_one_pending_idx on public.message_requests (sender_id, recipient_id) where status = 'pending';
create index message_requests_recipient_idx on public.message_requests (recipient_id, status);
create index message_requests_sender_idx on public.message_requests (sender_id, created_at desc);
create index message_requests_conversation_idx on public.message_requests (conversation_id);
alter table public.message_requests enable row level security;
revoke all on public.message_requests from anon, authenticated;
-- The recipient reads the table. The sender reads through my_sent_requests(), which hides decline and block:
-- the sender is never told which. Nothing is written except through the functions below.
grant select on public.message_requests to authenticated;
create policy message_requests_recipient on public.message_requests for select to authenticated
  using (recipient_id = (select auth.uid()) and first_state = 'delivered');

create function public.send_message_request(p_recipient uuid, p_topic_kind text, p_topic_ref text, p_topic_label text, p_body text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_screen text; v_state text := 'delivered';
  v_key text;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  if private.chat_is_muted(v_uid) then raise exception 'chat is paused for a day' using errcode = 'PH203'; end if;
  if p_recipient = v_uid then raise exception 'that is you' using errcode = '22023'; end if;
  if not exists (select 1 from public.profiles where id = p_recipient and status = 'active') then
    raise exception 'no such person' using errcode = 'P0002';
  end if;
  if private.shares_class(v_uid, p_recipient) then
    raise exception 'you are in the same class: message them directly' using errcode = 'PH210';
  end if;
  -- 5 a day per person. Counted even when the request is quietly dropped below, so it cannot be used to probe.
  perform private.rate_limit('msg_request', v_uid::text, 5, interval '1 day');

  v_screen := private.chat_screen(p_body || ' ' || p_topic_label, false);
  if v_screen like 'blocked|%' then
    raise exception 'blocked:%', split_part(v_screen, '|', 2) using errcode = 'PH204';
  elsif v_screen like 'soft|%' then
    v_state := 'pending';
  end if;

  v_key := least(v_uid::text, p_recipient::text) || ':' || greatest(v_uid::text, p_recipient::text);
  if exists (select 1 from public.conversations where dm_key = v_key) then
    raise exception 'you already have a chat with this person' using errcode = 'PH211';
  end if;
  -- Quiet drops: the recipient blocked you, or declined you in the last 30 days. You are told "sent".
  if private.is_blocked_between(v_uid, p_recipient)
     or exists (select 1 from public.message_requests
                 where sender_id = v_uid and recipient_id = p_recipient and status in ('declined', 'blocked')
                   and decided_at > now() - interval '30 days') then
    return 'sent';
  end if;
  insert into public.message_requests (sender_id, recipient_id, topic_kind, topic_ref, topic_label, first_message, first_state)
    values (v_uid, p_recipient, p_topic_kind, p_topic_ref, trim(p_topic_label), trim(p_body), v_state)
    on conflict do nothing;
  return 'sent';
end $$;
revoke all on function public.send_message_request(uuid, text, text, text, text) from public, anon;
grant execute on function public.send_message_request(uuid, text, text, text, text) to authenticated;

create function public.respond_message_request(p_request uuid, p_action text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  r public.message_requests%rowtype;
  v_conv uuid;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  if p_action not in ('accept', 'decline', 'block') then raise exception 'unknown action' using errcode = '22023'; end if;
  select * into r from public.message_requests
   where id = p_request and recipient_id = v_uid and status = 'pending' and first_state = 'delivered' for update;
  if not found then raise exception 'no such request' using errcode = 'P0002'; end if;
  if p_action = 'accept' then
    insert into public.conversations (kind, dm_key, created_by)
      values ('dm', least(r.sender_id::text, r.recipient_id::text) || ':' || greatest(r.sender_id::text, r.recipient_id::text), v_uid)
      on conflict (dm_key) do nothing;
    select id into v_conv from public.conversations
     where dm_key = least(r.sender_id::text, r.recipient_id::text) || ':' || greatest(r.sender_id::text, r.recipient_id::text);
    insert into public.conversation_members (conversation_id, user_id) values (v_conv, r.sender_id), (v_conv, r.recipient_id)
      on conflict do nothing;
    -- Already screened when the request was made, so this trusted insert skips the screen. Topic goes first.
    insert into public.conversation_messages (conversation_id, author_id, body, state)
      values (v_conv, r.sender_id, left('About: ' || r.topic_label || E'\n' || r.first_message, 4000), 'delivered');
    update public.message_requests set status = 'accepted', conversation_id = v_conv, decided_at = now() where id = r.id;
    return v_conv;
  end if;
  update public.message_requests set status = case p_action when 'block' then 'blocked' else 'declined' end, decided_at = now()
   where id = r.id;
  if p_action = 'block' then
    insert into public.chat_blocks (blocker_id, blocked_id) values (v_uid, r.sender_id) on conflict do nothing;
  end if;
  return null;
end $$;
revoke all on function public.respond_message_request(uuid, text) from public, anon;
grant execute on function public.respond_message_request(uuid, text) to authenticated;

-- What the recipient sees: who, which college, the topic and the first message. Names only, no ids beyond the request.
create function public.my_message_requests()
returns table (id uuid, sender_name text, sender_college text, topic_kind text, topic_ref text, topic_label text, first_message text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select r.id, coalesce(nullif(trim(p.display_name), ''), 'A student'), c.short, r.topic_kind, r.topic_ref, r.topic_label, r.first_message, r.created_at
    from public.message_requests r
    left join public.profiles p on p.id = r.sender_id
    left join public.colleges c on c.id = p.college_id
   where r.recipient_id = (select auth.uid()) and r.status = 'pending' and r.first_state = 'delivered'
   order by r.created_at desc limit 50
$$;
revoke all on function public.my_message_requests() from public, anon;
grant execute on function public.my_message_requests() to authenticated;

-- What the sender sees: pending until accepted. Declined and blocked look exactly like pending.
create function public.my_sent_requests()
returns table (id uuid, recipient_name text, topic_label text, status text, conversation_id uuid, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select r.id, coalesce(nullif(trim(p.display_name), ''), 'A student'), r.topic_label,
         case when r.status = 'accepted' then 'accepted' else 'pending' end,
         case when r.status = 'accepted' then r.conversation_id end, r.created_at
    from public.message_requests r left join public.profiles p on p.id = r.recipient_id
   where r.sender_id = (select auth.uid()) order by r.created_at desc limit 50
$$;
revoke all on function public.my_sent_requests() from public, anon;
grant execute on function public.my_sent_requests() to authenticated;

-- The inbox: one row per conversation the caller is in, with the other person and the last visible message.
create function public.my_chats()
returns table (conversation_id uuid, kind text, name text, peer_id uuid, peer_name text, peer_college text, last_body text, last_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.kind, c.name, o.user_id,
         coalesce(nullif(trim(p.display_name), ''), c.name, 'Chat'), col.short,
         lm.body, coalesce(lm.created_at, c.created_at)
    from public.conversation_members me
    join public.conversations c on c.id = me.conversation_id
    left join public.conversation_members o on o.conversation_id = c.id and o.user_id <> me.user_id and c.kind = 'dm'
    left join public.profiles p on p.id = o.user_id
    left join public.colleges col on col.id = p.college_id
    left join lateral (select m.body, m.created_at from public.conversation_messages m
                        where m.conversation_id = c.id and ((m.state = 'delivered' and not m.hidden) or (m.author_id = me.user_id and m.state in ('pending', 'held')))
                        order by m.created_at desc limit 1) lm on true
   where me.user_id = (select auth.uid())
   order by coalesce(lm.created_at, c.created_at) desc limit 100
$$;
revoke all on function public.my_chats() from public, anon;
grant execute on function public.my_chats() to authenticated;

-- ---------- Reports ----------
create function public.report_message(p_message uuid, p_reason text, p_details text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  m public.conversation_messages%rowtype;
  v_snapshot jsonb; v_n int;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select * into m from public.conversation_messages where id = p_message;
  if not found or not exists (select 1 from public.conversation_members where conversation_id = m.conversation_id and user_id = v_uid)
     or m.state <> 'delivered' or m.hidden then
    raise exception 'no such message' using errcode = 'P0002';
  end if;
  if m.author_id = v_uid then raise exception 'you cannot report your own message' using errcode = '22023'; end if;
  perform private.rate_limit('chat_report', v_uid::text, 20, interval '1 day');
  v_snapshot := jsonb_build_object('body', m.body, 'author_id', m.author_id, 'sent_at', m.created_at,
    'context', coalesce((select jsonb_agg(x.body order by x.created_at) from
       (select body, created_at from public.conversation_messages
         where conversation_id = m.conversation_id and created_at < m.created_at and state = 'delivered'
         order by created_at desc limit 5) x), '[]'::jsonb));
  insert into public.chat_reports (message_id, conversation_id, reporter_id, reason, details, snapshot)
    values (m.id, m.conversation_id, v_uid, p_reason, left(p_details, 500), v_snapshot)
    on conflict (message_id, reporter_id) do nothing;
  insert into public.moderation_queue (message_id, conversation_id, author_id, source, reasons, snapshot)
    values (m.id, m.conversation_id, m.author_id, 'report', array[p_reason], v_snapshot)
    on conflict (message_id) where status = 'open' and message_id is not null
    do update set reasons = (select array(select distinct unnest(public.moderation_queue.reasons || array[p_reason])));
  -- Three independent people reporting hides the message until a moderator looks.
  select count(distinct reporter_id) into v_n from public.chat_reports where message_id = m.id;
  if v_n >= 3 then update public.conversation_messages set hidden = true where id = m.id; end if;
end $$;
revoke all on function public.report_message(uuid, text, text) from public, anon;
grant execute on function public.report_message(uuid, text, text) to authenticated;

-- Moderators (JWT role admin): dismiss a report, remove the message (a strike for the author), or restore a held one.
create function public.admin_resolve_moderation(p_item uuid, p_action text) returns void
language plpgsql security definer set search_path = ''
as $$
declare q public.moderation_queue%rowtype;
begin
  if not private.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if p_action not in ('dismiss', 'remove', 'restore') then raise exception 'unknown action' using errcode = '22023'; end if;
  select * into q from public.moderation_queue where id = p_item and status = 'open' for update;
  if not found then raise exception 'no open item' using errcode = 'P0002'; end if;
  if q.message_id is not null then
    if p_action = 'remove' then
      update public.conversation_messages set state = 'blocked', hidden = true, category = coalesce(category, 'reported') where id = q.message_id;
      perform private.chat_add_strike(q.author_id, 'removed', q.message_id);
    elsif p_action = 'restore' then
      update public.conversation_messages set state = 'delivered', hidden = false where id = q.message_id;
    else
      update public.conversation_messages set hidden = false where id = q.message_id and state = 'delivered';
    end if;
  end if;
  update public.moderation_queue
     set status = case p_action when 'remove' then 'removed' when 'restore' then 'restored' else 'dismissed' end,
         reviewed_by = (select auth.uid()), reviewed_at = now()
   where id = q.id;
end $$;
revoke all on function public.admin_resolve_moderation(uuid, text) from public, anon;
grant execute on function public.admin_resolve_moderation(uuid, text) to authenticated;

-- ---------- The AI check's way back in (service_role only; the Edge Function moderate-message calls these) ----------
create function public.resolve_pending_message(p_message uuid, p_verdict text, p_category text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare m public.conversation_messages%rowtype;
begin
  if p_verdict not in ('allow', 'hold', 'block') then raise exception 'unknown verdict' using errcode = '22023'; end if;
  select * into m from public.conversation_messages where id = p_message and state = 'pending' for update;
  if not found then return; end if;
  update public.conversation_messages
     set state = case p_verdict when 'allow' then 'delivered' when 'hold' then 'held' else 'blocked' end,
         category = coalesce(left(p_category, 40), category), moderated_at = now()
   where id = m.id;
  if p_verdict = 'hold' then
    insert into public.moderation_queue (message_id, conversation_id, author_id, source, reasons, snapshot)
      values (m.id, m.conversation_id, m.author_id, 'hold', array[coalesce(p_category, 'borderline')],
              jsonb_build_object('body', m.body, 'author_id', m.author_id, 'sent_at', m.created_at))
      on conflict do nothing;
  elsif p_verdict = 'block' and coalesce(p_category, '') not in ('contact', 'link') then
    perform private.chat_add_strike(m.author_id, coalesce(p_category, 'blocked'), m.id);
  end if;
end $$;
revoke all on function public.resolve_pending_message(uuid, text, text) from public, anon, authenticated;
grant execute on function public.resolve_pending_message(uuid, text, text) to service_role;

create function public.resolve_pending_request(p_request uuid, p_verdict text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_verdict not in ('allow', 'hold', 'block') then raise exception 'unknown verdict' using errcode = '22023'; end if;
  update public.message_requests
     set first_state = case p_verdict when 'allow' then 'delivered' when 'hold' then 'held' else 'blocked' end
   where id = p_request and first_state = 'pending';
end $$;
revoke all on function public.resolve_pending_request(uuid, text) from public, anon, authenticated;
grant execute on function public.resolve_pending_request(uuid, text) to service_role;

-- ---------- Retention ----------
-- Messages: 1 year, then deleted (unless a report on them is still open). Reviewed reports and their snapshots: 180 days
-- after the decision, so an appeal has time. Requests and strikes: 1 year (the 30 day cooldown only needs 30).
create function private.chat_retention() returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v bigint := 0; n bigint;
begin
  delete from public.conversation_messages m
   where m.created_at < now() - interval '1 year'
     and not exists (select 1 from public.moderation_queue q where q.message_id = m.id and q.status = 'open');
  get diagnostics n = row_count; v := v + n;
  delete from public.moderation_queue where status <> 'open' and reviewed_at < now() - interval '180 days';
  get diagnostics n = row_count; v := v + n;
  delete from public.chat_reports r
   where r.created_at < now() - interval '180 days'
     and not exists (select 1 from public.moderation_queue q where q.message_id = r.message_id and q.status = 'open');
  get diagnostics n = row_count; v := v + n;
  delete from public.message_requests where created_at < now() - interval '1 year';
  get diagnostics n = row_count; v := v + n;
  delete from public.chat_strikes where created_at < now() - interval '1 year';
  get diagnostics n = row_count; v := v + n;
  delete from public.chat_mutes where until < now() - interval '30 days';
  get diagnostics n = row_count; v := v + n;
  return v;
end $$;
revoke all on function private.chat_retention() from public, anon, authenticated;

-- Hook into the existing hourly maintenance (run_maintenance -> cleanup_rate_events).
create or replace function private.cleanup_rate_events(p_keep interval default interval '1 day') returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_rate bigint; v_queue bigint; v_err bigint; v_chat bigint;
begin
  -- Keep every earlier sweep: this function is replaced whole, so a dropped line silently stops a deletion.
  delete from private.rate_events where at < now() - greatest(p_keep, interval '1 day');
  get diagnostics v_rate = row_count;
  delete from public.pending_storage_deletions where done_at is not null and done_at < now() - interval '30 days';
  get diagnostics v_queue = row_count;
  delete from public.client_errors where received_at < now() - interval '30 days';
  get diagnostics v_err = row_count;
  v_chat := private.chat_retention();
  return v_rate + v_queue + v_err + v_chat;
end $$;
revoke all on function private.cleanup_rate_events(interval) from public, anon, authenticated;
