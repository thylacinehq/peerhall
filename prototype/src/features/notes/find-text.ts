/**
 * Find in this PDF: plain substring search over the text of each page, case ignored. Pure, so tests need no PDF.
 * The text comes from the open document (pdf.js getTextContent joined by ingest/pdf-text joinItems), the same
 * source the build-time page index and the upload path use, so no second index is kept.
 */

export interface Match {
  /** 1-based page number. */
  page: number;
  /** Where the match starts in the page's flattened text. */
  at: number;
  /** A short piece of the line around the match: before, the match itself, after. */
  before: string;
  hit: string;
  after: string;
}

/** More than this and the count reads "1000+": nobody steps through a thousand hits. */
export const MAX_MATCHES = 1000;

/** Line breaks and runs of spaces become one space, so a phrase split across two lines is still found. */
export const flatten = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();

/** Pages with no text at all: scans or photos. pdf.js gives them an empty string. */
export function scannedPages(pages: ReadonlyArray<string | null | undefined>): number {
  return pages.reduce((n, t) => n + (t && t.trim() ? 0 : 1), 0);
}

/** Cuts `width` characters each side of the match, at word edges, with an ellipsis where text was dropped. */
function around(text: string, at: number, len: number, width: number) {
  let s = Math.max(0, at - width);
  if (s > 0) {
    const sp = text.indexOf(' ', s);
    s = sp >= 0 && sp < at ? sp + 1 : s;
  }
  let e = Math.min(text.length, at + len + width);
  if (e < text.length) {
    const sp = text.lastIndexOf(' ', e);
    e = sp > at + len ? sp : e;
  }
  return {
    before: `${s > 0 ? '…' : ''}${text.slice(s, at)}`,
    hit: text.slice(at, at + len),
    after: `${text.slice(at + len, e)}${e < text.length ? '…' : ''}`,
  };
}

/** Every place `query` appears, page by page and left to right. Blank queries find nothing. */
export function findMatches(pages: ReadonlyArray<string | null | undefined>, query: string, width = 40): Match[] {
  const q = flatten(query).toLowerCase();
  const out: Match[] = [];
  if (!q) return out;
  for (let i = 0; i < pages.length && out.length < MAX_MATCHES; i++) {
    const text = flatten(pages[i] ?? '');
    const low = text.toLowerCase();
    // A few letters change length when lowercased (Turkish dotted I); then the snippet is cut from the folded copy.
    const src = low.length === text.length ? text : low;
    for (let at = low.indexOf(q); at >= 0 && out.length < MAX_MATCHES; at = low.indexOf(q, at + q.length)) {
      out.push({ page: i + 1, at, ...around(src, at, q.length, width) });
    }
  }
  return out;
}

/** The first match on or after `page`, so a search starts where you are reading. Wraps to the first match. */
export function firstFrom(matches: ReadonlyArray<Pick<Match, 'page'>>, page: number): number {
  if (!matches.length) return -1;
  const i = matches.findIndex((m) => m.page >= page);
  return i >= 0 ? i : 0;
}

/** The next (1) or previous (-1) match, wrapping at both ends. */
export function stepMatch(i: number, count: number, dir: 1 | -1): number {
  if (count <= 0) return -1;
  if (i < 0) return dir > 0 ? 0 : count - 1;
  return (((i + dir) % count) + count) % count;
}

/** "3 of 12", "No matches", or "1 of 1000+" with Intl digits. */
export function countLabel(i: number, count: number, locale?: string): string {
  if (count <= 0) return 'No matches';
  const nf = new Intl.NumberFormat(locale);
  const total = count >= MAX_MATCHES ? `${nf.format(MAX_MATCHES)}+` : nf.format(count);
  return `${nf.format(Math.max(0, i) + 1)} of ${total}`;
}

/** The honest note about pages the search cannot see, or null when every page has text. */
export function scannedNote(n: number, total: number, locale?: string): string | null {
  if (n <= 0) return null;
  const nf = new Intl.NumberFormat(locale);
  if (n >= total) return 'No searchable text in this file (scanned pages)';
  return `No searchable text on ${nf.format(n)} ${n === 1 ? 'page' : 'pages'} (scanned)`;
}
