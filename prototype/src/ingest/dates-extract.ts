/**
 * Dated rows from the text of a calendar: an academic calendar, an exam timetable, a list of holidays. Rules only, no
 * model and no network. Each line (a table row arrives as one line, see joinItems) that holds a date or a date range
 * and a few words becomes a row: "Commencement of classes 16.12.2026" -> { label, start }.
 *
 * Dates come out as calendar days (y, m, d), never as instants: the caller puts them in the class's zone. Nothing here
 * assumes a day/month order. A numeric date with a part above 12 settles the order for the whole document; with no such
 * date the caller's order (the class's, else the person's locale) is used, and the result says so.
 *
 * Read on purpose and left alone: page numbers ("Page 3/10"), a year on its own ("2026", "2026-27"), phone numbers,
 * times ("10.30 am"), and the date a circular was issued ("Dated 01.12.2026").
 */
import type { NoticeKind } from './notice';

export interface Ymd {
  y: number;
  /** 1-12 */
  m: number;
  d: number;
}

export type DayOrder = 'dmy' | 'mdy';

export interface DatedRow {
  label: string;
  start: Ymd;
  /** Last day, inclusive, for a range. */
  end?: Ymd;
  kind: NoticeKind;
  /** The line it came from. */
  line: string;
  /** No year was written next to this date: it came from a heading, an earlier date, or today. */
  yearGuessed: boolean;
}

export interface Extracted {
  rows: DatedRow[];
  order: DayOrder;
  /** 'document': a date like 16/12 settled it. 'locale': nothing in the text did, so the caller's order was used. */
  orderFrom: 'document' | 'locale';
}

