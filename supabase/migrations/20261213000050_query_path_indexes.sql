-- Indexes for the queries the app actually runs (prototype/src/data/api/supabase.ts), found by
-- reading its filters against the existing indexes. Additive only: no table or policy changes.
-- Every foreign key already has a covering index and every policy already wraps auth.uid() in a
-- select; supabase/tests/query-paths.test.js keeps it that way.

-- The syllabus loader asks for "this program's newest published curriculum". The partial index
-- holds only published rows, in exactly that order (desc puts NULLS FIRST by default, the loader
-- wants them last), so the answer is the first index entry.
create index if not exists curricula_program_published_idx
  on public.curricula (program_id, effective_from desc nulls last)
  where status = 'published';

-- Notes library: a class's files, newest first, hiding taken-down ones. Without this the class
-- index finds the rows and a sort puts them in order; with it the rows come out in order.
create index if not exists files_class_recent_idx
  on public.files (class_id, created_at desc)
  where taken_down_at is null;

-- The same list one circle wider.
create index if not exists files_college_recent_idx
  on public.files (college_id, created_at desc)
  where taken_down_at is null;

-- The heatmap reads the last 35 days of a person's sessions by created_at; the existing index is
-- on studied_on, which that filter cannot use.
create index if not exists study_sessions_user_created_idx
  on public.study_sessions (user_id, created_at);
