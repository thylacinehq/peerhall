-- Search is SECURITY INVOKER: every row passes through the caller's RLS, so a hit can never
-- be something the caller could not SELECT directly. Private conversations are not searched at all.
-- Ring: 0 my class, 1 my college, 2 my university, 3 elsewhere (rows widen in that order).

create function public.search_all(p_query text, p_limit integer default 30)
returns table (kind text, ref_id uuid, page_no integer, ring smallint, rank real, snippet text)
language sql stable security invoker set search_path = ''
as $$
  with q as (select websearch_to_tsquery('english', p_query) as tq)
  select * from (
    select 'page'::text as kind, p.file_id as ref_id, p.page_no,
           private.ring_of(f.class_id, f.college_id, f.university_id) as ring,
           ts_rank(p.tsv, q.tq) as rank,
           ts_headline('english', p.body, q.tq, 'MaxWords=25,MinWords=8') as snippet
      from q, public.file_pages p join public.files f on f.id = p.file_id
      where p.tsv @@ q.tq
    union all
    select 'pyq', pq.id, pq.page_no,
           private.ring_of(null, pq.source_college_id, pq.university_id),
           ts_rank(pq.tsv, q.tq), ts_headline('english', pq.body, q.tq, 'MaxWords=25,MinWords=8')
      from q, public.past_questions pq where pq.tsv @@ q.tq
    union all
    select 'kept', k.id, null::integer,
           private.ring_of(k.class_id, k.college_id, k.university_id),
           ts_rank(k.tsv, q.tq), ts_headline('english', k.body, q.tq, 'MaxWords=25,MinWords=8')
      from q, public.kept_answers k where k.tsv @@ q.tq
    union all
    select 'message', m.id, null::integer, 0::smallint,
           ts_rank(m.tsv, q.tq), ts_headline('english', m.body, q.tq, 'MaxWords=25,MinWords=8')
      from q, public.class_messages m where m.tsv @@ q.tq
  ) hits
  order by ring, rank desc
  limit least(greatest(p_limit, 1), 100)
$$;
grant execute on function public.search_all(text, integer) to anon, authenticated;

-- Pages placed on any topic that maps to this canonical key, across universities (RLS still applies).
create function public.pages_for_topic_key(p_key text)
returns table (file_id uuid, page_no integer, university_id uuid, ring smallint, confidence real, source text)
language sql stable security invoker set search_path = ''
as $$
  select pl.file_id, pl.page_no, f.university_id,
         private.ring_of(f.class_id, f.college_id, f.university_id), pl.confidence, pl.source
    from public.topic_keys k
    join public.topics t on t.topic_key_id = k.id
    join public.page_placements pl on pl.topic_id = t.id
    join public.files f on f.id = pl.file_id
   where k.key = p_key
   order by 4, pl.confidence desc
   limit 200
$$;
grant execute on function public.pages_for_topic_key(text) to anon, authenticated;
