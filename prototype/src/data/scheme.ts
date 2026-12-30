/**
 * A syllabus scheme: one version of a university's curriculum (issue #12). Students on one scheme should not get notes
 * written for another. Scheme names come from the syllabus data (a curriculum's version label), never from a list
 * here: no university, country or year is written into this file.
 */
import { plural } from '../ui/plural';

/** A curriculum's version label as files name it: "Revised scheme" -> "Revised", "R21" -> "R21". Empty: unknown. */
export function schemeFromLabel(label?: string | null): string | undefined {
  const s = label?.replace(/\s+/g, ' ').trim().replace(/\s*\bscheme$/i, '').trim();
  return s ? s.slice(0, 40).trim() : undefined;
}

/** A file written for a scheme other than the student's own. Unknown on either side is never "other". */
export const isOtherScheme = (f: { scheme?: string }, own?: string) => !!own && !!f.scheme && f.scheme !== own;

/** "<name> scheme": the small label on a file from another scheme. */
export const schemeLabel = (s: string) => `${s} scheme`;

/**
 * Splits a list into the student's own scheme and the rest. A file with no scheme stays in `mine`: unknown is not
 * "other". With no own scheme (a class without a curriculum) nothing is held back.
 */
export function splitByScheme<T>(list: T[], schemeOf: (x: T) => string | undefined, own?: string): { mine: T[]; other: T[]; schemes: string[] } {
  const mine: T[] = [];
  const other: T[] = [];
  const schemes: string[] = [];
  for (const x of list) {
    const s = schemeOf(x);
    if (!isOtherScheme({ scheme: s }, own)) mine.push(x);
    else {
      other.push(x);
      if (s && !schemes.includes(s)) schemes.push(s);
    }
  }
  return { mine, other, schemes };
}

/** The quiet toggle's words: "2 files from the R19 scheme", or "3 files from other schemes" when there are several. */
export function otherSchemesLabel(n: number, schemes: string[]): string {
  return `${plural(n, 'file')} from ${schemes.length === 1 ? `the ${schemeLabel(schemes[0])}` : 'other schemes'}`;
}

/** What the uploader can pick: the class's own scheme first, then every other scheme the data names, then the current value. */
export function schemeChoices(own: string | undefined, known: readonly string[] = [], current?: string | null): string[] {
  const out: string[] = [];
  for (const s of [own, ...known, current ?? undefined]) if (s && !out.includes(s)) out.push(s);
  return out;
}
