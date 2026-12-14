-- Who shared a file, and what a removed file says (who-sees-what audit, 2026-12-14).
--
--   1. public.files_shown: the files a person can read (same RLS as public.files: the view runs as the caller), with
--      uploader_id NULL unless the caller may know who shared it:
--        - the uploader themself, and admins: always;
--        - anyone else: only for a file from their own class (class_id is one of their classes) whose origin is not
--          'teacher' or 'past_paper'. A teacher's slides or a past paper shared by a student, and anything from
--          another class, show "a classmate" in the app.
--      The app reads files through this view. The base table still answers uploader_id to a direct query until
--      20261214001330 revokes that column (apply it only after r2-sign is redeployed, see that file).
--   2. public.file_removed(id): true when a file the caller could otherwise see was taken down (hidden while a report
--      is checked, or removed after one). The reader shows "removed after a report" instead of "not found". It says
--      nothing about files outside the caller's circles.

-- ---------- 1 ----------
create function private.shown_uploader(p_file uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select f.uploader_id from public.files f
   where f.id = p_file
     and (f.uploader_id = (select auth.uid())
          or (select private.is_admin())
          or (coalesce(f.origin, 'own') not in ('teacher', 'past_paper')
              and f.class_id is not null and private.is_member(f.class_id)))
$$;
revoke all on function private.shown_uploader(uuid) from public, anon, authenticated;
grant execute on function private.shown_uploader(uuid) to authenticated;

-- security_invoker: the caller's RLS on public.files decides which rows come back. The view never reads
-- f.uploader_id itself, so it keeps working once that column is revoked.
create view public.files_shown with (security_invoker = true) as
  select f.id, private.shown_uploader(f.id) as uploader_id, f.class_id, f.college_id, f.university_id, f.subject_id,
         f.title, f.kind, f.share_level, f.page_count, f.status, f.origin, f.cc_by, f.taken_down_at, f.created_at
    from public.files f;
revoke all on public.files_shown from public, anon, authenticated;
grant select on public.files_shown to authenticated;

-- ---------- 2 ----------
create function public.file_removed(p_file uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.files f
     where f.id = p_file and f.taken_down_at is not null
       and private.can_see(f.share_level, f.class_id, f.college_id, f.university_id, f.uploader_id))
$$;
revoke all on function public.file_removed(uuid) from public, anon, authenticated;
grant execute on function public.file_removed(uuid) to authenticated;
