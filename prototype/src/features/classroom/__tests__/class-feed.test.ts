import { describe, expect, it } from 'vitest';
import { afterGot, freshOf, parseLooked, sinceLabel, splitNotice, type FeedItem } from '../class-feed';
import { placeOf, unansweredFirst } from '../ClassQuestions';
import { shortName } from '../ClassLead';
import type { ClassQuestion } from '../../../data/api/questions-types';

const item = (id: string, at: string, mine = false): FeedItem => ({ id, at, title: id, who: 'A classmate', mine });
const now = new Date(2026, 11, 30, 11, 40);

describe('splitNotice', () => {
  it('takes the first sentence, and keeps the rest', () => {
    expect(splitNotice('CN lab record submission on Monday. Programs 1 to 6 must be signed.')).toEqual({ title: 'CN lab record submission on Monday.', rest: 'Programs 1 to 6 must be signed.' });
  });
  it('does not stop at a title, a time or an abbreviation', () => {
    for (const t of ['Class with Dr. Thomas is at 3.30 today', 'Hall closes at 5 p.m. today']) expect(splitNotice(t)).toEqual({ title: t });
  });
  it('stops at a new line', () => {
    expect(splitNotice('Fee last date\n5 January')).toEqual({ title: 'Fee last date', rest: '5 January' });
  });
});

describe('what is new', () => {
  const all = [item('c', '2026-12-30T05:00:00Z'), item('b', '2026-12-30T04:00:00Z'), item('mine', '2026-12-30T03:00:00Z', true), item('a', '2026-12-20T04:00:00Z')];
  const looked = { since: '2026-12-29T00:00:00Z', got: [] };

  it('is newer than the last look, and never your own', () => {
    expect(freshOf(all, looked).map((i) => i.id)).toEqual(['c', 'b']);
  });
  it('goes one at a time, and the last one moves the mark to the newest notice, not to the clock', () => {
    const one = afterGot(all, looked, 'c');
    expect(freshOf(all, one).map((i) => i.id)).toEqual(['b']);
    const two = afterGot(all, one, 'b');
    expect(two).toEqual({ since: '2026-12-30T05:00:00.000Z', got: [] });
    expect(freshOf([item('d', '2026-12-30T05:01:00Z'), ...all], two).map((i) => i.id)).toEqual(['d']);
  });
  it('counts from midnight on a first visit, and from a week ago at most', () => {
    expect(parseLooked(null, now).since).toBe(new Date(2026, 11, 30).toISOString());
    expect(parseLooked('rubbish|x', now).got).toEqual([]);
    expect(parseLooked('2026-10-01T00:00:00Z', now).since).toBe(new Date(now.getTime() - 7 * 86_400_000).toISOString());
  });
  it('reads what earlier versions stored, which had no list', () => {
    expect(parseLooked('2026-12-29T00:00:00Z', now)).toEqual({ since: '2026-12-29T00:00:00Z', got: [] });
    expect(parseLooked('2026-12-29T00:00:00Z|c,b', now).got).toEqual(['c', 'b']);
  });
  it('says today only for today', () => {
    expect(sinceLabel(new Date(2026, 11, 30).toISOString(), now, 'en-GB')).toBe('New today');
    expect(sinceLabel(new Date(2026, 11, 28, 21, 40).toISOString(), now, 'en-GB')).toMatch(/^New since Mon.*21:40$/);
  });
});

describe('questions beside the notices', () => {
  const q = (id: string, answers: number) => ({ id, answers }) as ClassQuestion;
  it('puts the unanswered first and shows none twice', () => {
    expect(unansweredFirst([q('u1', 0), q('u2', 0)], [q('x', 2), q('u1', 0), q('y', 1), q('z', 1)], 4).map((i) => i.id)).toEqual(['u1', 'u2', 'x', 'y']);
  });
  it('an answered question that still needs an answer is listed once', () => {
    expect(unansweredFirst([q('a', 1)], [q('a', 1), q('b', 1)], 4).map((i) => i.id)).toEqual(['a', 'b']);
  });
  it('says nothing when a question names no place', () => {
    expect(placeOf({})).toBe('');
  });
});

describe('shortName', () => {
  it('keeps a title, drops the rest, and gives no name to an office', () => {
    expect(shortName('Prof. Meera Krishnan')).toBe('Prof. Meera');
    expect(shortName('Rahul Menon')).toBe('Rahul');
    expect(shortName('Exam Cell, PCE')).toBeUndefined();
  });
});
