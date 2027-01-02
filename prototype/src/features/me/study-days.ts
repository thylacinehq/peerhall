import { addDays, differenceInCalendarDays, startOfWeek } from '../../ui/datefmt';
import { placeSession } from '../../data/week';
import type { StudySession } from '../../data/types';

export interface StudyDay { date: Date; minutes: number; sessions: number; future: boolean }

/**
 * The last `weeks` weeks as columns, Monday first, ending with this week. Before 4 am counts as the night before,
 * the same rule as the class week. Days that have not come yet are marked, never counted as missed.
 */
export function studyWeeks(sessions: StudySession[], now: Date, weeks = 26): StudyDay[][] {
  const first = addDays(startOfWeek(now, { weekStartsOn: 1 }), -7 * (weeks - 1));
  const cols = Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d): StudyDay => {
      const date = addDays(first, w * 7 + d);
      return { date, minutes: 0, sessions: 0, future: differenceInCalendarDays(date, now) > 0 };
    }));
  for (const s of sessions) {
    const off = differenceInCalendarDays(placeSession(new Date(s.start)).day, first);
    const cell = off >= 0 ? cols[Math.floor(off / 7)]?.[off % 7] : undefined;
    if (!cell || cell.future) continue;
    cell.minutes += s.minutes;
    cell.sessions += 1;
  }
  return cols;
}

/** Which column a date falls in, or -1 when it is off the chart. */
export const weekOf = (cols: StudyDay[][], at: Date) =>
  cols.findIndex((c) => { const n = differenceInCalendarDays(at, c[0].date); return n >= 0 && n < 7; });

/**
 * The overall grade once this term is added, every term weighted the same. An estimate: a university weights by credits.
 * Undefined when nobody knows how many terms are done.
 */
export function gradeAfter(overall: number, termsDone: number | undefined, thisTerm: number): number | undefined {
  if (!termsDone || termsDone < 1) return undefined;
  return Math.round(((overall * termsDone + thisTerm) / (termsDone + 1)) * 10) / 10;
}

/** One decimal, or two when they were typed: 8.0, 8.5, 8.25. */
export const asGrade = (n: number) => n.toFixed(2).replace(/0$/, '');

/** "8.5" or "8,5" as a grade between 0 and `scale`; null when it is not one. */
export function readNumber(raw: string, max: number): number | null {
  const t = raw.trim().replace(',', '.');
  const n = Number(t);
  return t && Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}
