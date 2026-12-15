// "Set up the week" for a class with no timetable yet (staging gap #4). The bell times come from a small template
// a student fills in: how many periods, when the first starts, how long each lasts, and the breaks. Times are kept
// exactly as typed ("09:00"), the wall clock of the class: no timezone, country or day order is assumed. Pure.

import type { ClassTimetable, Weekday } from '../../data/types';

export interface WeekTemplate {
  /** Days with classes. */
  days: Weekday[];
  /** How many periods a day. */
  count: number;
  /** When the first period starts, "HH:MM". */
  start: string;
  /** How long each period lasts, in minutes. */
  length: number;
  /** A break of `minutes` after period `after` (1-based). */
  breaks: { after: number; minutes: number }[];
}

export const MAX_PERIODS = 12;
const DAY_END = 24 * 60;

const toMin = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return NaN;
  const [h, min] = [Number(m[1]), Number(m[2])];
  return h < 24 && min < 60 ? h * 60 + min : NaN;
};
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** The bell times, or the one thing to fix in plain words. */
export function buildPeriods(t: Omit<WeekTemplate, 'days'>): { periods: ClassTimetable['periods'] } | { error: string } {
  const start = toMin(t.start);
  if (Number.isNaN(start)) return { error: 'Pick when the first period starts.' };
  if (!Number.isInteger(t.count) || t.count < 1 || t.count > MAX_PERIODS) return { error: `Pick between 1 and ${MAX_PERIODS} periods.` };
  if (!Number.isInteger(t.length) || t.length < 5 || t.length > 240) return { error: 'A period lasts between 5 and 240 minutes.' };
  const gap = new Map<number, number>();
  for (const b of t.breaks) {
    if (!Number.isInteger(b.after) || b.after < 1 || b.after >= t.count) return { error: 'A break goes between two periods.' };
    if (!Number.isInteger(b.minutes) || b.minutes < 1 || b.minutes > 240) return { error: 'A break lasts between 1 and 240 minutes.' };
    gap.set(b.after, (gap.get(b.after) ?? 0) + b.minutes);
  }
  const periods: ClassTimetable['periods'] = [];
  let at = start;
  for (let i = 1; i <= t.count; i++) {
    const end = at + t.length;
    if (end > DAY_END) return { error: 'The last period would end after midnight. Start earlier, or have fewer or shorter periods.' };
    periods.push({ start: hhmm(at), end: hhmm(end) });
    at = end + (gap.get(i) ?? 0);
  }
  return { periods };
}

/** An empty week on those days and bell times: every period free, ready to fill in. */
export function emptyWeek(days: Weekday[], periods: ClassTimetable['periods']): Pick<ClassTimetable, 'days' | 'periods' | 'grid'> {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  return { days: sorted, periods, grid: Object.fromEntries(sorted.map((d) => [d, periods.map(() => null)])) };
}

/** The undo toast after a change to the shared week: "Tue 2 pm is now CN for the class". */
export const slotChangeLine = (day: string, time: string, code: string | undefined) => `${day} ${time} is now ${code ?? 'free'} for the class`;