export interface ExtractOpts {
  /** The order to use when the document does not settle it: the class's, else the person's locale. */
  dayFirst: boolean;
  /** The year to assume when the document names none (normally this year). */
  refYear: number;
  /** Today, so that a document with no year at all is read as the coming January and not the last one. */
  today?: Ymd;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const M = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?(?![a-z])';
const SUF = '(?:st|nd|rd|th)?';
const RS = '\\s*(?:-|\u2013|\u2014|to|till|until|through|thru)\\s*';
const Y = "(\\d{4}|'\\d{2})";
const WEEKDAY = '(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\\.?';

const monthNo = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;
const yearNo = (s: string | undefined): number | undefined => {
  if (!s) return undefined;
  const n = +s.replace("'", '');
  return s.length <= 3 ? 2000 + n : n;
};

/** A date as written, before the order and the year are known. */
interface Raw {
  /** Numeric "a/b": which is the day depends on the order. */
  a?: number;
  b?: number;
  d?: number;
  m?: number;
  y?: number;
}
interface Token {
  pos: number;
  end: number;
  from: Raw;
  to?: Raw;
}

interface Rule {
  re: RegExp;
  make: (g: RegExpExecArray) => Pick<Token, 'from' | 'to'> | null;
}

const rx = (s: string) => new RegExp(s, 'gi');
const RULES: Rule[] = [
  // 16-20 Dec 2026, 16th to 20th December
  { re: rx(`(?<![\\d./-])(\\d{1,2})${SUF}${RS}(\\d{1,2})${SUF}\\s*(?:of\\s+)?${M}(?:[,\\s-]*${Y})?(?![\\d])`), make: (g) => ({ from: { d: +g[1] }, to: { d: +g[2], m: monthNo(g[3]), y: yearNo(g[4]) } }) },
  // Dec 16-20, 2026
  { re: rx(`\\b${M}\\s+(\\d{1,2})${SUF}${RS}(\\d{1,2})${SUF}(?![\\d])(?:,?\\s*${Y})?`), make: (g) => ({ from: { d: +g[2], m: monthNo(g[1]) }, to: { d: +g[3], m: monthNo(g[1]), y: yearNo(g[4]) } }) },
  // 16th Dec 2026, 16-Dec-26 (2-digit year only with a dash or apostrophe), 16 December, 2026
  { re: rx(`(?<![\\d./-])(\\d{1,2})${SUF}\\s*(?:-|of\\s+)?\\s*${M}(?:(?:[,\\s]*${Y})|(?:-(\\d{2})))?(?![\\d])`), make: (g) => ({ from: { d: +g[1], m: monthNo(g[2]), y: yearNo(g[3] ?? g[4]) } }) },
  // December 16, 2026
  // ("may 2" with no year is the verb far more often than the month.)
  { re: rx(`\\b${M}\\s+(\\d{1,2})${SUF}(?![\\d:])(?:,?\\s*${Y})?`), make: (g) => (/^may$/i.test(g[1]) && !g[3] ? null : { from: { d: +g[2], m: monthNo(g[1]), y: yearNo(g[3]) } }) },
  // 2026-12-16
  { re: /(?<![\d./-])(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?![\d])/g, make: (g) => ({ from: { y: +g[1], m: +g[2], d: +g[3] } }) },
  // 16.12.2026, 16/12/26, 16-12-2026
  { re: /(?<![\d+./-])(\d{1,2})([./-])(\d{1,2})\2(\d{4}|\d{2})(?![\d])(?![./-]\d)/g, make: (g) => ({ from: { a: +g[1], b: +g[3], y: yearNo(g[4]) } }) },
  // 16/12 (slash only: a dot or a dash without a year is a decimal, a time or a section number)
  { re: /(?<![\d+./-])(\d{1,2})\/(\d{1,2})(?![\d/])/g, make: (g) => ({ from: { a: +g[1], b: +g[2] } }) },
];

const JOIN = /^\s*(?:-|\u2013|\u2014|to|till|until|through|thru)\s*$/i;
const PAGE_BEFORE = /\b(?:page|pg|p\.|pp\.?|no\.?|sl\.?|ref\.?)\s*$/i;
const TIME_AFTER = /^\s*(?:a\.?m\b|p\.?m\b|hrs?\b|noon\b)/i;

/** Dates on one line, in reading order, with "X to Y" joined into one range. */
function tokens(line: string): Token[] {
  const found: Token[] = [];
  const taken = (s: number, e: number) => found.some((t) => s < t.end && e > t.pos);
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    let g: RegExpExecArray | null;
    while ((g = rule.re.exec(line))) {
      const s = g.index;
      const e = s + g[0].length;
      if (taken(s, e)) continue;
      if (PAGE_BEFORE.test(line.slice(0, s)) || TIME_AFTER.test(line.slice(e))) continue;
      const t = rule.make(g);
      if (t) found.push({ pos: s, end: e, ...t });
    }
  }
  found.sort((x, y) => x.pos - y.pos);
  const out: Token[] = [];
  for (const t of found) {
    const prev = out[out.length - 1];
    if (prev && !prev.to && !t.to && JOIN.test(line.slice(prev.end, t.pos))) {
      out[out.length - 1] = { pos: prev.pos, end: t.end, from: prev.from, to: t.from };
    } else out.push(t);
  }
  return out;
}

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const valid = (x: Ymd) => x.y >= 1990 && x.y <= 2100 && x.m >= 1 && x.m <= 12 && x.d >= 1 && x.d <= daysIn(x.y, x.m);
const serial = (x: Ymd) => Date.UTC(x.y, x.m - 1, x.d) / 86_400_000;

/** Does a numeric date say which part is the day? */
function vote(r: Raw): DayOrder | null {
  if (r.a === undefined || r.b === undefined) return null;
  if (r.a > 12 && r.b <= 12) return 'dmy';
  if (r.b > 12 && r.a <= 12) return 'mdy';
  return null;
}

/** The order the document's own numeric dates show, if they agree enough to say. */
export function inferOrder(text: string): DayOrder | null {
  let dmy = 0;
  let mdy = 0;
  for (const line of text.split('\n'))
    for (const t of tokens(line))
      for (const r of [t.from, t.to]) {
        const v = r && vote(r);
        if (v === 'dmy') dmy++;
        if (v === 'mdy') mdy++;
      }
  if (dmy > mdy) return 'dmy';
  if (mdy > dmy) return 'mdy';
  return null;
}

/** Fixes the day and month of a raw date by the order; null when it cannot be read that way. */
function dm(r: Raw, order: DayOrder): { d: number; m?: number; y?: number } | null {
  if (r.a !== undefined && r.b !== undefined) {
    const [d, m] = order === 'dmy' ? [r.a, r.b] : [r.b, r.a];
    return m >= 1 && m <= 12 ? { d, m, y: r.y } : null;
  }
  return r.d !== undefined ? { d: r.d, m: r.m, y: r.y } : null;
}

