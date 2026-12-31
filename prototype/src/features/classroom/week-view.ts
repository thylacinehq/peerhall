// What the laptop week draws: which days get a column and on which date, and the free period worth using next. Pure.

import type { ClassTimetable, StudyBlock, Weekday } from '../../data/types';
import { toMin } from '../../data/week';
import { addDays, startOfWeek } from '../../ui/datefmt';

export interface Column {
  day: Weekday;
  date: Date;
  /** The class meets on this day. */
  classes: boolean;
}

/** The class's days, plus any day the student planned something on, in this week's order. `first`: the week's first day where they live. */
export function weekColumns(tt: Pick<ClassTimetable, 'days'>, blocks: Pick<StudyBlock, 'day'>[], now: Date, first: number): Column[] {
  const start = startOfWeek(now, { weekStartsOn: first });
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
    .map((date) => ({ day: date.getDay() as Weekday, date, classes: tt.days.includes(date.getDay() as Weekday) }))
    .filter((c) => c.classes || blocks.some((b) => b.day === c.day));
}

/** The next free period from now with nothing planned in it, up to a week ahead. A week with no classes in it yet has none: every period would be "free". */
export function nextFree(tt: ClassTimetable, blocks: Pick<StudyBlock, 'day' | 'start'>[], now: Date): { day: Weekday; period: number } | undefined {
  if (!Object.values(tt.grid).some((r) => r?.some(Boolean))) return undefined;
  const mins = now.getHours() * 60 + now.getMinutes();
  for (let ahead = 0; ahead < 7; ahead++) {
    const day = addDays(now, ahead).getDay() as Weekday;
    if (!tt.days.includes(day)) continue;
    const period = tt.periods.findIndex((p, i) => !tt.grid[day]?.[i] && (ahead > 0 || toMin(p.start) > mins) && !blocks.some((b) => b.day === day && b.start === p.start));
    if (period >= 0) return { day, period };
  }
  return undefined;
}

/** Side-by-side class days as runs, so one line of text can cross them without crossing a day that has no classes. */
export function classRuns(cols: Pick<Column, 'classes'>[]): number[] {
  const runs: number[] = [];
  cols.forEach((c, i) => {
    if (!c.classes) return;
    if (i > 0 && cols[i - 1].classes) runs[runs.length - 1]++;
    else runs.push(1);
  });
  return runs;
}

/** A row label: "9 am", and "11:15" where the minutes already say it is a time. */
export function rowTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')}` : `${h12} ${h >= 12 ? 'pm' : 'am'}`;
}
