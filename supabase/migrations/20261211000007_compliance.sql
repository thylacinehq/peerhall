-- Takedown requests, grievance log, consent records, storage clean-up queue.
-- Due dates are set by column defaults: acknowledge within 24 hours, resolve within 15 days.
-- Requesters cannot set status or due dates (column-level INSERT grant).

create table public.takedown_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid references auth.users (id) on delete set null,
  requester_name text not null,
  requester_email text,
  file_id uuid references public.files (id) on delete set null,
  target_description text,
  reason text not null,
  status text not null default 'received'
    check (status in ('received', 'acknowledged', 'in_review', 'removed', 'rejected')),
  created_at timestamptz not null default now(),
  ack_due_at timestamptz not null default now() + interval '24 hours',
  resolve_due_at timestamptz not null default now() + interval '15 days',
  acknowledged_at timestamptz,
  resolved_at timestamptz,
  resolution_note text
);
create index takedown_requester_idx on public.takedown_requests (requester_id);
create index takedown_file_idx on public.takedown_requests (file_id);
create index takedown_open_due_idx on public.takedown_requests (resolve_due_at) where resolved_at is null;

create table public.grievances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  contact_email text,
  category text not null default 'other' check (category in ('content', 'privacy', 'account', 'other')),
  body text not null,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved', 'closed')),
  created_at timestamptz not null default now(),
  ack_due_at timestamptz not null default now() + interval '24 hours',
  resolve_due_at timestamptz not null default now() + interval '15 days',
  acknowledged_at timestamptz,
  resolved_at timestamptz,
  response text
);
create index grievances_user_idx on public.grievances (user_id);
create index grievances_open_due_idx on public.grievances (resolve_due_at) where resolved_at is null;

-- Append-only. Withdrawing consent = a new row with granted = false.
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('terms', 'age_18', 'cc_by_file')),
  terms_version text,
  file_id uuid references public.files (id) on delete cascade,
  granted boolean not null default true,
  created_at timestamptz not null default now(),
  check (kind <> 'terms' or terms_version is not null),
  check (kind <> 'cc_by_file' or file_id is not null)
);
create index consents_user_idx on public.consents (user_id, kind);
create index consents_file_idx on public.consents (file_id);

-- Storage objects to delete through the Storage API (deleting rows in storage.objects does not remove the bytes).
create table public.pending_storage_deletions (
  id uuid primary key default gen_random_uuid(),
  bucket text not null,
  path text not null,
  queued_at timestamptz not null default now(),
  done_at timestamptz
);
create index pending_storage_open_idx on public.pending_storage_deletions (queued_at) where done_at is null;

alter table public.takedown_requests enable row level security;
alter table public.grievances enable row level security;
alter table public.consents enable row level security;
alter table public.pending_storage_deletions enable row level security;  -- no policy, no grant: service_role only

grant select, update on public.takedown_requests to authenticated;
grant insert (requester_id, requester_name, requester_email, file_id, target_description, reason)
  on public.takedown_requests to authenticated;
create policy takedown_read on public.takedown_requests for select to authenticated
  using (requester_id = (select auth.uid()) or (select private.is_admin()));
create policy takedown_insert on public.takedown_requests for insert to authenticated
  with check (requester_id = (select auth.uid()));
create policy takedown_admin_update on public.takedown_requests for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

grant select, update on public.grievances to authenticated;
grant insert (user_id, contact_email, category, body) on public.grievances to authenticated;
create policy grievances_read on public.grievances for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy grievances_insert on public.grievances for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy grievances_admin_update on public.grievances for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

grant select, insert on public.consents to authenticated;
create policy consents_read on public.consents for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy consents_insert on public.consents for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (kind <> 'cc_by_file'
         or exists (select 1 from public.files f where f.id = file_id and f.uploader_id = (select auth.uid())))
  );

-- Admin applies a takedown: hides the file (kept for the record) and closes the request.
create function public.admin_resolve_takedown(p_request uuid, p_remove boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_file uuid;
begin
  if not (select private.is_admin()) then
    raise exception 'admin only' using errcode = '42501';
  end if;
  update public.takedown_requests
     set status = case when p_remove then 'removed' else 'rejected' end,
         resolved_at = now(), acknowledged_at = coalesce(acknowledged_at, now()),
         resolution_note = p_note
   where id = p_request and resolved_at is null
   returning file_id into v_file;
  if not found then raise exception 'no open request' using errcode = 'P0002'; end if;
  if p_remove and v_file is not null then
    update public.files set taken_down_at = now() where id = v_file;
  end if;
end $$;
revoke all on function public.admin_resolve_takedown(uuid, boolean, text) from public, anon;
grant execute on function public.admin_resolve_takedown(uuid, boolean, text) to authenticated;
