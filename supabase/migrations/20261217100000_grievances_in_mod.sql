-- Grievances in the moderator console. Idempotent: safe to run twice.
--
-- The Help page files a grievance (public.grievances, migration 20261211000007) with an acknowledge-by time (24 hours)
-- and a resolve-by time (7 days, migration 20261213000001), but nothing showed it to anyone: the due dates were a
-- promise nobody could see. This puts grievances in the /mod console as their own case kind, the way objections got
-- their own calls in migration 20261217000500, so mod_queue, mod_open_case and mod_act stay as they are.
--
--   1. mod_audit accepts case_kind 'grievance' and the actions 'acknowledge', 'reply' and 'resolve'.
--   2. mod_grievance_queue: open grievances (not resolved), WITHOUT their text. Due is the acknowledge-by time until
--      someone acknowledges, then the resolve-by time.
--   3. mod_open_grievance: the text, category and due times, and a 'view' row in mod_audit (no browsing, only cases).
--   4. mod_grievance_act:
--        acknowledge  marks it seen (status 'acknowledged'); a note, if given, becomes the reply.
--        reply        writes the reply the sender reads in My reports (note required); a reply also acknowledges.
--        resolve      closes it with a reply (note required unless a reply is already there). Final: the
--                     grievance_freeze trigger (migration 20261211000011) refuses any change after resolved_at.
--      Every call writes its own audit row with the note.
-- Every function checks private.is_admin() itself (the JWT claim or an admin row in staff_roles, migration
-- 20261215000010), the same check as every other moderator call. The sender already reads their own row, reply
-- included, through the grievances_read policy: nothing changes for them here.

-- ---------- 1. The audit takes grievances ----------
alter table public.mod_audit drop constraint if exists mod_audit_case_kind_check;
alter table public.mod_audit add constraint mod_audit_case_kind_check
  check (case_kind in ('chat', 'takedown', 'item', 'file', 'grievance'));
alter table public.mod_audit drop constraint if exists mod_audit_action_check;
alter table public.mod_audit add constraint mod_audit_action_check
  check (action in ('view', 'allow', 'remove', 'remove_strike', 'mute_24h', 'suspend', 'dismiss', 'hide', 'restore', 'keep_down',
                    'acknowledge', 'reply', 'resolve'));

-- ---------- 2. The queue ----------
drop function if exists public.mod_grievance_queue();
create function public.mod_grievance_queue() returns table (
  ref uuid, category text, status text, created_at timestamptz, ack_due_at timestamptz, resolve_due_at timestamptz,
  due_at timestamptz, acknowledged_at timestamptz, has_reply boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  return query
  select g.id, g.category, g.status, g.created_at, g.ack_due_at, g.resolve_due_at,
         case when g.acknowledged_at is null then least(g.ack_due_at, g.resolve_due_at) else g.resolve_due_at end,
         g.acknowledged_at, g.response is not null
    from public.grievances g
   where g.resolved_at is null
   order by 7, g.created_at;
end $$;
revoke all on function public.mod_grievance_queue() from public, anon;
grant execute on function public.mod_grievance_queue() to authenticated;

-- ---------- 3. Open one ----------
create or replace function public.mod_open_grievance(p_grievance uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare g public.grievances%rowtype;
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  select * into g from public.grievances where id = p_grievance and resolved_at is null;
  if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
  insert into public.mod_audit (actor_id, action, case_kind, case_ref, target_user)
    values ((select auth.uid()), 'view', 'grievance', g.id, g.user_id);
  return jsonb_build_object('kind', 'grievance', 'ref', g.id, 'category', g.category, 'body', g.body, 'status', g.status,
    'created_at', g.created_at, 'ack_due_at', g.ack_due_at, 'resolve_due_at', g.resolve_due_at,
    'acknowledged_at', g.acknowledged_at, 'response', g.response, 'contact', g.contact_email,
    'signed_in', g.user_id is not null);
end $$;
revoke all on function public.mod_open_grievance(uuid) from public, anon;
grant execute on function public.mod_open_grievance(uuid) to authenticated;

-- ---------- 4. Act on one ----------
create or replace function public.mod_grievance_act(p_grievance uuid, p_action text, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare g public.grievances%rowtype; v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  if p_action not in ('acknowledge', 'reply', 'resolve') then raise exception 'unknown action' using errcode = '22023'; end if;
  if char_length(v_note) > 1000 then raise exception 'the note is too long' using errcode = '22023'; end if;
  select * into g from public.grievances where id = p_grievance and resolved_at is null for update;
  if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
  if p_action = 'reply' and v_note is null then raise exception 'a reply is required' using errcode = '22023'; end if;
  if p_action = 'resolve' and v_note is null and g.response is null then
    raise exception 'a reply is required to resolve' using errcode = '22023';
  end if;

  update public.grievances
     set acknowledged_at = coalesce(acknowledged_at, now()),
         response = coalesce(v_note, response),
         status = case when p_action = 'resolve' then 'resolved' else 'acknowledged' end,
         resolved_at = case when p_action = 'resolve' then now() else null end
   where id = g.id;

  insert into public.mod_audit (actor_id, action, case_kind, case_ref, target_user, note)
    values ((select auth.uid()), p_action, 'grievance', g.id, g.user_id, v_note);
end $$;
revoke all on function public.mod_grievance_act(uuid, text, text) from public, anon;
grant execute on function public.mod_grievance_act(uuid, text, text) to authenticated;
