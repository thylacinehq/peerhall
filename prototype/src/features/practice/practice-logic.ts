// Practice: the small rules behind the session strip, the summary and the review schedule
// (docs/specs/apple/search-practice.md). Pure, so they are tested without a DOM.

import type { Progress } from '../../data/types';
import { addDays, differenceInCalendarDays, parseISO } from '../../ui/datefmt';
import { localDay } from '../../ui/intl';

/** How one card went. "skipped" is "I don't know": the not-sure family, so it is the only copper result. */
export type Result = 'right' | 'missed' | 'skipped';

/** When one card is next due. `due` is the student's own calendar day (YYYY-MM-DD, local midnight, no timezone). */
export interface CardDue {
  due: string;
  /** Where the card stands on LADDER. 0 = it was just missed. */
  step: number;
  /** Missed while the student said "Sure": a confident error, so it goes to the front of the next session. */
  sureMiss?: true;
}

/**
 * Days until a card is due again, by step. Expanding intervals, roughly x2.3 each: the shape of Leitner boxes and of
 * SM-2's first steps (1, 6, then x2.5), kept to whole days a student can read. Five rungs reach five weeks, about the
 * gap between learning a module and its exam, so a card answered right four times running is not seen again before
 * then. There is no ease factor or per-card fitting: a student can be told exactly why a card is back.
 *   missed or "I don't know"  -> tomorrow, back to step 0
 *   right but "Guessing"      -> 3 days (step 1): a lucky guess is not evidence it stuck
 *   right                     -> one step up: 3, 7, 16, 35 days
 *   right before it was due   -> unchanged: an early answer says little about remembering after a gap
 */
export const LADDER = [1, 3, 7, 16, 35] as const;

const TOP = LADDER.length - 1;

/** The card's next due day after this answer. `sure` is the How sure pick: 0 Guessing, 1 Fairly, 2 Sure, null none. */
export function scheduleCard(prev: CardDue | undefined, result: Result, sure: number | null, now: Date): CardDue {
  const at = (step: number): string => localDay(addDays(now, LADDER[step]));
  if (result !== 'right') return { due: at(0), step: 0, ...(result === 'missed' && sure === 2 ? { sureMiss: true as const } : {}) };
  if (prev && differenceInCalendarDays(parseISO(prev.due), now) > 0) return { due: prev.due, step: prev.step };
  if (sure === 0) return { due: at(1), step: 1 };
  const step = prev ? Math.min(prev.step + 1, TOP) : 1;
  return { due: at(step), step };
}

/** True when the card's due day is today or has passed. */
export const isDue = (d: CardDue | undefined, now: Date): boolean => !!d && differenceInCalendarDays(parseISO(d.due), now) <= 0;

/**
 * The order a session takes its cards in: due ones first (confident misses at the very front, then the longest
 * overdue), then cards never answered, in the deck's order, then the rest by how soon they fall due.
 */
export function orderDeck<C extends { id: string }>(cards: C[], due: Record<string, CardDue>, now: Date): C[] {
  const ready = cards.filter((c) => isDue(due[c.id], now));
  const fresh = cards.filter((c) => !due[c.id]);
  const later = cards.filter((c) => due[c.id] && !isDue(due[c.id], now));
  ready.sort((a, b) => Number(!!due[b.id].sureMiss) - Number(!!due[a.id].sureMiss) || due[a.id].due.localeCompare(due[b.id].due));
  later.sort((a, b) => due[a.id].due.localeCompare(due[b.id].due));
  return [...ready, ...fresh, ...later];
}

/** How many of these cards are due today. */
export const dueCount = (cards: { id: string }[], due: Record<string, CardDue>, now: Date): number => cards.filter((c) => isDue(due[c.id], now)).length;

/**
 * A due day in words: "today", "tomorrow", "on Wednesday" within six days, else "on 5 Jan" (or "on Jan 5"). The device
 * locale decides the weekday, the month and the order. Never a hard-coded locale or timezone.
 */
