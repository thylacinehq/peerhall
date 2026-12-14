-- How many people turned back at the 18+ question (who-sees-what audit, 2026-12-14).
-- One number per day, nothing else: no user id, no address, no device id. The sheet calls note_age_refusal() once
-- when someone answers "I am under 18"; the founder reads the counts with age_refusal_counts() (admins only).
-- A caller can bump the count at most 20 times an hour (per address key, which is not stored with the count).

create table private.age_refusals (
  day date primary key,
  n integer not null default 0 check (n >= 0)
);
revoke all on private.age_refusals from public, anon, authenticated;

create function public.note_age_refusal() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.rate_limit('age_refusal', private.client_key(), 20, interval '1 hour');
  insert into private.age_refusals (day, n) values (current_date, 1)
    on conflict (day) do update set n = private.age_refusals.n + 1;
end $$;
revoke all on function public.note_age_refusal() from public, anon, authenticated;
grant execute on function public.note_age_refusal() to anon, authenticated;

create function public.age_refusal_counts(p_days integer default 30) returns table (day date, refusals integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  return query select a.day, a.n from private.age_refusals a
    where a.day > current_date - least(greatest(p_days, 1), 366) order by a.day desc;
end $$;
revoke all on function public.age_refusal_counts(integer) from public, anon;
grant execute on function public.age_refusal_counts(integer) to authenticated;
