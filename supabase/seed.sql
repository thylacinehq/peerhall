-- Fictional demo data. No real people, colleges or files. Safe to load into a local database only.
-- Fixed ids so tests can refer to them.

-- Migration 20261214000610 loads the real KTU reference data (same KTU, CSE, S5 names) under generated ids. These
-- fixtures need their own fixed ids, so clear that data first. Local and test databases only; never run on production.
delete from public.curricula;
delete from public.courses;
delete from public.concepts;
delete from public.orgs where kind = 'college';
delete from public.orgs;
delete from public.colleges;
delete from public.programs;
delete from public.topic_keys;
delete from public.universities;

insert into public.universities (id, name, short) values
  ('10000000-0000-4000-8000-000000000001', 'Kerala Technological University', 'KTU'),
  ('10000000-0000-4000-8000-000000000002', 'Example State University (fictional)', 'ESU');
-- Region defaults are data (migration 20261214000800 sets them on a real database where country = 'IN').
update public.universities set timezone = 'Asia/Kolkata', date_order = 'dmy' where short = 'KTU';

insert into public.colleges (id, university_id, name, short, city) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Lakeview Institute of Technology (fictional)', 'LIT', 'Lakeview'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Northgate College of Engineering (fictional)', 'NCE', 'Northgate'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'Harbour Polytechnic (fictional)', 'HPT', 'Harbourtown');

insert into public.programs (id, university_id, code, name) values
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'CSE', 'B.Tech Computer Science'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'CS', 'B.E. Computer Science');

insert into public.subjects (id, program_id, semester, code, course_code, name, credits) values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 5, 'DAA', 'PCCST502', 'Design and Analysis of Algorithms', '4'),
  ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', 4, 'ALG', 'CS401', 'Algorithms', '4');

