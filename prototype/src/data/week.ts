/**
 * Pure helpers for the class week and the study heatmap. No React, so they are tested directly.
 */
import { startOfWeek, addDays, differenceInCalendarDays } from '../ui/datefmt';
import type { ClassTimetable, ID, StudyBlock, StudySession, Weekday } from './types';

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
/** Heatmap columns, Monday first. */
export const WEEK_ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export function fmtTime(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${ap}` : `${h12} ${ap}`;
}

export type PeriodState = 'past' | 'now' | 'later';
export interface PlanRow {
  index: number;
  start: string;
  end: string;
  slot: ID | null;
  state: PeriodState;
  /** Consecutive periods with the same lab are one row. */
  span: number;
}

/**
 * The line under the timetable title. A class nobody has set up yet comes back from the database with
 * no periods and an epoch placeholder for `updated`, which used to print "Last set by a classmate on 1 Jan".
 */
export function timetableStamp(tt: Pick<ClassTimetable, 'periods' | 'days' | 'updated'>, setBy: string | undefined, fmt: (iso: string) => string): string {
  const real = tt.periods.length > 0 && tt.days.length > 0 && Number.isFinite(Date.parse(tt.updated)) && Date.parse(tt.updated) > 0;
  if (!real) return 'Nobody has set the week yet. Anyone in the class can.';
  return `Last set by ${setBy ?? 'a classmate'} on ${fmt(tt.updated)}. Anyone in the class can update it. Times are your college's.`;
}

/** A day's periods, with consecutive identical labs merged into one row. */
export function dayPlan(tt: ClassTimetable, day: Weekday, now?: Date, isLab: (id: ID) => boolean = () => false): PlanRow[] {
  const cells = tt.grid[day];
  if (!cells || !tt.days.includes(day)) return [];
  const mins = now ? now.getHours() * 60 + now.getMinutes() : -1;
  const rows: PlanRow[] = [];
  cells.forEach((slot, i) => {
    const p = tt.periods[i];
    if (!p) return;
    const prev = rows[rows.length - 1];
    if (prev && slot && prev.slot === slot && isLab(slot)) {
      prev.end = p.end;
      prev.span += 1;
    } else {
      rows.push({ index: i, start: p.start, end: p.end, slot, state: 'later', span: 1 });
    }
  });
  if (now) {
    for (const r of rows) {
      r.state = mins >= toMin(r.end) ? 'past' : mins >= toMin(r.start) ? 'now' : 'later';
    }
  }
  return rows;
}

/** The next day (after `from`) that has classes, up to a week ahead. */
export function nextClassDay(tt: ClassTimetable, from: Date): { day: Weekday; inDays: number } | undefined {
  for (let i = 1; i <= 7; i++) {
    const d = addDays(from, i).getDay() as Weekday;
    if (tt.days.includes(d) && tt.grid[d]?.some(Boolean)) return { day: d, inDays: i };
  }
  return undefined;
}

// ---------- Heatmap ----------

/** Four parts of the day. Hourly cells are too sparse for about an hour of study a day. */
export const BUCKETS = [
  { id: 'morning', label: 'Morning', range: 'before 12' },
  { id: 'afternoon', label: 'Afternoon', range: '12 to 5 pm' },
  { id: 'evening', label: 'Evening', range: '5 to 9 pm' },
  { id: 'night', label: 'Night', range: '9 pm on' },
] as const;

/** Which bucket and which day a session belongs to. Before 4 am counts as the night before. */
export function placeSession(start: Date): { day: Date; bucket: number } {
  const h = start.getHours();
  if (h < 4) return { day: addDays(start, -1), bucket: 3 };
  return { day: start, bucket: h < 12 ? 0 : h < 17 ? 1 : h < 21 ? 2 : 3 };
}

export type HeatRange = 'week' | 'month';

/**
 * Minutes per [bucket][column], columns Monday to Sunday.
 * 'week' is the current week so far; 'month' is the last 28 days, added up by weekday.
 */
export function heat(sessions: StudySession[], now: Date, range: HeatRange): number[][] {
  const grid = BUCKETS.map(() => WEEK_ORDER.map(() => 0));
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  for (const s of sessions) {
    const { day, bucket } = placeSession(new Date(s.start));
    if (range === 'week') {
      const off = differenceInCalendarDays(day, weekStart);
      if (off < 0 || off > 6) continue;
    } else {
      const ago = differenceInCalendarDays(now, day);
      if (ago < 0 || ago >= 28) continue;
    }
    const col = WEEK_ORDER.indexOf(day.getDay() as Weekday);
    grid[bucket][col] += s.minutes;
  }
  return grid;
}

/** 0 for nothing, then 1 to 4 steps of a single-hue ramp, relative to the busiest cell. */
export function step(v: number, max: number) {
  if (v <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((v / max) * 4)));
}

/** One plain line about the student's own pattern. No streaks, no "you missed". */
export function heatInsight(grid: number[][]): string | undefined {
  const total = grid.flat().reduce((a, b) => a + b, 0);
  if (!total) return undefined;
  const byBucket = grid.map((row) => row.reduce((a, b) => a + b, 0));
  const topB = byBucket.indexOf(Math.max(...byBucket));
  const share = Math.round((byBucket[topB] / total) * 100);
  const row = grid[topB];
  const topDays = row
    .map((v, i) => ({ v, i }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, 2)
    .sort((a, b) => a.i - b.i)
    .map((x) => DAY_NAMES[WEEK_ORDER[x.i]] + 's');
  const when = BUCKETS[topB].label.toLowerCase();
  const days = topDays.length === 2 ? ` Most of all on ${topDays[0]} and ${topDays[1]}.` : topDays.length ? ` Most of all on ${topDays[0]}.` : '';
  return `${share}% of your minutes land in the ${when}.${days}`;
}

/** Minutes per day, Monday to today, for the current week. */
export function weekMinutes(sessions: StudySession[], now: Date): number[] {
  const g = heat(sessions, now, 'week');
  const today = WEEK_ORDER.indexOf(now.getDay() as Weekday);
  return WEEK_ORDER.slice(0, today + 1).map((_, col) => g.reduce((a, row) => a + row[col], 0));
}

/** Minutes studied on the calendar day of `now`, by the session's real start date. */
export function todayMinutes(sessions: StudySession[], now: Date) {
  return sessions.filter((s) => differenceInCalendarDays(new Date(s.start), now) === 0).reduce((a, s) => a + s.minutes, 0);
}

/** Study blocks on a given weekday, in time order. */
export const blocksOn = (blocks: StudyBlock[], day: Weekday) => blocks.filter((b) => b.day === day).sort((a, b) => toMin(a.start) - toMin(b.start));

export function endOf(b: StudyBlock) {
  const e = toMin(b.start) + b.minutes;
  return `${String(Math.floor(e / 60) % 24).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`;
}
