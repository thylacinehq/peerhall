-- The general academic model (additive). An authority sets a curriculum, institutions deliver it, learners enrol in it.
-- Every rung is optional: no org (self-study, exam prep), no curriculum (a teacher's own course), no stage (a US major).
-- Labels ("Semester", "Class", "Module") are data on curricula.label_pack, never columns.
-- Legacy tables (universities, colleges, programs, subjects, modules, topics, topic_keys, classes ...) are untouched:
-- migration 20261212000002 mirrors them into these tables under the SAME ids, so placements, past questions and
-- classes keep pointing at valid rows.
--
-- Trust ladder is by number of distinct confirmers, not by role: 'official' (checked against a source document),
-- 'crowd' (>= 2 distinct confirmers), 'unconfirmed' (one source, nobody else), 'inferred' (machine output).
-- Reference data is readable by everyone and written by service_role only. Users add via `proposals`.

-- Shared provenance check: crowd trust needs two distinct confirmers.
create function private.label_pack_ok(p jsonb) returns boolean
language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p) = 'object' and (select count(*) from jsonb_object_keys(p)) <= 8
$$;

create function private.slugify(p text) returns text
language sql immutable set search_path = ''
as $$ select trim(both '-' from lower(regexp_replace(coalesce(p, ''), '[^a-zA-Z0-9]+', '-', 'g'))) $$;

-- ---------- orgs: universities, colleges, schools, boards, exam bodies, providers ----------
create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('university', 'college', 'school', 'board', 'exam_body',
    'professional_body', 'coaching', 'provider', 'department')),
  name text not null check (char_length(name) between 1 and 200),
  short text,
  country text,                                   -- ISO code when known; never required
  city text,
  parent_id uuid references public.orgs (id) on delete restrict,
  languages text[] not null default '{}',
  aliases text[] not null default '{}',
  external_ids jsonb not null default '{}' check (jsonb_typeof(external_ids) = 'object'),  -- ror, wikidata, aishe, udise ...
  source text not null default 'staff',
  trust text not null default 'unconfirmed' check (trust in ('official', 'crowd', 'unconfirmed', 'inferred')),
  confirmed_by integer not null default 0 check (confirmed_by >= 0),
  created_at timestamptz not null default now(),
  check (trust <> 'crowd' or confirmed_by >= 2),
  check (parent_id is null or parent_id <> id)
);
create index orgs_parent_idx on public.orgs (parent_id);
create index orgs_aliases_idx on public.orgs using gin (aliases);
create index orgs_kind_idx on public.orgs (kind);

-- ---------- curricula: versioned, shareable definition ----------
create table public.curricula (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  version_label text not null default '',
  authority_org_id uuid references public.orgs (id) on delete restrict,   -- null = no authority (self-made)
  program_id uuid references public.programs (id) on delete set null,     -- legacy link, used by the app's class lookup
  based_on_id uuid references public.curricula (id) on delete set null,   -- previous version, or a parent framework
  label_pack jsonb not null default '{}' check (private.label_pack_ok(label_pack)),
  credit_scheme text not null default 'none' check (credit_scheme in ('ktu', 'ects', 'us_sem', 'uk_cats', 'ncrf', 'hours', 'none')),
  languages text[] not null default '{}',
  effective_from date,
  effective_to date,
  source_url text,
  source_hash text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  source text not null default 'staff',
  trust text not null default 'unconfirmed' check (trust in ('official', 'crowd', 'unconfirmed', 'inferred')),
  confirmed_by integer not null default 0 check (confirmed_by >= 0),
  created_at timestamptz not null default now(),
  check (trust <> 'crowd' or confirmed_by >= 2)
);
create index curricula_authority_idx on public.curricula (authority_org_id);
create index curricula_program_idx on public.curricula (program_id);
create index curricula_based_on_idx on public.curricula (based_on_id);

