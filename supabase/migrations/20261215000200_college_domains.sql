-- College email domains that people confirm (decision 2026-12-15: sign in with ANY account; a college email is an
-- optional, verified extra that suggests the college).
--
-- colleges.email_domains (20261214001100) is the curated list. Most colleges are not in it, and many use a custom
-- domain with no .ac./.edu in it. So when a signed-in person picks their college, their sign-in domain is counted
-- for that college here, and the next person from the same domain gets the one-tap guess.
--
--   * The domain always comes from the caller's own sign-in address, read on the server. Nobody can vote for a
--     domain they do not hold a mailbox at, and the mailbox is proven by the sign-in itself (Google or the email code).
--   * Personal mail providers (gmail.com, outlook.com ...) are never stored: they say nothing about a college.
--   * A custom domain one person confirmed stays invisible to everyone else until a second person confirms it,
--     so one person's own domain never shows up as a hint about where they study.
--   * college_emails keeps the result for the person (domain, college, verified or not, how, when), never the address.
--     It is "verified" when the domain is academic (.ac.xx, .edu, .edu.xx) and no other college claims it, or when
--     the domain is already known for that college. Linking a SECOND address by email code is not built yet.

-- ---------- Pure rules (the same lists as prototype/src/features/auth/collegeEmail.ts; change both together) ----------
create function private.is_personal_mail_domain(p_domain text) returns boolean
language sql immutable set search_path = ''
as $$
  select lower(p_domain) = any (array[
    'gmail.com', 'googlemail.com', 'outlook.com', 'outlook.in', 'hotmail.com', 'hotmail.co.uk', 'hotmail.in', 'live.com',
    'live.in', 'msn.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.in', 'yahoo.co.uk', 'ymail.com', 'rocketmail.com',
    'icloud.com', 'me.com', 'mac.com', 'proton.me', 'protonmail.com', 'protonmail.ch', 'pm.me', 'rediffmail.com',
    'zohomail.com', 'zohomail.in', 'zoho.com', 'aol.com', 'gmx.com', 'gmx.net', 'gmx.de', 'mail.com', 'yandex.com',
    'yandex.ru', 'mail.ru', 'qq.com', '163.com', '126.com', 'naver.com', 'hanmail.net', 'web.de', 'tutanota.com',
    'tuta.io', 'fastmail.com', 'hey.com', 'duck.com'])
$$;

-- .edu, .edu.xx, .ac.xx at the end of the domain (mgits.ac.in, student.mgits.ac.in, mit.edu, unimelb.edu.au).
create function private.is_academic_domain(p_domain text) returns boolean
language sql immutable set search_path = ''
as $$ select lower(p_domain) ~ '^[a-z0-9.-]+\.(edu(\.[a-z]{2})?|ac\.[a-z]{2})$' $$;

revoke all on function private.is_personal_mail_domain(text), private.is_academic_domain(text) from public, anon, authenticated;
-- The read policy below calls is_academic_domain; it is a pure function of its argument.
grant execute on function private.is_academic_domain(text) to authenticated, service_role;
grant execute on function private.is_personal_mail_domain(text) to service_role;

