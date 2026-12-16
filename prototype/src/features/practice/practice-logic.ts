// Practice: the small rules behind the session strip and the summary
// (docs/specs/apple/search-practice.md). Pure, so they are tested without a DOM.

import type { Progress } from '../../data/types';

/** How one card went. "skipped" is "I don't know": the not-sure family, so it is the only copper result. */
export type Result = 'right' | 'missed' | 'skipped';

const DAY_MS = 86400000;

/**
 * A due day in words, for when cards are really scheduled (nothing stores a due date yet, so no screen says when a
 * card comes back). "Tuesday" when it is within six days, else "5 Jan" (or "Jan 5"): the device locale decides the words and the
 * order. Never a hard-coded locale.
 */
export function returnDay(days: number, now: Date, locale?: string): string {
  const d = new Date(now.getTime() + days * DAY_MS);
  const opts: Intl.DateTimeFormatOptions = days > 6 ? { month: 'short', day: 'numeric' } : { weekday: 'long' };
  return new Intl.DateTimeFormat(locale, opts).format(d);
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