-- ---------- courses stand alone; curriculum_courses places them ----------
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  owner_org_id uuid references public.orgs (id) on delete restrict,       -- null = nobody's (self-learner, teacher)
  code text,                                                              -- unique only inside an owner, so not enforced
  short_code text,
  title text not null check (char_length(title) between 1 and 300),
  credits numeric(5, 1) check (credits is null or credits >= 0),
  credit_scheme text not null default 'none' check (credit_scheme in ('ktu', 'ects', 'us_sem', 'uk_cats', 'ncrf', 'hours', 'none')),
  category text,                                                          -- core, lab, project, elective ...
  variant text,                                                           -- HL / SL
  languages text[] not null default '{}',
  aliases text[] not null default '{}',
  predecessor_id uuid references public.courses (id) on delete set null,
  source text not null default 'staff',
  trust text not null default 'unconfirmed' check (trust in ('official', 'crowd', 'unconfirmed', 'inferred')),
  confirmed_by integer not null default 0 check (confirmed_by >= 0),
  created_at timestamptz not null default now(),
  check (trust <> 'crowd' or confirmed_by >= 2)
);
create index courses_owner_code_idx on public.courses (owner_org_id, code);
create index courses_predecessor_idx on public.courses (predecessor_id);

-- "Pick N" and friends. Display rules only: no degree-audit engine.
create table public.requirement_groups (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula (id) on delete cascade,
  stage integer,
  name text not null,
  rule text not null default 'all' check (rule in ('all', 'pick_n', 'min_credits')),
  n integer check (n is null or n > 0),
  credits numeric(5, 1) check (credits is null or credits > 0),
  check (rule <> 'pick_n' or n is not null),
  check (rule <> 'min_credits' or credits is not null)
);
create index requirement_groups_curriculum_idx on public.requirement_groups (curriculum_id);

create table public.curriculum_courses (
  curriculum_id uuid not null references public.curricula (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  stage integer check (stage is null or stage > 0),   -- semester / year / phase: its word comes from label_pack
  group_id uuid references public.requirement_groups (id) on delete set null,
  required boolean not null default true,
  primary key (curriculum_id, course_id)
);
create index curriculum_courses_course_idx on public.curriculum_courses (course_id);
create index curriculum_courses_group_idx on public.curriculum_courses (group_id);

-- ---------- concepts: the language-neutral hub two syllabus nodes can share ----------
create table public.concepts (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  -- External anchors so the graph is not a private ontology: {"wikidata":"Q...","openalex":"T...","cs2023":"..."}
  external_ids jsonb not null default '{}' check (jsonb_typeof(external_ids) = 'object'),
  source text not null default 'staff',
  trust text not null default 'unconfirmed' check (trust in ('official', 'crowd', 'unconfirmed', 'inferred')),
  confirmed_by integer not null default 0 check (confirmed_by >= 0),
  check (trust <> 'crowd' or confirmed_by >= 2)
);

create table public.concept_edges (
  from_id uuid not null references public.concepts (id) on delete cascade,
  to_id uuid not null references public.concepts (id) on delete cascade,
  type text not null check (type in ('broader', 'prerequisite', 'related', 'exact', 'close', 'translation_of')),
  depth_delta smallint,
  confidence real check (confidence is null or confidence between 0 and 1),
  evidence text,
  source text not null default 'staff',
  trust text not null default 'inferred' check (trust in ('official', 'crowd', 'unconfirmed', 'inferred')),
  confirmed_by integer not null default 0 check (confirmed_by >= 0),
  primary key (from_id, to_id, type),
  check (from_id <> to_id),
  check (trust <> 'crowd' or confirmed_by >= 2)
);
create index concept_edges_to_idx on public.concept_edges (to_id);

-- ---------- one recursive syllabus tree per course ----------
-- `key` is the stable identity inside a course: a new course version copies the same keys, so anything
-- that points at a key (placements, concept links) can be re-pointed mechanically.
create table public.syllabus_nodes (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  parent_id uuid,
  key text not null check (char_length(key) between 1 and 200),
  ordinal integer not null default 0,
  kind text not null default 'topic',      -- label key into label_pack: module, chapter, topic ...
  code text,
  title text not null check (char_length(title) between 1 and 500),
  hours numeric(5, 1),
  audience text[] not null default '{}',
  bloom smallint check (bloom is null or bloom between 1 and 6),
  concept_id uuid references public.concepts (id) on delete set null,
  archived_at timestamptz,
  source text not null default 'staff',
  trust text not null default 'unconfirmed' check (trust in ('official', 'crowd', 'unconfirmed', 'inferred')),
  confirmed_by integer not null default 0 check (confirmed_by >= 0),
  unique (course_id, key),
  unique (id, course_id),
  foreign key (parent_id, course_id) references public.syllabus_nodes (id, course_id) on delete cascade,
  check (trust <> 'crowd' or confirmed_by >= 2)
);
create index syllabus_nodes_parent_idx on public.syllabus_nodes (parent_id, course_id);
create index syllabus_nodes_concept_idx on public.syllabus_nodes (concept_id);

-- ---------- enrolments: a learner holds many ----------
create table public.enrolments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  org_id uuid references public.orgs (id) on delete set null,             -- null: exam prep, self-study
  curriculum_id uuid references public.curricula (id) on delete set null,
  course_id uuid references public.courses (id) on delete set null,
  role text not null default 'primary' check (role in ('primary', 'minor', 'prep', 'self')),
  stage integer check (stage is null or stage > 0),
  started_on date,
  status text not null default 'active' check (status in ('active', 'completed', 'dropped')),
  created_at timestamptz not null default now(),
  check (org_id is not null or curriculum_id is not null or course_id is not null)
);
create unique index enrolments_unique_idx on public.enrolments (user_id, org_id, curriculum_id, course_id, role) nulls not distinct;
create index enrolments_org_idx on public.enrolments (org_id);
create index enrolments_curriculum_idx on public.enrolments (curriculum_id);
create index enrolments_course_idx on public.enrolments (course_id);

