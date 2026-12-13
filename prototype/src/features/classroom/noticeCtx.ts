import { modulesOf, subjects } from '../../data/store';
import { IST_CTX, type DateCtx, type ResolvedDate } from '../../ingest/dates';
import { readingsOf, subjectsFromNodes, type NoticeCard, type NoticeCtx } from '../../ingest/notice';

/** The demo class is KTU: Asia/Kolkata, day first. A real class carries its own. */
export const classDateCtx = (): DateCtx => IST_CTX;

let ctxCache: NoticeCtx | undefined;
/** The class's subjects and modules, from the syllabus nodes. Built once. */
export function classCtx(): NoticeCtx {
  return (ctxCache ??= { subjects: subjectsFromNodes(subjects(), modulesOf), dates: classDateCtx() });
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
