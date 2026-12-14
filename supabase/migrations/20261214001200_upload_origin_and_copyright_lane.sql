-- Upload sharing defaults and notice-and-takedown (decision 2026-12-14, "peerhall upload sharing defaults").
--
--   1. files.origin: who made the file (own | teacher | past_paper | book). A book or website stays in the class: the
--      table refuses any other share_level for it, on insert and on every later update. Only the student's own notes
--      may carry CC BY (nobody can licence someone else's work).
--   2. Upload attestation: a files row inserted with an origin writes a consents row (kind 'upload_attest', linked to
--      the file, with the terms version). r2-sign only inserts with an origin when the student ticked "I'm allowed to
--      share this, and the answer above is true", so the row is the stored tick.
--   3. A 36-hour copyright lane. A takedown whose reason is copyright and which names a file gets lane 'copyright' and
--      hide_due_at = created_at + 36 hours (Copyright Rules 2013 r.75). Everything else stays 'general' (24 hours to
--      acknowledge, 7 days to resolve). Clients cannot set the lane or the date; the freeze trigger keeps both fixed.
--      admin_hide_for_takedown hides the file while the case is looked at (out of search and reads for everyone but
--      the uploader and admins; the row and bytes stay for the record). A rejected complaint puts back a file that
--      this complaint hid.
--   4. file_removals: one row per upheld takedown that named a file. It carries the file's sha256, so the same bytes
--      cannot be uploaded again while the removal stands, and it is the uploader's notice: they can read it and object
--      once. After an objection, admin_restore_file brings the file back if no court order arrived within 21 days.
--   5. Repeat infringers: 3 upheld copyright removals that were not restored turn off the uploader's upload right
--      (a trigger on files, so every path is covered).
--   6. Upholding a takedown purges what was built from the file: page text (search), page placements and past
--      questions taken from it. The schema has no AI chunks, embeddings or cached answers tied to a file yet; when they
--      arrive they must be added to private.purge_file_derived.
-- Not legal advice; the numbers live in prototype/src/data/legal-rules.ts too and a test keeps them equal.

-- ---------- 1. Who made this ----------
alter table public.files
  add column origin text,
  add constraint files_origin_check check (origin is null or origin in ('own', 'teacher', 'past_paper', 'book')),
  add constraint files_book_stays_in_class check (origin is distinct from 'book' or share_level = 'class'),
  add constraint files_cc_by_own_only check (not cc_by or origin is null or origin = 'own');
grant insert (origin) on public.files to authenticated;
-- No update grant on origin: the answer is part of the attestation and cannot be changed afterwards.

-- ---------- 2. Upload attestation ----------
alter table public.consents drop constraint consents_kind_check;
alter table public.consents add constraint consents_kind_check
  check (kind in ('terms', 'age_18', 'cc_by_file', 'personalise', 'class_stats', 'upload_attest'));
alter table public.consents add constraint consents_upload_attest_file check (kind <> 'upload_attest' or file_id is not null);

-- A client may still write its own consents, but a file-linked kind must point at its own file.
drop policy consents_insert on public.consents;
create policy consents_insert on public.consents for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (kind not in ('cc_by_file', 'upload_attest')
         or exists (select 1 from public.files f where f.id = file_id and f.uploader_id = (select auth.uid())))
  );

create function private.files_record_attest() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.origin is not null and new.uploader_id is not null then
    insert into public.consents (user_id, kind, file_id, terms_version, granted)
      values (new.uploader_id, 'upload_attest', new.id, private.current_terms_version(), true);
  end if;
  return null;
end $$;
revoke all on function private.files_record_attest() from public, anon, authenticated;
create trigger files_record_attest after insert on public.files
  for each row execute function private.files_record_attest();

-- ---------- 3. The copyright lane ----------
alter table public.takedown_requests
  add column lane text not null default 'general' check (lane in ('general', 'copyright')),
  add column hide_due_at timestamptz,
  add column hidden_at timestamptz,
  add constraint takedown_copyright_hide_due check (lane = 'general' or hide_due_at is not null);
create index takedown_hide_due_idx on public.takedown_requests (hide_due_at) where hidden_at is null and resolved_at is null;

-- The app stores the reason id on the first line of `reason` (mappers.takedownInsert). Staff entering a complaint by
-- hand as service_role may set lane = 'copyright' directly. Without a file there is nothing to hide: general lane.
create function private.takedown_lane() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.file_id is not null and (new.lane = 'copyright' or lower(split_part(new.reason, E'\n', 1)) = 'copyright') then
    new.lane := 'copyright';
    new.hide_due_at := new.created_at + interval '36 hours';
  else
    new.lane := 'general';
    new.hide_due_at := null;
  end if;
  return new;