create function private.cap_enrolments() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.enrolments where user_id = new.user_id) >= 30 then
    raise exception 'too many enrolments' using errcode = '54000';
  end if;
  return new;
end $$;
revoke all on function private.cap_enrolments() from public;
create trigger enrolments_cap before insert on public.enrolments
  for each row execute function private.cap_enrolments();

-- ---------- proposals: any signed-in user can propose a missing institution, course or topic ----------
-- Accepting one (copying it into the reference tables) is a staff action. Confirmations from other
-- users belong to the class/confirmation tables owned by another branch; confirmed_by is the count they maintain.
create table public.proposals (
  id uuid primary key default gen_random_uuid(),
  proposer_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('institution', 'curriculum', 'course', 'topic')),
  target_id uuid,                                  -- what it hangs off (an org, curriculum or course), if any
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and char_length(payload::text) <= 8000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'duplicate')),
  resolved_id uuid,
  confirmed_by integer not null default 0 check (confirmed_by >= 0),
  created_at timestamptz not null default now()
);
create index proposals_proposer_idx on public.proposals (proposer_id, created_at);
create index proposals_status_idx on public.proposals (status, kind);

create function private.cap_proposals() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.proposals
      where proposer_id = new.proposer_id and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'too many proposals today' using errcode = '54000';
  end if;
  return new;
end $$;
revoke all on function private.cap_proposals() from public;
create trigger proposals_cap before insert on public.proposals
  for each row execute function private.cap_proposals();

-- ---------- RLS ----------
alter table public.orgs enable row level security;
alter table public.curricula enable row level security;
alter table public.courses enable row level security;
alter table public.requirement_groups enable row level security;
alter table public.curriculum_courses enable row level security;
alter table public.concepts enable row level security;
alter table public.concept_edges enable row level security;
alter table public.syllabus_nodes enable row level security;
alter table public.enrolments enable row level security;
alter table public.proposals enable row level security;

-- Reference data: everyone reads, nobody but service_role writes (no write grants, no write policies).
grant select on public.orgs, public.curricula, public.courses, public.requirement_groups,
  public.curriculum_courses, public.concepts, public.concept_edges, public.syllabus_nodes to anon, authenticated;
create policy orgs_read on public.orgs for select to anon, authenticated using (true);
create policy curricula_read on public.curricula for select to anon, authenticated
  using (status = 'published' or (select private.is_admin()));
create policy courses_read on public.courses for select to anon, authenticated using (true);
create policy requirement_groups_read on public.requirement_groups for select to anon, authenticated using (true);
create policy curriculum_courses_read on public.curriculum_courses for select to anon, authenticated using (true);
create policy concepts_read on public.concepts for select to anon, authenticated using (true);
create policy concept_edges_read on public.concept_edges for select to anon, authenticated using (true);
create policy syllabus_nodes_read on public.syllabus_nodes for select to anon, authenticated using (true);

