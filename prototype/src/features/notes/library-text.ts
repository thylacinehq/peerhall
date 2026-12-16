/**
 * The small words of the Notes library and the reader, kept pure so tests can pin them. Nothing here names a
 * university, a country or a date order: the board's short name comes from the syllabus data, dates from Intl.
 */
import type { KNode } from '../../data/types';
import { A_CLASSMATE } from '../../data/uploader';

/** What every byline says when the uploader is not shown (teacher slides, past papers, another class, no id). */
export { A_CLASSMATE };

/**
 * The uploader's name for a byline: the first name, or the full name when it starts with Prof or Dr. Missing,
 * blank or hidden uploaders read "a classmate". The one place a card or the reader turns an uploader into words,
 * so the rules for who may be named can change here without touching the screens. Who may be named at all is
 * decided before this: public.files_shown (real) or demoUploaderShown (demo) leave the id blank, and so this says
 * "a classmate".
 */
export function uploaderName(people: Record<string, string> | undefined, uploaderId: string | null | undefined): string {
  const full = (uploaderId ? people?.[uploaderId] : undefined)?.trim();
  if (!full) return A_CLASSMATE;
  return /^(Prof|Dr)\.?\s/.test(full) ? full : full.split(/\s+/)[0];
}

/** Same rule for a name the reader already has in hand (api.notes.get returns it as text). */
export const shownName = (full: string | null | undefined) => uploaderName(full ? { x: full } : undefined, full ? 'x' : null);

/**
 * A readable title from a file name: no `.pdf`, `-` and `_` become spaces, first letter capitalised.
 * "r-cn-m2_notes.pdf" becomes "R cn m2 notes". Never empty: falls back to the name as given.
 */
export function cleanTitle(fileName: string): string {
  const t = fileName
    .replace(/\.pdf$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t ? t[0].toUpperCase() + t.slice(1) : fileName;
}

/** The name to save: what the student typed, else the cleaned file name, always ending in .pdf. */
export function savedName(typed: string, fileName: string): string {
  const t = typed.trim().replace(/[\\/]/g, '-').replace(/\.pdf$/i, '');
  return `${t || cleanTitle(fileName)}.pdf`;
}

/** The board's short name ("the syllabus" when the data has none), for "All {board}" and "Placed on the {board} syllabus". */
export function boardShort(nodes: Pick<KNode, 'kind' | 'code'>[]): string | null {
  return nodes.find((n) => n.kind === 'board')?.code ?? null;
}

export type CircleId = 'class' | 'college' | 'ktu';

/** The circle names. The widest one is named from the data, never a literal board. */
export function circleLabel(c: CircleId, board: string | null): string {
  if (c === 'class') return 'Your class';
  if (c === 'college') return 'Your college';
  return board ? `All ${board}` : 'Everyone on your syllabus';
}

/** "in your class", "in your college", "anywhere on KTU": the end of an empty-state sentence. */
export function circleWhere(c: CircleId, board: string | null): string {
  if (c === 'class') return 'in your class';
  if (c === 'college') return 'in your college';
  return board ? `anywhere on ${board}` : 'anywhere on your syllabus';
}

/** A file is new when it arrived after the last visit to Notes. No last visit: nothing is new (first run is all new). */
export function isNewSince(at: string | undefined, lastVisit: string | null): boolean {
  if (!at || !lastVisit) return false;
  const a = Date.parse(at);
  const v = Date.parse(lastVisit);
  return Number.isFinite(a) && Number.isFinite(v) && a > v;
}

/** "DAA M4, CN M4 and 4 more": at most two named, the rest counted. */
export function namedList(names: string[], show = 2): string {
  if (names.length <= show) return names.length === 2 ? `${names[0]} and ${names[1]}` : names.join(', ');
  return `${names.slice(0, show).join(', ')} and ${names.length - show} more`;
}

/** A module chip's label in the reader's fix panel: "M1 Analysis of algo…" rather than a bare "M1". */
export function moduleChip(code: string | undefined, name: string, max = 18): string {
  const n = name.length > max ? `${name.slice(0, max - 1).trimEnd()}…` : name;
  return code ? `${code} ${n}` : n;
}

/** The reader's line for a file with no placed pages: it still sits under the subject it was filed under. */
export function unplacedLine(subjectCode: string | undefined): string {
  return subjectCode ? `No page is placed on a module yet. The file is filed under ${subjectCode}.` : 'No page is placed on the syllabus yet.';
}

/**
 * "Just came in" for a real class, which has no intake log: the files that arrived since the last visit, newest
 * first, leaving out the person's own uploads. Each is already read (`read` = its pages), so nothing pretends to be
 * reading. Empty on a first visit, where everything would be "new".
 */
export function arrivalsSince(
  files: readonly { id: string; at?: string; title: string; pages?: number; uploaderId?: string | null }[],
  lastVisit: string | null,
  me: string | undefined,
  max = 6,
): { fileId: string; at: string; copies: number; arrivedAs: string; read: number }[] {
  return files
    .filter((f) => isNewSince(f.at, lastVisit) && !(me && f.uploaderId === me))
    .sort((a, b) => Date.parse(b.at!) - Date.parse(a.at!))
    .slice(0, max)
    .map((f) => ({ fileId: f.id, at: f.at!, copies: 1, arrivedAs: f.title, read: f.pages ?? 1 }));
}
