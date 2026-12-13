-- File bytes live in Cloudflare R2 (bucket peerhall-files), not Supabase Storage. The Edge Function r2-sign hands out
-- 5-minute presigned URLs; this migration is the database half.
--   * files.storage_path for an R2 object is "r2:<key>", key = classes/<class_id>/files/<file_id>.pdf (or
--     users/<uploader_id>/files/<file_id>.pdf for a file with no class). The notes bucket and its policies stay for
--     old rows, but nothing new is written there.
--   * Upload is two steps. r2-sign "upload" inserts the files row with the caller's own JWT (so the membership policy
--     and the 2 GiB / 50-a-day quota trigger judge it), sets status 'queued' and the path, and returns the PUT URL.
--     r2-sign "confirm" checks the object is there at the promised size and sets status 'ready'. Rows that stay
--     'queued' are invisible to everyone but the uploader and are swept after an hour.
--   * Deleting a files row queues the R2 key (bucket 'r2'); the delete-account function and r2-sign drain it.
--   * Placements and page text are written by the uploader through publish_file_pages: file_pages has no client write
--     grant (it feeds search for the whole circle), and page_placements only lets a client insert source = 'human'.

-- 1. The deletion queue knows about R2.
create or replace function private.queue_file_storage() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.storage_path is not null then
    if old.storage_path like 'r2:%' then
      insert into public.pending_storage_deletions (bucket, path) values ('r2', substr(old.storage_path, 4));
    else
      insert into public.pending_storage_deletions (bucket, path) values ('notes', old.storage_path);
    end if;
  end if;
  insert into public.pending_storage_deletions (bucket, path) values ('previews', old.id::text || '/');
  return old;
end $$;
revoke all on function private.queue_file_storage() from public;

-- 2. Lists show a file once its bytes are confirmed. Old rows are 'uploaded' and stay visible; 'queued' and 'failed' do not.
create function private.file_is_listed(p_status text) returns boolean
language sql immutable set search_path = ''
as $$ select p_status in ('uploaded', 'ready') $$;
revoke all on function private.file_is_listed(text) from public;
grant execute on function private.file_is_listed(text) to anon, authenticated;

drop policy files_read on public.files;
create policy files_read on public.files for select to anon, authenticated
  using (
    (taken_down_at is null
      and private.file_is_listed(status)
      and private.can_see(share_level, class_id, college_id, university_id, uploader_id))
    or uploader_id = (select auth.uid())
    or (select private.is_admin())
  );

-- 3. Page text and placements, written by the uploader in one call.
--   p_pages:      [{"page": 1, "text": "..."}]                          at most 1500, page <= page_count
--   p_placements: [{"page": 1, "topic": "<topic uuid>", "confidence": 0.9, "source": "bm25" | "human"}]
-- Replaces what the uploader sent before (a second review of the same file). A 'human' row always has confidence 1.
create function public.publish_file_pages(p_file uuid, p_pages jsonb, p_placements jsonb default '[]'::jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_count integer;
  v_pages integer;
begin
  if v_uid is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select page_count into v_count from public.files where id = p_file and uploader_id = v_uid and taken_down_at is null;
  if not found then raise exception 'that file is not yours' using errcode = '42501'; end if;
  if jsonb_typeof(p_pages) <> 'array' or jsonb_typeof(coalesce(p_placements, '[]'::jsonb)) <> 'array' then
    raise exception 'pages and placements must be arrays' using errcode = '22023';
  end if;
  v_pages := jsonb_array_length(p_pages);
  if v_pages > 1500 or jsonb_array_length(coalesce(p_placements, '[]'::jsonb)) > 20000 then
    raise exception 'too many pages' using errcode = '22023';
  end if;
  perform private.rate_limit('publish_pages', v_uid::text, 60, interval '1 hour');

  delete from public.file_pages where file_id = p_file;
  insert into public.file_pages (file_id, page_no, body)
    select p_file, (e ->> 'page')::int, left(coalesce(e ->> 'text', ''), 8000)
      from jsonb_array_elements(p_pages) e
     where (e ->> 'page')::int between 1 and coalesce(v_count, 1500)
    on conflict (file_id, page_no) do nothing;

  delete from public.page_placements where file_id = p_file and source in ('bm25', 'human') and (placed_by = v_uid or placed_by is null);
  insert into public.page_placements (file_id, page_no, topic_id, confidence, source, placed_by)
    select p_file, (e ->> 'page')::int, (e ->> 'topic')::uuid,
           case when e ->> 'source' = 'human' then 1 else least(greatest(coalesce((e ->> 'confidence')::real, 0.5), 0), 1) end,
           case when e ->> 'source' = 'human' then 'human' else 'bm25' end, v_uid
      from jsonb_array_elements(coalesce(p_placements, '[]'::jsonb)) e
     where (e ->> 'page')::int between 1 and coalesce(v_count, 1500)
       and exists (select 1 from public.topics t where t.id = (e ->> 'topic')::uuid)
    on conflict (file_id, page_no, topic_id) do nothing;
end $$;
revoke all on function public.publish_file_pages(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.publish_file_pages(uuid, jsonb, jsonb) to authenticated;

-- 4. Per-module practice state, so readiness survives a new device. One row per person and syllabus node.
create table public.module_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  node_id uuid not null references public.syllabus_nodes (id) on delete cascade,
  state text not null default 'untouched' check (state in ('untouched', 'shaky', 'solid', 'due')),
  right_count integer not null default 0 check (right_count >= 0),
  wrong_count integer not null default 0 check (wrong_count >= 0),
  last_practised timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, node_id)
);
create index module_progress_node_idx on public.module_progress (node_id);
alter table public.module_progress enable row level security;
grant select, insert, update, delete on public.module_progress to authenticated;
create policy module_progress_own on public.module_progress for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