export function dueWords(day: string, now: Date, locale?: string): string {
  const d = parseISO(day);
  const n = differenceInCalendarDays(d, now);
  if (n <= 0) return 'today';
  if (n === 1) return 'tomorrow';
  const opts: Intl.DateTimeFormatOptions = n > 6 ? { month: 'short', day: 'numeric' } : { weekday: 'long' };
  return `on ${new Intl.DateTimeFormat(locale, opts).format(d)}`;
}

/**
 * The summary's "when they come back" line, read from the schedule the session just wrote: when the earliest missed
 * or skipped card is due, else when the earliest right one is. Empty when nothing from the session is scheduled.
 */
export function comesBackLine(cards: { result: Result; due?: CardDue }[], now: Date, locale?: string): string {
  const dated = cards.filter((c): c is { result: Result; due: CardDue } => !!c.due);
  if (!dated.length) return '';
  const earliest = (xs: typeof dated) => xs.map((x) => x.due.due).sort()[0];
  const retry = dated.filter((c) => c.result !== 'right');
  if (retry.length) {
    const skipped = retry.filter((c) => c.result === 'skipped').length;
    const what = skipped === retry.length ? 'skipped' : skipped ? 'missed or skipped' : 'missed';
    return `${retry.length === 1 ? `The one you ${what} comes` : `The ones you ${what} come`} back ${dueWords(earliest(retry), now, locale)}.`;
  }
  const one = dated.length === 1;
  return `${one ? 'It comes' : 'These come'} back ${dueWords(earliest(dated), now, locale)} to check ${one ? 'it' : 'they'} stuck.`;
}

/** "3 done · 1 right · 1 missed · 1 skipped". Zero counts are left out, except "right", so 0 right is said plainly. */
export function summaryLine(results: Result[]): string {
  const n = (r: Result) => results.filter((x) => x === r).length;
  const parts = [`${results.length} done`, `${n('right')} right`];
  if (n('missed')) parts.push(`${n('missed')} missed`);
  if (n('skipped')) parts.push(`${n('skipped')} skipped`);
  return parts.join(' · ');
}

/**
 * "Last time: 3 of 7 right, 2 days ago" from the module's record before this session started. Undefined when the
 * module was never practised. `ago` is passed in so the words stay with the app's one relative-time helper.
 */
export function lastTimeLine(p: Progress | undefined, ago: (iso: string) => string): string | undefined {
  if (!p || !p.lastPractised) return undefined;
  const total = p.right + p.wrong;
  if (!total) return undefined;
  return `So far: ${p.right} of ${total} right, last ${ago(p.lastPractised)}`;
}

/** The summary's closing line, generated from what happened instead of one fixed sentence. */
export function summaryNote(results: Result[], moduleName: string): string {
  if (!results.length) return '';
  if (results.every((r) => r === 'right')) return `All right today on ${moduleName}.`;
  return `Go back over the ones you missed in ${moduleName} before you practise it again.`;
}

/** Keyboard: 1..n picks an option, G/F/S sets how sure. Returns what the key means, or undefined. */
export function practiceKey(key: string, options: number): { pick: number } | { sure: number } | undefined {
  const i = Number(key) - 1;
  if (Number.isInteger(i) && i >= 0 && i < options) return { pick: i };
  const s = ['g', 'f', 's'].indexOf(key.toLowerCase());
  if (s >= 0) return { sure: s };
  return undefined;
}

/** Where Close and Done go: back to where the student came from (search, home), else the module on its subject page. */
export function practiceReturn(state: unknown, subjectId: string | undefined, nodeId: string): string {
  const from = (state as { from?: unknown } | null)?.from;
  if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && !from.startsWith('/practice')) return from;
  return subjectId ? `/classroom/${subjectId}#${nodeId}` : '/today';
}
