import { modulesOf, subjects } from '../../data/store';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';
import { IST_CTX, type DateCtx, type ResolvedDate } from '../../ingest/dates';
import { readingsOf, subjectsFromNodes, type NoticeCard, type NoticeCtx } from '../../ingest/notice';

let checked: { tz: string; known: string | undefined } | undefined;
/** A zone the runtime knows. A typo in the data must not throw inside every date read. The last answer is kept: this runs for every row drawn. */
function knownZone(tz: string | undefined): string | undefined {
  if (!tz) return undefined;
  if (checked?.tz === tz) return checked.known;
  let known: string | undefined = tz;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
  } catch {
    known = undefined;
  }
  checked = { tz, known };
  return known;
}

/**
 * How the class reads dates: its college's zone and date order (or its university's). The demo class is KTU, and so is
 * the last fallback when the college gave neither: Asia/Kolkata, day first.
 */
export function dateCtxFor(c: { timezone?: string; dateOrder?: 'dmy' | 'mdy' | 'ymd' }): DateCtx {
  return { timeZone: knownZone(c.timezone) ?? IST_CTX.timeZone, dayFirst: c.dateOrder ? c.dateOrder === 'dmy' : IST_CTX.dayFirst };
}

export const classDateCtx = (): DateCtx => (REAL ? dateCtxFor(realClass) : IST_CTX);

let ctxCache: { key: string; value: NoticeCtx } | undefined;
/** The class's subjects and modules, from the syllabus nodes, and its date rules. Built again when either changes. */
export function classCtx(): NoticeCtx {
  const subs = subjects();
  const dates = classDateCtx();
  const key = `${subs.map((s) => s.id).join()}|${dates.timeZone}|${dates.dayFirst}`;
  if (ctxCache?.key !== key) ctxCache = { key, value: { subjects: subjectsFromNodes(subs, modulesOf), dates } };
  return ctxCache.value;
}

/** The doubt about the date, if any (subject doubts and a plain missing date are not date choices). */
export function dateDoubt(card: NoticeCard) {
  return card.doubts.find((d) => d.code !== 'no-date' && d.code !== 'no-subject' && d.code !== 'multi-subject');
}

/** What the student can choose between for the date. One option means "confirm this one". */
export function dateOptions(card: NoticeCard): ResolvedDate[] {
  const d = dateDoubt(card);
  if (!d) return [];
  if (d.code === 'ambiguous') return readingsOf(card);
  if (d.code === 'multi-date') {
    const seen = new Set<string>();
    return card.dateCandidates.filter((c) => (seen.has(c.start) ? false : (seen.add(c.start), true)));
  }
  return card.due ? [card.due] : [];
}

/** The subject is in doubt and the student has to name it. */
export const needsSubject = (card: NoticeCard) => card.doubts.some((d) => d.code === 'no-subject' || d.code === 'multi-subject');
