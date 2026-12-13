-- Two optional consents (research 2026-12-14, privacy 4.3). Both are off until the student says yes, and withdrawing
-- is a new row with granted = false, like every consent. `personalise`: the app may use what this student opened and
-- practised to choose notes for them; the scoring runs on their device. `class_stats`: counts of 5 or more, from a
-- class of at least 8, may include them. No marks, attendance or portal data is ever one of these.

alter table public.consents drop constraint consents_kind_check;
alter table public.consents add constraint consents_kind_check
  check (kind in ('terms', 'age_18', 'cc_by_file', 'personalise', 'class_stats'));

-- What the student has chosen now: the latest row of each optional kind. Absent = off.
create function public.my_optional_consents() returns table (kind text, granted boolean, at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select distinct on (c.kind) c.kind, c.granted, c.created_at
  from public.consents c
  where c.user_id = (select auth.uid()) and c.kind in ('personalise', 'class_stats')
  order by c.kind, c.created_at desc, c.id desc
$$;
revoke all on function public.my_optional_consents() from public, anon;
grant execute on function public.my_optional_consents() to authenticated;
