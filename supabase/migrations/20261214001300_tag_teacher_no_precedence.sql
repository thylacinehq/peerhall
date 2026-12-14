-- File tags: drop "a teacher always wins" (who-sees-what audit, 2026-12-14).
--
-- 20261214000500 let a tag_events row with source 'teacher' outrank every other word on a file, from any institution,
-- for ever. There is no capabilities table yet, so nothing says who is a teacher, or of which college: the rule had no
-- scope. Two fixes were possible: scope it to the teacher's own institution, or drop the precedence until a verified
-- teacher role exists. Scoping needs an answer to "who is this teacher's institution", which the schema cannot give
-- today, so this takes the smaller safe change: a 'teacher' row now counts like any other person's word (the latest
-- person wins, a machine never beats a person). Clients still cannot write source 'teacher' (tag_events_peer_insert
-- only admits 'peer'); only service_role can, and it gains nothing over a peer. Bring precedence back with the
-- capabilities table, scoped to files of the teacher's own institution.

create or replace function public.file_tag_current(p_file uuid) returns table (axis text, value text, source text, decided_at timestamptz)
language sql stable set search_path = ''
as $$
  with ev as (
    select e.* from public.tag_events e where e.file_id = p_file and e.page_from is null
  ),
  ok as (
    select e.*,
      -- Peers: narrowing counts alone, widening needs two different peers on the same value.
      case when e.source <> 'peer' then true
           when not e.widens then true
           else (select count(distinct p.user_id) from ev p
                  where p.axis = e.axis and p.source = 'peer' and p.new_value is not distinct from e.new_value and p.widens) >= 2
      end as counts
    from ev e
  ),
  pick as (
    select distinct on (o.axis) o.axis, o.new_value, o.source, o.created_at
    from ok o where o.counts
    -- any person beats a machine; then the latest word. No source outranks another person.
    order by o.axis, (o.source in ('uploader', 'peer', 'teacher')) desc, o.created_at desc, o.id desc
  ),
  col as (
    select 'form'::text as axis, f.form as v, f.created_at as at from public.files f where f.id = p_file
    union all select 'role', f.role, f.created_at from public.files f where f.id = p_file
    union all select 'language', f.language, f.created_at from public.files f where f.id = p_file
    union all select 'scheme', f.scheme, f.created_at from public.files f where f.id = p_file
  )
  select c.axis, coalesce(p.new_value, c.v), coalesce(p.source, 'rule'), coalesce(p.created_at, c.at)
  from col c left join pick p on p.axis = c.axis
$$;
revoke all on function public.file_tag_current(uuid) from public, anon;
grant execute on function public.file_tag_current(uuid) to authenticated;