end $$;
revoke all on function private.takedown_lane() from public, anon, authenticated;
create trigger takedown_lane before insert on public.takedown_requests
  for each row execute function private.takedown_lane();

-- The freeze now also covers the lane, the hide date, and a hide once made.
create or replace function private.freeze_takedown() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at
     or new.ack_due_at is distinct from old.ack_due_at or new.resolve_due_at is distinct from old.resolve_due_at
     or new.lane is distinct from old.lane or new.hide_due_at is distinct from old.hide_due_at
     or (old.hidden_at is not null and new.hidden_at is distinct from old.hidden_at)
     or new.reason is distinct from old.reason or new.target_description is distinct from old.target_description
     or (new.file_id is distinct from old.file_id and new.file_id is not null)
     or (new.requester_id is distinct from old.requester_id and new.requester_id is not null)
     or (new.requester_id is not null and (new.requester_name is distinct from old.requester_name
                                           or new.requester_email is distinct from old.requester_email)) then
    raise exception 'takedown record fields are immutable' using errcode = '42501';
  end if;
  if old.resolved_at is not null and (new.status is distinct from old.status or new.resolved_at is distinct from old.resolved_at
       or new.resolution_note is distinct from old.resolution_note or new.acknowledged_at is distinct from old.acknowledged_at
       or new.hidden_at is distinct from old.hidden_at) then
    raise exception 'a closed takedown record is final' using errcode = '42501';
  end if;
  return new;
end $$;

-- ---------- 4. Removals: the record behind the hash block, the strike count, the objection and the restore ----------
create table public.file_removals (
  id uuid primary key default gen_random_uuid(),
  takedown_id uuid unique references public.takedown_requests (id) on delete set null,
  file_id uuid references public.files (id) on delete set null,
  uploader_id uuid references auth.users (id) on delete set null,
  lane text not null check (lane in ('general', 'copyright')),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  removed_at timestamptz not null default now(),
  objected_at timestamptz,
  objection text check (char_length(objection) <= 2000),
  restored_at timestamptz,
  restore_note text check (char_length(restore_note) <= 1000),
  check ((objected_at is null) = (objection is null)),
  check (restored_at is null or objected_at is not null)
);
create index file_removals_sha_idx on public.file_removals (sha256) where restored_at is null and sha256 is not null;
create index file_removals_uploader_idx on public.file_removals (uploader_id) where restored_at is null;
create index file_removals_file_idx on public.file_removals (file_id);
alter table public.file_removals enable row level security;
revoke all on public.file_removals from anon, authenticated;
grant select on public.file_removals to authenticated;
-- The uploader sees their own removals (this is how they are told); admins see all. Writes only through the functions below.
create policy file_removals_read on public.file_removals for select to authenticated
  using (uploader_id = (select auth.uid()) or (select private.is_admin()));

create function private.repeat_infringer_limit() returns int
language sql immutable set search_path = '' as $$ select 3 $$;
create function private.restore_wait() returns interval
language sql immutable set search_path = '' as $$ select interval '21 days' $$;
revoke all on function private.repeat_infringer_limit() from public, anon, authenticated;
revoke all on function private.restore_wait() from public, anon, authenticated;

create function private.copyright_strikes(p_user uuid) returns int
language sql stable security definer set search_path = ''
as $$
  select count(*)::int from public.file_removals
   where uploader_id = p_user and lane = 'copyright' and restored_at is null
$$;
revoke all on function private.copyright_strikes(uuid) from public, anon, authenticated;

-- ---------- 5. Upload gate: removed bytes and repeat infringers are refused on every insert path ----------
-- SQLSTATE PHBLK = blocked file, PHUPL = upload right removed. r2-sign maps both to plain words.
create function private.files_upload_gate() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare n int;
begin
  if new.uploader_id is not null then
    n := private.copyright_strikes(new.uploader_id);
    if n >= private.repeat_infringer_limit() then
      raise exception 'uploads are off for this account: % files were removed after copyright complaints', n using errcode = 'PHUPL';
    end if;
  end if;
  if new.sha256 is not null and exists (
       select 1 from public.file_removals r where r.sha256 = new.sha256 and r.restored_at is null) then
    raise exception 'this file was removed after a complaint and cannot be shared again' using errcode = 'PHBLK';
  end if;
  return new;
end $$;
revoke all on function private.files_upload_gate() from public, anon, authenticated;
create trigger files_upload_gate before insert on public.files
  for each row execute function private.files_upload_gate();

-- What the upload sheet asks before it reads a file: may I upload, and were these bytes removed?
create function public.upload_check(p_sha256 text default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); n int;
begin
  if v_uid is null then raise exception 'sign in first' using errcode = '28000'; end if;
  n := private.copyright_strikes(v_uid);
  return jsonb_build_object(
    'strikes', n,
    'limit', private.repeat_infringer_limit(),
    'can_upload', n < private.repeat_infringer_limit(),
    'blocked', p_sha256 is not null and p_sha256 ~ '^[0-9a-f]{64}$' and exists (
      select 1 from public.file_removals r where r.sha256 = p_sha256 and r.restored_at is null));
