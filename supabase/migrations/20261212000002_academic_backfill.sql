-- Mirror the legacy syllabus tables into the academic model under the SAME ids (idempotent).
-- Legacy rows stay where they are and keep working; page_placements, past_questions and classes still point at them.
-- Call again after loading legacy rows (seed.sql does). Not exposed to the API.
--   university -> orgs(kind university)       college -> orgs(kind college, parent = university)
--   program -> curricula (KTU: "KTU B.Tech 2024")   subject -> courses + curriculum_courses (stage = semester)
--   module -> syllabus_nodes (key m<position>)  topic -> syllabus_nodes (key m<position>/<slug>)
--   topic_keys -> concepts

create function private.sync_legacy_to_academic() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.orgs (id, kind, name, short, country, source, trust)
  select id, 'university', name, short, country, 'legacy-seed', 'official' from public.universities
  on conflict do nothing;

  insert into public.orgs (id, kind, name, short, city, parent_id, country, source, trust)
  select c.id, 'college', c.name, c.short, c.city, c.university_id, u.country, 'legacy-seed', 'unconfirmed'
  from public.colleges c join public.universities u on u.id = c.university_id
  on conflict do nothing;

  insert into public.curricula (id, name, version_label, authority_org_id, program_id, label_pack, credit_scheme, status, source, trust)
  select md5('curriculum:' || p.id)::uuid,
    case when u.short = 'KTU' then 'KTU B.Tech 2024' else u.short || ' ' || p.name end,
    case when u.short = 'KTU' then '2024 scheme' else 'imported' end,
    u.id, p.id,
    jsonb_build_object('stage', 'Semester', 'unit', 'Module', 'topic', 'Topic'),
    case when u.short = 'KTU' then 'ktu' else 'none' end,
    'published', 'legacy-seed', 'official'
  from public.programs p join public.universities u on u.id = p.university_id
  on conflict do nothing;

  insert into public.courses (id, owner_org_id, code, short_code, title, credits, credit_scheme, category, source, trust)
  select s.id, p.university_id, coalesce(s.course_code, s.code), s.code, s.name,
    case when s.credits ~ '^\d+(\.\d+)?$' then s.credits::numeric end,
    case when u.short = 'KTU' then 'ktu' else 'none' end,
    'core', 'legacy-seed', 'official'
  from public.subjects s join public.programs p on p.id = s.program_id join public.universities u on u.id = p.university_id
  on conflict do nothing;

  insert into public.curriculum_courses (curriculum_id, course_id, stage, required)
  select md5('curriculum:' || s.program_id)::uuid, s.id, s.semester, true from public.subjects s
  on conflict do nothing;

  insert into public.concepts (id, key, name, source, trust)
  select id, key, name, 'legacy-seed', 'official' from public.topic_keys
  on conflict do nothing;

  insert into public.syllabus_nodes (id, course_id, parent_id, key, ordinal, kind, title, source, trust)
  select m.id, m.subject_id, null, 'm' || m.position, m.position, 'module', m.name, 'legacy-seed', 'official'
  from public.modules m
  on conflict do nothing;

  insert into public.syllabus_nodes (id, course_id, parent_id, key, ordinal, kind, title, concept_id, source, trust)
  select t.id, m.subject_id, m.id, 'm' || m.position || '/' || private.slugify(t.name),
    row_number() over (partition by t.module_id order by t.name), 'topic', t.name, t.topic_key_id, 'legacy-seed', 'official'
  from public.topics t join public.modules m on m.id = t.module_id
  on conflict do nothing;
end $$;
revoke all on function private.sync_legacy_to_academic() from public, anon, authenticated;

select private.sync_legacy_to_academic();
