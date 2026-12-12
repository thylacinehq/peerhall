import { describe, expect, it } from 'vitest';
import { timetable, makeSessions } from '../seed-week';
import { timetableStamp, dayPlan, heat, heatInsight, nextClassDay, placeSession, step, weekMinutes, todayMinutes } from '../week';
import type { StudySession } from '../types';

const isLab = (id: string) => id.startsWith('lab-');
// Friday 11 Dec 2026, 11:30 local.
const fri = new Date(2026, 11, 11, 11, 30);

describe('dayPlan', () => {
  it('merges a lab that spans two periods into one row', () => {
    const mon = dayPlan(timetable, 1, undefined, isLab);
    expect(mon).toHaveLength(5);
    expect(mon[4]).toMatchObject({ slot: 'lab-nw', start: '14:00', end: '16:00', span: 2 });
  });

  it('marks past, now and later by the clock', () => {
    const rows = dayPlan(timetable, 5, fri, isLab);
    expect(rows.map((r) => r.state)).toEqual(['past', 'past', 'now', 'later', 'later', 'later']);
  });

  it('has nothing on a day without classes', () => {
    expect(dayPlan(timetable, 0, fri, isLab)).toEqual([]);
    expect(dayPlan(timetable, 6, fri, isLab)).toEqual([]);
  });

  it('finds Monday as the next class day from Friday', () => {
    expect(nextClassDay(timetable, fri)).toEqual({ day: 1, inDays: 3 });
  });
});

describe('heatmap', () => {
  const s = (iso: Date, minutes: number): StudySession => ({ start: iso.toISOString(), minutes, kind: 'read' });

  it('counts a 1 am session as the night before', () => {
    const p = placeSession(new Date(2026, 11, 10, 1, 15));
    expect(p.bucket).toBe(3);
    expect(p.day.getDate()).toBe(9);
  });

  it('puts this week Monday-first and ignores last week', () => {
    const g = heat([s(new Date(2026, 11, 7, 21), 20), s(new Date(2026, 11, 6, 21), 99), s(new Date(2026, 11, 11, 8), 10)], fri, 'week');
    expect(g[3][0]).toBe(20); // Monday night
    expect(g[3][6]).toBe(0); // last Sunday is not this week
    expect(g[0][4]).toBe(10); // Friday morning
  });

  it('adds up 28 days by weekday for the month view', () => {
    const g = heat([s(new Date(2026, 11, 8, 21), 10), s(new Date(2026, 11, 1, 21), 15), s(new Date(2026, 10, 10, 21), 50)], fri, 'month');
    expect(g[3][1]).toBe(25); // two Tuesdays inside 28 days; the one 31 days back is out
  });

  it('steps a single-hue ramp relative to the busiest cell', () => {
    expect([0, 1, 26, 50, 100].map((v) => step(v, 100))).toEqual([0, 1, 2, 2, 4]);
  });

  it('says where the minutes land, and nothing when empty', () => {
    const g = heat([s(new Date(2026, 11, 8, 22), 30), s(new Date(2026, 11, 10, 22), 20), s(new Date(2026, 11, 9, 8), 10)], fri, 'week');
    expect(heatInsight(g)).toBe('83% of your minutes land in the night. Most of all on Tuesdays and Thursdays.');
    expect(heatInsight(heat([], fri, 'week'))).toBeUndefined();
  });

  it('week minutes run Monday to today', () => {
    expect(weekMinutes([s(new Date(2026, 11, 7, 21), 20), s(new Date(2026, 11, 11, 8), 10)], fri)).toEqual([20, 0, 0, 0, 10]);
    expect(todayMinutes([s(new Date(2026, 11, 11, 8), 10)], fri)).toBe(10);
  });

  it('demo sessions are stable and never in the future', () => {
    const a = makeSessions(fri);
    expect(a).toEqual(makeSessions(fri));
    expect(a.every((x) => new Date(x.start) <= fri)).toBe(true);
    expect(a.length).toBeGreaterThan(20);
  });
});

describe('timetableStamp', () => {
  const fmt = (iso: string) => iso.slice(0, 10);
  it('does not claim a date for a class nobody has set up', () => {
    const empty = { periods: [], days: [], updated: new Date(0).toISOString() };
    expect(timetableStamp(empty, undefined, fmt)).toBe('Nobody has set the week yet. Anyone in the class can.');
  });
  it('names who set a real week and when', () => {
    expect(timetableStamp({ ...timetable, updated: '2026-12-10T09:00:00Z' }, 'Rahul', fmt)).toContain('Last set by Rahul on 2026-12-10');
  });
});