const MONTH_HEAD = new RegExp(`^\\s*(?:month\\s*[:\\-]?\\s*)?${M}\\s*[-\u2013,']?\\s*(\\d{4})?\\s*((?:\\b(?:date|dates|day|days|event|events|particulars|remarks|activity|activities|programme|program)\\b[\\s|/,]*)*)$`, 'i');
const DAY_ROW = new RegExp(`^\\s*(?:${WEEKDAY}[,\\s]+)?(\\d{1,2})${SUF}(?:${RS}(\\d{1,2})${SUF})?(?![\\d./:-]?\\d)(?=[\\s|:\\-\u2013.,(])(.*)$`, 'i');
const SERIAL = /^\s*(?:(?:\d{1,3}|[ivx]{1,4}|[a-h])[.)]\s+|\d{1,3}\s+(?=\p{L}))/iu;
const WEEKDAY_RE = new RegExp(`\\(?\\b${WEEKDAY}(?![a-z])\\)?(?:\\s*(?:-|\u2013|to)\\s*\\(?\\b${WEEKDAY}(?![a-z])\\)?)?`, 'gi');
const HEADER_ONLY = /^(?:(?:sl\.?\s*no\.?|s\.?\s*no\.?|no\.?|date|dates|day|days|event|events|particulars|remarks|activity|activities|from|to|month|week)\b[\s|/,.:-]*)+$/i;
const NOT_AN_EVENT = /^(?:dated?\b|date\s+of\s+(?:issue|publication|circular)|issued\s+on|ref(?:erence)?\.?\s*no|page\b|printed\s+on|generated\s+on)/i;

