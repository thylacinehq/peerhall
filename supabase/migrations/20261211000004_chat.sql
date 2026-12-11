-- Class chat (visible to the class) and private conversations (DMs, groups).
-- Private conversations have NO tsvector column and no search path: they cannot appear in search.

create table public.class_messages (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  tsv tsvector generated always as (to_tsvector('english', body)) stored,
  created_at timestamptz not null default now()
);
create index class_messages_class_time_idx on public.class_messages (class_id, created_at desc);
create index class_messages_author_idx on public.class_messages (author_id);
create index class_messages_tsv_idx on public.class_messages using gin (tsv);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('dm', 'group')),
  name text,
  dm_key text unique,  -- for a DM: the two user ids sorted and joined, so one pair has one DM
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((kind = 'dm') = (dm_key is not null))
);
create index conversations_created_by_idx on public.conversations (created_by);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on public.conversation_members (user_id);

create table public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index conversation_messages_conv_time_idx on public.conversation_messages (conversation_id, created_at desc);
create index conversation_messages_author_idx on public.conversation_messages (author_id);

create function private.is_conv_member(p_conv uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.conversation_members
                 where conversation_id = p_conv and user_id = (select auth.uid()))
$$;

-- A DM holds at most two people. AFTER trigger, so the RLS check on the insert runs first and
-- an outsider cannot probe a DM through this error message.
create function private.limit_dm_members() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select kind from public.conversations where id = new.conversation_id) = 'dm'
     and (select count(*) from public.conversation_members where conversation_id = new.conversation_id) > 2 then
    raise exception 'a DM has two members' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function private.limit_dm_members() from public;
create trigger conversation_members_dm_limit after insert on public.conversation_members
  for each row execute function private.limit_dm_members();

alter table public.class_messages enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.conversation_messages enable row level security;

grant select on public.class_messages to anon;  -- no anon policy, so zero rows; lets search_all run for signed-out visitors
grant select, insert, delete on public.class_messages to authenticated;
create policy class_messages_read on public.class_messages for select to authenticated
  using (private.is_member(class_id));
create policy class_messages_insert on public.class_messages for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_member(class_id));
create policy class_messages_delete on public.class_messages for delete to authenticated
  using (author_id = (select auth.uid()) or private.is_rep(class_id));

grant select, insert, delete on public.conversations to authenticated;
create policy conversations_read on public.conversations for select to authenticated
  using (private.is_conv_member(id) or created_by = (select auth.uid()));
create policy conversations_insert on public.conversations for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy conversations_delete on public.conversations for delete to authenticated
  using (created_by = (select auth.uid()));

grant select, insert, delete on public.conversation_members to authenticated;
create policy conv_members_read on public.conversation_members for select to authenticated
  using (private.is_conv_member(conversation_id));
create policy conv_members_insert on public.conversation_members for insert to authenticated
  with check (exists (select 1 from public.conversations c
                      where c.id = conversation_id and c.created_by = (select auth.uid())));
create policy conv_members_delete on public.conversation_members for delete to authenticated
  using (user_id = (select auth.uid())
         or exists (select 1 from public.conversations c
                    where c.id = conversation_id and c.created_by = (select auth.uid())));

grant select, insert, delete on public.conversation_messages to authenticated;
create policy conv_messages_read on public.conversation_messages for select to authenticated
  using (private.is_conv_member(conversation_id));
create policy conv_messages_insert on public.conversation_messages for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_conv_member(conversation_id));
create policy conv_messages_delete on public.conversation_messages for delete to authenticated
  using (author_id = (select auth.uid()));