end $$;
revoke all on function public.upload_check(text) from public, anon;
grant execute on function public.upload_check(text) to authenticated;

-- How many people a file could reach: the class, and everyone signed in on the same syllabus (the 'ktu' circle of
-- private.can_see: the same university). The label comes from the data, never from the app.
create function public.share_reach(p_class uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_univ uuid := private.my_university();
begin
  if v_uid is null then raise exception 'sign in first' using errcode = '28000'; end if;
  return jsonb_build_object(
    'class_members', case when p_class is not null and private.is_member(p_class)
                          then (select count(*)::int from public.class_members m where m.class_id = p_class) end,
    'syllabus_students', (select count(*)::int from public.profiles p join public.colleges c on c.id = p.college_id
                           where c.university_id = v_univ and p.status = 'active'),
    'label', (select u.short from public.universities u where u.id = v_univ));
end $$;
revoke all on function public.share_reach(uuid) from public, anon;
grant execute on function public.share_reach(uuid) to authenticated;

-- ---------- 6. Purge what was built from a removed file ----------
create function private.purge_file_derived(p_file uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.file_pages where file_id = p_file;
  delete from public.page_placements where file_id = p_file;
  delete from public.past_questions where file_id = p_file;
end $$;
revoke all on function private.purge_file_derived(uuid) from public, anon, authenticated;

-- ---------- Admin actions ----------
-- The audit names the two new steps instead of reusing 'remove' and 'allow'.
alter table public.mod_audit drop constraint mod_audit_action_check;
alter table public.mod_audit add constraint mod_audit_action_check
  check (action in ('view', 'allow', 'remove', 'remove_strike', 'mute_24h', 'suspend', 'dismiss', 'hide', 'restore'));

-- Hide while the complaint is checked: the 36-hour step. Also allowed on a general complaint about a file.
create function public.admin_hide_for_takedown(p_request uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare t public.takedown_requests%rowtype; v_now timestamptz := now();
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  select * into t from public.takedown_requests where id = p_request and resolved_at is null for update;
  if not found then raise exception 'no open request' using errcode = 'P0002'; end if;
  if t.file_id is null then raise exception 'this report names no file' using errcode = '22023'; end if;
  if t.hidden_at is not null then return; end if;
  update public.files set taken_down_at = coalesce(taken_down_at, v_now) where id = t.file_id;
  update public.takedown_requests
     set hidden_at = v_now, acknowledged_at = coalesce(acknowledged_at, v_now),
         status = case when status in ('received', 'acknowledged') then 'in_review' else status end
   where id = t.id;
  insert into public.mod_audit (actor_id, action, case_kind, case_ref, target_user, note)
    values ((select auth.uid()), 'hide', 'takedown', t.id, (select uploader_id from public.files where id = t.file_id), 'hidden while checked');
end $$;
revoke all on function public.admin_hide_for_takedown(uuid) from public, anon;
grant execute on function public.admin_hide_for_takedown(uuid) to authenticated;

-- Resolve: uphold (the file stays hidden, derived data is purged, a removal is recorded) or reject (a file this
-- complaint hid comes back; a file hidden for another reason stays hidden, because its taken_down_at differs).
create or replace function public.admin_resolve_takedown(p_request uuid, p_remove boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare t public.takedown_requests%rowtype; f public.files%rowtype; v_now timestamptz := now();
begin
  if not (select private.is_admin()) then
    raise exception 'admin only' using errcode = '42501';
  end if;
  update public.takedown_requests
     set status = case when p_remove then 'removed' else 'rejected' end,
         resolved_at = v_now, acknowledged_at = coalesce(acknowledged_at, v_now),
         hidden_at = case when p_remove and file_id is not null then coalesce(hidden_at, v_now) else hidden_at end,
         resolution_note = p_note
   where id = p_request and resolved_at is null
   returning * into t;
  if not found then raise exception 'no open request' using errcode = 'P0002'; end if;
  if t.file_id is null then return; end if;
  if p_remove then
    update public.files set taken_down_at = coalesce(taken_down_at, v_now) where id = t.file_id returning * into f;
    perform private.purge_file_derived(t.file_id);
    insert into public.file_removals (takedown_id, file_id, uploader_id, lane, sha256)
      values (t.id, f.id, f.uploader_id, t.lane, f.sha256)
      on conflict (takedown_id) do nothing;
  elsif t.hidden_at is not null then
    update public.files set taken_down_at = null where id = t.file_id and taken_down_at = t.hidden_at;
  end if;
end $$;
revoke all on function public.admin_resolve_takedown(uuid, boolean, text) from public, anon;
grant execute on function public.admin_resolve_takedown(uuid, boolean, text) to authenticated;

-- The uploader objects, once per removal.
create function public.object_to_removal(p_removal uuid, p_text text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_text text := trim(coalesce(p_text, ''));
begin
  if v_uid is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if char_length(v_text) < 10 or char_length(v_text) > 2000 then
    raise exception 'say why in 10 to 2000 characters' using errcode = '22023';
  end if;
  update public.file_removals set objected_at = now(), objection = v_text
   where id = p_removal and uploader_id = v_uid and objected_at is null and restored_at is null;
  if not found then raise exception 'no removal to object to' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.object_to_removal(uuid, text) from public, anon;
grant execute on function public.object_to_removal(uuid, text) to authenticated;

-- Restore after an objection, once the complainant has had 21 days to bring a court order and did not.
create function public.admin_restore_file(p_removal uuid, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare r public.file_removals%rowtype;
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  if char_length(p_note) > 1000 then raise exception 'the note is too long' using errcode = '22023'; end if;
  select * into r from public.file_removals where id = p_removal and restored_at is null for update;
  if not found then raise exception 'no removal to restore' using errcode = 'P0002'; end if;
  if r.objected_at is null then raise exception 'the uploader has not objected' using errcode = '22023'; end if;
  if now() < r.objected_at + private.restore_wait() then
    raise exception 'wait until %: the complainant has 21 days to bring a court order', (r.objected_at + private.restore_wait())::date
      using errcode = '22023';
  end if;
  update public.file_removals set restored_at = now(), restore_note = p_note where id = r.id;
  update public.files set taken_down_at = null where id = r.file_id;
  insert into public.mod_audit (actor_id, action, case_kind, case_ref, target_user, note)
    values ((select auth.uid()), 'restore', 'takedown', coalesce(r.takedown_id, r.id), r.uploader_id, coalesce(p_note, 'restored after objection'));
end $$;
revoke all on function public.admin_restore_file(uuid, text) from public, anon;
grant execute on function public.admin_restore_file(uuid, text) to authenticated;

-- ---------- Moderator queue: a copyright case is due at its hide time until the file is hidden ----------
create or replace function public.mod_queue() returns table (
  kind text, ref uuid, severity int, due_at timestamptz, created_at timestamptz,
  label text, reasons text[], report_count int, category text, source text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  return query
  with chat as (
    select 'chat'::text k, q.id r,
           case when q.source = 'strikes' or q.reasons && array['sexual', 'hate', 'harassment']
                  or (select count(*) from public.chat_reports c where c.message_id = q.message_id) >= 3 then 3
                when q.source = 'hold' then 2 else 1 end s,
           null::timestamptz d, q.created_at c, null::text l, q.reasons rs,
           (select count(*)::int from public.chat_reports c where c.message_id = q.message_id) n,
           (select m.category from public.conversation_messages m where m.id = q.message_id) cat, q.source src
      from public.moderation_queue q where q.status = 'open'),
  tk as (
    select 'takedown', t.id, 3,
           case when t.lane = 'copyright' and t.hidden_at is null then t.hide_due_at else t.resolve_due_at end,
           t.created_at,
           coalesce((select f.title from public.files f where f.id = t.file_id), left(t.target_description, 80)),
           array[left(t.reason, 80)], 0, null::text, t.status
      from public.takedown_requests t where t.resolved_at is null),
  it as (
    select 'item', i.id, least(3, greatest(1, i.flag_count)), null::timestamptz,
           (select min(f.created_at) from public.item_flags f where f.item_id = i.id),
           i.title, array(select distinct f.reason from public.item_flags f where f.item_id = i.id and f.reason is not null limit 5),
           (select count(*)::int from public.item_flags f where f.item_id = i.id), null::text,
           case when i.hidden_at is null then 'flagged' else 'hidden' end
      from public.class_items i where private.mod_item_open(i.id)),
  fl as (
    select 'file', x.id, least(3, greatest(1, 1 + (select count(*)::int from public.file_flags f where f.file_id = x.id) / 2)),
           null::timestamptz, (select min(f.created_at) from public.file_flags f where f.file_id = x.id),
           x.title, array(select distinct f.reason from public.file_flags f where f.file_id = x.id and f.reason is not null limit 5),
           (select count(*)::int from public.file_flags f where f.file_id = x.id), null::text, 'flagged'
      from public.files x where private.mod_file_open(x.id))
  select u.* from (select * from chat union all select * from tk union all select * from it union all select * from fl) u
   order by (u.d is null), u.d, u.s desc, u.c;
end $$;
revoke all on function public.mod_queue() from public, anon;
grant execute on function public.mod_queue() to authenticated;
