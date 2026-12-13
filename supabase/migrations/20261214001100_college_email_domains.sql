-- A student's sign-in email often says where they study (a college address). The first screen of "Start your class"
-- uses that as a guess: "You're at <college>?". Only ever the caller's OWN address, read on the server.

alter table public.colleges
  add column email_domains text[] not null default '{}'
  check (cardinality(email_domains) <= 8 and char_length(array_to_string(email_domains, ' ')) <= 300);
comment on column public.colleges.email_domains is 'Lower-case mail domains of the college (mgits.ac.in). Matched by college_for_email_domain().';

-- Muthoot Institute of Technology and Science: mails come from mgits.ac.in.
update public.colleges
   set email_domains = (select array_agg(distinct d) from unnest(email_domains || array['mgits.ac.in']) d)
 where short = 'MITS' and name ilike 'Muthoot%';

-- The colleges whose domain matches the caller's own sign-in email (the domain itself or any subdomain of it).
-- SECURITY DEFINER because auth.users is not readable by the API roles; it takes no argument, so it can only ever
-- answer for the person asking, and it returns nothing for anon.
create function public.college_for_email_domain()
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
  if v_domain = '' then return; end if;
  return query
    select c.id, c.name, c.short, c.city, c.confirmed, coalesce(c.timezone, un.timezone), coalesce(c.date_order, un.date_order),
           un.id, un.name, un.short
      from public.colleges c
      join public.universities un on un.id = c.university_id
     where exists (select 1 from unnest(c.email_domains) d where v_domain = d or v_domain like '%.' || d)
     order by c.name
     limit 5;
end $$;
revoke all on function public.college_for_email_domain() from public, anon;
grant execute on function public.college_for_email_domain() to authenticated, service_role;