-- Enrolments: mine only.
grant select, insert, update (stage, started_on, status), delete on public.enrolments to authenticated;
create policy enrolments_read on public.enrolments for select to authenticated using (user_id = (select auth.uid()));
create policy enrolments_insert on public.enrolments for insert to authenticated with check (user_id = (select auth.uid()));
create policy enrolments_update on public.enrolments for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy enrolments_delete on public.enrolments for delete to authenticated using (user_id = (select auth.uid()));

-- Proposals: insert and read my own; only the listed columns can be set, so status stays 'pending'.
grant select on public.proposals to authenticated;
grant insert (proposer_id, kind, target_id, payload) on public.proposals to authenticated;
grant update (status, resolved_id) on public.proposals to authenticated;
create policy proposals_read on public.proposals for select to authenticated
  using (proposer_id = (select auth.uid()) or (select private.is_admin()));
create policy proposals_insert on public.proposals for insert to authenticated
  with check (proposer_id = (select auth.uid()));
create policy proposals_admin_update on public.proposals for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- ---------- versioning helpers (service_role only) ----------
-- A new curriculum version keeps the same courses, so every syllabus_node key survives. Revised content gets a
-- new course version below; both leave the old rows alone.
create function public.new_curriculum_version(p_from uuid, p_label text) returns uuid
language plpgsql set search_path = ''
as $$
declare v_new uuid := gen_random_uuid();
begin
  insert into public.curricula (id, name, version_label, authority_org_id, program_id, based_on_id, label_pack,
    credit_scheme, languages, source, trust, status)
  select v_new, name, p_label, authority_org_id, program_id, id, label_pack, credit_scheme, languages, source,
    'unconfirmed', 'draft'
  from public.curricula where id = p_from;
  if not found then raise exception 'no such curriculum' using errcode = 'P0002'; end if;

  with m as materialized (select id as old_id, gen_random_uuid() as new_id from public.requirement_groups where curriculum_id = p_from),
  g as (
    insert into public.requirement_groups (id, curriculum_id, stage, name, rule, n, credits)
    select m.new_id, v_new, r.stage, r.name, r.rule, r.n, r.credits
    from public.requirement_groups r join m on m.old_id = r.id
    returning id
  )
  insert into public.curriculum_courses (curriculum_id, course_id, stage, group_id, required)
  select v_new, cc.course_id, cc.stage, m.new_id, cc.required
  from public.curriculum_courses cc left join m on m.old_id = cc.group_id
  where cc.curriculum_id = p_from;
  return v_new;
end $$;

-- A new version of one course: same keys, new ids, predecessor set. Archived nodes are not carried over.
create function public.new_course_version(p_course uuid) returns uuid
language plpgsql set search_path = ''
as $$
declare v_new uuid := gen_random_uuid();
begin
  insert into public.courses (id, owner_org_id, code, short_code, title, credits, credit_scheme, category, variant,
    languages, aliases, predecessor_id, source, trust)
  select v_new, owner_org_id, code, short_code, title, credits, credit_scheme, category, variant,
    languages, aliases, id, source, 'unconfirmed'
  from public.courses where id = p_course;
  if not found then raise exception 'no such course' using errcode = 'P0002'; end if;

  with m as materialized (select id as old_id, gen_random_uuid() as new_id from public.syllabus_nodes
                          where course_id = p_course and archived_at is null)
  insert into public.syllabus_nodes (id, course_id, parent_id, key, ordinal, kind, code, title, hours, audience, bloom,
    concept_id, source, trust)
  select m.new_id, v_new, mp.new_id, n.key, n.ordinal, n.kind, n.code, n.title, n.hours, n.audience, n.bloom,
    n.concept_id, n.source, 'unconfirmed'
  from public.syllabus_nodes n join m on m.old_id = n.id left join m mp on mp.old_id = n.parent_id;
  return v_new;
end $$;
revoke all on function public.new_curriculum_version(uuid, text), public.new_course_version(uuid) from public, anon, authenticated;
grant execute on function public.new_curriculum_version(uuid, text), public.new_course_version(uuid) to service_role;
