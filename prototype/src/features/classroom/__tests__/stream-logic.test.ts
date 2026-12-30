import { describe, expect, it } from 'vitest';
import type { ClassTimetable } from '../../../data/types';
import { byline, canRemove, countNew, dueLine, examStep, missingLine, nowStrip, seenLabel, shakiestWithDeck } from '../stream-logic';

const TT: ClassTimetable = {
  classLabel: 'X',
  setBy: 'u',
  updated: '2026-12-01T00:00:00Z',
  days: [1, 2, 3, 4, 5],
  periods: [
    { start: '09:00', end: '10:00' },
    { start: '10:00', end: '11:00' },
    { start: '11:00', end: '12:00' },
  ],
  grid: { 1: ['ml', 'daa', null], 2: ['cn', null, 'daa'], 3: ['ml', 'ml', 'ml'], 4: ['daa', 'cn', 'ml'], 5: ['cn', 'cn', null] },
};
const SLOTS = {
  ml: { code: 'ML', name: 'Machine Learning', lab: false },
  daa: { code: 'DAA', name: 'Algorithms', lab: false },
  cn: { code: 'CN', name: 'Networks', lab: false },
};
// 14 Dec 2026 is a Monday.
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m);

describe('nowStrip', () => {
  it('names the current period, when it ends and what is next', () => {
    const s = nowStrip(TT, SLOTS, at(14, 9, 30), 'en-GB')!;
    expect(s.text).toBe('Now · ML, until 10:00 · Next DAA 10:00');
    expect(s.progress).toBeCloseTo(0.5);
  });
  it('uses the locale clock', () => {
    expect(nowStrip(TT, SLOTS, at(14, 9, 30), 'en-US')!.text).toBe('Now · ML, until 10:00 AM · Next DAA 10:00 AM');
  });
  it('says a free period is free', () => {
    expect(nowStrip(TT, SLOTS, at(15, 10, 15), 'en-GB')!.text).toBe('Free now, until 11:00 · Next DAA 11:00');
  });
  it('before the first class, says what is next', () => {
    expect(nowStrip(TT, SLOTS, at(14, 8, 0), 'en-GB')!.text).toBe('Next · ML at 9:00');
  });
  it('after the last class, says what tomorrow starts with', () => {
    expect(nowStrip(TT, SLOTS, at(14, 18, 0), 'en-GB')!.text).toBe('No more classes today · Tomorrow starts 9:00 with CN');
  });
  it('on a day off, says so, and names tomorrow when it is a class day', () => {
    expect(nowStrip(TT, SLOTS, at(20, 12), 'en-GB')!.text).toBe('No classes today · Tomorrow starts 9:00 with ML');
    expect(nowStrip(TT, SLOTS, at(19, 12), 'en-GB')!.text).toBe('No classes today');
  });
  it('is hidden with no timetable', () => {
    expect(nowStrip({ ...TT, periods: [] }, SLOTS, at(14, 9))).toBeUndefined();
  });
});

describe('new since you looked', () => {
  it('counts only items after the last look, and nothing on a first visit', () => {
    const ats = ['2026-12-14T10:00:00Z', '2026-12-13T10:00:00Z', '2026-12-12T10:00:00Z'];
    expect(countNew(ats, '2026-12-13T12:00:00Z')).toBe(1);
    expect(countNew(ats, undefined)).toBe(0);
  });
  it('labels the last look with a time today, a weekday before', () => {
    expect(seenLabel(new Date(2026, 11, 14, 21, 40).toISOString(), at(14, 23), 'en-GB')).toBe('21:40');
    expect(seenLabel(new Date(2026, 11, 13, 21, 40).toISOString(), at(14, 23), 'en-GB')).toBe('Sun 21:40');
  });
});

