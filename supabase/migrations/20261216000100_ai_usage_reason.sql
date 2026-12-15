-- Why an AI call failed. ai_usage recorded outcome 'error' and nothing else, so three failed Explain calls on
-- 2026-12-15 (0 tokens each) could not be told apart: rate limit, overload, a refused prompt or a timeout.
--
--   ai_usage.reason   a short code set by the gateway when a call does not end ok: 'http_429', 'http_503', 'timeout',
--                     'network', 'bad_output', 'blocked', 'no_text_safety'... Lower case letters, digits and _ only,
--                     at most 120 characters, so it can never hold prompt or reply text (the ledger's rule).
--   ai_settle(.., p_reason)  the same settle as before (it calls the 5-argument one), then keeps the reason. The
--                     5-argument ai_settle stays, so a gateway deployed before this migration keeps working.
--
-- Safe to run twice: the column, the check and the function are added only when missing or replaced in place.

alter table public.ai_usage add column if not exists reason text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'ai_usage_reason_check' and conrelid = 'public.ai_usage'::regclass
  ) then
    alter table public.ai_usage add constraint ai_usage_reason_check
      check (reason is null or reason ~ '^[a-z0-9_]{1,120}$');
  end if;
end $$;

create or replace function public.ai_settle(p_usage uuid, p_tokens_in integer, p_tokens_out integer, p_cost_micros bigint,
                                            p_outcome text, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_reason text;
begin
  -- Anything that is not a short code is stored as 'other', never as given.
  v_reason := case when p_reason is null then null
                   when p_reason ~ '^[a-z0-9_]{1,120}$' then p_reason
                   else 'other' end;
  perform 1 from public.ai_usage where id = p_usage and outcome = 'reserved' for update;
  if not found then return; end if;
  perform public.ai_settle(p_usage, p_tokens_in, p_tokens_out, p_cost_micros, p_outcome);
  update public.ai_usage set reason = v_reason where id = p_usage;
end $$;
revoke all on function public.ai_settle(uuid, integer, integer, bigint, text, text) from public, anon, authenticated;
grant execute on function public.ai_settle(uuid, integer, integer, bigint, text, text) to service_role;
