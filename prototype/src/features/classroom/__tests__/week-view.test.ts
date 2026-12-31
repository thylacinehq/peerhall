import { describe, expect, it } from 'vitest';
import type { ClassTimetable } from '../../../data/types';
import { nowShort } from '../stream-logic';
import { classRuns, nextFree, rowTime, weekColumns } from '../week-view';

const tt = {
  classLabel: 'X',
  days: [1, 2, 3],
  periods: [
    { start: '09:00', end: '10:00' },
    { start: '10:00', end: '11:00' },
    { start: '14:00', end: '15:00' },
  ],
  grid: { 1: ['a', 'b', null], 2: ['a', null, 'b'], 3: ['a', 'a', 'a'] },
} as unknown as ClassTimetable;
/** Monday 28 December 2026. */
const mon = (h: number, m = 0) => new Date(2026, 11, 28, h, m);

describe('weekColumns', () => {
  it('dates the class days, and adds a day only the student uses', () => {
    const cols = weekColumns(tt, [{ day: 6 }], mon(9), 1);
    expect(cols.map((c) => [c.day, c.date.getDate(), c.classes])).toEqual([[1, 28, true], [2, 29, true], [3, 30, true], [6, 2, false]]);
  });
  it('starts on the first day of the week where the student lives', () => {
    const cols = weekColumns({ days: [0, 1] }, [], mon(9), 0);
    expect(cols.map((c) => [c.day, c.date.getDate()])).toEqual([[0, 27], [1, 28]]);
  });
});

describe('nextFree', () => {
  it('is later today when there is one', () => expect(nextFree(tt, [], mon(9))).toEqual({ day: 1, period: 2 }));
  it('skips one that has started and one already planned', () => {
    expect(nextFree(tt, [], mon(14, 5))).toEqual({ day: 2, period: 1 });
    expect(nextFree(tt, [{ day: 1, start: '14:00' }], mon(9))).toEqual({ day: 2, period: 1 });
  });
  it('is nothing in a week with no classes set, or with no free period', () => {
    expect(nextFree({ ...tt, grid: {} }, [], mon(9))).toBeUndefined();
    expect(nextFree({ ...tt, days: [3] }, [], mon(9))).toBeUndefined();
  });
});

describe('week labels', () => {
  it('runs of class days stop at a day without classes', () => {
    expect(classRuns([{ classes: true }, { classes: true }, { classes: false }, { classes: true }])).toEqual([2, 1]);
  });
  it('row times are short', () => expect(['09:00', '11:15', '12:00', '14:00', '00:30'].map(rowTime)).toEqual(['9 am', '11:15', '12 pm', '2 pm', '12:30']));
});

describe('nowShort, the sidebar line', () => {
  const info = (id: string) => ({ code: id.toUpperCase(), lab: false });
  it('says what is on, else what is next, else nothing', () => {
    expect(nowShort(tt, info, mon(9, 30), 'en-GB')).toBe('A until 10:00');
    expect(nowShort(tt, info, mon(8), 'en-GB')).toBe('A at 9:00');
    expect(nowShort(tt, info, mon(16), 'en-GB')).toBeUndefined();
  });
});
