-- search_all gains two optional arguments for the app's search screen (gap audit 2026-12-15, item 2).
--   p_subjects: the class's current-stage subjects. Within each ring their hits come first, so an old stage's
--               files never push this stage's pages past the limit. Hits on other subjects still come back.
--   p_kinds:    only these kinds ('page', 'pyq', 'kept', 'message'). Null means all, as before.
-- Same columns, same RLS (SECURITY INVOKER), same anon access. A caller that passes only p_query and p_limit gets
-- exactly the old result. The old two-argument function is dropped first, because two overloads that both accept
-- (p_query, p_limit) would make PostgREST refuse the call as ambiguous.

drop function if exists public.search_all(text, integer);

create or replace function public.search_all(
  p_query text,
  p_limit integer default 30,
  p_subjects uuid[] default null,
  p_kinds text[] default null
)
returns table (kind text, ref_id uuid, page_no integer, ring smallint, rank real, snippet text)
language sql stable security invoker set search_path = ''
as $$
  with q as (select websearch_to_tsquery('english', p_query) as tq)
  select hits.kind, hits.ref_id, hits.page_no, hits.ring, hits.rank, hits.snippet from (
    select 'page'::text as kind, p.file_id as ref_id, p.page_no,
           private.ring_of(f.class_id, f.college_id, f.university_id) as ring,
           ts_rank(p.tsv, q.tq) as rank,
           ts_headline('english', p.body, q.tq, 'MaxWords=25,MinWords=8') as snippet,
           f.subject_id
      from q, public.file_pages p join public.files f on f.id = p.file_id
      where p.tsv @@ q.tq and (p_kinds is null or 'page' = any (p_kinds))
    union all
    select 'pyq', pq.id, pq.page_no,
           private.ring_of(null, pq.source_college_id, pq.university_id),
           ts_rank(pq.tsv, q.tq), ts_headline('english', pq.body, q.tq, 'MaxWords=25,MinWords=8'),
           pq.subject_id
      from q, public.past_questions pq where pq.tsv @@ q.tq and (p_kinds is null or 'pyq' = any (p_kinds))
    union all
    select 'kept', k.id, null::integer,
           private.ring_of(k.class_id, k.college_id, k.university_id),
           ts_rank(k.tsv, q.tq), ts_headline('english', k.body, q.tq, 'MaxWords=25,MinWords=8'),
           k.subject_id
      from q, public.kept_answers k where k.tsv @@ q.tq and (p_kinds is null or 'kept' = any (p_kinds))
    union all
    select 'message', m.id, null::integer, 0::smallint,
           ts_rank(m.tsv, q.tq), ts_headline('english', m.body, q.tq, 'MaxWords=25,MinWords=8'),
           null::uuid
      from q, public.class_messages m where m.tsv @@ q.tq and (p_kinds is null or 'message' = any (p_kinds))
  ) hits
  order by hits.ring,
           -- coalesce: a hit with no subject gives null, and null sorts first under desc.
           coalesce(hits.subject_id = any (p_subjects), false) desc,
           hits.rank desc
  limit least(greatest(p_limit, 1), 100)
$$;

-- New functions start with no EXECUTE (20261213000105). Same audience as before: anyone, signed in or not.
revoke all on function public.search_all(text, integer, uuid[], text[]) from public;
grant execute on function public.search_all(text, integer, uuid[], text[]) to anon, authenticated, service_role;
