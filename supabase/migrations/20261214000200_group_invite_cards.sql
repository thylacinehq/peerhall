-- The invitee cannot read the group (conversations_read is members only) and may not know the inviter's college, so the
-- invite card needs a server view. Returns only what the card shows: the group's name, who invited, when. No user ids.
create function public.my_group_invites()
returns table (conversation_id uuid, group_name text, invited_by_name text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select i.conversation_id,
         coalesce(nullif(trim(c.name), ''), 'A group'),
         coalesce(nullif(trim(p.display_name), ''), 'A classmate'),
         i.created_at
    from public.conversation_invites i
    join public.conversations c on c.id = i.conversation_id and c.kind = 'group'
    left join public.profiles p on p.id = i.invited_by
   where i.invitee_id = (select auth.uid())
   order by i.created_at desc
   limit 50
$$;
revoke all on function public.my_group_invites() from public, anon;
grant execute on function public.my_group_invites() to authenticated;
