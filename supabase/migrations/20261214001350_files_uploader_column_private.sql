-- files.uploader_id stops being readable by clients (who-sees-what audit, 2026-12-14).
--
-- APPLY ORDER: only after (1) the r2-sign Edge Function from the same commit is deployed and (2) the app that reads
-- public.files_shown (migration 20261214001320) is live. The old r2-sign reads uploader_id with the caller's JWT and
-- would fail every upload, confirm and delete once this runs.
--
-- What changes: anon and authenticated keep SELECT on every column of public.files except uploader_id. Who shared a
-- file is read through public.files_shown, which gives it only to the uploader, admins, and classmates for their own
-- class's files that are not a teacher's or a past paper. RLS on public.files is unchanged (policy expressions are not
-- subject to column grants), and so is everything that runs as security definer.
-- Two policies read files.uploader_id inside a sub-select, which IS checked against the caller's column grants; they
-- now call private.owns_file instead.

create function private.owns_file(p_file uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.files f where f.id = p_file and f.uploader_id = (select auth.uid())) $$;
revoke all on function private.owns_file(uuid) from public, anon, authenticated;
grant execute on function private.owns_file(uuid) to authenticated;

drop policy consents_insert on public.consents;
create policy consents_insert on public.consents for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (kind not in ('cc_by_file', 'upload_attest') or private.owns_file(file_id))
  );

drop policy tag_events_peer_insert on public.tag_events;
create policy tag_events_peer_insert on public.tag_events for insert to authenticated
  with check (
    source = 'peer' and user_id = (select auth.uid())
    and exists (select 1 from public.files f where f.id = file_id and f.taken_down_at is null)
    and not private.owns_file(file_id)
    and private.uploader_has_spoken(file_id, axis)
  );

revoke select on public.files from anon, authenticated;
grant select (id, class_id, college_id, university_id, subject_id, title, kind, share_level, storage_path, page_count,
              status, cc_by, taken_down_at, created_at, size_bytes, sha256, form, role, language, scheme, modules,
              legibility, tag_confidence, origin)
  on public.files to anon, authenticated;
