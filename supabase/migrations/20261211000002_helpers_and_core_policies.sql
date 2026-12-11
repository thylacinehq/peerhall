-- RLS helper functions (private schema) and policies for reference + people tables.
-- SECURITY DEFINER is used on purpose for lookups on class_members/profiles: it avoids policy recursion.
-- They live in `private`, which the API does not expose, and each one keys off auth.uid().

create function private.is_admin() returns boolean
language sql stable set search_path = ''
as $$ select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '') = 'admin' $$;

create function private.my_college() returns uuid
language sql stable security definer set search_path = ''
as $$ select college_id from public.profiles where id = (select auth.uid()) $$;

create function private.my_university() returns uuid
language sql stable security definer set search_path = ''
as $$
  select c.university_id from public.profiles p join public.colleges c on c.id = p.college_id
  where p.id = (select auth.uid())
$$;

create function private.is_member(p_class uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.class_members
                 where class_id = p_class and user_id = (select auth.uid()))
$$;

create function private.is_rep(p_class uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.class_members
                 where class_id = p_class and user_id = (select auth.uid()) and role = 'rep')
$$;

-- Widening circles: 0 my class, 1 my college, 2 my university, 3 anywhere else.
create function private.ring_of(p_class uuid, p_college uuid, p_univ uuid) returns smallint
language sql stable security definer set search_path = ''
as $$
  select case
    when p_class is not null and private.is_member(p_class) then 0
    when p_college is not null and p_college = private.my_college() then 1
    when p_univ is not null and p_univ = private.my_university() then 2
    else 3
  end::smallint
$$;

-- Can the caller see content shared at this level? Anonymous callers see only 'public'.
create function private.can_see(p_level text, p_class uuid, p_college uuid, p_univ uuid, p_owner uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when p_level = 'public' then true
    when (select auth.uid()) is null then false
    when p_owner is not null and p_owner = (select auth.uid()) then true
    when p_level = 'class' then p_class is not null and private.is_member(p_class)
    when p_level = 'college' then
      (p_class is not null and private.is_member(p_class)) or p_college = private.my_college()
    when p_level = 'ktu' then
      (p_class is not null and private.is_member(p_class))
      or p_college = private.my_college() or p_univ = private.my_university()
    else false
  end
$$;

-- ---------- Reference data: readable by everyone, writable only by service_role ----------
grant select on public.universities, public.colleges, public.programs, public.subjects,
  public.modules, public.topic_keys, public.topics to anon, authenticated;

create policy universities_read on public.universities for select to anon, authenticated using (true);
create policy colleges_read on public.colleges for select to anon, authenticated using (true);
create policy programs_read on public.programs for select to anon, authenticated using (true);
create policy subjects_read on public.subjects for select to anon, authenticated using (true);
create policy modules_read on public.modules for select to anon, authenticated using (true);
create policy topic_keys_read on public.topic_keys for select to anon, authenticated using (true);
create policy topics_read on public.topics for select to anon, authenticated using (true);

-- ---------- Profiles: self, plus people at my own college (names only; email stays in auth.users) ----------
grant select on public.profiles to authenticated;
grant update (display_name, college_id) on public.profiles to authenticated;

create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or college_id = (select private.my_college()) or (select private.is_admin()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------- Classes ----------
grant select on public.classes to authenticated;
create policy classes_read on public.classes for select to authenticated
  using (college_id = (select private.my_college()) or private.is_member(id));

grant select, delete on public.class_members to authenticated;
create policy class_members_read on public.class_members for select to authenticated
  using (user_id = (select auth.uid()) or private.is_member(class_id));
-- Leave a class, or a rep removes someone. Joining goes through join_class() only.
create policy class_members_delete on public.class_members for delete to authenticated
  using (user_id = (select auth.uid()) or private.is_rep(class_id));

grant select on public.class_join_codes to authenticated;
create policy join_codes_rep_read on public.class_join_codes for select to authenticated
  using (private.is_rep(class_id));

-- Join a class by code. Sets the profile's college on first join; refuses a class from another college.
create function public.join_class(p_code text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_class uuid;
  v_college uuid;
  v_mine uuid;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select j.class_id, c.college_id into v_class, v_college
    from public.class_join_codes j join public.classes c on c.id = j.class_id
    where j.code = p_code;
  if v_class is null then raise exception 'invalid join code' using errcode = 'P0002'; end if;
  select college_id into v_mine from public.profiles where id = v_uid;
  if v_mine is null then
    update public.profiles set college_id = v_college where id = v_uid;
  elsif v_mine <> v_college then
    raise exception 'class belongs to a different college' using errcode = '42501';
  end if;
  insert into public.class_members (class_id, user_id) values (v_class, v_uid) on conflict do nothing;
  return v_class;
end $$;
revoke all on function public.join_class(text) from public, anon;
grant execute on function public.join_class(text) to authenticated;
