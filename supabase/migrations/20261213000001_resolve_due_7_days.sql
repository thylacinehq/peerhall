-- The app moved the resolve deadline from 15 days to 7 (IT Rules 2021, Rule 3(2) as amended Feb 2026,
-- prototype legal-rules RESOLVE_DAYS). The column defaults in 000007 still said 15 days, so every server-side
-- takedown and grievance got a due date eight days later than the screen promised.

alter table public.takedown_requests alter column resolve_due_at set default now() + interval '7 days';
alter table public.grievances alter column resolve_due_at set default now() + interval '7 days';

-- Open records already carry the old date. The freeze triggers forbid changing due dates, so lift them for
-- this one correction and restore them in the same transaction. Closed records stay as they were.
alter table public.takedown_requests disable trigger takedown_freeze;
update public.takedown_requests set resolve_due_at = created_at + interval '7 days'
  where resolved_at is null and resolve_due_at > created_at + interval '7 days';
alter table public.takedown_requests enable trigger takedown_freeze;

alter table public.grievances disable trigger grievance_freeze;
update public.grievances set resolve_due_at = created_at + interval '7 days'
  where resolved_at is null and resolve_due_at > created_at + interval '7 days';
alter table public.grievances enable trigger grievance_freeze;
