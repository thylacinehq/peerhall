-- First-run round 2: two small things the first walk found.
--  D3: a class can start in a stage that has no syllabus loaded yet. "Tell Peerhall I need it" lands in
--      public.syllabus_requests (own rows only), so the team knows which programme and stage to load next.
--  D9: college search forgave nothing ("muthot" and "MITS" found nothing). Colleges gain aliases, and
--      public.search_colleges ranks by trigram similarity over name, short name, city and aliases.

-- ---------- D3: syllabus requests ----------
create table public.syllabus_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  college_id uuid references public.colleges (id) on delete set null,
  program_id uuid references public.programs (id) on delete cascade,
  stage int not null check (stage between 1 and 12),
  class_id uuid references public.classes (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Asking twice for the same thing is one ask.
  unique (user_id, program_id, stage)
);
create index syllabus_requests_college_idx on public.syllabus_requests (college_id) where college_id is not null;
create index syllabus_requests_class_idx on public.syllabus_requests (class_id) where class_id is not null;
create index syllabus_requests_program_idx on public.syllabus_requests (program_id, stage);

alter table public.syllabus_requests enable row level security;
revoke all on public.syllabus_requests from public, anon, authenticated;
grant select on public.syllabus_requests to authenticated;
grant insert (user_id, college_id, program_id, stage, class_id) on public.syllabus_requests to authenticated;
create policy syllabus_requests_read on public.syllabus_requests for select to authenticated
  using (user_id = (select auth.uid()));
-- A person may only write their own row, and only for a class they belong to (or no class yet).
create policy syllabus_requests_insert on public.syllabus_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and (class_id is null or private.is_member(class_id)));

create function private.syllabus_requests_rate() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.rate_limit('syllabus_request', new.user_id::text, 10, interval '1 day');
  return new;
end $$;
revoke all on function private.syllabus_requests_rate() from public, anon, authenticated;
create trigger syllabus_requests_rate before insert on public.syllabus_requests
  for each row execute function private.syllabus_requests_rate();

-- ---------- D9: aliases and trigram search ----------
-- pg_trgm lives in the extensions schema on Supabase. Where it cannot be installed (PGlite, a bare Postgres) the
-- function below falls back to substring matching on every word, so search still works, just without typo tolerance.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_trgm') then
    create schema if not exists extensions;
    create extension if not exists pg_trgm with schema extensions;
    -- Already true on Supabase; the invoker-rights search function needs it to call similarity().
    grant usage on schema extensions to authenticated, service_role;
    -- Migration 20261213000105 made new functions private by default, and that reaches the extension's own functions
    -- when this migration creates it. Give back exactly what search_colleges calls.
    grant execute on function extensions.similarity(text, text), extensions.word_similarity(text, text) to authenticated, service_role;
  end if;
end $$;

alter table public.colleges
  add column aliases text[] not null default '{}'
  check (cardinality(aliases) <= 12 and char_length(array_to_string(aliases, ' ')) <= 600);

-- The one real college: what students and the dashboard call it.
update public.colleges
   set aliases = (select array_agg(distinct a) from unnest(aliases || array['MITS', 'Muthoot', 'Muthoot Institute of Technology and Science']) a)
 where short = 'MITS' and name ilike 'Muthoot%';

do $$
begin
  if exists (select 1 from pg_opclass where opcname = 'gin_trgm_ops') then
    execute 'create index colleges_name_trgm_idx on public.colleges using gin (name extensions.gin_trgm_ops)';
  end if;
end $$;

-- Ranked colleges for what a student typed. SECURITY INVOKER: colleges is readable by every signed-in person
-- anyway (RLS policy colleges_read), so the function adds no access. Score 1 = exact short name or alias.
create function public.search_colleges(q text, lim int default 20, p_university uuid default null)
returns table (id uuid, name text, city text, confirmed boolean, timezone text, date_order text, score real)
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_q text := btrim(regexp_replace(coalesce(q, ''), '\s+', ' ', 'g'));
  v_lim int := least(greatest(coalesce(lim, 20), 1), 50);
  v_like text;
  v_trgm boolean := to_regprocedure('extensions.similarity(text,text)') is not null;
begin
  if char_length(v_q) < 2 or char_length(v_q) > 80 then return; end if;
  v_like := '%' || regexp_replace(v_q, '([%_\\])', '\\\1', 'g') || '%';

  if v_trgm then
    return query
      select c.id, c.name, c.city, c.confirmed, coalesce(c.timezone, u.timezone), coalesce(c.date_order, u.date_order), s.score::real
        from public.colleges c
        join public.universities u on u.id = c.university_id
        cross join lateral (
          select greatest(
            case when lower(c.short) = lower(v_q) or exists (select 1 from unnest(c.aliases) a where lower(a) = lower(v_q)) then 1.0 else 0 end,
            case when c.name ilike v_like or c.short ilike v_like or coalesce(c.city, '') ilike v_like
                      or exists (select 1 from unnest(c.aliases) a where a ilike v_like) then 0.9 else 0 end,
            extensions.similarity(c.name, v_q),
            extensions.word_similarity(v_q, c.name),
            extensions.similarity(c.short, v_q),
            extensions.word_similarity(v_q, coalesce(c.city, '')),
            coalesce((select max(greatest(extensions.similarity(a, v_q), extensions.word_similarity(v_q, a))) from unnest(c.aliases) a), 0)
          )::real as score
        ) s
       where (p_university is null or c.university_id = p_university) and s.score >= 0.3
       order by s.score desc, c.name
       limit v_lim;
  else
    -- No pg_trgm: every typed word must appear somewhere in the name, short name, city or an alias.
    return query
      select c.id, c.name, c.city, c.confirmed, coalesce(c.timezone, u.timezone), coalesce(c.date_order, u.date_order),
             (case when lower(c.short) = lower(v_q) or exists (select 1 from unnest(c.aliases) a where lower(a) = lower(v_q)) then 1.0 else 0.9 end)::real
        from public.colleges c
        join public.universities u on u.id = c.university_id
       where (p_university is null or c.university_id = p_university)
         and not exists (
           select 1 from unnest(string_to_array(v_q, ' ')) w
            where w <> '' and not (
              (c.name || ' ' || c.short || ' ' || coalesce(c.city, '') || ' ' || array_to_string(c.aliases, ' '))
              ilike ('%' || regexp_replace(w, '([%_\\])', '\\\1', 'g') || '%')))
       order by 7 desc, c.name
       limit v_lim;
  end if;
end $$;
revoke all on function public.search_colleges(text, int, uuid) from public, anon;
grant execute on function public.search_colleges(text, int, uuid) to authenticated, service_role;