describe('dueLine', () => {
  it('never prints a guess as fact', () => {
    expect(dueLine('Tue 5 Jan', ['Tue 5 Jan', 'Sat 1 May'], true)).toEqual({ text: 'Due Tue 5 Jan or Sat 1 May?', guessed: true });
    expect(dueLine('Tue 5 Jan', ['Tue 5 Jan'], true)).toEqual({ text: 'Due Tue 5 Jan?', guessed: true });
  });
  it('prints a settled date plainly', () => {
    expect(dueLine('Wed 16 Dec', [], false)).toEqual({ text: 'Due Wed 16 Dec', guessed: false });
    expect(dueLine(undefined, [], false)).toEqual({ text: 'No date', guessed: false });
  });
});

describe('missingLine', () => {
  it('names the missing thing', () => {
    expect(missingLine(true, false)).toBe('Pick a date above first.');
    expect(missingLine(false, true)).toBe('Pick a subject above first.');
    expect(missingLine(true, true)).toBe('Pick a date and a subject above first.');
  });
});

describe('shakiestWithDeck', () => {
  it('picks the shakiest portion module that has cards', () => {
    const st: Record<string, 'shaky' | 'solid' | 'untouched' | 'due'> = { a: 'untouched', b: 'shaky', c: 'solid', d: 'shaky' };
    expect(shakiestWithDeck(['a', 'b', 'c', 'd'], (m) => st[m], (m) => m !== 'b')).toBe('d');
    expect(shakiestWithDeck(['c'], (m) => st[m], () => true)).toBeUndefined();
  });
});

describe('notice byline and Remove', () => {
  const SERVER = '99999999-9999-4999-8999-999999999999';
  it('a card only on this device is yours, and you can remove it', () => {
    expect(byline({ id: 'hash1' })).toBe('Posted by you');
    expect(canRemove({ id: 'hash1' })).toBe(true);
  });
  it("a classmate's notice names them and offers no Remove", () => {
    expect(byline({ id: SERVER, postedBy: 'Meera' })).toBe('Posted by Meera');
    expect(byline({ id: SERVER })).toBe('Posted by a classmate');
    expect(canRemove({ id: SERVER, postedBy: 'Meera' })).toBe(false);
  });
  it('your own class notice says you, and can be taken back', () => {
    expect(byline({ id: SERVER, postedByMe: true, postedBy: 'Meera' })).toBe('Posted by you');
    expect(canRemove({ id: SERVER, postedByMe: true })).toBe(true);
  });
  it('a college- or syllabus-wide notice never names its poster', () => {
    expect(byline({ id: SERVER, layer: 'college', postedBy: 'Meera' })).toBe('Posted by people at your college');
    expect(byline({ id: SERVER, layer: 'ktu', postedBy: 'Meera' })).toBe('Posted by people on your syllabus');
    expect(byline({ id: SERVER, layer: 'college', postedByMe: true, waiting: true })).toMatch(/^Posted by you, waiting/);
  });
  it('a chat export keeps its author', () => {
    expect(byline({ id: 'h', from: { kind: 'whatsapp', author: 'Rep', sentAt: '' } })).toBe('Rep');
  });
});

describe('examStep', () => {
  const state = (m: string): 'solid' | 'shaky' | 'untouched' => (m === 'm1' ? 'solid' : m === 'm2' ? 'shaky' : 'untouched');
  it('signed in: opens the notes of the shakiest portion module, never practice (#37)', () => {
    const s = examStep(true, ['m1', 'm2', 'm3'], state, () => false);
    expect(s).toEqual({ id: 'm2', to: '/notes?node=m2', practice: false });
  });
  it('the demo practises the shakiest module with a deck', () => {
    expect(examStep(false, ['m1', 'm2', 'm3'], state, (m) => m === 'm3')).toEqual({ id: 'm3', to: '/practice/m3', practice: true });
  });
  it('nothing left to do: no button', () => {
    expect(examStep(true, ['m1'], state, () => true)).toBeUndefined();
    expect(examStep(true, [], state, () => true)).toBeUndefined();
  });
});
