import { localeDayFirst } from '../../ingest/dates';

// The "Try one" chips under the notice composer. They used to be fixed KTU strings ("Series test 2 for DAA on 16/12
// FN"), which named a subject this class may not have and a date that had passed. Now they are built from the class's
// own subjects and dates a few days ahead, written the way the student writes a short date.

export interface ExampleSubject {
  code?: string;
  name: string;
}

/**
 * "16/12", "12/16" or "16.12": day and month as the locale writes them (its order and separator), in Latin digits so
 * the notice rules can read them back. `dayFirst` is the order the class reads dates in; when it differs from the
 * locale's, the class's order wins, or the example would land on another day.
 */
export function shortDate(d: Date, locale?: string, dayFirst = localeDayFirst(locale)): string {
  let sep = '/';
  try {
    const parts = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', numberingSystem: 'latn' }).formatToParts(d);
    const lit = parts.find((p) => p.type === 'literal')?.value.trim();
    if (lit && /^[/.-]$/.test(lit)) sep = lit;
  } catch {
    /* keep "/" */
  }
  const day = String(d.getDate());
  const month = String(d.getMonth() + 1);
  return dayFirst ? `${day}${sep}${month}` : `${month}${sep}${day}`;
}

const ahead = (now: Date, n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);

/** A subject's short name: its code when it has one ("DAA"), else its name. */
const short = (s: ExampleSubject) => s.code?.trim() || s.name;

/**
 * Three notices to try, about this class: a series test 3 days ahead, an assignment due in 5 and a holiday in 9.
 * Without subjects (a class whose syllabus is not loaded) the examples name none.
 */
export function tryExamples(subjects: ExampleSubject[], now: Date, opts: { locale?: string; dayFirst?: boolean } = {}): string[] {
  const at = (n: number) => shortDate(ahead(now, n), opts.locale, opts.dayFirst);
  const a = subjects[0];
  const b = subjects[1] ?? subjects[0];
  return [
    a ? `Series test for ${short(a)} on ${at(3)}, portions module 1 and 2` : `Series test on ${at(3)}, portions module 1 and 2`,
    b ? `Submit the ${short(b)} assignment by ${at(5)}` : `Submit the assignment by ${at(5)}`,
    `Holiday on ${at(9)}`,
  ];
}
