-- update_file_tags: the uploader changes what a file is (form, role, language, scheme) after it was sent.
--   Before this, a kind picked on the "Shared" sheet after sending changed only the copy on the uploader's device, so
--   classmates kept seeing the first guess. The app could update the columns directly, but that needs the uploader
--   to read public.files.uploader_id, which a later migration takes away from clients. One RPC, one rule:
--     * signed in, the file's uploader, still a member of the file's class (a suspended account is not a member);
--     * each value checked against the same lists as the columns (public.tag_value_ok); null leaves an axis as it is;
--     * `kind` (what the question-paper filter reads) follows the role and form, the same way the upload sets it;
--     * files_log_tags writes the uploader's event for every axis that changed, as for any uploader correction.
-- Idempotent: create or replace, grants restated. The app falls back to a plain line when this is not applied.

create or replace function public.update_file_tags(
  p_file uuid, p_form text default null, p_role text default null, p_language text default null, p_scheme text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_class uuid;
  v_form text;
  v_role text;
begin
  if v_uid is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select f.class_id, f.form, f.role into v_class, v_form, v_role
    from public.files f where f.id = p_file and f.uploader_id = v_uid and f.taken_down_at is null;
  if not found then raise exception 'that file is not yours' using errcode = '42501'; end if;
  if v_class is null or not private.is_member(v_class) then
    raise exception 'not a member of this class' using errcode = '42501';
  end if;
  if not (public.tag_value_ok('form', p_form) and public.tag_value_ok('role', p_role)
          and public.tag_value_ok('language', p_language) and public.tag_value_ok('scheme', p_scheme)) then
    raise exception 'not a known tag value' using errcode = '22023';
  end if;
  perform private.rate_limit('file_tags', v_uid::text, 60, interval '1 hour');

  v_form := coalesce(p_form, v_form);
  v_role := coalesce(p_role, v_role);
  update public.files
     set form = v_form, role = v_role,
         language = coalesce(p_language, language), scheme = coalesce(p_scheme, scheme),
         kind = case when v_role in ('paper', 'solutions') then 'question_paper'
                     when v_form = 'slides' then 'slides'
                     when v_role = 'lab' then 'lab_manual'
                     else 'notes' end
   where id = p_file;
end $$;
revoke all on function public.update_file_tags(uuid, text, text, text, text) from public, anon;
grant execute on function public.update_file_tags(uuid, text, text, text, text) to authenticated;
