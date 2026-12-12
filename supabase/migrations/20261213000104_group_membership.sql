-- Groups: a creator can no longer add any platform user (research 2026-12-13, item 6).
-- A group creator may add themselves and people who share at least one class with them. Anyone else can only be
-- INVITED; they join by accepting. DMs are unchanged (two people, created by one of them).

create function private.shares_class(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.class_members a join public.class_members b on b.class_id = a.class_id
                  where a.user_id = p_a and b.user_id = p_b)
     and not exists (select 1 from public.profiles where id in (p_a, p_b) and status <> 'active')
$$;
revoke all on function private.shares_class(uuid, uuid) from public, anon;
grant execute on function private.shares_class(uuid, uuid) to authenticated;

drop policy conv_members_insert on public.conversation_members;
create policy conv_members_insert on public.conversation_members for insert to authenticated
  with check (
    exists (select 1 from public.conversations c
             where c.id = conversation_id and c.created_by = (select auth.uid())
               and (c.kind = 'dm'
                    or user_id = (select auth.uid())
                    or private.shares_class((select auth.uid()), user_id)))
  );

create table public.conversation_invites (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  invitee_id uuid not null references auth.users (id) on delete cascade,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (conversation_id, invitee_id)
);
create index conversation_invites_invitee_idx on public.conversation_invites (invitee_id);
create index conversation_invites_invited_by_idx on public.conversation_invites (invited_by);
alter table public.conversation_invites enable row level security;
grant select, delete on public.conversation_invites to authenticated;
create policy conv_invites_read on public.conversation_invites for select to authenticated
  using (invitee_id = (select auth.uid()) or invited_by = (select auth.uid()));
create policy conv_invites_delete on public.conversation_invites for delete to authenticated
  using (invitee_id = (select auth.uid()) or invited_by = (select auth.uid()));

-- Creator adds a person: straight in when they share a class, otherwise an invite the person must accept.
-- Returns 'added' or 'invited'. 30 a day per creator.
create function public.add_to_group(p_conversation uuid, p_user uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  if not exists (select 1 from public.conversations where id = p_conversation and kind = 'group' and created_by = v_uid) then
    raise exception 'only the creator of a group can add people' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_user and status = 'active') then
    raise exception 'no such person' using errcode = 'P0002';
  end if;
  perform private.rate_limit('group_add', v_uid::text, 30, interval '1 day');
  if p_user = v_uid or private.shares_class(v_uid, p_user) then
    insert into public.conversation_members (conversation_id, user_id) values (p_conversation, p_user) on conflict do nothing;
    return 'added';
  end if;
  insert into public.conversation_invites (conversation_id, invitee_id, invited_by) values (p_conversation, p_user, v_uid)
    on conflict do nothing;
  return 'invited';
end $$;
revoke all on function public.add_to_group(uuid, uuid) from public, anon;
grant execute on function public.add_to_group(uuid, uuid) to authenticated;

create function public.accept_group_invite(p_conversation uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  if not exists (select 1 from public.conversation_invites where conversation_id = p_conversation and invitee_id = v_uid) then
    raise exception 'no invite' using errcode = 'P0002';
  end if;
  insert into public.conversation_members (conversation_id, user_id) values (p_conversation, v_uid) on conflict do nothing;
  delete from public.conversation_invites where conversation_id = p_conversation and invitee_id = v_uid;
end $$;
revoke all on function public.accept_group_invite(uuid) from public, anon;
grant execute on function public.accept_group_invite(uuid) to authenticated;
