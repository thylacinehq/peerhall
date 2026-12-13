-- Library: what a file is (research 2026-12-14, tagging, build-now item 1).
--   files gets two axes (form, role), language, scheme (curriculum version), module coverage and a legibility score.
--   `kind` is left as it is: older rows and the question-paper filter still use it.
--   tag_events is append-only: who said what about which axis, and when. The shown tag is a view over events
--   (public.file_tag_current): the uploader sets first; a teacher outranks everyone; a peer who narrows what a
--   file claims counts alone; a peer who widens it (notes -> question paper) needs two different peers to agree.
--   Nothing here is personal: no marks, no attendance, no reading history.

alter table public.files
  add column form text check (form in ('handwritten', 'typed', 'slides', 'printed_scan', 'mixed')),
  add column role text check (role in ('notes', 'paper', 'solutions', 'lab', 'assignment', 'syllabus', 'textbook', 'notice', 'other')),
  add column language text check (language in ('en', 'ml', 'hi', 'ml-Latn', 'mixed')),
  add column scheme text check (scheme ~ '^[0-9]{4}$'),
  add column modules text[] not null default '{}',
  add column legibility real check (legibility between 0 and 1),
  add column tag_confidence jsonb not null default '{}'::jsonb;

-- The uploader chooses the tags at upload (insert) and may correct them later (update, which is logged below).
-- Legibility and coverage are computed by the app and cannot be edited afterwards.
grant insert (form, role, language, scheme, modules, legibility, tag_confidence) on public.files to authenticated;
grant update (form, role, language, scheme) on public.files to authenticated;

create table public.tag_events (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.files (id) on delete cascade,
  axis text not null check (axis in ('form', 'role', 'language', 'scheme')),
  -- A page range, for a merged PDF whose parts differ. Null = the whole file.
  page_from integer check (page_from > 0),
  page_to integer check (page_to >= page_from),
  old_value text,
  new_value text,
  source text not null check (source in ('rule', 'llm', 'uploader', 'peer', 'teacher')),
  user_id uuid references auth.users (id) on delete set null,
  widens boolean not null default false,
  created_at timestamptz not null default now(),
  check ((page_from is null) = (page_to is null))
);
create index tag_events_file_idx on public.tag_events (file_id, axis, created_at);
create index tag_events_user_idx on public.tag_events (user_id);

-- Is this value allowed on this axis? The same lists as the file columns. Public because a CHECK runs as the caller;
-- it is pure and reveals nothing.
create function public.tag_value_ok(p_axis text, p_value text) returns boolean
language sql immutable set search_path = ''
as $$
  select p_value is null or case p_axis
    when 'form' then p_value in ('handwritten', 'typed', 'slides', 'printed_scan', 'mixed')
    when 'role' then p_value in ('notes', 'paper', 'solutions', 'lab', 'assignment', 'syllabus', 'textbook', 'notice', 'other')
    when 'language' then p_value in ('en', 'ml', 'hi', 'ml-Latn', 'mixed')
    when 'scheme' then p_value ~ '^[0-9]{4}$'
    else false end
$$;
revoke all on function public.tag_value_ok(text, text) from public, anon;
grant execute on function public.tag_value_ok(text, text) to authenticated;
alter table public.tag_events add constraint tag_events_value_ok check (public.tag_value_ok(axis, new_value) and public.tag_value_ok(axis, old_value));

-- How much a value claims. Calling notes a question paper hides them from the people who need them, and puts a
-- paper where students look for answers; calling a paper notes is cheap. A scheme is a claim of its own.
create function private.tag_claim(p_axis text, p_value text) returns int
language sql immutable set search_path = ''
as $$
  select case
    when p_axis = 'role' and p_value in ('paper', 'solutions', 'syllabus', 'notice') then 2
    when p_axis = 'scheme' and p_value is not null then 2
    else 1 end
$$;

