-- Class questions and their answers, with "Asked you" (rules: docs/FLOW-LOG.md, "Questions, with Asked you").
--
-- WHO READS
--   A question belongs to the class it was asked in. Its reach says how far it goes: 'class' (that class), 'college'
--   (anyone in a class of that college) or 'syllabus' (anyone in a class under that university, the circle that
--   files and notices call 'ktu'). Answers follow their question.
--   The tables answer a person only their OWN rows (that is what the data export reads). Everything else is read through
--   the functions below, which check the circle and give a name only to people who share a class with its owner.
-- WHO WRITES
--   Nobody writes a table directly: only the SECURITY DEFINER functions do.
-- VOTES
--   "Helped" and "I have this doubt too" are stored from anyone who can read, but counted only when the voter's account is
--   active and has been in the class for private.vote_tenure() (72 hours, 20261213000102); for a question that reaches
--   further, in any class. They are counted when read, so a vote starts to count on its own once its voter is old enough,
--   and stops when they are suspended. Nobody votes on their own answer.
-- TEACHERS
--   Nothing in this database says who is a verified teacher: class_members.role allows 'faculty', but no path sets it and
--   nobody checks it (see 20261214001300). So private.is_verified_teacher() answers false for everybody and check_answer
--   refuses everyone. When a verified role exists, that one function is what changes.
-- ASKED YOU
--   A person picked by name is a row in question_picks, readable by the picker and the picked only. The other way in is an
--   unanswered question in a module where the person already answered another question and it helped someone: their own
--   posted activity, looked up for the caller each time and stored nowhere. Practice state (module_progress) is not read
--   here: the consent people gave for it covers choosing notes, on their device. No function tells anyone else about either.
-- MODERATION
--   The same server rules as chat (private.chat_screen), after coursework they mistake for a phone number or a link (network
--   addresses, binary and hex, names such as socket.io) is taken out by private.question_plain. Chat is unchanged. The
--   outcomes are chat's too: a clear hit is not posted (and is a strike, unless it is a link or a contact detail), a
--   borderline text waits as 'pending', seen by its author only, in moderation_queue. A chat mute stops posting here too. Reports land in the same queue and the same console; three
--   that count (by the rule for votes) hide the post until a moderator looks. mod_queue, mod_open_case and mod_act are copied
--   from 20261217000500 with the question parts added; every other case behaves as before.
-- ACCOUNT DELETION
--   Posted questions and answers stay without a name, like kept answers. What was held or removed is deleted, and so are
--   the person's votes, picks, checks and reports. In moderation_queue their held cases go, and the others lose the name.
--   Whenever a question or an answer is deleted, its open cases are closed with it (private.close_question_cases).
-- Safe to run twice.

-- Give up instead of queueing in front of live writes when a table is busy. Reset on the last line.
set lock_timeout = '3s';

-- ---------- tables ----------
create table if not exists public.class_questions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  college_id uuid not null references public.colleges (id) on delete cascade,
  university_id uuid not null references public.universities (id) on delete cascade,
  reach text not null default 'class' check (reach in ('class', 'college', 'syllabus')),
  author_id uuid references auth.users (id) on delete set null,
  title text not null check (char_length(title) between 5 and 200),
  body text check (char_length(body) between 1 and 4000),
  subject_id uuid references public.courses (id) on delete set null,
  node_id uuid references public.syllabus_nodes (id) on delete set null,
  state text not null default 'delivered' check (state in ('pending', 'delivered', 'blocked')),
  category text,
  hidden_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists class_questions_class_idx on public.class_questions (class_id, created_at desc);
create index if not exists class_questions_college_idx on public.class_questions (college_id, created_at desc);
create index if not exists class_questions_university_idx on public.class_questions (university_id, created_at desc);
create index if not exists class_questions_author_idx on public.class_questions (author_id);
create index if not exists class_questions_subject_idx on public.class_questions (subject_id);
create index if not exists class_questions_node_idx on public.class_questions (node_id);

