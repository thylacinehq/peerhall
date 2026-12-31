/**
 * Which files need a look: some of their pages could not be placed for sure. Pure, so the lead card, the file's own row
 * and the tests all say the same thing.
 */
import type { NoteFile, PageTag } from './data';
import { isUnsure } from '../../placement/review';
import type { LocalFile } from '../../data/local-db';

/** Under this the reader is not sure where a page belongs. */
export const SURE = 0.7;

/** Fixes this device keeps for a shared file: the topic picked, by the first page of the range. */
export type Fixes = Record<number, string>;

export interface Look {
  /** Where the check happens: the check screen for your own copy, the page itself for a shared one. */
  to: string;
  /** "Check pages 11-12", for the file's row. */
  short: string;
  /** "11 and 12", for the lead card. */
  pages: string;
  count: number;
  placed: number;
  total: number;
  local: boolean;
}

export const unsureTag = (tags: PageTag[], fixes: Fixes) => tags.find((t) => t.conf < SURE && !fixes[t.from]);

/** "3", "3 and 4", "3 to 9", or "3, 7 and 12"; more than three separate pages are counted instead. */
export function pagesWords(pages: number[]): string {
  const [a] = pages;
  const z = pages[pages.length - 1];
  if (pages.length === 1) return `${a}`;
  if (pages.length === 2) return `${a} and ${z}`;
  if (z - a === pages.length - 1) return `${a} to ${z}`;
  if (pages.length === 3) return `${a}, ${pages[1]} and ${z}`;
  return '';
}

/**
 * `asks`: a shared file asks only when it just came in or is new to this student, so an old file nobody fixed does not
 * ask for ever. Your own copy always asks.
 */
export function lookAt(nf: NoteFile, o: { local?: LocalFile; asks: boolean; fixes: Fixes }): Look | undefined {
  const { file: f, tags } = nf;
  if (o.local) {
    const pages = o.local.pages.flatMap((x, i) => (isUnsure(x) ? [i + 1] : []));
    if (!pages.length) return undefined;
    const total = o.local.pages.length;
    return { to: `/notes/${f.id}/review`, short: pages.length === 1 ? `Check page ${pages[0]}` : `Check ${pages.length} pages`, pages: pagesWords(pages), count: pages.length, placed: total - pages.length, total, local: true };
  }
  const t = o.asks ? unsureTag(tags, o.fixes) : undefined;
  if (!t) return undefined;
  const total = f.pages ?? 1;
  const unsure = tags.filter((x) => x.conf < SURE && !o.fixes[x.from]).reduce((n, x) => n + x.to - x.from + 1, 0);
  const count = t.to - t.from + 1;
  return {
    to: `/notes/${f.id}?page=${t.from}`,
    short: count === 1 ? `Check page ${t.from}` : `Check pages ${t.from}-${t.to}`,
    pages: pagesWords(Array.from({ length: count }, (_, i) => t.from + i)),
    count,
    placed: Math.max(0, total - unsure),
    total,
    local: false,
  };
}

/** Files per subject, module and topic (`m|topic`): how many files a tap on that row lists. */
export function fileCounts(files: NoteFile[], parentOf: (id: string) => string | undefined): Map<string, number> {
  const n = new Map<string, number>();
  for (const nf of files) {
    const at = new Set<string>();
    for (const t of nf.tags) at.add(t.nodeId).add(parentOf(t.nodeId) ?? '').add(`${t.nodeId}|${t.topic}`);
    if (!nf.tags.length && nf.file.nodeId) at.add(nf.file.nodeId).add(parentOf(nf.file.nodeId) ?? '');
    for (const k of at) if (k) n.set(k, (n.get(k) ?? 0) + 1);
  }
  return n;
}