/** The words of a row: the line without its dates, day names, serial number and table rules. */
function labelOf(line: string, spans: { pos: number; end: number }[]): string {
  let s = '';
  let at = 0;
  for (const t of spans) {
    s += `${line.slice(at, t.pos)} `;
    at = t.end;
  }
  s += line.slice(at);
  return s
    .replace(/[|\u2502\t]+/g, ' ')
    .replace(SERIAL, '')
    .replace(WEEKDAY_RE, ' ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^(?:\s|[-\u2013\u2014:;,.]|\b(?:on|from|to|till|w\.?e\.?f\.?)\b)+/i, '')
    .replace(/(?:\s|[-\u2013\u2014:;,]|\b(?:on|from|to|till)\b)+$/i, '')
    .trim();
}

const EXAM_DOC = /\b(?:exam(?:ination)?s?\s+(?:time\s*-?\s*table|schedule))\b/i;
const letters = (s: string) => (s.match(/\p{L}/gu) ?? []).length;

// First match wins. Registration and fees come before the exam they are for: "last date for exam registration".
const KINDS: [RegExp, NoticeKind][] = [
  [/\b(?:holiday|holidays|vacation|recess|break|closed)\b/i, 'holiday'],
  [/\b(?:registration|enrol?ment)\b/i, 'registration'],
  [/\bfees?\b/i, 'fee'],
  [/\b(?:series\s*test|internal\s*(?:test|exam|assessment)|sessional|mid[-\s]?(?:term|sem)|class\s*test|ca\s*test)\b/i, 'series-test'],
  [/\bviva\b/i, 'viva'],
  [/\blab\s*record/i, 'lab-record'],
  [/\b(?:exam|exams|examination|examinations)\b/i, 'exam'],
  [/\bassignment/i, 'assignment'],
];
export function rowKind(label: string): NoticeKind {
  for (const [re, k] of KINDS) if (re.test(label)) return k;
  return 'event';
}

/** "2026-27", "2026-2027": an academic year, which runs over a new year. Not the start of an ISO date. */
const YEAR_SPAN = /\b(20\d{2})\s*[-/\u2013]\s*(?:20)?(\d{2})(?![\d/-])/;

/**
 * Every dated row in the text. `opts.dayFirst` is used only when no date in the text settles the order.
 */
export function extractDatedRows(text: string, opts: ExtractOpts): Extracted {
  const docOrder = inferOrder(text);
  const order: DayOrder = docOrder ?? (opts.dayFirst ? 'dmy' : 'mdy');
  const firstYear = /\b(20\d{2})\b/.exec(text);
  let year = firstYear ? +firstYear[1] : opts.refYear;
  const span = YEAR_SPAN.exec(text);
  // Where the first year came from when it is not written next to a date, so the first row can still move on a year.
  let loose: 'span' | 'today' | null = span && +span[1] === year && +span[2] === (year + 1) % 100 ? 'span' : firstYear ? null : 'today';
  let month: number | undefined;
  let prev: Ymd | undefined;
  const rows: DatedRow[] = [];
  // In an exam timetable a row is a paper ("16.12.2026 FN CST301 Data Structures"): an exam even without the word.
  const examDoc = EXAM_DOC.test(text);
  const seen = new Set<string>();

  /** A day with no year written: the running year, moved on when the calendar wraps past December. */
  const place = (d: number, m: number, y: number | undefined): { at: Ymd; guessed: boolean } => {
    if (y !== undefined) return { at: { y, m, d }, guessed: false };
    // The first date of "2026-27" in January to April is in 2027; with no year anywhere, one long past is next year's.
    if (!prev && loose && ((loose === 'span' && m <= 4) || (loose === 'today' && opts.today && serial(opts.today) - serial({ y: year, m, d }) > 180))) {
      year += 1;
      loose = null;
    }
    let at = { y: year, m, d };
    if (prev && serial(at) < serial(prev) - 60) at = { y: year + 1, m, d };
    return { at, guessed: true };
  };

  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const head = MONTH_HEAD.exec(line);
    if (head) {
      month = monthNo(head[1]);
      if (head[2]) {
        year = +head[2];
        loose = null;
      } else if (prev && month < prev.m - 5) year = prev.y + 1;
      continue;
    }
    const toks = tokens(line);
    let start: Ymd | undefined;
    let end: Ymd | undefined;
    let guessed = false;
    let spans: { pos: number; end: number }[] = toks;

    if (toks.length) {
      const t = toks[0];
      const to = t.to ? dm(t.to, order) : null;
      const from = dm(t.from, order);
      if (!from) continue;
      // "16-20 Dec": the first day borrows the month (and year) of the second.
      const fm = from.m ?? to?.m;
      if (!fm) continue;
      if (to && to.m) {
        const e = place(to.d, to.m, to.y ?? from.y);
        let s = place(from.d, fm, from.y ?? to.y ?? e.at.y);
        // Dec 28 to Jan 3: the start is in the year before the end.
        if (serial(s.at) > serial(e.at)) s = { at: { ...s.at, y: s.at.y - 1 }, guessed: s.guessed };
        start = s.at;
        end = e.at;
        guessed = s.guessed && e.guessed;
      } else {
        const s = place(from.d, fm, from.y);
        start = s.at;
        guessed = s.guessed;
      }
    } else if (month) {
      // A row under a month heading: "16 Mon Series test I", "16-20 End semester exams".
      const r = DAY_ROW.exec(line);
      if (!r) continue;
      const s = place(+r[1], month, undefined);
      start = s.at;
      guessed = true;
      if (r[2]) end = { y: start.y, m: month, d: +r[2] };
      spans = [{ pos: 0, end: line.length - r[3].length }];
    } else continue;

    if (!start || !valid(start) || (end && (!valid(end) || serial(end) < serial(start)))) continue;
    if (end && serial(end) === serial(start)) end = undefined;
    const label = labelOf(line, spans);
    if (letters(label) < 3 || HEADER_ONLY.test(label) || NOT_AN_EVENT.test(label)) continue;
    if (!guessed) year = start.y;
    prev = start;
    const key = `${label.toLowerCase()}|${serial(start)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const kind = rowKind(label);
    rows.push({ label, start, ...(end ? { end } : {}), kind: examDoc && kind === 'event' ? 'exam' : kind, line, yearGuessed: guessed });
  }
  return { rows, order, orderFrom: docOrder ? 'document' : 'locale' };
}

/** Words that a calendar or a timetable uses about itself. */
const CALENDAR_CUE = /\b(?:academic\s+calendar|calendar\s+of\s+events|almanac|academic\s+schedule|time\s*-?\s*table|exam(?:ination)?\s+schedule|commencement\s+of\s+(?:classes|instruction)|last\s+(?:instructional|working)\s+day|list\s+of\s+holidays)\b/i;

/** A calendar is many dated rows, or a few with the words a calendar uses. A notice with one date is not one. */
export function looksLikeCalendar(text: string, rows: readonly DatedRow[]): boolean {
  if (rows.length >= 6) return true;
  return rows.length >= 3 && CALENDAR_CUE.test(text);
}

/** "2026-12-16", for keys and tests. */
export const ymdText = (x: Ymd) => `${x.y}-${String(x.m).padStart(2, '0')}-${String(x.d).padStart(2, '0')}`;
