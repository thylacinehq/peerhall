import { describe, expect, it } from 'vitest';
import type { CaseSummary } from '../../../data/api/mod-types';
import { actionsFor, countsByKind, dueState, sortCases } from '../queue-order';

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
    expect(countsByKind([c('1'), c('2'), c('3', { kind: 'file' })])).toEqual({ chat: 2, takedown: 0, item: 0, file: 1 });
  });
  it('an account-only case cannot be allowed or removed', () => {
    expect(actionsFor('chat', false)).toEqual(['mute_24h', 'suspend', 'dismiss']);
    expect(actionsFor('chat')).toContain('allow');
  });
});
