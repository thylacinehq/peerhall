-- Files, page text, placements, past questions, kept answers.
-- share_level widens: class < college < ktu < public. 'ktu' = any signed-in user of the same university.
-- 'public' = anyone, including signed-out visitors (the later "beyond KTU" ring).

create table public.files (
  id uuid primary key default gen_random_uuid(),
  uploader_id uuid references auth.users (id) on delete cascade,
  class_id uuid references public.classes (id) on delete set null,
  college_id uuid not null references public.colleges (id) on delete cascade,
  university_id uuid not null references public.universities (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  title text not null,
  kind text not null default 'notes' check (kind in ('notes', 'question_paper', 'slides', 'lab_manual', 'other')),
  share_level text not null default 'class' check (share_level in ('class', 'college', 'ktu', 'public')),
  storage_path text unique,
  page_count integer check (page_count > 0),
  status text not null default 'uploaded' check (status in ('uploaded', 'queued', 'processing', 'ready', 'failed')),
  cc_by boolean not null default false,
  taken_down_at timestamptz,
  created_at timestamptz not null default now()
);
create index files_uploader_idx on public.files (uploader_id);
create index files_class_idx on public.files (class_id);
create index files_college_share_idx on public.files (college_id, share_level);
create index files_university_share_idx on public.files (university_id, share_level);
create index files_subject_idx on public.files (subject_id);
create index files_pending_idx on public.files (created_at) where status <> 'ready';

-- Derive college/university from the uploader so a client cannot forge them.
create function private.files_fill_scope() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.uploader_id is not null then
    select p.college_id, c.university_id into new.college_id, new.university_id
      from public.profiles p join public.colleges c on c.id = p.college_id
      where p.id = new.uploader_id;
  end if;
  if new.college_id is null or new.university_id is null then
    raise exception 'uploader has no college' using errcode = '23502';
  end if;
  return new;
end $$;
revoke all on function private.files_fill_scope() from public;
create trigger files_fill_scope before insert on public.files
  for each row execute function private.files_fill_scope();

create table public.file_pages (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.files (id) on delete cascade,
  page_no integer not null check (page_no > 0),
  body text not null default '',
  tsv tsvector generated always as (to_tsvector('english', body)) stored,
  unique (file_id, page_no)
);
create index file_pages_tsv_idx on public.file_pages using gin (tsv);

create table public.page_placements (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.files (id) on delete cascade,
  page_no integer not null check (page_no > 0),
  topic_id uuid not null references public.topics (id) on delete cascade,
  confidence real not null check (confidence between 0 and 1),
  source text not null check (source in ('bm25', 'llm', 'human')),
  placed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (file_id, page_no, topic_id)
);
create index page_placements_topic_idx on public.page_placements (topic_id);
create index page_placements_placed_by_idx on public.page_placements (placed_by);

create table public.past_questions (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  module_id uuid references public.modules (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  year smallint not null,
  exam text not null check (exam in ('university', 'series')),
  marks smallint check (marks > 0),
  body text not null,
  tsv tsvector generated always as (to_tsvector('english', body)) stored,
  share_level text not null default 'ktu' check (share_level in ('class', 'college', 'ktu', 'public')),
  source_college_id uuid references public.colleges (id) on delete set null,
  file_id uuid references public.files (id) on delete set null,
  page_no integer
);
create index past_questions_subject_idx on public.past_questions (subject_id);
create index past_questions_module_idx on public.past_questions (module_id);
create index past_questions_topic_idx on public.past_questions (topic_id);
create index past_questions_university_idx on public.past_questions (university_id);
create index past_questions_college_idx on public.past_questions (source_college_id);
create index past_questions_file_idx on public.past_questions (file_id);
create index past_questions_tsv_idx on public.past_questions using gin (tsv);

-- A kept answer outlives its author: author_id goes NULL on account deletion, the text stays.
create table public.kept_answers (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references auth.users (id) on delete set null,
  class_id uuid references public.classes (id) on delete set null,
  college_id uuid not null references public.colleges (id) on delete cascade,
  university_id uuid not null references public.universities (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  title text not null,
  body text not null,
  tsv tsvector generated always as (to_tsvector('english', title || ' ' || body)) stored,
  share_level text not null default 'class' check (share_level in ('class', 'college', 'ktu', 'public')),
  licence text check (licence in ('cc-by-4.0', 'cc-by-sa-4.0')),
  created_at timestamptz not null default now(),
  check (share_level in ('class', 'college') or licence is not null)
);
create index kept_answers_author_idx on public.kept_answers (author_id);
create index kept_answers_class_idx on public.kept_answers (class_id);
create index kept_answers_college_share_idx on public.kept_answers (college_id, share_level);
create index kept_answers_university_idx on public.kept_answers (university_id);
create index kept_answers_subject_idx on public.kept_answers (subject_id);
create index kept_answers_topic_idx on public.kept_answers (topic_id);
create index kept_answers_tsv_idx on public.kept_answers using gin (tsv);

create function private.kept_fill_scope() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.author_id is not null then
    select p.college_id, c.university_id into new.college_id, new.university_id
      from public.profiles p join public.colleges c on c.id = p.college_id
      where p.id = new.author_id;
  end if;
  if new.college_id is null or new.university_id is null then
    raise exception 'author has no college' using errcode = '23502';
  end if;
  return new;
end $$;
revoke all on function private.kept_fill_scope() from public;
create trigger kept_fill_scope before insert on public.kept_answers
  for each row execute function private.kept_fill_scope();

alter table public.files enable row level security;
alter table public.file_pages enable row level security;
alter table public.page_placements enable row level security;
alter table public.past_questions enable row level security;
alter table public.kept_answers enable row level security;

-- ---------- files ----------
grant select on public.files to anon, authenticated;
grant insert (uploader_id, class_id, subject_id, title, kind, share_level, storage_path, page_count, cc_by)
  on public.files to authenticated;
grant update (title, kind, share_level, subject_id, cc_by) on public.files to authenticated;
grant delete on public.files to authenticated;

create policy files_read on public.files for select to anon, authenticated
  using (
    (taken_down_at is null
      and private.can_see(share_level, class_id, college_id, university_id, uploader_id))
    or uploader_id = (select auth.uid())
    or (select private.is_admin())
  );
create policy files_insert on public.files for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and (class_id is null or private.is_member(class_id))
    and status = 'uploaded' and taken_down_at is null
  );
create policy files_update_own on public.files for update to authenticated
  using (uploader_id = (select auth.uid()))
  with check (uploader_id = (select auth.uid()));
create policy files_delete_own on public.files for delete to authenticated
  using (uploader_id = (select auth.uid()));

-- ---------- file_pages: you see a page iff you can see its file. Written by the worker (service_role). ----------
grant select on public.file_pages to anon, authenticated;
create policy file_pages_read on public.file_pages for select to anon, authenticated
  using (exists (select 1 from public.files f where f.id = file_id));

-- ---------- page_placements: worker writes bm25/llm via service_role; people may add or remove their own 'human' rows ----------
grant select, insert, delete on public.page_placements to authenticated;
grant select on public.page_placements to anon;
create policy placements_read on public.page_placements for select to anon, authenticated
  using (exists (select 1 from public.files f where f.id = file_id));
create policy placements_insert_human on public.page_placements for insert to authenticated
  with check (
    source = 'human' and placed_by = (select auth.uid()) and confidence = 1
    and exists (select 1 from public.files f where f.id = file_id)
  );
create policy placements_delete_own on public.page_placements for delete to authenticated
  using (source = 'human' and placed_by = (select auth.uid()));

-- ---------- past_questions: same circles as files; written by service_role ----------
grant select on public.past_questions to anon, authenticated;
create policy pyq_read on public.past_questions for select to anon, authenticated
  using (private.can_see(share_level, null, source_college_id, university_id, null));

-- ---------- kept_answers ----------
grant select on public.kept_answers to anon, authenticated;
grant insert (author_id, class_id, subject_id, topic_id, title, body, share_level, licence)
  on public.kept_answers to authenticated;
grant update (title, body, share_level, licence) on public.kept_answers to authenticated;
grant delete on public.kept_answers to authenticated;

create policy kept_read on public.kept_answers for select to anon, authenticated
  using (private.can_see(share_level, class_id, college_id, university_id, author_id));
create policy kept_insert on public.kept_answers for insert to authenticated
  with check (author_id = (select auth.uid()) and (class_id is null or private.is_member(class_id)));
create policy kept_update_own on public.kept_answers for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy kept_delete_own on public.kept_answers for delete to authenticated
  using (author_id = (select auth.uid()));