-- ---------- Tables ----------
create table public.college_domains (
  domain text not null check (char_length(domain) between 4 and 253 and domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  college_id uuid not null references public.colleges (id) on delete cascade,
  confirmed_count int not null default 0 check (confirmed_count >= 0),
  created_at timestamptz not null default now(),
  primary key (domain, college_id)
);
create index college_domains_college_idx on public.college_domains (college_id);
comment on table public.college_domains is 'Mail domains people confirmed for a college. Written only by confirm_college_email().';

alter table public.college_domains enable row level security;
revoke all on public.college_domains from anon, authenticated;
grant select on public.college_domains to authenticated;
grant select, insert, update, delete on public.college_domains to service_role;
create policy college_domains_read on public.college_domains for select to authenticated
  using (confirmed_count >= 2 or (confirmed_count >= 1 and private.is_academic_domain(domain)));

create table public.college_emails (
  user_id uuid primary key references auth.users (id) on delete cascade,
  domain text not null check (char_length(domain) <= 253),
  college_id uuid not null references public.colleges (id) on delete cascade,
  -- 'sign_in': the address the person signed in with; Google or the email code already proved the mailbox.
  -- TODO(linked-email): 'linked_code' once a person can add a second (college) address by email code.
  method text not null default 'sign_in' check (method in ('sign_in')),
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);
create index college_emails_college_idx on public.college_emails (college_id);
create index college_emails_domain_idx on public.college_emails (domain, college_id);
comment on table public.college_emails is 'Per person: the college their sign-in domain points at and whether it counts as a verified college email. No address is stored.';

alter table public.college_emails enable row level security;
revoke all on public.college_emails from anon, authenticated;
grant select on public.college_emails to authenticated;
grant select, insert, update, delete on public.college_emails to service_role;
create policy college_emails_read_own on public.college_emails for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------- Which colleges know a domain ----------
-- A domain matches a stored one when it is the same or a subdomain of it (cs.mgits.ac.in under mgits.ac.in).
create function private.domain_known_for(p_domain text, p_college uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.colleges c, unnest(c.email_domains) d
                  where c.id = p_college and (p_domain = d or p_domain like '%.' || d))
      or exists (select 1 from public.college_domains x
                  where x.college_id = p_college and x.confirmed_count >= 2
                    and (p_domain = x.domain or p_domain like '%.' || x.domain))
$$;
create function private.domain_known_elsewhere(p_domain text, p_college uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.colleges c, unnest(c.email_domains) d
                  where c.id <> p_college and (p_domain = d or p_domain like '%.' || d))
      or exists (select 1 from public.college_domains x
                  where x.college_id <> p_college and x.confirmed_count >= 2
                    and (p_domain = x.domain or p_domain like '%.' || x.domain))
$$;
revoke all on function private.domain_known_for(text, uuid), private.domain_known_elsewhere(text, uuid) from public, anon, authenticated;

-- ---------- The one write: "this is my college" ----------
-- Called when a signed-in person picks their college. Counts their sign-in domain for it and records whether their
-- address is a verified college email. Never sets the college on the profile (the class does that) and never throws
-- for an address that says nothing (personal provider, no email): it answers recorded = false instead.
create function public.confirm_college_email(p_college uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_proven timestamptz;
  v_domain text;
  v_old public.college_emails%rowtype;
  v_verified boolean;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  if not exists (select 1 from public.colleges where id = p_college) then raise exception 'no such college' using errcode = 'P0002'; end if;

  select lower(btrim(u.email)), u.email_confirmed_at into v_email, v_proven from auth.users u where u.id = v_uid;
  if v_email is null or position('@' in v_email) = 0 then return jsonb_build_object('recorded', false, 'reason', 'no_email'); end if;
  if v_proven is null then return jsonb_build_object('recorded', false, 'reason', 'unconfirmed'); end if;
  v_domain := rtrim(split_part(v_email, '@', 2), '.');
  if private.is_personal_mail_domain(v_domain) then return jsonb_build_object('recorded', false, 'reason', 'personal'); end if;
  if v_domain !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' or char_length(v_domain) > 253 then
    return jsonb_build_object('recorded', false, 'reason', 'invalid');
  end if;

  perform private.rate_limit('college_email', v_uid::text, 10, interval '1 day');

  -- Judged on what was known BEFORE this vote, so a person cannot verify themselves with their own vote.
  v_verified := private.domain_known_for(v_domain, p_college)
             or (private.is_academic_domain(v_domain) and not private.domain_known_elsewhere(v_domain, p_college));

  select * into v_old from public.college_emails where user_id = v_uid;
  insert into public.college_emails (user_id, domain, college_id, verified_at)
  values (v_uid, v_domain, p_college, case when v_verified then now() end)
  on conflict (user_id) do update
    set domain = excluded.domain, college_id = excluded.college_id, updated_at = now(),
        verified_at = case when not v_verified then null
                           when public.college_emails.domain = excluded.domain and public.college_emails.college_id = excluded.college_id
                             then coalesce(public.college_emails.verified_at, now())
                           else now() end;

  insert into public.college_domains (domain, college_id) values (v_domain, p_college) on conflict do nothing;
  -- One vote per person: the count is the number of people whose current answer is this pair.
  update public.college_domains d
     set confirmed_count = (select count(*) from public.college_emails e where e.domain = d.domain and e.college_id = d.college_id)
   where (d.domain = v_domain and d.college_id = p_college)
      or (v_old.user_id is not null and d.domain = v_old.domain and d.college_id = v_old.college_id);

  return jsonb_build_object('recorded', true, 'verified', v_verified, 'domain', v_domain);
end $$;
revoke all on function public.confirm_college_email(uuid) from public, anon;
grant execute on function public.confirm_college_email(uuid) to authenticated, service_role;

-- ---------- The guess, now also from confirmed domains ----------
-- Same signature and columns as before. Curated domains first, then confirmed ones by how many people confirmed them.
create or replace function public.college_for_email_domain()
returns table (id uuid, name text, short text, city text, confirmed boolean, timezone text, date_order text,
               university_id uuid, university text, university_short text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_email text;
  v_domain text;
begin
  if auth.uid() is null then return; end if;
  select lower(btrim(u.email)) into v_email from auth.users u where u.id = auth.uid();
  v_email := coalesce(v_email, lower(btrim(auth.jwt() ->> 'email')));
  if v_email is null or position('@' in v_email) = 0 then return; end if;
  v_domain := split_part(v_email, '@', 2);
  if v_domain = '' or private.is_personal_mail_domain(v_domain) then return; end if;
  return query
    with hits as (
      select c.id cid, 1000000 rank
        from public.colleges c
       where exists (select 1 from unnest(c.email_domains) d where v_domain = d or v_domain like '%.' || d)
      union all
      select x.college_id, x.confirmed_count
        from public.college_domains x
       where (x.confirmed_count >= 2 or (x.confirmed_count >= 1 and private.is_academic_domain(x.domain)))
         and (v_domain = x.domain or v_domain like '%.' || x.domain)
    ), best as (select h.cid, max(h.rank) rank from hits h group by h.cid)
    select c.id, c.name, c.short, c.city, c.confirmed, coalesce(c.timezone, un.timezone), coalesce(c.date_order, un.date_order),
           un.id, un.name, un.short
      from best b
      join public.colleges c on c.id = b.cid
      join public.universities un on un.id = c.university_id
     order by b.rank desc, c.name
     limit 5;
end $$;
