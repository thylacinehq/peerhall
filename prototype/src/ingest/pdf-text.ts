/**
 * Page text from a PDF, done carefully: join pdf.js text items by position (not by blindly inserting a space),
 * strip footers and watermarks that repeat on most pages, then judge each page as readable text, unreadable
 * (legacy-font junk), or no text at all (a scan). Pure functions over plain data, so tests need no PDF.
 * The PDF bytes are never touched.
 */
import { isUnreadable } from './garbage';

/** The part of a pdf.js TextItem this needs. */
export interface Item {
  str: string;
  /** [a, b, c, d, e, f]: e, f is the baseline start point, d is about the font size. */
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}

/** A gap wider than this share of the font size is a word space. Start value. */
export const WORD_GAP = 0.18;
/** A baseline that moves by more than this share of the font size is a new line. Start value. */
export const LINE_JUMP = 0.5;

/** Joins text items into lines (separated by \n) and words (separated by one space), by their positions. */
export function joinItems(items: readonly Item[]): string {
  let out = '';
  let prev: Item | null = null;
  for (const it of items) {
    if (!it.str && !it.hasEOL) continue;
    if (prev) {
      const size = Math.max(Math.abs(it.transform[3]), Math.abs(prev.transform[3]), it.height, 1);
      const sameLine = Math.abs(it.transform[5] - prev.transform[5]) <= size * LINE_JUMP;
      if (!sameLine) out += '\n';
      else {
        const gap = it.transform[4] - (prev.transform[4] + prev.width);
        const spaced = /\s$/.test(out) || /^\s/.test(it.str);
        // A negative gap is kerning or an overlapping glyph: same word.
        if (gap > size * WORD_GAP && !spaced) out += ' ';
      }
    }
    out += it.str;
    if (it.hasEOL) out += '\n';
    prev = it.str ? it : prev;
  }
  return out;
}

const lineKey = (l: string) => l.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();

/** A line repeated on this share of pages is boilerplate. Start values. */
export const BOILERPLATE_SHARE = 0.6;
/** ...or on this share when it sits in the middle of the page (a watermark), which is a stricter test. */
export const WATERMARK_SHARE = 0.8;
/** Fewer pages than this and "most pages" means nothing. */
export const MIN_PAGES_FOR_BOILERPLATE = 4;
const EDGE_LINES = 3;
const MAX_LINE = 120;

/** Removes lines that repeat across the document (footers, headers, page numbers, watermarks). */
export function stripBoilerplate(pages: string[]): string[] {
  if (pages.length < MIN_PAGES_FOR_BOILERPLATE) return pages;
  const split = pages.map((p) => p.split('\n').map((l) => l.trim()));
  const edge = new Map<string, number>();
  const any = new Map<string, number>();
  for (const lines of split) {
    const nonEmpty = lines.map((l, i) => ({ l, i })).filter((x) => x.l);
    const seenEdge = new Set<string>();
    const seenAny = new Set<string>();
    nonEmpty.forEach(({ l }, n) => {
      if (l.length > MAX_LINE) return;
      const k = lineKey(l);
      if (!k) return;
      seenAny.add(k);
      if (n < EDGE_LINES || n >= nonEmpty.length - EDGE_LINES) seenEdge.add(k);
    });
    for (const k of seenEdge) edge.set(k, (edge.get(k) ?? 0) + 1);
    for (const k of seenAny) any.set(k, (any.get(k) ?? 0) + 1);
  }
  const n = pages.length;
  const drop = (k: string) => (edge.get(k) ?? 0) / n >= BOILERPLATE_SHARE || (any.get(k) ?? 0) / n >= WATERMARK_SHARE;
  return split.map((lines) => lines.filter((l) => !l || l.length > MAX_LINE || !drop(lineKey(l))).join('\n'));
}

export type PageState = 'ok' | 'unreadable' | 'no-text';

export interface PageText {
  page: number;
  /** Text after boilerplate removal, one line per \n. Empty for unreadable pages' stored copy: see `raw`. */
  text: string;
  state: PageState;
}

/** Fewer characters than this after cleaning and the page is a scan (same value as placement/text.ts). */
export const MIN_TEXT_CHARS = 20;
const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Raw joined text of every page in, a verdict per page out. */
export function judgePages(rawPages: string[]): PageText[] {
  return stripBoilerplate(rawPages).map((text, i) => {
    const page = i + 1;
    if (isUnreadable(text)) return { page, text, state: 'unreadable' as const };
    if (collapse(text).length < MIN_TEXT_CHARS) return { page, text, state: 'no-text' as const };
    return { page, text, state: 'ok' as const };
  });
}

export interface PdfMeta {
  title?: string;
  author?: string;
  creator?: string;
  producer?: string;
  /** ISO 8601 when the PDF's date parsed, else absent. */
  created?: string;
  modified?: string;
}

const clean = (v: unknown): string | undefined => {
  const s = (Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, 200) : undefined;
};

/** "D:20261201093000+05'30'" to an ISO string; undefined when it does not parse. */
export function pdfDate(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const m = /^D:(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?(\d\d)?(?:([Zz+-])(\d\d)?'?(\d\d)?'?)?/.exec(v.trim());
  if (!m) return undefined;
  const [, y, mo = '01', d = '01', h = '00', mi = '00', s = '00', sign, oh = '00', om = '00'] = m;
  const tz = !sign || sign === 'Z' || sign === 'z' ? 'Z' : `${sign}${oh}:${om}`;
  const t = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}${tz}`);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

/** Info dictionary and XMP, as the fields kept on the file record. XMP fills what Info lacks. */
export function readMeta(m: { info?: Record<string, unknown>; metadata?: { get(name: string): unknown } | null } | null | undefined): PdfMeta {
  const info = m?.info ?? {};
  const x = (k: string) => {
    try {
      return m?.metadata?.get(k);
    } catch {
      return undefined;
    }
  };
  const out: PdfMeta = {
    title: clean(info.Title) ?? clean(x('dc:title')),
    author: clean(info.Author) ?? clean(x('dc:creator')),
    creator: clean(info.Creator) ?? clean(x('xmp:creatortool')),
    producer: clean(info.Producer) ?? clean(x('pdf:producer')),
    created: pdfDate(info.CreationDate),
    modified: pdfDate(info.ModDate),
  };
  for (const k of Object.keys(out) as (keyof PdfMeta)[]) if (out[k] === undefined) delete out[k];
  return out;
}
