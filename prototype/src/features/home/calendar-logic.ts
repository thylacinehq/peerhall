import type { NoticeCard, NoticeCtx, NoticeKind } from '../../ingest/notice';
import { KIND_LABEL, noticeToCard, withDue } from '../../ingest/notice';
import { offsetAt } from '../../ingest/dates';
import { localDay } from '../../ui/intl';
import type { SourceKind } from '../../data/types';

// Home's calendar (issue #11). Every date on it is one the class posted: a notice with a date. No built-in holiday
// list, no country, no zone and no date order live here; the device's locale draws the month, the notice's own
// offset decides its day.

/** What a mark means. Exam and series test are exams; things handed in are dues; holidays and the rest are other. */
export type CalKind = 'exam' | 'due' | 'other';

export interface CalItem {
  id: string;
  /** YYYY-MM-DD, the day it falls on. */
  day: string;
  /** ISO start, for ordering. */
  at: string;
  title: string;
  kind: CalKind;
  /** "Series test", "Holiday", "Assignment". */
  label: string;
  /** Subject code, when it names one subject. */
  subject?: string;
  /** The notice's own words, shown when the item is opened. */
  body?: string;
  /** Where it was forwarded from, when it was. */
  src?: SourceKind;
  /** The class notice behind it, and how many classmates brought it in. */
  cardId?: string;
  seenVia?: number;
  /** Shared wider than the class. */
  wide?: boolean;
  /** The date was read but nobody has confirmed which reading is meant. */
  unsure?: boolean;
}

const KIND_OF: Record<NoticeKind, CalKind> = {
  exam: 'exam',
  'series-test': 'exam',
  assignment: 'due',
  'lab-record': 'due',
  viva: 'due',
  registration: 'due',
  fee: 'due',
  holiday: 'other',
  'timetable-change': 'other',
  event: 'other',
  other: 'other',
};

/**
 * The day an ISO time falls on. A notice's date carries its class's offset ("2026-12-16T00:00:00+05:30"), and that
 * wall-clock day is the one the class meant, wherever the phone is. A UTC or offset-less time is read on the device.
 */
export function dayOfIso(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?([+-]\d{2}:\d{2})$/.exec(iso);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return localDay(new Date(iso));
}

/** A class notice with a date, as a calendar item. Undated notices are not on the calendar. */
export function cardItem(c: NoticeCard, codeOf: (id: string) => string | undefined): CalItem | undefined {
  if (!c.due) return undefined;
  const subj = c.subjectIds.length === 1 ? c.subjectIds[0] : c.subjectIds.length ? undefined : c.subjectId;
  return {
    id: `n-${c.id}`,
    day: dayOfIso(c.due.start),
    at: c.due.start,
    title: c.title,
    kind: KIND_OF[c.kind],
    label: KIND_LABEL[c.kind],
    subject: subj ? codeOf(subj) : undefined,
    body: c.sourceText || undefined,
    cardId: c.id,
    seenVia: c.seenVia,
    wide: !!c.layer && c.layer !== 'class',
    unsure: !!c.due.ambiguous && !c.dueConfirmed,
  };
}

/** Everything dated, de-duplicated by id, in time order. */
export function calendarItems(cards: NoticeCard[], extra: CalItem[], codeOf: (id: string) => string | undefined): CalItem[] {
  const seen = new Set<string>();
  const out: CalItem[] = [];
  for (const it of [...extra, ...cards.map((c) => cardItem(c, codeOf))]) {
    if (!it || seen.has(it.id)) continue;
    seen.add(it.id);
    out.push(it);
  }
  return out.sort(byTime);
}

const byTime = (a: CalItem, b: CalItem) => Date.parse(a.at) - Date.parse(b.at) || a.title.localeCompare(b.title);

/** Items grouped by day. */
export function byDay(items: CalItem[]): Map<string, CalItem[]> {
  const m = new Map<string, CalItem[]>();
  for (const it of items) {
    const l = m.get(it.day);
    if (l) l.push(it);
    else m.set(it.day, [it]);
  }
  return m;
}

/** YYYY-MM-DD plus n calendar days (no clock involved, so no DST surprises). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y, m - 1, d + n));
}

/** Today and the 13 days after it, soonest first. */
export function nextDays(items: CalItem[], today: string, n = 14): CalItem[] {
  const end = addDays(today, n - 1);
  return items.filter((i) => i.day >= today && i.day <= end).sort(byTime);
}

