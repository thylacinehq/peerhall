-- Syllabus reference data, profiles, classes. Policies for these come in 0002 (they need the helper functions).

-- Hosted Supabase grants new public tables to anon/authenticated by default. Turn that off: every grant below is explicit.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

create schema if not exists private;  -- not exposed through the API; holds RLS helper functions
grant usage on schema private to anon, authenticated;

-- ---------- Syllabus: university -> program -> subject(semester) -> module -> topic ----------
create table public.universities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  short text not null unique,
  country text not null default 'IN'
);

create table public.colleges (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities (id) on delete restrict,
  name text not null,
  short text not null,
  city text,
  unique (university_id, short)
);

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities (id) on delete restrict,
  code text not null,
  name text not null,
  unique (university_id, code)
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  semester smallint not null check (semester between 1 and 8),
  code text not null,
  course_code text,
  name text not null,
  credits text,
  unique (program_id, code)
);
create index subjects_program_semester_idx on public.subjects (program_id, semester);

create table public.modules (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  position smallint not null check (position > 0),
  name text not null,
  unique (subject_id, position)
);

-- A topic_key is a university-independent concept ("single-source-shortest-path").
-- Each university's own topic points at one; matching across universities goes through it.
create table public.topic_keys (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null
);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules (id) on delete cascade,
  name text not null,
  topic_key_id uuid references public.topic_keys (id) on delete set null,
  unique (module_id, name)
);
create index topics_topic_key_idx on public.topics (topic_key_id);

-- ---------- People ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  college_id uuid references public.colleges (id) on delete set null,
  created_at timestamptz not null default now()
);
create index profiles_college_idx on public.profiles (college_id);

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges (id) on delete cascade,
  program_id uuid not null references public.programs (id) on delete restrict,
  semester smallint not null check (semester between 1 and 8),
  division text not null default '',
  unique (college_id, program_id, semester, division)
);
create index classes_program_idx on public.classes (program_id);

create table public.class_members (
  class_id uuid not null references public.classes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'student' check (role in ('student', 'rep', 'faculty')),
  joined_at timestamptz not null default now(),
  primary key (class_id, user_id)
);
create index class_members_user_idx on public.class_members (user_id);

-- Join codes live apart from classes so that only reps can read them.
create table public.class_join_codes (
  class_id uuid primary key references public.classes (id) on delete cascade,
  code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)
);

-- New auth user -> empty profile. display_name comes from user metadata: display only, never used for authorisation.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''));
  return new;
end $$;
revoke all on function private.handle_new_user() from public;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

alter table public.universities enable row level security;
alter table public.colleges enable row level security;
alter table public.programs enable row level security;
alter table public.subjects enable row level security;
alter table public.modules enable row level security;
alter table public.topic_keys enable row level security;
alter table public.topics enable row level security;
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.class_members enable row level security;
alter table public.class_join_codes enable row level security;
