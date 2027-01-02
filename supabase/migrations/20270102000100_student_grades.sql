-- Grades and marks a student types in on the You page, kept on their account.
--
-- WHO READS AND WRITES
--   Only the person they belong to, through row-level security. No policy for class reps, teachers, moderators or admins,
--   and no function reads either table. Nothing here comes from a college portal.
-- WHAT IS KEPT
--   student_grades: one row per person. Every number may be empty: a first-year has no grade yet, and a target is optional.
--     `stage` is the semester (or year) of the class when `last` and `target` were typed, so that after the class moves on
--     the page does not show an old grade as "last semester".
--   student_marks: one row per person, subject and test. Typing the same test again replaces it.
-- ACCOUNT DELETION
--   Both go with the account (ON DELETE CASCADE from auth.users). The data export reads both.
-- Safe to run twice.

-- Give up instead of queueing in front of live writes when a table is busy. Reset on the last line.
set lock_timeout = '3s';

create table if not exists public.student_grades (
  user_id uuid primary key references auth.users (id) on delete cascade,
  scale numeric(5, 2) not null check (scale > 0 and scale <= 100),
  last numeric(5, 2) check (last between 0 and scale),
  target numeric(5, 2) check (target between 0 and scale),
  overall numeric(5, 2) check (overall between 0 and scale),
  overall_target numeric(5, 2) check (overall_target between 0 and scale),
  stage smallint check (stage > 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.student_marks (
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  exam text not null check (char_length(exam) between 1 and 40 and exam = btrim(exam)),
  got numeric(6, 2) not null check (got between 0 and max),
  max numeric(6, 2) not null check (max > 0 and max <= 1000),
  target numeric(6, 2) check (target between 0 and max),
  updated_at timestamptz not null default now(),
  primary key (user_id, course_id, exam)
);
create index if not exists student_marks_course_idx on public.student_marks (course_id);

alter table public.student_grades enable row level security;
alter table public.student_marks enable row level security;
revoke all on public.student_grades, public.student_marks from public, anon, authenticated;
grant select, insert, update, delete on public.student_grades, public.student_marks to authenticated;

drop policy if exists student_grades_own on public.student_grades;
create policy student_grades_own on public.student_grades for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists student_marks_own on public.student_marks;
create policy student_marks_own on public.student_marks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

reset lock_timeout;
