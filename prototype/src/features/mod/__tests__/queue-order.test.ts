import { describe, expect, it } from 'vitest';
import type { CaseSummary } from '../../../data/api/mod-types';
import { actionLabel, actionsFor, aiUnsure, alertText, sourceLabel, countsByKind, deadlineAlert, dueState, laneOf, laneRule, NEEDS_CONFIRM, NEEDS_NOTE, noteRequired, reasonLabel, SHORTCUT, sortCases } from '../queue-order';
import { ACT_HOURS, RESOLVE_DAYS } from '../../../data/legal-rules';

const NOW = new Date('2026-12-14T12:00:00Z');
const h = (n: number) => new Date(NOW.getTime() + n * 3_600_000).toISOString();
const c = (ref: string, o: Partial<CaseSummary> = {}): CaseSummary => ({ kind: 'chat', ref, severity: 2, createdAt: h(-5), reasons: [], reportCount: 0, ...o });

describe('queue order', () => {
  it('puts legal deadlines first, soonest (overdue) at the very top', () => {
    const out = sortCases([c('hi', { severity: 3 }), c('later', { kind: 'takedown', dueAt: h(72) }), c('over', { kind: 'takedown', dueAt: h(-30) }), c('soon', { kind: 'takedown', dueAt: h(10) })]);
    expect(out.map((x) => x.ref)).toEqual(['over', 'soon', 'later', 'hi']);
  });
  it('then severity high to low, then oldest first', () => {
    const out = sortCases([c('old2', { createdAt: h(-50) }), c('new3', { severity: 3, createdAt: h(-1) }), c('old3', { severity: 3, createdAt: h(-20) }), c('new1', { severity: 1, createdAt: h(-90) }), c('new2', { createdAt: h(-2) })]);
    expect(out.map((x) => x.ref)).toEqual(['old3', 'new3', 'old2', 'new2', 'new1']);
  });
  it('a deadline beats severity: a low-severity takedown outranks a high-severity report', () => {
    expect(sortCases([c('rep', { severity: 3 }), c('td', { kind: 'takedown', severity: 1, dueAt: h(100) })])[0].ref).toBe('td');
  });
  it('does not change its input', () => {
    const input = [c('b', { createdAt: h(-1) }), c('a', { createdAt: h(-9) })];
    sortCases(input);
    expect(input.map((x) => x.ref)).toEqual(['b', 'a']);
  });
});

describe('due state', () => {
  it('is overdue past the deadline, soon within two days, later otherwise', () => {
    expect(dueState(h(-27), NOW)).toEqual({ state: 'overdue', days: 1, hours: 3 });
    expect(dueState(h(47), NOW).state).toBe('soon');
    expect(dueState(h(49), NOW)).toMatchObject({ state: 'later', days: 2, hours: 1 });
  });
});

describe('counts and actions', () => {
  it('counts per queue', () => {
    expect(countsByKind([c('1'), c('2'), c('3', { kind: 'file' }), c('4', { kind: 'grievance' })])).toEqual({ chat: 2, takedown: 0, item: 0, file: 1, objection: 0, grievance: 1 });
  });
  it('an account-only case cannot be allowed or removed', () => {
    expect(actionsFor('chat', false)).toEqual(['mute_24h', 'suspend', 'dismiss']);
    expect(actionsFor('chat')).toContain('allow');
  });
});

describe('takedown lanes (audit #31)', () => {
  it('uses the server lane when there is one, else reads the reason the way the server does', () => {
    expect(laneOf(c('a', { kind: 'takedown', lane: 'government', reasons: ['copyright\nx'] }))).toBe('government');
    expect(laneOf(c('b', { kind: 'takedown', reasons: ['personal\nmy phone number'] }))).toBe('urgent');
    expect(laneOf(c('c', { kind: 'takedown', reasons: ['intimate'] }))).toBe('urgent');
    expect(laneOf(c('d', { kind: 'takedown', reasons: ['government\norder 12'] }))).toBe('government');
    expect(laneOf(c('e', { kind: 'takedown', reasons: ['copyright\nmy book'] }))).toBe('copyright');
    expect(laneOf(c('f', { kind: 'takedown', reasons: ['offensive'] }))).toBe('general');
    expect(laneOf(c('g', { kind: 'takedown', reasons: ['My slides were uploaded without asking'] }))).toBe('general');
  });
  it('says the real deadline, never one fixed 7 days for every lane', () => {
    expect(laneRule('urgent', false)).toContain(`${ACT_HOURS.urgent} hours`);
    expect(laneRule('government', false)).toContain(`${ACT_HOURS.government} hours`);
    expect(laneRule('copyright', false)).toContain(`${ACT_HOURS.copyright} hours`);
    expect(laneRule('general', false)).toContain(`${RESOLVE_DAYS} days`);
    expect(laneRule('copyright', true)).toMatch(/hidden/);
    for (const l of ['urgent', 'government'] as const) expect(laneRule(l, false)).not.toMatch(/days/);
  });
  it('labels a reason id in words', () => {
    expect(reasonLabel('copyright\nthese are my slides')).toBe('Copyright');
    expect(reasonLabel('Free text from a demo')).toBe('Free text from a demo');
  });
});

