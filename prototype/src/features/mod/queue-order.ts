import type { CaseSummary, ModAction, CaseKind } from '../../data/api/mod-types';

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

export const KIND_LABEL: Record<CaseKind, string> = { chat: 'Chat', takedown: 'Takedown', item: 'Notice', file: 'File' };
export const KIND_PLURAL: Record<CaseKind, string> = { chat: 'Chat', takedown: 'Takedowns', item: 'Notices', file: 'Files' };

export function countsByKind(cases: readonly CaseSummary[]): Record<CaseKind, number> {
  const n: Record<CaseKind, number> = { chat: 0, takedown: 0, item: 0, file: 0 };
  for (const c of cases) n[c.kind]++;
  return n;
}

/** Actions that cannot be undone, or that touch the person: they ask first. */
export const NEEDS_CONFIRM: ReadonlySet<ModAction> = new Set(['remove', 'remove_strike', 'mute_24h', 'suspend']);

export const ACTION_LABEL: Record<ModAction, string> = {
  allow: 'Allow',
  remove: 'Remove',
  remove_strike: 'Remove and strike',
  mute_24h: 'Mute 24 hours',
  suspend: 'Suspend',
  dismiss: 'Dismiss report',
};

/** A takedown is a claim about a file, so its two main buttons say that. */
export function actionLabel(kind: CaseKind, a: ModAction): string {
  if (kind === 'takedown') {
    if (a === 'allow') return 'Reject claim';
    if (a === 'remove') return 'Take file down';
  }
  return ACTION_LABEL[a];
}

/** What each action means for each kind, in the words the confirm line uses. */
export function actionsFor(kind: CaseKind, hasMessage = true): ModAction[] {
  if (kind === 'chat' && !hasMessage) return ['mute_24h', 'suspend', 'dismiss'];
  return ['allow', 'remove', 'remove_strike', 'mute_24h', 'suspend', 'dismiss'];
}

export const SHORTCUT: Record<ModAction, string> = { allow: 'a', remove: 'r', remove_strike: 's', mute_24h: 'm', suspend: 'x', dismiss: 'd' };