/**
 * The list beside the month: the next 14 days, led by anything that was due yesterday and is not ticked, so a missed
 * hand-in does not vanish at midnight.
 */
export function upcoming(items: CalItem[], today: string, isDone: (id: string) => boolean): CalItem[] {
  const yesterday = addDays(today, -1);
  const missed = items.filter((i) => i.kind === 'due' && i.day === yesterday && !isDone(i.id));
  return [...missed, ...nextDays(items, today)];
}

/**
 * The first day of the week where the person lives, 0 Sunday to 6 Saturday, from the locale's own week data
 * (en-US Sunday, en-GB Monday). A runtime without week data falls back to Monday, the ISO week.
 */
export function weekStart(locale?: string): number {
  try {
    const l = new Intl.Locale(locale ?? new Intl.DateTimeFormat().resolvedOptions().locale) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const info = l.getWeekInfo?.() ?? l.weekInfo;
    if (info?.firstDay) return info.firstDay % 7;
  } catch {
    /* fall through */
  }
  return 1;
}

/** One cell of the month: a day of it, or blank padding before the 1st and after the last. */
export type Cell = string | null;

/** The month's weeks, each 7 cells, starting on `firstDay` (0 Sunday). `month` is 0-11. */
export function monthGrid(year: number, month: number, firstDay: number): Cell[][] {
  const lead = (new Date(year, month, 1).getDay() - firstDay + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: Cell[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(localDay(new Date(year, month, d)));
  while (cells.length % 7) cells.push(null);
  const weeks: Cell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** The 7 weekday names in the locale, starting on `firstDay`: short to show, long for screen readers. */
export function weekdayNames(firstDay: number, locale?: string): { short: string; long: string }[] {
  const s = new Intl.DateTimeFormat(locale, { weekday: 'short' });
  const l = new Intl.DateTimeFormat(locale, { weekday: 'long' });
  // 2001-01-07 was a Sunday.
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(2001, 0, 7 + ((firstDay + i) % 7));
    return { short: s.format(d), long: l.format(d) };
  });
}

export const dateOf = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const KIND_WORD: Record<CalKind, [string, string]> = { exam: ['exam', 'exams'], due: ['due', 'dues'], other: ['other', 'others'] };

export const dayFormat = (locale?: string) => new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** "Wednesday 16 December 2026, 1 exam, 1 due" (locale date), or the date alone when nothing is on. */
export function dayAria(day: string, items: CalItem[] | undefined, locale?: string, format = dayFormat(locale)): string {
  const date = format.format(dateOf(day));
  if (!items?.length) return date;
  const counts = (['exam', 'due', 'other'] as CalKind[])
    .map((k) => [k, items.filter((i) => i.kind === k).length] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${KIND_WORD[k][n === 1 ? 0 : 1]}`);
  return `${date}, ${counts.join(', ')}`;
}

/** The mark a day shows: the most pressing kind on it. */
export function markOf(items: CalItem[] | undefined): CalKind | undefined {
  if (!items?.length) return undefined;
  return items.some((i) => i.kind === 'exam') ? 'exam' : items.some((i) => i.kind === 'due') ? 'due' : 'other';
}

/** Home leads with the composer while the class has posted nothing, and with the calendar once it has. */
export const homeLead = (noticeCount: number): 'paste' | 'calendar' => (noticeCount > 0 ? 'calendar' : 'paste');

/**
 * "Add a date" for something nobody posted (a holiday, a fest): a notice with a date, made by the same rules as a
 * pasted one and posted the same way, so a classmate adding the same thing merges into it. `day` is YYYY-MM-DD, read
 * as that day in the class's zone. The words carry the month by name, so they mean one day in every date order.
 */
export function dateNotice(what: string, day: string, ctx: NoticeCtx, now = new Date()): NoticeCard {
  const [y, m, d] = day.split('-').map(Number);
  const tz = ctx.dates?.timeZone ?? 'UTC';
  // English month names: the notice rules read English month words, whatever the device's language.
  const words = `${what.trim()} on ${d} ${new Date(y, m - 1, d).toLocaleString('en', { month: 'long' })} ${y}`;
  const due = { start: `${day}T00:00:00${offsetAt(tz, { y, m, d }, 0)}`, allDay: true, phrase: '', ambiguous: null, basis: 'explicit' as const, pos: 0 };
  return { ...withDue(noticeToCard(words, now, ctx), due, ctx), dueConfirmed: true };
}
