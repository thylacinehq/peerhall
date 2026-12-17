import type { CaseSummary, ModAction, CaseKind, Lane } from '../../data/api/mod-types';
import { ACT_HOURS, RESOLVE_DAYS, REASONS, URGENT_REASONS, type ReasonId } from '../../data/legal-rules';

const t = (iso: string) => new Date(iso).getTime();

/**
 * The order a moderator works in: cases with a legal deadline first (soonest, overdue ones at the very top),
 * then severity (high first), then age (oldest first). Does not change its input.
 */
export function sortCases(cases: readonly CaseSummary[]): CaseSummary[] {
  return [...cases].sort((a, b) => {
    if (!!a.dueAt !== !!b.dueAt) return a.dueAt ? -1 : 1;
    if (a.dueAt && b.dueAt && t(a.dueAt) !== t(b.dueAt)) return t(a.dueAt) - t(b.dueAt);
    if (a.severity !== b.severity) return b.severity - a.severity;
    return t(a.createdAt) - t(b.createdAt);
  });
}

export type Due = { state: 'overdue' | 'soon' | 'later'; days: number; hours: number };

/**
 * The deadline alert: how many cases are past their deadline, and how many fall due within the next 24 hours. The Me
 * page's way into /mod and the console header show it, so a promised reply is not missed for want of opening the queue.
 */
export function deadlineAlert(cases: readonly Pick<CaseSummary, 'dueAt'>[], now: Date = new Date()): { overdue: number; soon: number } {
  let overdue = 0;
  let soon = 0;
  for (const c of cases) {
    if (!c.dueAt) continue;
    const ms = t(c.dueAt) - now.getTime();
    if (ms < 0) overdue++;
    else if (ms < 86_400_000) soon++;
  }
  return { overdue, soon };
}