describe('what each case allows (audit #44)', () => {
  it('a takedown never offers a chat strike or mute; Hide while checking until hidden', () => {
    expect(actionsFor('takedown', true, { hiddenAt: undefined })).toEqual(['hide', 'allow', 'remove', 'suspend']);
    expect(actionsFor('takedown', true, { hiddenAt: '2026-12-14T00:00:00Z' })).toEqual(['allow', 'remove', 'suspend']);
    expect(actionsFor('takedown', true, { hasFile: false })).not.toContain('hide');
    for (const a of ['remove_strike', 'mute_24h'] as const) expect(actionsFor('takedown', true, {})).not.toContain(a);
  });
  it('an objection restores or keeps the file down, so it can always leave the queue', () => {
    expect(actionsFor('objection')).toEqual(['restore', 'keep_down']);
    expect(NEEDS_CONFIRM.has('keep_down')).toBe(true);
    expect(NEEDS_NOTE.has('keep_down')).toBe(true);
    expect(actionLabel('objection', 'keep_down')).toBe('Keep file down');
    // Its shortcut is free: no other action and no list key (j, k, f) uses it.
    const keys = Object.values(SHORTCUT);
    expect(keys.filter((k) => k === SHORTCUT.keep_down)).toHaveLength(1);
    expect(['j', 'k', 'f']).not.toContain(SHORTCUT.keep_down);
  });
  it('the AI unsure badge needs an AI verdict saying unsure, not just a hold', () => {
    expect(aiUnsure({ aiVerdict: 'unsure' })).toBe(true);
    // A keyword hold (migration 20261217000400) carries no AI verdict.
    expect(aiUnsure({})).toBe(false);
    expect(aiUnsure({ aiVerdict: 'block' })).toBe(false);
  });
  it('a hold names the check that made it', () => {
    expect(sourceLabel({ source: 'hold' })).toBe('Held by the keyword check');
    expect(sourceLabel({ source: 'hold', aiVerdict: 'unsure' })).toBe('Held by the AI check');
    expect(sourceLabel({ source: 'report' })).toBe('Reported by someone in the chat');
    expect(sourceLabel({})).toBeUndefined();
  });
});

describe('grievances (migration 20261217100000)', () => {
  const g = (ref: string, o: Partial<CaseSummary> = {}) => c(ref, { kind: 'grievance', severity: 2, reasons: [], ackDueAt: h(10), resolveDueAt: h(150), dueAt: h(10), ...o });
  it('sort by the same deadline-first rule: a late grievance outranks a later takedown and every undated case', () => {
    const out = sortCases([
      c('hi', { severity: 3 }),
      c('td', { kind: 'takedown', dueAt: h(20) }),
      g('late', { ackDueAt: h(-6), dueAt: h(-6) }),
      g('acked', { acknowledgedAt: h(-20), dueAt: h(150) }),
      g('fresh'),
    ]);
    expect(out.map((x) => x.ref)).toEqual(['late', 'fresh', 'td', 'acked', 'hi']);
  });
  it('dueState reads a grievance deadline like any other: past acknowledge-by is overdue', () => {
    expect(dueState(h(-6), NOW)).toEqual({ state: 'overdue', days: 0, hours: 6 });
    expect(dueState(h(10), NOW).state).toBe('soon');
    expect(dueState(h(150), NOW).state).toBe('later');
  });
  it('acknowledge until acknowledged, then reply and resolve; a reply needs text, resolve only without one', () => {
    expect(actionsFor('grievance')).toEqual(['acknowledge', 'reply', 'resolve']);
    expect(actionsFor('grievance', true, { acknowledgedAt: h(-1) })).toEqual(['reply', 'resolve']);
    expect(noteRequired('reply')).toBe(true);
    expect(noteRequired('acknowledge')).toBe(false);
    expect(noteRequired('resolve', { hasReply: false })).toBe(true);
    expect(noteRequired('resolve', { hasReply: true })).toBe(false);
    // Their shortcuts are free: no other action and no list key uses them.
    const keys = Object.values(SHORTCUT);
    for (const a of ['acknowledge', 'reply', 'resolve'] as const) {
      expect(keys.filter((k) => k === SHORTCUT[a])).toHaveLength(1);
      expect(['j', 'k', 'f']).not.toContain(SHORTCUT[a]);
    }
  });
});

describe('deadline alert (the badge on the way into /mod)', () => {
  it('counts late cases and cases due within 24 hours; undated cases never count', () => {
    const cases = [
      c('a', { kind: 'takedown', dueAt: h(-1) }),
      c('b', { kind: 'grievance', dueAt: h(-30) }),
      c('d', { kind: 'grievance', dueAt: h(23) }),
      c('e', { kind: 'takedown', dueAt: h(25) }),
      c('f', { severity: 3 }),
    ];
    expect(deadlineAlert(cases, NOW)).toEqual({ overdue: 2, soon: 1 });
    expect(alertText({ overdue: 2, soon: 1 })).toBe('2 late, 1 due within a day');
    expect(alertText({ overdue: 0, soon: 3 })).toBe('3 due within a day');
    expect(alertText(deadlineAlert([c('x'), c('y', { dueAt: h(48) })], NOW))).toBeNull();
  });
});
