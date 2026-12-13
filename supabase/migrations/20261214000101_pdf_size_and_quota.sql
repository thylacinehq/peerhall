-- PDF storage limits (research 2026-12-13, storage and unit costs, "do now" 2-3; PDF techniques, items 1-2).
--   * The notes bucket accepts files up to 150 MiB (was 50 MiB). The hosted Free plan caps a file at 50 MB; this needs
--     Pro. The app refuses bigger files before upload with the same number (prototype MAX_BYTES).
--   * files gets size_bytes and sha256 (hex of the original bytes). Both are set by the uploader at insert and cannot
--     be changed afterwards (the UPDATE grant does not list them). sha256 is indexed for "do we already have this".
--     Not unique: a duplicate upload is allowed and keeps its own credit.
--   * Per-user quota, enforced here and not in the client: 2 GiB of files in total and 50 uploads in any 24 hours.
--     The daily count lives in private.rate_events, so deleting a file does not give the upload back. A row with a
--     storage_path must say how big it is, otherwise the quota could be skipped by leaving the field out.
--     service_role (the worker) is not limited: the trigger only acts when there is a signed-in user.

update storage.buckets set file_size_limit = 157286400 where id = 'notes';

alter table public.files
  add column size_bytes bigint,
  add column sha256 text,
  add constraint files_size_bytes_range check (size_bytes is null or (size_bytes > 0 and size_bytes <= 157286400)),
  add constraint files_sha256_hex check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$');
create index files_sha256_idx on public.files (sha256) where sha256 is not null;
grant insert (size_bytes, sha256) on public.files to authenticated;

create function private.files_upload_quota() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  c_total constant bigint := 2147483648;  -- 2 GiB
  c_daily constant int := 50;
  v_used bigint;
begin
  if new.uploader_id is null or (select auth.uid()) is null then
    return null;
  end if;
  if new.storage_path is not null and new.size_bytes is null then
    raise exception 'size_bytes is required for an uploaded file' using errcode = '23514';
  end if;
  -- One upload at a time per user, so two parallel inserts cannot both slip under the line.
  perform pg_advisory_xact_lock(hashtextextended(new.uploader_id::text, 0));
  perform private.rate_limit('upload_day', new.uploader_id::text, c_daily, interval '1 day');
  select coalesce(sum(size_bytes), 0) into v_used from public.files where uploader_id = new.uploader_id;
  if v_used > c_total then  -- includes the row just inserted
    raise exception 'storage quota reached: % of 2 GiB used', pg_size_pretty(v_used) using errcode = '54000';
  end if;
  return null;
end $$;
revoke all on function private.files_upload_quota() from public, anon, authenticated;
-- AFTER insert: the row policy (own folder, class membership) is judged first, so its errors keep their meaning.
create trigger files_upload_quota after insert on public.files
  for each row execute function private.files_upload_quota();

-- The student can see how much they have used.
create function public.my_upload_usage() returns table (used_bytes bigint, quota_bytes bigint, files bigint, uploads_today bigint, daily_limit int)
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(f.size_bytes), 0)::bigint, 2147483648::bigint, count(*)::bigint,
         (select count(*) from private.rate_events r
           where r.bucket = 'upload_day' and r.key = (select auth.uid())::text and r.at > now() - interval '1 day')::bigint,
         50
    from public.files f where f.uploader_id = (select auth.uid())
$$;
revoke all on function public.my_upload_usage() from public, anon;
grant execute on function public.my_upload_usage() to authenticated;
