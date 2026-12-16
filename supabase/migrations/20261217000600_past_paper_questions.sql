-- Past papers become past questions (gap audit 2026-12-15, item 38b).
--
-- A student who shares a file with origin 'past_paper' splits its text into questions on their own device (a fixed
-- parser, no AI: prototype/src/ingest/past-paper.ts) and places each on a module and topic with the same BM25 the
-- pages use. publish_past_questions writes them into the existing past_questions table:
--   * only the uploader, only while they are a member of the file's class, only for a past paper that is listed and
--     not taken down, and only on the file's own subject;
--   * the rows take the file's circle (share_level and class), so a class-only paper gives class-only questions and a
--     syllabus-wide paper gives questions every reader of that syllabus sees (the existing pyq_read rule);
--   * a second call for the same file replaces what the first wrote.
-- Rows written this way carry class_id; rows loaded by the service role do not, and nothing about them changes.
-- They follow the file: a narrower circle narrows them, deleting the file deletes them, and while the file is taken
-- down (a moderator's Remove, or a copyright complaint hidden while it is checked) nobody but its uploader and admins
-- reads them. An upheld takedown then purges them (private.purge_file_derived, 20261214001200); a rejected one puts
-- the file back and the questions with it.
-- Idempotent. A client on a server without this function gets PGRST202 and simply writes no questions.

alter table public.past_questions
  add column if not exists class_id uuid references public.classes (id) on delete cascade;
create index if not exists past_questions_class_idx on public.past_questions (class_id);

-- Is the source file readable as a source right now? False while it is taken down, except for its uploader and admins
-- (the same exception files_read makes). Security definer because the reader's own files_read hides a taken-down file,
-- and a hidden row must count as down, not as absent. A file that no longer exists is not down.
create or replace function private.pyq_source_up(p_file uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from public.files f
     where f.id = p_file and f.taken_down_at is not null
       and f.uploader_id is distinct from (select auth.uid())
       and not (select private.is_admin()))
$$;
revoke all on function private.pyq_source_up(uuid) from public;
grant execute on function private.pyq_source_up(uuid) to anon, authenticated;

-- Same circles as before; a row with a class is also seen by that class (can_see's 'class' and wider levels).
-- A question taken from a file that is taken down is hidden with it (list reads and search_all's 'pyq' hits alike).
drop policy if exists pyq_read on public.past_questions;
create policy pyq_read on public.past_questions for select to anon, authenticated
  using (private.can_see(share_level, class_id, source_college_id, university_id, null)
         and (file_id is null or private.pyq_source_up(file_id)));

create or replace function public.publish_past_questions(p_file uuid, p_year integer, p_exam text, p_questions jsonb)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  f record;
  v_n integer;
begin
  if v_uid is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select id, class_id, college_id, university_id, subject_id, share_level, origin, status, page_count into f
    from public.files where id = p_file and uploader_id = v_uid and taken_down_at is null;
  if not found then raise exception 'that file is not yours' using errcode = '42501'; end if;
  if f.class_id is null or not private.is_member(f.class_id) then
    raise exception 'only a member of the class can add its past questions' using errcode = '42501';
  end if;
  if f.origin is distinct from 'past_paper' then raise exception 'that file is not a past paper' using errcode = '22023'; end if;
  if not private.file_is_listed(f.status) then raise exception 'the file is still uploading' using errcode = '22023'; end if;
  if f.subject_id is null then raise exception 'the file has no subject' using errcode = '22023'; end if;
  if p_exam is null or p_exam not in ('university', 'series') then raise exception 'exam must be university or series' using errcode = '22023'; end if;
  if p_year is null or p_year < 1950 or p_year > extract(year from now())::int + 1 then
    raise exception 'that year is not possible' using errcode = '22023';
  end if;
  if jsonb_typeof(p_questions) is distinct from 'array' then raise exception 'questions must be an array' using errcode = '22023'; end if;
  if jsonb_array_length(p_questions) > 300 then raise exception 'too many questions' using errcode = '22023'; end if;
  perform private.rate_limit('publish_pyq', v_uid::text, 30, interval '1 hour');

  delete from public.past_questions where file_id = p_file;
  insert into public.past_questions
    (university_id, subject_id, module_id, topic_id, year, exam, marks, body, share_level, source_college_id, class_id, file_id, page_no)
  select f.university_id, f.subject_id, m.id, t.id, p_year::smallint, p_exam,
         case when e ->> 'marks' ~ '^\d{1,3}$' and (e ->> 'marks')::int between 1 and 100 then (e ->> 'marks')::smallint end,
         left(btrim(e ->> 'body'), 2000), f.share_level, f.college_id, f.class_id, p_file,
         case when e ->> 'page' ~ '^\d{1,4}$' and (e ->> 'page')::int between 1 and coalesce(f.page_count, 1500) then (e ->> 'page')::int end
    from jsonb_array_elements(p_questions) e
    left join public.modules m
      on m.subject_id = f.subject_id and e ->> 'module' ~ '^\d{1,2}$' and m.position = (e ->> 'module')::int
    left join public.topics t
      on e ->> 'topic' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and t.id = (e ->> 'topic')::uuid and t.module_id = m.id
   where jsonb_typeof(e) = 'object' and length(btrim(coalesce(e ->> 'body', ''))) >= 8;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.publish_past_questions(uuid, integer, text, jsonb) from public, anon;
grant execute on function public.publish_past_questions(uuid, integer, text, jsonb) to authenticated;

-- The questions follow their file. Only rows written by publish_past_questions (class_id set) are touched.
create or replace function private.past_questions_follow_file() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.past_questions where file_id = old.id and class_id is not null;
    return old;
  end if;
  update public.past_questions set share_level = new.share_level, class_id = coalesce(new.class_id, class_id)
   where file_id = new.id and class_id is not null and share_level is distinct from new.share_level;
  return new;
end $$;
revoke all on function private.past_questions_follow_file() from public, anon, authenticated;

drop trigger if exists past_questions_follow_file_upd on public.files;
create trigger past_questions_follow_file_upd after update of share_level on public.files
  for each row execute function private.past_questions_follow_file();
drop trigger if exists past_questions_follow_file_del on public.files;
create trigger past_questions_follow_file_del before delete on public.files
  for each row execute function private.past_questions_follow_file();