create table if not exists public.question_answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.class_questions (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  file_id uuid references public.files (id) on delete set null,
  page_no integer check (page_no > 0),
  state text not null default 'delivered' check (state in ('pending', 'delivered', 'blocked')),
  category text,
  hidden_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists question_answers_question_idx on public.question_answers (question_id, created_at);
create index if not exists question_answers_author_idx on public.question_answers (author_id);
create index if not exists question_answers_file_idx on public.question_answers (file_id);

create table if not exists public.question_same_doubt (
  question_id uuid not null references public.class_questions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (question_id, user_id)
);
create index if not exists question_same_doubt_user_idx on public.question_same_doubt (user_id);

create table if not exists public.question_helped (
  answer_id uuid not null references public.question_answers (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (answer_id, user_id)
);
create index if not exists question_helped_user_idx on public.question_helped (user_id);

create table if not exists public.question_checks (
  answer_id uuid not null references public.question_answers (id) on delete cascade,
  teacher_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (answer_id, teacher_id)
);
create index if not exists question_checks_teacher_idx on public.question_checks (teacher_id);

-- Someone the asker picked by name.
create table if not exists public.question_picks (
  question_id uuid not null references public.class_questions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  asked_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (question_id, user_id)
);
create index if not exists question_picks_user_idx on public.question_picks (user_id);
create index if not exists question_picks_asked_by_idx on public.question_picks (asked_by);

create table if not exists public.question_reports (
  id uuid primary key default gen_random_uuid(),
  question_id uuid references public.class_questions (id) on delete cascade,
  answer_id uuid references public.question_answers (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('spam', 'contact_details', 'harassment', 'sexual', 'hate', 'off_topic', 'other')),
  details text check (char_length(details) <= 500),
  created_at timestamptz not null default now(),
  check (num_nonnulls(question_id, answer_id) = 1),
  unique (question_id, reporter_id),
  unique (answer_id, reporter_id)
);
create index if not exists question_reports_reporter_idx on public.question_reports (reporter_id);

alter table public.class_questions enable row level security;
alter table public.question_answers enable row level security;
alter table public.question_same_doubt enable row level security;
alter table public.question_helped enable row level security;
alter table public.question_checks enable row level security;
alter table public.question_picks enable row level security;
alter table public.question_reports enable row level security;
revoke all on public.class_questions, public.question_answers, public.question_same_doubt, public.question_helped,
  public.question_checks, public.question_picks, public.question_reports from anon, authenticated;
grant select on public.class_questions, public.question_answers, public.question_same_doubt, public.question_helped,
  public.question_checks, public.question_picks, public.question_reports to authenticated;

drop policy if exists class_questions_own on public.class_questions;
create policy class_questions_own on public.class_questions for select to authenticated using (author_id = (select auth.uid()));
drop policy if exists question_answers_own on public.question_answers;
create policy question_answers_own on public.question_answers for select to authenticated using (author_id = (select auth.uid()));
drop policy if exists question_same_doubt_own on public.question_same_doubt;
create policy question_same_doubt_own on public.question_same_doubt for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists question_helped_own on public.question_helped;
create policy question_helped_own on public.question_helped for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists question_checks_own on public.question_checks;
create policy question_checks_own on public.question_checks for select to authenticated using (teacher_id = (select auth.uid()));
drop policy if exists question_picks_own on public.question_picks;
create policy question_picks_own on public.question_picks for select to authenticated
  using (user_id = (select auth.uid()) or asked_by = (select auth.uid()));
drop policy if exists question_reports_own on public.question_reports;
create policy question_reports_own on public.question_reports for select to authenticated using (reporter_id = (select auth.uid()));

-- ---------- small rules, one place each ----------
-- Is this person a teacher somebody verified? Nothing in the database says so yet: nobody is.
create or replace function private.is_verified_teacher(p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select false $$;

-- How long a question waits for an answer before it is offered to people whose answers helped in its module.
create or replace function private.question_wait() returns interval
language sql immutable set search_path = ''
as $$ select interval '24 hours' $$;

-- Past the vote tenure in any class: readers of a wider question are not all in the asker's.
create or replace function private.is_established(p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.class_members where user_id = p_user and joined_at <= now() - private.vote_tenure())
$$;

-- Does this person's vote or report on this question, or on an answer to it, count? Only from an active account.
create or replace function private.question_vote_counts(p_user uuid, p_question uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.class_questions q
      join public.profiles p on p.id = p_user and p.status = 'active'
     where q.id = p_question
       and case when q.reach = 'class' then private.vote_counts(p_user, q.class_id) else private.is_established(p_user) end)
$$;

-- Is the caller in this question's circle?
create or replace function private.in_question_circle(p_reach text, p_class uuid, p_college uuid, p_university uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_active() and exists (
    select 1 from public.class_members m
      join public.classes c on c.id = m.class_id
      join public.colleges col on col.id = c.college_id
     where m.user_id = (select auth.uid())
       and (m.class_id = p_class
            or (p_reach in ('college', 'syllabus') and c.college_id = p_college)
            or (p_reach = 'syllabus' and col.university_id = p_university)))
$$;

-- The person behind a post, for the caller: only themself or someone they share a class with. Null otherwise.
create or replace function private.question_person(p_user uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', p.id, 'name', coalesce(nullif(trim(p.display_name), ''), 'A classmate'), 'teacher', private.is_verified_teacher(p.id))
    from public.profiles p
   where p.id = p_user and (p_user = (select auth.uid()) or private.shares_class((select auth.uid()), p_user))
$$;

create or replace function private.answer_votes(p_answer uuid) returns int
language sql stable security definer set search_path = ''
as $$
  select count(*)::int from public.question_helped h join public.question_answers a on a.id = h.answer_id
   where h.answer_id = p_answer and private.question_vote_counts(h.user_id, a.question_id)
$$;

create or replace function private.answer_checked(p_answer uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.question_checks where answer_id = p_answer) $$;

-- Answers everyone in the circle can see.
create or replace function private.live_answers(p_question uuid) returns setof public.question_answers
language sql stable security definer set search_path = ''
as $$
  select * from public.question_answers
   where question_id = p_question and state = 'delivered' and hidden_at is null and removed_at is null
$$;

-- The questions of one circle as the caller sees them: what is out, and their own that still wait. The caller's
-- membership of p_class is checked by the functions that use this.
create or replace function private.circle_questions(p_class uuid, p_reach text) returns setof public.class_questions
language sql stable security definer set search_path = ''
as $$
  select q.* from public.class_questions q
   where q.removed_at is null
     and ((q.state = 'delivered' and q.hidden_at is null) or (q.author_id = (select auth.uid()) and q.state <> 'blocked'))
     and case p_reach
       when 'class' then q.class_id = p_class
       when 'college' then q.reach in ('college', 'syllabus') and q.college_id = (select college_id from public.classes where id = p_class)
       else q.reach = 'syllabus' and q.university_id = (select col.university_id from public.classes c
              join public.colleges col on col.id = c.college_id where c.id = p_class)
     end
$$;

-- May an answer to this question point at this file? Only when everyone who can read the question can open the file.
create or replace function private.file_reaches_question(p_file uuid, p_question uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.files f, public.class_questions q
     where f.id = p_file and q.id = p_question
       and f.taken_down_at is null and private.file_is_listed(f.status)
       and private.can_see(f.share_level, f.class_id, f.college_id, f.university_id, f.uploader_id)
       and (f.share_level = 'public'
            or (f.share_level = 'ktu' and f.university_id = q.university_id)
            or (f.share_level = 'college' and f.college_id = q.college_id and q.reach in ('class', 'college'))
            or (f.class_id = q.class_id and q.reach = 'class')))
$$;

-- One question as the app reads it.
create or replace function private.question_json(p_question uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
      'id', q.id, 'title', q.title, 'body', q.body, 'subject_id', q.subject_id, 'node_id', q.node_id,
      'asked_by', private.question_person(q.author_id), 'mine', coalesce(q.author_id = (select auth.uid()), false),
      'at', q.created_at, 'reach', q.reach,
      'answers', (select count(*) from private.live_answers(q.id)),
      'same_doubt', (select count(*) from public.question_same_doubt s where s.question_id = q.id and private.question_vote_counts(s.user_id, q.id)),
      'i_have_it', exists (select 1 from public.question_same_doubt s where s.question_id = q.id and s.user_id = (select auth.uid())),
      'helped', coalesce(best.votes, 0), 'checked', coalesce(best.checked, false), 'held', q.state = 'pending')
    from public.class_questions q
    left join lateral (
      select private.answer_votes(a.id) as votes, private.answer_checked(a.id) as checked
        from private.live_answers(q.id) a order by 2 desc, 1 desc, a.created_at, a.id limit 1) best on true
   where q.id = p_question
$$;

-- One answer as the app reads it. The file is named only while the caller can still open it.
create or replace function private.answer_json(p_answer uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
      'id', a.id, 'body', a.body, 'by', private.question_person(a.author_id), 'mine', coalesce(a.author_id = (select auth.uid()), false),
      'at', a.created_at, 'helped', private.answer_votes(a.id),
      'helped_me', exists (select 1 from public.question_helped h where h.answer_id = a.id and h.user_id = (select auth.uid())),
      'checked', private.answer_checked(a.id), 'held', a.state = 'pending',
      'file', (select jsonb_build_object('id', f.id, 'title', f.title, 'page', a.page_no) from public.files f
                where f.id = a.file_id and f.taken_down_at is null and private.file_is_listed(f.status)
                  and private.can_see(f.share_level, f.class_id, f.college_id, f.university_id, f.uploader_id)))
    from public.question_answers a where a.id = p_answer
$$;

-- The question, when it is out and the caller may read it. Says "no such question" either way, so an id tells nothing.
create or replace function private.require_question(p_question uuid) returns public.class_questions
language plpgsql stable security definer set search_path = ''
as $$
declare q public.class_questions;
begin
  if (select auth.uid()) is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  select * into q from public.class_questions
   where id = p_question and removed_at is null and hidden_at is null and state = 'delivered';
  if not found or not private.in_question_circle(q.reach, q.class_id, q.college_id, q.university_id) then
    raise exception 'no such question' using errcode = 'P0002';
  end if;
  return q;
end $$;

-- The answer, when it is out and its question is too.
create or replace function private.require_answer(p_answer uuid) returns public.question_answers
language plpgsql stable security definer set search_path = ''
as $$
declare a public.question_answers;
begin
  select * into a from public.question_answers
   where id = p_answer and removed_at is null and hidden_at is null and state = 'delivered';
  perform private.require_question(a.question_id);
  return a;
end $$;

-- Coursework that the chat rules take for a phone number or a link, taken out of a lower-case text. `doubtful` is true when
-- what was taken out could also be a contact detail: the post is then held, not refused. A phone number that remains stays
-- in the text for private.chat_screen to find. The same patterns are in prototype/src/data/api/questions-screen.ts, and
-- supabase/tests/question-screen-cases.json is run on both.
create or replace function private.question_plain(p_text text, out plain text, out doubtful boolean)
language plpgsql immutable set search_path = ''
as $$
declare
  c_octet constant text := '(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])';
  c_address constant text := '(?<![0-9])(?<![0-9][.])' || c_octet || '(?:[.]' || c_octet || '){3}(?:/(?:3[0-2]|[12]?[0-9])(?![0-9]))?(?![0-9])(?![.][0-9])';
  c_binary constant text := '(?<![0-9a-z])(?:0b)?[01]{4,}(?![0-9a-z])';
  c_run constant text := '([a-z]*)((?:[+]?[0-9][ .()-]{0,3}){10,})([a-z]*)';
  c_slashed constant text := '(?<![0-9])(?:[0-9]{5}[/_][0-9]{5}|[0-9]{3}[/_][0-9]{3}[/_][0-9]{4})(?![0-9])';
  c_rare_site constant text := '(?<![a-z0-9])[a-z0-9-]+[.](?:dev|site|online|ee|gg|tv|to|edu)(?![a-z0-9])';
  -- Numbers to sort, in a text that says so and says nothing about reaching anyone.
  c_exercise constant text := '\m((quick|merge|heap|bubble|insertion|selection|shell|radix|bucket|counting)?sort(s|ed|ing)?(?! of\M)|arrays?|(max|min)?heaps?|heapify|bst|avl|linked list|binary search|median)\M';
  c_reach constant text := '\m(call|ring|dial|phone|mobile|cell|whatsapp|contact|reach|text|sms|msg|message|ping|dm|number|no|num)\M';
  r text[]; v_rest text; v_left text; v_hex boolean; v_phones text := '';
begin
  plain := lower(coalesce(p_text, ''));
  -- 0x and ten or more plain digits could be a phone number behind two letters.
  doubtful := plain ~ '(?<![0-9a-z])0x[0-9]{10,}(?![0-9a-z])' or plain ~ c_slashed or plain ~ c_rare_site
    -- An address as long as a phone number, in a text that asks to be reached.
    or (plain ~ '\m(call|text|ring|phone|reach|contact|msg|message|ping|dial)\s+(me|us|him|her)\M'
        and exists (select 1 from regexp_matches(plain, c_address, 'g') a where length(regexp_replace(split_part(a[1], '/', 1), '[^0-9]', '', 'g')) >= 10));
  plain := regexp_replace(plain, '(?<![0-9a-z])0x[0-9a-f]+(?![0-9a-z])', ' item ', 'g');
  -- Hex in groups of two or four: at least two groups have a letter, and one of those a digit too.
  for r in select regexp_matches(plain, '(?<![0-9a-z])(?:[0-9a-f]{4}(?: [0-9a-f]{4})+|[0-9a-f]{2}(?: [0-9a-f]{2})+)(?![0-9a-z])', 'g') loop
    if (select count(*) filter (where g ~ '[a-f]') >= 2 and bool_or(g ~ '[a-f]' and g ~ '[0-9]') from unnest(string_to_array(r[1], ' ')) g) then
      plain := replace(plain, r[1], ' item ');
    end if;
  end loop;
  -- Everything shaped like a phone number: what is left of it without addresses and binary?
  for r in select regexp_matches(plain, c_run, 'g') loop
    v_rest := regexp_replace(regexp_replace(r[2], c_address, ' ', 'g'), c_binary, ' ', 'g');
    v_left := regexp_replace(v_rest, '[^0-9]', '', 'g');
    v_hex := (r[2] ~ '[0-9]$' and r[3] ~ '^[a-f]+$') or r[1] ~ '^[a-f]+$';
    if v_left ~ '[2-9]' and length(v_left) >= 10 and btrim(v_rest, ' .()-') ~ '^[0-9]{1,2}( +[0-9]{1,2})+$' then
      -- Groups of one or two digits: a list of small numbers, or a phone number in pairs. A pair such as 01 is not in a list.
      if v_rest ~ '(?<![0-9])0[0-9]' or plain !~ c_exercise or plain ~ c_reach then doubtful := true; end if;
      plain := replace(plain, r[1] || r[2] || r[3], r[1] || ' item ' || r[3]);
    elsif v_left ~ '[2-9]' and length(v_left) >= 5 and (length(v_left) < 10 or v_hex) then
      doubtful := true;
      plain := replace(plain, r[1] || r[2] || r[3], r[1] || ' item ' || r[3]);
    elsif v_left ~ '[2-9]' and length(v_left) >= 10 then
      v_phones := v_phones || ' , ' || r[2];
    end if;
  end loop;
  -- Once more at the end: taking a shorter run out can break a phone number that contains it.
  plain := plain || v_phones;
  plain := regexp_replace(plain, c_address, ' item ', 'g');
  plain := regexp_replace(plain, c_binary, ' item ', 'g');
  plain := regexp_replace(plain, c_slashed, ' item ', 'g');
  plain := regexp_replace(plain, '(?<![a-z0-9.@/_-])(?:socket[.]io|(?:asp|vb|ado|ml)[.]net|system[.]in|javax?[.](?:io|net))(?![a-z0-9/:?@_-])', ' item ', 'g');
  plain := regexp_replace(plain, c_rare_site, ' item ', 'g');
  -- Left over once the addresses are out: a run of nothing but 0 and 1, in groups too short for the pattern above.
  for r in select regexp_matches(plain, c_run, 'g') loop
    if r[2] !~ '[2-9]' then plain := replace(plain, r[1] || r[2] || r[3], r[1] || ' item ' || r[3]); end if;
  end loop;
end $$;

-- The academic-only check for a question or an answer: 'ok', 'soft|why' or 'blocked|why', as private.chat_screen says it.
-- The codes of the class's own subjects never count as a rude word, and never hide a contact detail or a link.
create or replace function private.screen_question(p_text text, p_codes text[] default '{}') returns text
language plpgsql stable security definer set search_path = ''
as $$
declare p record; v_res text; v_codes text;
begin
  select * into p from private.question_plain(p_text);
  v_res := private.chat_screen(p.plain, false);
  if v_res in ('blocked|abuse', 'blocked|sexual', 'blocked|romance') then
    select string_agg(lower(c), '|') into v_codes from unnest(p_codes) c where c ~ '^[A-Za-z0-9]{2,8}$' and c ~ '[A-Za-z]';
    if v_codes is not null then
      v_res := private.chat_screen(regexp_replace(p.plain, '\m(' || v_codes || ')\M', 'subject', 'g'), false);
    end if;
  end if;
  return case when v_res = 'ok' and p.doubtful then 'soft|contact' else v_res end;
end $$;

-- The check on a real post in p_class. A clear hit that is not a link or a contact detail is a strike. The callers return
-- instead of raising on a hit, so the strike is not rolled back.
create or replace function private.screen_question_text(p_user uuid, p_class uuid, p_text text) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_res text; v_cat text;
begin
  v_res := private.screen_question(p_text, array(
    select distinct co.short_code from public.classes c
      join public.curricula cu on cu.program_id = c.program_id and cu.status = 'published'
      join public.curriculum_courses cc on cc.curriculum_id = cu.id and cc.stage = c.semester
      join public.courses co on co.id = cc.course_id
     where c.id = p_class and co.short_code is not null));
  v_cat := split_part(v_res, '|', 2);
  if v_res like 'blocked|%' and v_cat not in ('contact', 'link') then
    perform private.chat_add_strike(p_user, v_cat, null);
  end if;
  return v_res;
end $$;

revoke all on function private.is_verified_teacher(uuid), private.question_wait(), private.is_established(uuid),
  private.question_vote_counts(uuid, uuid),
  private.in_question_circle(text, uuid, uuid, uuid), private.question_person(uuid), private.answer_votes(uuid),
  private.answer_checked(uuid), private.live_answers(uuid), private.circle_questions(uuid, text),
  private.file_reaches_question(uuid, uuid), private.question_json(uuid), private.answer_json(uuid),
  private.require_question(uuid), private.require_answer(uuid), private.question_plain(text),
  private.screen_question(text, text[]), private.screen_question_text(uuid, uuid, text)
  from public, anon, authenticated;

-- ---------- reading ----------
create or replace function public.list_questions(
  p_class uuid, p_reach text default 'class', p_subject uuid default null, p_node uuid default null,
  p_needs boolean default false, p_sort text default 'new', p_limit int default 50, p_before timestamptz default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_limit int := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  perform private.require_member(p_class);
  if p_reach is null or p_reach not in ('class', 'college', 'syllabus') then raise exception 'unknown reach' using errcode = '22023'; end if;
  if p_sort is null or p_sort not in ('new', 'helped') then raise exception 'unknown sort' using errcode = '22023'; end if;
  return coalesce((
    select jsonb_agg(private.question_json(x.id) order by x.votes desc, x.created_at desc, x.id)
      from (select q.id, q.created_at,
                   case when p_sort = 'helped' then coalesce((
                     select private.answer_votes(a.id) from private.live_answers(q.id) a
                      order by private.answer_checked(a.id) desc, private.answer_votes(a.id) desc, a.created_at, a.id limit 1), 0) else 0 end as votes
              from private.circle_questions(p_class, p_reach) q
             where (p_subject is null or q.subject_id = p_subject)
               and (p_node is null or q.node_id = p_node
                    or q.node_id in (select n.id from public.syllabus_nodes n where n.parent_id = p_node))
               and (not coalesce(p_needs, false) or not exists (select 1 from private.live_answers(q.id)))
               and (p_before is null or p_sort = 'helped' or q.created_at < p_before)
             order by 3 desc, q.created_at desc, q.id
             limit v_limit) x), '[]'::jsonb);
end $$;

create or replace function public.question_counts(p_class uuid, p_reach text default 'class') returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_member(p_class);
  if p_reach is null or p_reach not in ('class', 'college', 'syllabus') then raise exception 'unknown reach' using errcode = '22023'; end if;
  return (select jsonb_build_object('all', count(*), 'needs', count(*) filter (where not exists (select 1 from private.live_answers(q.id))))
            from private.circle_questions(p_class, p_reach) q);
end $$;

-- The question and its answers, best first. Null when there is none, or none for this person.
create or replace function public.get_question(p_question uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); q public.class_questions;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select * into q from public.class_questions where id = p_question and removed_at is null and state <> 'blocked';
  if not found or not private.is_active() then return null; end if;
  if not private.in_question_circle(q.reach, q.class_id, q.college_id, q.university_id) then return null; end if;
  -- Held or hidden: its author only.
  if q.author_id is distinct from v_uid and (q.state <> 'delivered' or q.hidden_at is not null) then return null; end if;
  return jsonb_build_object('question', private.question_json(q.id), 'answers', coalesce((
    select jsonb_agg(private.answer_json(x.id) order by x.checked desc, x.votes desc, x.created_at, x.id)
      from (select a.id, a.created_at, private.answer_checked(a.id) as checked, private.answer_votes(a.id) as votes
              from public.question_answers a
             where a.question_id = q.id and a.removed_at is null
               and ((a.state = 'delivered' and a.hidden_at is null) or (a.author_id = v_uid and a.state <> 'blocked'))
             order by 3 desc, 4 desc, a.created_at, a.id limit 200) x), '[]'::jsonb));
end $$;

-- "Asked you": only ever about the caller, and only ever told to the caller.
create or replace function public.questions_for_me() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(private.question_json(x.id) || jsonb_build_object('why', x.why) order by x.answered, x.created_at desc, x.id)
      from (select q.id, q.created_at, y.answered, case when y.picked then 'asked' else 'answered' end as why
              from public.class_questions q
              join public.class_members me on me.class_id = q.class_id and me.user_id = v_uid
              cross join lateral (select
                exists (select 1 from public.question_picks p where p.question_id = q.id and p.user_id = v_uid) as picked,
                exists (select 1 from private.live_answers(q.id)) as answered) y
             where q.state = 'delivered' and q.hidden_at is null and q.removed_at is null
               and q.author_id is distinct from v_uid
               and not (q.author_id is not null and private.is_blocked_between(v_uid, q.author_id))
               and not exists (select 1 from public.question_answers a
                                where a.question_id = q.id and a.author_id = v_uid and a.removed_at is null)
               and case when y.picked
                 -- Asked by name: it stays until an answer helps someone, or a teacher checks one.
                 then not exists (select 1 from private.live_answers(q.id) a where private.answer_votes(a.id) > 0 or private.answer_checked(a.id))
                 -- Nobody answered for a day, and this person's answer to another question in the same module helped someone.
                 else not y.answered and q.created_at <= now() - private.question_wait()
                      and exists (select 1 from public.syllabus_nodes n
                                    join public.syllabus_nodes n2 on coalesce(n2.parent_id, n2.id) = coalesce(n.parent_id, n.id)
                                    join public.class_questions q2 on q2.node_id = n2.id and q2.id <> q.id and q2.state = 'delivered'
                                         and q2.hidden_at is null and q2.removed_at is null
                                    join private.live_answers(q2.id) a on a.author_id = v_uid
                                   where n.id = q.node_id and private.answer_votes(a.id) > 0)
               end
             order by y.answered, q.created_at desc, q.id limit 20) x), '[]'::jsonb);
end $$;

-- ---------- writing ----------
-- Returns the question, or {"blocked": "<why>"} when the academic-only check refused it (nothing is stored then).
create or replace function public.ask_question(
  p_class uuid, p_title text, p_body text default null, p_subject uuid default null, p_node uuid default null,
  p_reach text default 'class', p_ask_user uuid default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_member(p_class);
  v_title text := trim(coalesce(p_title, ''));
  v_body text := nullif(trim(coalesce(p_body, '')), '');
  v_subject uuid := p_subject;
  v_college uuid; v_univ uuid; v_res text; v_state text := 'delivered'; v_id uuid;
begin
  if private.chat_is_muted(v_uid) then raise exception 'chat is paused for a day' using errcode = 'PH203'; end if;
  if char_length(v_title) not between 5 and 200 then raise exception 'the question must be 5 to 200 characters' using errcode = '22023'; end if;
  if char_length(v_body) > 4000 then raise exception 'the details must be under 4000 characters' using errcode = '22023'; end if;
  if p_reach is null or p_reach not in ('class', 'college', 'syllabus') then raise exception 'unknown reach' using errcode = '22023'; end if;
  if p_node is not null then
    select n.course_id into v_subject from public.syllabus_nodes n where n.id = p_node and n.archived_at is null;
    if not found then raise exception 'no such module' using errcode = '22023'; end if;
    if p_subject is not null and p_subject <> v_subject then raise exception 'that module is not in that subject' using errcode = '22023'; end if;
  elsif p_subject is not null and not exists (select 1 from public.courses where id = p_subject) then
    raise exception 'no such subject' using errcode = '22023';
  end if;
  if p_ask_user is not null and (p_ask_user = v_uid or not exists (
       select 1 from public.class_members where class_id = p_class and user_id = p_ask_user)) then
    raise exception 'you can ask someone in your class by name' using errcode = '22023';
  end if;
  perform private.rate_limit('question_ask', v_uid::text, 15, interval '1 hour');
  if p_ask_user is not null then perform private.rate_limit('question_pick', v_uid::text, 10, interval '1 day'); end if;

  v_res := private.screen_question_text(v_uid, p_class, v_title || E'\n' || coalesce(v_body, ''));
  if v_res like 'blocked|%' then return jsonb_build_object('blocked', split_part(v_res, '|', 2)); end if;
  if v_res like 'soft|%' then v_state := 'pending'; end if;

  select c.college_id, col.university_id into v_college, v_univ
    from public.classes c join public.colleges col on col.id = c.college_id where c.id = p_class;
  insert into public.class_questions (class_id, college_id, university_id, reach, author_id, title, body, subject_id, node_id, state, category)
    values (p_class, v_college, v_univ, p_reach, v_uid, v_title, v_body, v_subject, p_node, v_state, nullif(split_part(v_res, '|', 2), ''))
    returning id into v_id;
  -- Written even when one of the two blocked the other: the asker reads this row, so a missing one would tell them.
  -- questions_for_me leaves it out for the person picked.
  if p_ask_user is not null then
    insert into public.question_picks (question_id, user_id, asked_by) values (v_id, p_ask_user, v_uid);
  end if;
  if v_state = 'pending' then
    insert into public.moderation_queue (question_id, author_id, source, reasons, snapshot)
      values (v_id, v_uid, 'hold', array[split_part(v_res, '|', 2)],
              jsonb_build_object('body', v_title || coalesce(E'\n\n' || v_body, ''), 'author_id', v_uid, 'sent_at', now()));
  end if;
  return private.question_json(v_id);
end $$;

-- Returns the answer, or {"blocked": "<why>"} as above.
create or replace function public.answer_question(p_question uuid, p_body text, p_file uuid default null, p_page int default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  q public.class_questions := private.require_question(p_question);
  v_uid uuid := (select auth.uid());
  v_body text := trim(coalesce(p_body, ''));
  v_res text; v_state text := 'delivered'; v_id uuid;
begin
  if private.chat_is_muted(v_uid) then raise exception 'chat is paused for a day' using errcode = 'PH203'; end if;
  if char_length(v_body) not between 1 and 4000 then raise exception 'the answer must be 1 to 4000 characters' using errcode = '22023'; end if;
  if p_file is null and p_page is not null then raise exception 'a page needs a file' using errcode = '22023'; end if;
  -- One error for "not there", "not yours to see" and "not everyone here can open it": a file id tells nothing.
  if p_file is not null and not private.file_reaches_question(p_file, q.id) then
    raise exception 'not everyone who reads this question can open that file' using errcode = 'PH220';
  end if;
  if p_page is not null and (p_page < 1 or p_page > coalesce((select page_count from public.files where id = p_file), p_page)) then
    raise exception 'that file has no such page' using errcode = '22023';
  end if;
  perform private.rate_limit('question_answer', v_uid::text, 40, interval '1 hour');

  v_res := private.screen_question_text(v_uid, q.class_id, v_body);
  if v_res like 'blocked|%' then return jsonb_build_object('blocked', split_part(v_res, '|', 2)); end if;
  if v_res like 'soft|%' then v_state := 'pending'; end if;
  insert into public.question_answers (question_id, author_id, body, file_id, page_no, state, category)
    values (q.id, v_uid, v_body, p_file, p_page, v_state, nullif(split_part(v_res, '|', 2), '')) returning id into v_id;
  if v_state = 'pending' then
    insert into public.moderation_queue (answer_id, author_id, source, reasons, snapshot)
      values (v_id, v_uid, 'hold', array[split_part(v_res, '|', 2)],
              jsonb_build_object('body', v_body, 'author_id', v_uid, 'sent_at', now()));
  end if;
  return private.answer_json(v_id);
end $$;

create or replace function public.set_same_doubt(p_question uuid, p_on boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare q public.class_questions := private.require_question(p_question); v_uid uuid := (select auth.uid());
begin
  if q.author_id = v_uid then raise exception 'this is your own question' using errcode = 'PH221'; end if;
  perform private.rate_limit('question_vote', v_uid::text, 240, interval '1 hour');
  if coalesce(p_on, false) then
    insert into public.question_same_doubt (question_id, user_id) values (q.id, v_uid) on conflict do nothing;
  else
    delete from public.question_same_doubt where question_id = q.id and user_id = v_uid;
  end if;
end $$;

create or replace function public.set_answer_helped(p_answer uuid, p_on boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare a public.question_answers := private.require_answer(p_answer); v_uid uuid := (select auth.uid());
begin
  if a.author_id = v_uid then raise exception 'you cannot vote for your own answer' using errcode = 'PH222'; end if;
  perform private.rate_limit('question_vote', v_uid::text, 240, interval '1 hour');
  if coalesce(p_on, false) then
    insert into public.question_helped (answer_id, user_id) values (a.id, v_uid) on conflict do nothing;
  else
    delete from public.question_helped where answer_id = a.id and user_id = v_uid;
  end if;
end $$;

create or replace function public.check_answer(p_answer uuid, p_on boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); a public.question_answers;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_verified_teacher(v_uid) then raise exception 'only a verified teacher can check an answer' using errcode = 'PH223'; end if;
  a := private.require_answer(p_answer);
  if a.author_id = v_uid then raise exception 'you cannot check your own answer' using errcode = 'PH222'; end if;
  perform private.rate_limit('question_vote', v_uid::text, 240, interval '1 hour');
  if coalesce(p_on, false) then
    insert into public.question_checks (answer_id, teacher_id) values (a.id, v_uid) on conflict do nothing;
  else
    delete from public.question_checks where answer_id = a.id and teacher_id = v_uid;
  end if;
end $$;

-- Taking your own post back. It leaves every screen at once; a hold on it is closed, a report on it is not.
create or replace function public.remove_question(p_question uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  update public.class_questions set removed_at = now() where id = p_question and author_id = v_uid and removed_at is null;
  if not found then raise exception 'no such question' using errcode = 'P0002'; end if;
  update public.moderation_queue set status = 'dismissed', reviewed_at = now()
   where question_id = p_question and status = 'open' and source = 'hold';
end $$;

create or replace function public.remove_answer(p_answer uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  update public.question_answers set removed_at = now() where id = p_answer and author_id = v_uid and removed_at is null;
  if not found then raise exception 'no such answer' using errcode = 'P0002'; end if;
  update public.moderation_queue set status = 'dismissed', reviewed_at = now()
   where answer_id = p_answer and status = 'open' and source = 'hold';
end $$;

-- ---------- reports and the moderator queue ----------
alter table public.moderation_queue
  add column if not exists question_id uuid references public.class_questions (id) on delete set null,
  add column if not exists answer_id uuid references public.question_answers (id) on delete set null;
create unique index if not exists moderation_queue_open_question_idx on public.moderation_queue (question_id) where status = 'open' and question_id is not null;
create unique index if not exists moderation_queue_open_answer_idx on public.moderation_queue (answer_id) where status = 'open' and answer_id is not null;
create index if not exists moderation_queue_question_idx on public.moderation_queue (question_id);
create index if not exists moderation_queue_answer_idx on public.moderation_queue (answer_id);

-- One question or one answer. A reason that is not one of the known words is kept as details under 'other'.
create or replace function public.report_question(p_question uuid default null, p_answer uuid default null, p_reason text default 'other') returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_reason text := trim(coalesce(p_reason, '')); v_details text;
  q public.class_questions; a public.question_answers;
  v_author uuid; v_snapshot jsonb; v_since timestamptz; v_n int;
begin
  if num_nonnulls(p_question, p_answer) <> 1 then raise exception 'report one question or one answer' using errcode = '22023'; end if;
  if p_answer is not null then
    a := private.require_answer(p_answer);
    v_author := a.author_id;
    v_snapshot := jsonb_build_object('body', a.body, 'author_id', a.author_id, 'sent_at', a.created_at);
  else
    q := private.require_question(p_question);
    v_author := q.author_id;
    v_snapshot := jsonb_build_object('body', q.title || coalesce(E'\n\n' || q.body, ''), 'author_id', q.author_id, 'sent_at', q.created_at);
  end if;
  if v_author = v_uid then raise exception 'you cannot report your own post' using errcode = '22023'; end if;
  if v_reason = '' then raise exception 'say what is wrong with it' using errcode = '22023'; end if;
  if v_reason not in ('spam', 'contact_details', 'harassment', 'sexual', 'hate', 'off_topic', 'other') then
    v_details := left(v_reason, 500);
    v_reason := 'other';
  end if;
  perform private.rate_limit('question_report', v_uid::text, 20, interval '1 day');
  insert into public.question_reports (question_id, answer_id, reporter_id, reason, details)
    values (p_question, p_answer, v_uid, v_reason, v_details) on conflict do nothing;
  if not found then return; end if;  -- reported before

  -- Again when somebody else's first report got in between the two: their case gets this reason as well.
  loop
    update public.moderation_queue set reasons = (select array(select distinct unnest(reasons || array[v_reason])))
     where status = 'open' and (question_id = p_question or answer_id = p_answer);
    exit when found;
    insert into public.moderation_queue (question_id, answer_id, author_id, source, reasons, snapshot)
      values (p_question, p_answer, v_author, 'report', array[v_reason], v_snapshot) on conflict do nothing;
    exit when found;
  end loop;

  -- Three people whose reports count hide it until a moderator looks. Reports a moderator already decided on do not count again.
  select max(m.reviewed_at) into v_since from public.moderation_queue m
   where m.status <> 'open' and (m.question_id = p_question or m.answer_id = p_answer);
  select count(*) into v_n from public.question_reports r
   where (r.question_id = p_question or r.answer_id = p_answer) and private.question_vote_counts(r.reporter_id, coalesce(p_question, a.question_id))
     and (v_since is null or r.created_at > v_since);
  if v_n >= private.removal_flag_threshold() then
    update public.class_questions set hidden_at = coalesce(hidden_at, now()) where id = p_question;
    update public.question_answers set hidden_at = coalesce(hidden_at, now()) where id = p_answer;
  end if;
end $$;

-- A moderator closed the case: allowed or dismissed puts the post out, removed takes it down. (As for held requests.)
create or replace function private.apply_question_decision() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'removed' then
    update public.class_questions set state = 'blocked', category = coalesce(category, 'reported') where id = new.question_id;
    update public.question_answers set state = 'blocked', category = coalesce(category, 'reported') where id = new.answer_id;
  else
    update public.class_questions set state = 'delivered', hidden_at = null where id = new.question_id and state <> 'blocked';
    update public.question_answers set state = 'delivered', hidden_at = null where id = new.answer_id and state <> 'blocked';
  end if;
  return null;
end $$;
revoke all on function private.apply_question_decision() from public, anon, authenticated;
drop trigger if exists moderation_queue_question_decision on public.moderation_queue;
create trigger moderation_queue_question_decision after update of status on public.moderation_queue
  for each row when (old.status = 'open' and new.status <> 'open' and (new.question_id is not null or new.answer_id is not null))
  execute function private.apply_question_decision();

-- A post is being deleted (with its class, with its question, or with an account): there is nothing left to decide. An open
-- hold goes with it. A report stays on record, closed and without the name, until private.chat_retention clears it. The
-- post is let go of in the same step, so private.apply_question_decision does not run and nothing is put out.
create or replace function private.close_question_cases() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.moderation_queue
   where status = 'open' and source = 'hold'
     and ((tg_table_name = 'class_questions' and question_id = old.id) or (tg_table_name = 'question_answers' and answer_id = old.id));
  update public.moderation_queue
     set question_id = null, answer_id = null, snapshot = snapshot - 'author_id',
         status = case when status = 'open' then 'dismissed' else status end, reviewed_at = coalesce(reviewed_at, now())
   where (tg_table_name = 'class_questions' and question_id = old.id) or (tg_table_name = 'question_answers' and answer_id = old.id);
  return old;
end $$;
revoke all on function private.close_question_cases() from public, anon, authenticated;
drop trigger if exists class_questions_close_cases on public.class_questions;
create trigger class_questions_close_cases before delete on public.class_questions
  for each row execute function private.close_question_cases();
drop trigger if exists question_answers_close_cases on public.question_answers;
create trigger question_answers_close_cases before delete on public.question_answers
  for each row execute function private.close_question_cases();

revoke all on function public.list_questions(uuid, text, uuid, uuid, boolean, text, int, timestamptz), public.question_counts(uuid, text),
  public.get_question(uuid), public.questions_for_me(), public.ask_question(uuid, text, text, uuid, uuid, text, uuid),
  public.answer_question(uuid, text, uuid, int), public.set_same_doubt(uuid, boolean), public.set_answer_helped(uuid, boolean),
  public.check_answer(uuid, boolean), public.remove_question(uuid), public.remove_answer(uuid), public.report_question(uuid, uuid, text)
  from public, anon;
grant execute on function public.list_questions(uuid, text, uuid, uuid, boolean, text, int, timestamptz), public.question_counts(uuid, text),
  public.get_question(uuid), public.questions_for_me(), public.ask_question(uuid, text, text, uuid, uuid, text, uuid),
  public.answer_question(uuid, text, uuid, int), public.set_same_doubt(uuid, boolean), public.set_answer_helped(uuid, boolean),
  public.check_answer(uuid, boolean), public.remove_question(uuid), public.remove_answer(uuid), public.report_question(uuid, uuid, text)
  to authenticated;

create or replace function private.question_report_count(p_question uuid, p_answer uuid) returns int
language sql stable security definer set search_path = ''
as $$ select count(*)::int from public.question_reports r where r.question_id = p_question or r.answer_id = p_answer $$;
revoke all on function private.question_report_count(uuid, uuid) from public, anon, authenticated;

-- ---------- the moderator console ----------
-- From 20261217000500. Same columns, so it is replaced in place and keeps its grants.
create or replace function public.mod_queue() returns table (
  kind text, ref uuid, severity int, due_at timestamptz, created_at timestamptz,
  label text, reasons text[], report_count int, category text, source text, lane text, hidden_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  return query
  with chat as (
    select 'chat'::text k, q.id r,
           case when q.source = 'strikes' or q.reasons && array['sexual', 'hate', 'harassment']
                  or (select count(*) from public.chat_reports c where c.message_id = q.message_id) >= 3
                  or private.question_report_count(q.question_id, q.answer_id) >= 3 then 3
                when q.source = 'hold' then 2 else 1 end s,
           null::timestamptz d, q.created_at c,
           case when q.question_id is not null then 'A class question' when q.answer_id is not null then 'An answer to a class question' end::text l, q.reasons rs,
           (select count(*)::int from public.chat_reports c where c.message_id = q.message_id) + private.question_report_count(q.question_id, q.answer_id) n,
           coalesce((select m.category from public.conversation_messages m where m.id = q.message_id),
                    (select cq.category from public.class_questions cq where cq.id = q.question_id),
                    (select qa.category from public.question_answers qa where qa.id = q.answer_id)) cat, q.source src,
           null::text ln, null::timestamptz h
      from public.moderation_queue q where q.status = 'open'),
  tk as (
    select 'takedown', t.id, 3,
           case when t.lane <> 'general' and t.hidden_at is null then t.hide_due_at else t.resolve_due_at end,
           t.created_at,
           coalesce((select f.title from public.files f where f.id = t.file_id), left(t.target_description, 80)),
           array[left(t.reason, 80)], 0, null::text, t.status, t.lane, t.hidden_at
      from public.takedown_requests t where t.resolved_at is null),
  it as (
    select 'item', i.id, least(3, greatest(1, i.flag_count)), null::timestamptz,
           (select min(f.created_at) from public.item_flags f where f.item_id = i.id),
           i.title, array(select distinct f.reason from public.item_flags f where f.item_id = i.id and f.reason is not null limit 5),
           (select count(*)::int from public.item_flags f where f.item_id = i.id), null::text,
           case when i.hidden_at is null then 'flagged' else 'hidden' end, null::text, i.hidden_at
      from public.class_items i where private.mod_item_open(i.id)),
  fl as (
    select 'file', x.id, least(3, greatest(1, 1 + (select count(*)::int from public.file_flags f where f.file_id = x.id) / 2)),
           null::timestamptz, (select min(f.created_at) from public.file_flags f where f.file_id = x.id),
           x.title, array(select distinct f.reason from public.file_flags f where f.file_id = x.id and f.reason is not null limit 5),
           (select count(*)::int from public.file_flags f where f.file_id = x.id), null::text, 'flagged', null::text, null::timestamptz
      from public.files x where private.mod_file_open(x.id))
  select u.* from (select * from chat union all select * from tk union all select * from it union all select * from fl) u
   order by (u.d is null), u.d, u.s desc, u.c;
end $$;

-- From 20261217000500.
create or replace function public.mod_open_case(p_kind text, p_ref uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_target uuid; v_out jsonb;
  q public.moderation_queue%rowtype; m public.conversation_messages%rowtype;
  t public.takedown_requests%rowtype; f public.files%rowtype; i public.class_items%rowtype;
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  if p_kind = 'chat' then
    select * into q from public.moderation_queue where id = p_ref and status = 'open';
    if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
    v_target := q.author_id;
    select * into m from public.conversation_messages where id = q.message_id;
    v_out := jsonb_build_object('kind', 'chat', 'ref', q.id, 'source', q.source, 'reasons', q.reasons, 'created_at', q.created_at,
      'category', m.category, 'state', m.state,
      'report_count', (select count(*) from public.chat_reports c where c.message_id = q.message_id),
      'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', c.reason, 'details', c.details) order by c.created_at)
                             from public.chat_reports c where c.message_id = q.message_id), '[]'::jsonb),
      -- The message, and at most four before it. Nothing after, nothing from other conversations.
      'body', coalesce(m.body, q.snapshot ->> 'body'),
      'context', coalesce((select jsonb_agg(jsonb_build_object('who', case when x.author_id = q.author_id then 'author' else 'other' end,
                                                               'body', x.body, 'at', x.created_at) order by x.created_at)
                             from (select author_id, body, created_at from public.conversation_messages
                                    where conversation_id = m.conversation_id and created_at < m.created_at and state = 'delivered'
                                    order by created_at desc limit 4) x), '[]'::jsonb),
      'strikes_30d_at_hold', q.snapshot -> 'strikes_30d');
    -- A class question or an answer to one: its own reports, and for an answer the question above it.
    if q.question_id is not null or q.answer_id is not null then
      v_out := v_out || jsonb_build_object(
        'title', case when q.question_id is not null then 'A class question'
                      else 'An answer to: ' || (select cq.title from public.question_answers qa join public.class_questions cq on cq.id = qa.question_id where qa.id = q.answer_id) end,
        'category', coalesce((select category from public.class_questions where id = q.question_id), (select category from public.question_answers where id = q.answer_id)),
        'state', coalesce((select state from public.class_questions where id = q.question_id), (select state from public.question_answers where id = q.answer_id)),
        'report_count', private.question_report_count(q.question_id, q.answer_id),
        'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', r.reason, 'details', r.details) order by r.created_at)
                               from public.question_reports r where r.question_id = q.question_id or r.answer_id = q.answer_id), '[]'::jsonb));
    end if;
  elsif p_kind = 'takedown' then
    select * into t from public.takedown_requests where id = p_ref and resolved_at is null;
    if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
    select * into f from public.files where id = t.file_id;
    v_target := f.uploader_id;
    v_out := jsonb_build_object('kind', 'takedown', 'ref', t.id, 'status', t.status, 'created_at', t.created_at,
      'due_at', t.resolve_due_at, 'ack_due_at', t.ack_due_at, 'requester', t.requester_name, 'requester_email', t.requester_email,
      'reason', t.reason, 'target', t.target_description, 'file_title', f.title, 'file_kind', f.kind,
      'lane', t.lane, 'hide_due_at', t.hide_due_at, 'hidden_at', t.hidden_at, 'channel', t.channel,
      'has_file', t.file_id is not null);
  elsif p_kind = 'item' then
    if not private.mod_item_open(p_ref) then raise exception 'no open case' using errcode = 'P0002'; end if;
    select * into i from public.class_items where id = p_ref;
    v_target := i.created_by;
    v_out := jsonb_build_object('kind', 'item', 'ref', i.id, 'title', i.title, 'item_kind', i.kind, 'body', i.source_text,
      'seen_via', i.seen_via, 'hidden', i.hidden_at is not null, 'created_at', i.created_at,
      'report_count', (select count(*) from public.item_flags where item_id = i.id),
      'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', 'flagged', 'details', f2.reason) order by f2.created_at)
                             from public.item_flags f2 where f2.item_id = i.id), '[]'::jsonb));
  elsif p_kind = 'file' then
    if not private.mod_file_open(p_ref) then raise exception 'no open case' using errcode = 'P0002'; end if;
    select * into f from public.files where id = p_ref;
    v_target := f.uploader_id;
    v_out := jsonb_build_object('kind', 'file', 'ref', f.id, 'title', f.title, 'file_kind', f.kind, 'created_at', f.created_at,
      'report_count', (select count(*) from public.file_flags where file_id = f.id),
      'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', 'flagged', 'details', f2.reason) order by f2.created_at)
                             from public.file_flags f2 where f2.file_id = f.id), '[]'::jsonb));
  else
    raise exception 'unknown case kind' using errcode = '22023';
  end if;
  insert into public.mod_audit (actor_id, action, case_kind, case_ref, target_user) values (v_actor, 'view', p_kind, p_ref, v_target);
  return v_out || jsonb_build_object('account', private.mod_history(v_target));
