import { describe, expect, it } from 'vitest';
import { gradeAfter, readNumber, studyWeeks, weekOf } from '../study-days';

const now = new Date(2026, 11, 16, 20); // a Wednesday
const at = (m: number, d: number, h: number, minutes = 20) => ({ start: new Date(2026, m, d, h).toISOString(), minutes, nodeId: 'x', kind: 'read' as const });

describe('studyWeeks', () => {
  it('ends with this week, Monday first, and never counts a day that has not come', () => {
    const c = studyWeeks([], now, 26);
    expect(c).toHaveLength(26);
    expect(c.every((w) => w.length === 7 && w[0].date.getDay() === 1)).toBe(true);
    expect(c[25].map((d) => d.future)).toEqual([false, false, false, true, true, true, true]);
  });
  it('adds a day up, puts 1 am on the night before, and leaves out what is off the chart', () => {
    const c = studyWeeks([at(11, 14, 21), at(11, 14, 22, 15), at(11, 16, 1, 5), at(0, 5, 9)], now, 4);
    expect(c[3][0]).toMatchObject({ minutes: 35, sessions: 2 });
    expect(c[3][1]).toMatchObject({ minutes: 5, sessions: 1 });
    expect(c.flat().reduce((a, d) => a + d.minutes, 0)).toBe(40);
  });
  it('finds the column of a test', () => {
    const c = studyWeeks([], now, 4);
    expect(weekOf(c, new Date(2026, 11, 13, 9))).toBe(2);
    expect(weekOf(c, new Date(2026, 5, 1))).toBe(-1);
  });
});

describe('grades', () => {
  it('estimates the overall grade, or says nothing when the terms done are unknown', () => {
    expect(gradeAfter(7.7, 4, 8.5)).toBe(7.9);
    expect(gradeAfter(7.7, undefined, 8.5)).toBeUndefined();
    expect(gradeAfter(7.7, 0, 8.5)).toBeUndefined();
  });
  it('reads a typed number, with a comma too', () => {
    expect(readNumber(' 8,5 ', 10)).toBe(8.5);
    for (const s of ['', 'abc', '11', '-1']) expect(readNumber(s, 10)).toBeNull();
  });
});
