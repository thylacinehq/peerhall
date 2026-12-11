-- Class timetable (set by the class rep for everyone), personal study blocks, study sessions.
-- study_sessions and study_blocks are private to their owner. Not even admins get a policy.

create table public.timetable_entries (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  starts_at time not null,
  ends_at time not null,
  subject_id uuid references public.subjects (id) on delete set null,
  room text,
  set_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index timetable_class_day_idx on public.timetable_entries (class_id, weekday, starts_at);
create index timetable_subject_idx on public.timetable_entries (subject_id);
create index timetable_set_by_idx on public.timetable_entries (set_by);

create table public.study_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  starts_at time not null,
  ends_at time not null,
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  note text,
  check (ends_at > starts_at)
);
create index study_blocks_user_idx on public.study_blocks (user_id, weekday);
create index study_blocks_subject_idx on public.study_blocks (subject_id);
create index study_blocks_topic_idx on public.study_blocks (topic_id);

create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('read', 'practise')),
  minutes smallint not null check (minutes between 1 and 720),
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  studied_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index study_sessions_user_day_idx on public.study_sessions (user_id, studied_on);
create index study_sessions_subject_idx on public.study_sessions (subject_id);
create index study_sessions_topic_idx on public.study_sessions (topic_id);

alter table public.timetable_entries enable row level security;
alter table public.study_blocks enable row level security;
alter table public.study_sessions enable row level security;

grant select, insert, update, delete on public.timetable_entries to authenticated;
create policy timetable_read on public.timetable_entries for select to authenticated
  using (private.is_member(class_id));
create policy timetable_rep_insert on public.timetable_entries for insert to authenticated
  with check (private.is_rep(class_id) and set_by = (select auth.uid()));
create policy timetable_rep_update on public.timetable_entries for update to authenticated
  using (private.is_rep(class_id)) with check (private.is_rep(class_id));
create policy timetable_rep_delete on public.timetable_entries for delete to authenticated
  using (private.is_rep(class_id));

grant select, insert, update, delete on public.study_blocks to authenticated;
create policy study_blocks_own on public.study_blocks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.study_sessions to authenticated;
create policy study_sessions_own on public.study_sessions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Personal heatmap: minutes per day, split by kind. SECURITY INVOKER, so RLS limits it to the caller.
create function public.my_activity(p_from date, p_to date)
returns table (day date, read_minutes bigint, practise_minutes bigint)
language sql stable security invoker set search_path = ''
as $$
  select s.studied_on,
         coalesce(sum(s.minutes) filter (where s.kind = 'read'), 0),
         coalesce(sum(s.minutes) filter (where s.kind = 'practise'), 0)
    from public.study_sessions s
   where s.user_id = (select auth.uid()) and s.studied_on between p_from and p_to
   group by s.studied_on
   order by s.studied_on
$$;
grant execute on function public.my_activity(date, date) to authenticated;