insert into public.modules (id, subject_id, position, name) values
  ('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 3, 'Greedy, dynamic programming, backtracking'),
  ('50000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 2, 'Graph algorithms');

insert into public.topic_keys (id, key, name) values
  ('60000000-0000-4000-8000-000000000001', 'single-source-shortest-path', 'Single-source shortest path'),
  ('60000000-0000-4000-8000-000000000002', 'knapsack-dp', 'Knapsack by dynamic programming');

insert into public.topics (id, module_id, name, topic_key_id) values
  ('70000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'Dijkstra', '60000000-0000-4000-8000-000000000001'),
  ('70000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', '0/1 knapsack', '60000000-0000-4000-8000-000000000002'),
  ('70000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000002', 'Shortest paths from one source', '60000000-0000-4000-8000-000000000001');

-- Users. ana, ben: LIT class A (ben is the rep). cai: LIT class B. dev: NCE. eli: admin. gus: another university.
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('a0000000-0000-4000-8000-0000000000a1', 'ana@example.test', '{}', '{"name":"Ana Example"}'),
  ('a0000000-0000-4000-8000-0000000000a2', 'ben@example.test', '{}', '{"name":"Ben Example"}'),
  ('a0000000-0000-4000-8000-0000000000a3', 'cai@example.test', '{}', '{"name":"Cai Example"}'),
  ('a0000000-0000-4000-8000-0000000000a4', 'dev@example.test', '{}', '{"name":"Dev Example"}'),
  ('a0000000-0000-4000-8000-0000000000a5', 'eli@example.test', '{"role":"admin"}', '{"name":"Eli Example"}'),
  ('a0000000-0000-4000-8000-0000000000a6', 'gus@example.test', '{}', '{"name":"Gus Example"}');

update public.profiles set college_id = '20000000-0000-4000-8000-000000000001'
  where id in ('a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-0000000000a2', 'a0000000-0000-4000-8000-0000000000a3');
update public.profiles set college_id = '20000000-0000-4000-8000-000000000002' where id = 'a0000000-0000-4000-8000-0000000000a4';
update public.profiles set college_id = '20000000-0000-4000-8000-000000000003' where id = 'a0000000-0000-4000-8000-0000000000a6';

insert into public.classes (id, college_id, program_id, semester, division) values
  ('c0000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 5, 'A'),
  ('c0000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 5, 'B'),
  ('c0000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', 5, 'A');

insert into public.class_members (class_id, user_id, role) values
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'student'),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a2', 'rep'),
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-0000000000a3', 'student'),
  ('c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-0000000000a4', 'student');

insert into public.class_join_codes (class_id, code) values
  ('c0000000-0000-4000-8000-000000000001', 'LITA0001'),
  ('c0000000-0000-4000-8000-000000000002', 'LITB0002'),
  ('c0000000-0000-4000-8000-000000000003', 'NCEA0003');

-- Files. f1 class-level (LIT A), f2 college-level (LIT, class B uploader), f3 ktu-level (NCE), f4 class-level (NCE), f5 public (HPT, other university).
insert into public.files (id, uploader_id, class_id, subject_id, title, share_level, status) values
  ('f0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'c0000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'LIT A greedy notes', 'class', 'ready'),
  ('f0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-0000000000a3', 'c0000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', 'LIT B dynamic programming notes', 'college', 'ready'),
  ('f0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-0000000000a4', 'c0000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000001', 'NCE shortest paths notes', 'ktu', 'ready'),
  ('f0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-0000000000a4', 'c0000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000001', 'NCE A private-ish class notes', 'class', 'ready'),
  ('f0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-0000000000a6', null, '40000000-0000-4000-8000-000000000002', 'HPT graph algorithms notes', 'public', 'ready');

insert into public.file_pages (file_id, page_no, body) values
  ('f0000000-0000-4000-8000-000000000001', 1, 'Dijkstra algorithm finds shortest paths from a source when edge weights are non-negative.'),
  ('f0000000-0000-4000-8000-000000000001', 2, 'Greedy choice property and the exchange argument for Prim and Kruskal.'),
  ('f0000000-0000-4000-8000-000000000002', 1, 'The 0/1 knapsack table is filled row by row. Dijkstra is not a dynamic programming method.'),
  ('f0000000-0000-4000-8000-000000000003', 1, 'Dijkstra with a binary heap runs in O(E log V).'),
  ('f0000000-0000-4000-8000-000000000004', 1, 'Dijkstra worked example for the NCE class only.'),
  ('f0000000-0000-4000-8000-000000000005', 1, 'Single source shortest path using a priority queue.');

insert into public.page_placements (file_id, page_no, topic_id, confidence, source) values
  ('f0000000-0000-4000-8000-000000000001', 1, '70000000-0000-4000-8000-000000000001', 0.97, 'bm25'),
  ('f0000000-0000-4000-8000-000000000002', 1, '70000000-0000-4000-8000-000000000002', 0.86, 'llm'),
  ('f0000000-0000-4000-8000-000000000003', 1, '70000000-0000-4000-8000-000000000001', 0.9, 'bm25'),
  ('f0000000-0000-4000-8000-000000000005', 1, '70000000-0000-4000-8000-000000000003', 0.8, 'llm');

insert into public.past_questions (university_id, subject_id, module_id, topic_id, year, exam, marks, body, share_level, source_college_id) values
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 2024, 'university', 7,
   'Trace Dijkstra on the given graph and show the distance table after every step.', 'ktu', '20000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000002', 2023, 'series', 3,
   'Why does greedy fail for 0/1 knapsack? Give a counterexample.', 'college', '20000000-0000-4000-8000-000000000002');

insert into public.kept_answers (id, author_id, class_id, subject_id, topic_id, title, body, share_level, licence) values
  ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a3', 'c0000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001',
   'Why Dijkstra needs non-negative weights', 'Once a vertex is settled its distance is final only if no later edge can shorten it, which negative weights break.', 'ktu', 'cc-by-4.0'),
  ('e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-0000000000a1', 'c0000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000002',
   'Knapsack table tip', 'Fill the knapsack table by rows and read the chosen items back from the last row.', 'class', null);

insert into public.class_messages (class_id, author_id, body) values
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a2', 'Reminder: the Dijkstra assignment is due Friday.'),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'Thanks, I will upload my notes.');

-- A DM (ana, ben) and a private group (ana, ben, cai). The words "quokka" and "zebrafish" appear nowhere else.
insert into public.conversations (id, kind, name, dm_key, created_by) values
  ('d0000000-0000-4000-8000-000000000001', 'dm', null, 'a0000000-0000-4000-8000-0000000000a1:a0000000-0000-4000-8000-0000000000a2', 'a0000000-0000-4000-8000-0000000000a1'),
  ('d0000000-0000-4000-8000-000000000002', 'group', 'Study circle', null, 'a0000000-0000-4000-8000-0000000000a1');
insert into public.conversation_members (conversation_id, user_id) values
  ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1'),
  ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a2'),
  ('d0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-0000000000a1'),
  ('d0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-0000000000a2'),
  ('d0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-0000000000a3');
insert into public.conversation_messages (conversation_id, author_id, body) values
  ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'Dijkstra quokka secret between two people'),
  ('d0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-0000000000a3', 'Dijkstra zebrafish secret for the group');

insert into public.timetable_entries (class_id, weekday, starts_at, ends_at, subject_id, room, set_by) values
  ('c0000000-0000-4000-8000-000000000001', 1, '09:00', '10:00', '40000000-0000-4000-8000-000000000001', 'R101', 'a0000000-0000-4000-8000-0000000000a2');

insert into public.study_sessions (user_id, kind, minutes, subject_id, topic_id, studied_on) values
  ('a0000000-0000-4000-8000-0000000000a1', 'read', 40, '40000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', '2026-12-01'),
  ('a0000000-0000-4000-8000-0000000000a1', 'practise', 20, '40000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000002', '2026-12-01'),
  ('a0000000-0000-4000-8000-0000000000a1', 'read', 30, '40000000-0000-4000-8000-000000000001', null, '2026-12-02'),
  ('a0000000-0000-4000-8000-0000000000a3', 'read', 55, '40000000-0000-4000-8000-000000000001', null, '2026-12-01');

insert into public.consents (user_id, kind, terms_version) values
  ('a0000000-0000-4000-8000-0000000000a1', 'terms', '2026-12-draft-1'),
  ('a0000000-0000-4000-8000-0000000000a1', 'age_18', null);

insert into public.takedown_requests (id, requester_id, requester_name, requester_email, file_id, reason) values
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a4', 'Dev Example', 'dev@example.test', 'f0000000-0000-4000-8000-000000000002', 'Fictional test request: my slides were uploaded.');
insert into public.grievances (id, user_id, contact_email, category, body) values
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-0000000000a1', 'ana@example.test', 'content', 'Fictional test grievance.');

-- Academic model: mirror the legacy rows above (same ids), then the founder's college.
select private.sync_legacy_to_academic();

-- MITS (Muthoot Institute of Technology and Science, Varikoli, Puthencruz, Ernakulam) is the first real rollout college.
-- Trust is 'unconfirmed' until the founder confirms the name. No class exists for it: branch, semester and division are unknown.
insert into public.orgs (id, kind, name, short, country, city, parent_id, aliases, source, trust) values
  ('20000000-0000-4000-8000-0000000000b1', 'college', 'Muthoot Institute of Technology and Science', 'MITS', 'IN', 'Puthencruz',
   '10000000-0000-4000-8000-000000000001',
   array['MITS', 'MITS Puthencruz', 'Muthoot Institute of Technology and Science'], 'founder-note-2026-12', 'unconfirmed');