-- The value now shown for each axis of a whole-file tag. Runs as the caller, so it only sees events of files they may see.
create function public.file_tag_current(p_file uuid) returns table (axis text, value text, source text, decided_at timestamptz)
language sql stable set search_path = ''
as $$
  with ev as (
    select e.* from public.tag_events e where e.file_id = p_file and e.page_from is null
  ),
  ok as (
    select e.*,
      case e.source
        when 'teacher' then 4 when 'uploader' then 3 when 'peer' then 2 else 1 end as rank_src,
      -- Peers: narrowing counts alone, widening needs two different peers on the same value, after the last uploader/teacher word.
      case when e.source <> 'peer' then true
           when not e.widens then true
           else (select count(distinct p.user_id) from ev p
                  where p.axis = e.axis and p.source = 'peer' and p.new_value is not distinct from e.new_value and p.widens) >= 2
      end as counts
    from ev e
  ),
  pick as (
    select distinct on (o.axis) o.axis, o.new_value, o.source, o.created_at
    from ok o where o.counts
    -- a teacher always wins; then any person beats a machine; then the latest word
    order by o.axis, (o.source = 'teacher') desc, (o.source in ('uploader', 'peer')) desc, o.created_at desc, o.id desc
  ),
  col as (
    select 'form'::text as axis, f.form as v, f.created_at as at from public.files f where f.id = p_file
    union all select 'role', f.role, f.created_at from public.files f where f.id = p_file
    union all select 'language', f.language, f.created_at from public.files f where f.id = p_file
    union all select 'scheme', f.scheme, f.created_at from public.files f where f.id = p_file
  )
  select c.axis, coalesce(p.new_value, c.v), coalesce(p.source, 'rule'), coalesce(p.created_at, c.at)
  from col c left join pick p on p.axis = c.axis
$$;
revoke all on function public.file_tag_current(uuid) from public, anon;
grant execute on function public.file_tag_current(uuid) to authenticated;

-- Peer events: fill in what the client must not choose (old value, widening), and slow a spammer down.
create function private.tag_events_before() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_old text;
begin
  -- The uploader's rows are written by files_log_tags with their own old value; every other row is judged here.
  if new.source <> 'uploader' then
    select c.value into v_old from public.file_tag_current(new.file_id) c where c.axis = new.axis;
    new.old_value := v_old;
    new.widens := private.tag_claim(new.axis, new.new_value) > private.tag_claim(new.axis, v_old);
  end if;
  if new.source = 'peer' then
    perform private.rate_limit('tag_event', new.user_id::text, 30, interval '1 hour');
  end if;
  return new;
end $$;
revoke all on function private.tag_events_before() from public, anon, authenticated;
create trigger tag_events_before before insert on public.tag_events
  for each row execute function private.tag_events_before();

-- The uploader's own words are written to the log by the file row itself, so there is one way to say them.
create function private.files_log_tags() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare a text; o text; n text;
begin
  if (select auth.uid()) is null then return null; end if;  -- the worker's guesses are not the uploader's word
  foreach a in array array['form', 'role', 'language', 'scheme'] loop
    n := case a when 'form' then new.form when 'role' then new.role when 'language' then new.language else new.scheme end;
    o := case when tg_op = 'INSERT' then null
              else case a when 'form' then old.form when 'role' then old.role when 'language' then old.language else old.scheme end end;
    if n is not null and n is distinct from o then
      insert into public.tag_events (file_id, axis, old_value, new_value, source, user_id, widens)
      values (new.id, a, o, n, 'uploader', (select auth.uid()), false);
    end if;
  end loop;
  return null;
end $$;
revoke all on function private.files_log_tags() from public, anon, authenticated;
create trigger files_log_tags after insert or update of form, role, language, scheme on public.files
  for each row execute function private.files_log_tags();

-- A helper, not a sub-select: a policy on tag_events cannot read tag_events directly.
create function private.uploader_has_spoken(p_file uuid, p_axis text) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.tag_events u where u.file_id = p_file and u.axis = p_axis and u.source = 'uploader') $$;
revoke all on function private.uploader_has_spoken(uuid, text) from public, anon;
grant execute on function private.uploader_has_spoken(uuid, text) to authenticated;

alter table public.tag_events enable row level security;
-- Append-only: people can read and add; nobody can change or remove a row (the file's deletion cascades).
revoke all on public.tag_events from anon, authenticated;
grant select on public.tag_events to authenticated;
grant insert (file_id, axis, page_from, page_to, new_value, source, user_id) on public.tag_events to authenticated;

create policy tag_events_read on public.tag_events for select to authenticated
  using (exists (select 1 from public.files f where f.id = file_id));
-- A classmate's correction: the uploader has said their piece first, and the uploader corrects through the file itself.
create policy tag_events_peer_insert on public.tag_events for insert to authenticated
  with check (
    source = 'peer' and user_id = (select auth.uid())
    and exists (select 1 from public.files f where f.id = file_id and f.uploader_id is distinct from (select auth.uid()) and f.taken_down_at is null)
    and private.uploader_has_spoken(file_id, axis)
  );