end $$;

-- From 20261217000500. The only change: a question's case may be allowed or removed, not only dismissed.
create or replace function public.mod_act(p_kind text, p_ref uuid, p_action text, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_remove boolean := p_action in ('remove', 'remove_strike', 'mute_24h', 'suspend');
  v_target uuid; v_msg uuid;
  q public.moderation_queue%rowtype; t public.takedown_requests%rowtype;
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  if p_kind not in ('chat', 'takedown', 'item', 'file') then raise exception 'unknown case kind' using errcode = '22023'; end if;
  if p_action not in ('allow', 'remove', 'remove_strike', 'mute_24h', 'suspend', 'dismiss') then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if p_action = 'suspend' and v_note is null then raise exception 'a note is required to suspend' using errcode = '22023'; end if;
  if char_length(v_note) > 1000 then raise exception 'the note is too long' using errcode = '22023'; end if;
  -- A complaint about a file is not chat behaviour: no chat strike, no chat mute from here.
  if p_kind = 'takedown' and p_action in ('remove_strike', 'mute_24h') then
    raise exception 'a takedown does not give chat strikes or mutes' using errcode = '22023';
  end if;

  if p_kind = 'chat' then
    select * into q from public.moderation_queue where id = p_ref and status = 'open' for update;
    if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
    v_target := q.author_id; v_msg := q.message_id;
    -- A held message request (migration 20261217000400 adds request_id) is about a message too: closing the case
    -- delivers or blocks the request through that migration's trigger. Read as jsonb so this runs without it.
    -- So is a class question or an answer (their trigger is private.apply_question_decision).
    if v_msg is null and (to_jsonb(q) ->> 'request_id') is null and q.question_id is null and q.answer_id is null and p_action in ('allow', 'remove', 'remove_strike') then
      raise exception 'this case is about an account, not a message' using errcode = '22023';
    end if;
    if v_msg is not null then
      if v_remove then
        update public.conversation_messages set state = 'blocked', hidden = true, category = coalesce(category, 'reported') where id = v_msg;
      elsif p_action = 'allow' then
        update public.conversation_messages set state = 'delivered', hidden = false where id = v_msg;
      else
        update public.conversation_messages set hidden = false where id = v_msg and state = 'delivered';
      end if;
    end if;
    update public.moderation_queue
       set status = case when p_action = 'allow' then 'restored' when p_action = 'dismiss' then 'dismissed' else 'removed' end,
           reviewed_by = v_actor, reviewed_at = now()
     where id = q.id;
  elsif p_kind = 'takedown' then
    select * into t from public.takedown_requests where id = p_ref and resolved_at is null for update;
    if not found then raise exception 'no open case' using errcode = 'P0002'; end if;
    select uploader_id into v_target from public.files where id = t.file_id;
    perform public.admin_resolve_takedown(t.id, v_remove, v_note);
  elsif p_kind = 'item' then
    if not private.mod_item_open(p_ref) then raise exception 'no open case' using errcode = 'P0002'; end if;
    select created_by into v_target from public.class_items where id = p_ref;
    if v_remove then update public.class_items set retracted_at = now(), updated_at = now() where id = p_ref;
    -- Allow and dismiss both put a notice that flags hid back in the class.
    elsif p_action in ('allow', 'dismiss') then update public.class_items set hidden_at = null, updated_at = now() where id = p_ref;
    end if;
  else
    if not private.mod_file_open(p_ref) then raise exception 'no open case' using errcode = 'P0002'; end if;
    select uploader_id into v_target from public.files where id = p_ref;
    if v_remove then update public.files set taken_down_at = now() where id = p_ref; end if;
  end if;

  if p_action in ('remove_strike', 'suspend') and p_kind <> 'takedown' then
    perform private.chat_add_strike(v_target, 'removed', v_msg);
  end if;
  if p_action = 'mute_24h' then
    if v_target is null then raise exception 'no account to mute' using errcode = '22023'; end if;
    insert into public.chat_mutes (user_id, until, reason) values (v_target, now() + interval '24 hours', 'moderator')
      on conflict (user_id) do update set until = greatest(public.chat_mutes.until, excluded.until);
  end if;
  if p_action = 'suspend' then
    if v_target is null then raise exception 'no account to suspend' using errcode = '22023'; end if;
    perform public.admin_set_user_status(v_target, 'suspended');
  end if;

  insert into public.mod_audit (actor_id, action, case_kind, case_ref, target_user, note)
    values (v_actor, p_action, p_kind, p_ref, v_target, v_note);
end $$;

-- From 20261214000400, plus reports on questions: gone 180 days after they were made, unless their case is open.
create or replace function private.chat_retention() returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v bigint := 0; n bigint;
begin
  delete from public.conversation_messages m
   where m.created_at < now() - interval '1 year'
     and not exists (select 1 from public.moderation_queue q where q.message_id = m.id and q.status = 'open');
  get diagnostics n = row_count; v := v + n;
  delete from public.moderation_queue where status <> 'open' and reviewed_at < now() - interval '180 days';
  get diagnostics n = row_count; v := v + n;
  delete from public.chat_reports r
   where r.created_at < now() - interval '180 days'
     and not exists (select 1 from public.moderation_queue q where q.message_id = r.message_id and q.status = 'open');
  get diagnostics n = row_count; v := v + n;
  delete from public.question_reports r
   where r.created_at < now() - interval '180 days'
     and not exists (select 1 from public.moderation_queue q
                      where q.status = 'open' and (q.question_id = r.question_id or q.answer_id = r.answer_id));
  get diagnostics n = row_count; v := v + n;
  delete from public.message_requests where created_at < now() - interval '1 year';
  get diagnostics n = row_count; v := v + n;
  delete from public.chat_strikes where created_at < now() - interval '1 year';
  get diagnostics n = row_count; v := v + n;
  delete from public.chat_mutes where until < now() - interval '30 days';
  get diagnostics n = row_count; v := v + n;
  return v;
end $$;

-- ---------- account deletion ----------
create or replace function private.erase_questions(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  -- The moderator queue first, while its cases still say which post they are about. A hold carries the held text.
  delete from public.moderation_queue
   where author_id = p_user and source = 'hold' and (question_id is not null or answer_id is not null);
  update public.moderation_queue set author_id = null, snapshot = snapshot - 'author_id'
   where author_id = p_user and (question_id is not null or answer_id is not null);
  -- Nobody else can see what was held, taken down or taken back: it goes. What is posted stays, without the name.
  delete from public.question_answers where author_id = p_user and (state <> 'delivered' or removed_at is not null);
  delete from public.class_questions where author_id = p_user and (state <> 'delivered' or removed_at is not null);
  update public.question_answers set author_id = null where author_id = p_user;
  update public.class_questions set author_id = null where author_id = p_user;
  delete from public.question_same_doubt where user_id = p_user;
  delete from public.question_helped where user_id = p_user;
  delete from public.question_checks where teacher_id = p_user;
  delete from public.question_picks where user_id = p_user or asked_by = p_user;
  delete from public.question_reports where reporter_id = p_user;
end $$;
revoke all on function private.erase_questions(uuid) from public, anon, authenticated;

-- From 20261215000100; the last line is new. CREATE OR REPLACE keeps its grants (service role only).
create or replace function public.erase_account_data(p_user uuid, p_delete_shared boolean default false) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.erase_user_data(p_user, coalesce(p_delete_shared, false));
  perform private.ai_forget_user(p_user);
  perform private.erase_questions(p_user);
end $$;

reset lock_timeout;