/** The alert in words, or null when nothing is late or close: "2 late, 1 due within a day". */
export function alertText(a: { overdue: number; soon: number }): string | null {
  const parts = [a.overdue ? `${a.overdue} late` : '', a.soon ? `${a.soon} due within a day` : ''].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

/** How far a legal deadline is. Overdue is anything past it; `soon` is under two days. */
export function dueState(dueAt: string, now: Date = new Date()): Due {
  const ms = t(dueAt) - now.getTime();
  const abs = Math.abs(ms);
  return {
    state: ms < 0 ? 'overdue' : ms < 2 * 86_400_000 ? 'soon' : 'later',
    days: Math.floor(abs / 86_400_000),
    hours: Math.floor((abs % 86_400_000) / 3_600_000),
  };
}

export const KIND_LABEL: Record<CaseKind, string> = { chat: 'Chat', takedown: 'Takedown', item: 'Notice', file: 'File', objection: 'Objection', grievance: 'Grievance' };
export const KIND_PLURAL: Record<CaseKind, string> = { chat: 'Chat', takedown: 'Takedowns', item: 'Notices', file: 'Files', objection: 'Objections', grievance: 'Grievances' };

export function countsByKind(cases: readonly CaseSummary[]): Record<CaseKind, number> {
  const n: Record<CaseKind, number> = { chat: 0, takedown: 0, item: 0, file: 0, objection: 0, grievance: 0 };
  for (const c of cases) n[c.kind]++;
  return n;
}

/** Actions that cannot be undone, or that touch the person: they ask first. */
export const NEEDS_CONFIRM: ReadonlySet<ModAction> = new Set(['remove', 'remove_strike', 'mute_24h', 'suspend', 'restore', 'keep_down', 'reply', 'resolve']);

/** Actions the audit log must explain: they refuse to run without a note. A grievance reply is the note. */
export const NEEDS_NOTE: ReadonlySet<ModAction> = new Set(['suspend', 'keep_down', 'reply']);

/** A grievance's steps: the note box is the reply the sender reads, not a red confirmation. */
export const GRIEVANCE_STEPS: ReadonlySet<ModAction> = new Set(['acknowledge', 'reply', 'resolve']);

/** Whether this action on this case needs a note: resolving a grievance needs a reply unless one is already written. */
export const noteRequired = (a: ModAction, c?: Pick<CaseSummary, 'hasReply'>) => NEEDS_NOTE.has(a) || (a === 'resolve' && !c?.hasReply);

export const ACTION_LABEL: Record<ModAction, string> = {
  allow: 'Allow',
  remove: 'Remove',
  remove_strike: 'Remove and strike',
  mute_24h: 'Mute 24 hours',
  suspend: 'Suspend',
  dismiss: 'Dismiss report',
  hide: 'Hide while checking',
  restore: 'Restore file',
  keep_down: 'Keep file down',
  acknowledge: 'Acknowledge',
  reply: 'Reply',
  resolve: 'Resolve',
};

/** A takedown is a claim about a file, so its two main buttons say that. */
export function actionLabel(kind: CaseKind, a: ModAction): string {
  if (kind === 'takedown') {
    if (a === 'allow') return 'Reject claim';
    if (a === 'remove') return 'Take file down';
  }
  return ACTION_LABEL[a];
}

/**
 * What a moderator may do with a case. A takedown is about a file, not chat behaviour: no chat strike and no chat
 * mute (copyright strikes are counted on the removal record), and Hide while checking until the file is hidden.
 * An objection ends one of two ways: put the file back once the wait is over, or keep it down (a court order came in,
 * or the objection fails), so the case can always leave the queue.
 */
export function actionsFor(kind: CaseKind, hasMessage = true, c?: Pick<CaseSummary, 'hiddenAt' | 'acknowledgedAt'> & { hasFile?: boolean }): ModAction[] {
  if (kind === 'grievance') return c?.acknowledgedAt ? ['reply', 'resolve'] : ['acknowledge', 'reply', 'resolve'];
  if (kind === 'objection') return ['restore', 'keep_down'];
  if (kind === 'takedown') return [...(c && !c.hiddenAt && c.hasFile !== false ? (['hide'] as const) : []), 'allow', 'remove', 'suspend'];
  if (kind === 'chat' && !hasMessage) return ['mute_24h', 'suspend', 'dismiss'];
  return ['allow', 'remove', 'remove_strike', 'mute_24h', 'suspend', 'dismiss'];
}

export const SHORTCUT: Record<ModAction, string> = { allow: 'a', remove: 'r', remove_strike: 's', mute_24h: 'm', suspend: 'x', dismiss: 'd', hide: 'h', restore: 'b', keep_down: 'u', acknowledge: 'c', reply: 'w', resolve: 'v' };

// ---------- Takedown lanes ----------

/** The reason id a takedown carries on the first line of its reason (mappers.takedownInsert). */
const reasonId = (reason: string | undefined): ReasonId | undefined => {
  const head = (reason ?? '').split('\n')[0].trim().toLowerCase();
  return REASONS.find((r) => r.id === head)?.id;
};

/**
 * The lane: the server's when it sent one (migration 20261217000500), else read from the reason the same way
 * private.takedown_lane does, so the console is right before that migration is applied. A copyright report is
 * only the 36-hour lane when it names a file; the queue cannot tell, so the fallback assumes it does.
 */
export function laneOf(c: Pick<CaseSummary, 'lane' | 'reasons'>): Lane {
  if (c.lane) return c.lane;
  const id = reasonId(c.reasons[0]);
  return id === 'government' ? 'government' : id && URGENT_REASONS.includes(id) ? 'urgent' : id === 'copyright' ? 'copyright' : 'general';
}

export const LANE_LABEL: Record<Lane, string> = { urgent: 'About the reporter', government: 'Government or court order', copyright: 'Copyright', general: 'General' };

/** The rule the deadline comes from, in one plain sentence. Numbers come from legal-rules, never typed here. */
export function laneRule(lane: Lane, hidden: boolean): string {
  if (lane === 'general') return `The law gives ${RESOLVE_DAYS} days to decide.`;
  if (hidden) return `The file is hidden. The law gives ${RESOLVE_DAYS} days to decide.`;
  if (lane === 'copyright') return `Copyright: hide the file within ${ACT_HOURS.copyright} hours, then decide within ${RESOLVE_DAYS} days.`;
  if (lane === 'urgent') return `A report about the reporter: act within ${ACT_HOURS.urgent} hours.`;
  return `A government or court order: act within ${ACT_HOURS.government} hours.`;
}

/** What a takedown row says instead of its raw reason line: the reason's label. */
export function reasonLabel(reason: string | undefined): string | undefined {
  const id = reasonId(reason);
  return id ? REASONS.find((r) => r.id === id)!.label : reason?.split('\n')[0];
}

/**
 * The AI check looked and said it was unsure. Only then does a case carry the "AI unsure" badge. A 'hold' alone is not
 * enough: the soft keyword rule (migration 20261217000400) queues holds with no AI involved.
 */
export const aiUnsure = (c: Pick<CaseSummary, 'aiVerdict'>) => c.aiVerdict === 'unsure';

/** Why a chat case is in the queue, in words. A hold names the check that made it. */
export function sourceLabel(c: Pick<CaseSummary, 'source' | 'aiVerdict'>): string | undefined {
  if (!c.source) return undefined;
  if (c.source === 'hold') return c.aiVerdict ? 'Held by the AI check' : 'Held by the keyword check';
  if (c.source === 'report') return 'Reported by someone in the chat';
  if (c.source === 'strikes') return 'Three strikes in 30 days';
  return c.source;
}
