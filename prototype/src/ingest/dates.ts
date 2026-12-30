/**
 * Date phrases in class notices, resolved against the time the notice was RECEIVED, in the CLASS's
 * timezone and date order (a `DateCtx`).
 *
 * Pure functions. Nothing here reads the clock or the machine's timezone: every answer is computed
 * from the `received` argument and the `DateCtx` you pass, so a phone set to New York time gets the
 * same card as one in Kochi when both belong to a class in Asia/Kolkata. Only `browserDateCtx()`
 * looks at the machine, and only to fill in a class that has not said where it is.
 *
 * Rules, written down so a student can predict them (day-first shown; month-first classes swap):
 *  - Numeric dates follow the class order, day first by default for KTU. `05/06` is ambiguous (5 June
 *    or 6 May) when both parts are 12 or less and differ; it is NOT ambiguous when a weekday sits next
 *    to it that fits only one reading, or when another date in the same notice can only be read one
 *    way (like 16/12).
 *  - A date with no year is the next one on or after the day the notice arrived. A Dec notice saying
 *    `5/1` means next January. If that date only just passed (31 days or less) we assume next year but
 *    flag it, because the notice may be talking about something that already happened.
 *  - Weekdays. `Friday`, `on Friday`, `by Friday`: the next Friday after today; said on a Friday itself
 *    it is flagged (today or a week on?) and read as a week on. `this Friday`: the nearest Friday,
 *    today included. `coming Friday`: the next Friday after today, no flag. `next Friday`: the Friday of
 *    NEXT calendar week (weeks run Monday to Sunday). Said on a Wednesday that is ambiguous, because many
 *    people mean the coming Friday, so it is flagged with both readings; said on a Friday or later in the
 *    week it can only mean next week and is not flagged. Every weekday reading has basis 'weekday', which
 *    the card treats as not sure on its own.
 *  - `FN` is 9:30 am to 12:30 pm and `AN` is 1:30 pm to 4:30 pm, KTU's exam sessions.
 *  - `by EOD` is 5 pm that day, `tonight` is 8 pm that day.
 *  - A bare `h:mm` from 1:00 to 6:59 is read as pm (nobody sets a deadline at 5 in the morning).
 *  - A date range (`12-14 Dec`) is all-day: `start` and `end` are both midnight IST, of the first and
 *    the last day (both inclusive).
 */

/** Where and how a class writes dates. Comes from the class; the browser fills in when unknown. */
export interface DateCtx {
  /** IANA zone, e.g. Asia/Kolkata. Daylight saving is handled by the zone database. */
  timeZone: string;
  /** True: 05/06 is 5 June. False: 05/06 is May 6. */
  dayFirst: boolean;
}

/** The KTU demo class. */
export const IST_CTX: DateCtx = { timeZone: 'Asia/Kolkata', dayFirst: true };

/** Is day before month in this locale's short numeric date? */
export function localeDayFirst(locale?: string): boolean {
  try {
    const parts = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(new Date(2001, 10, 22));
    const day = parts.findIndex((p) => p.type === 'day');
    const month = parts.findIndex((p) => p.type === 'month');
    return day < month;
  } catch {
    return true;
  }
}

/** The machine's zone and locale order. Only for a class that has not set its own. */
export function browserDateCtx(): DateCtx {
  let timeZone = 'UTC';
  try {
    timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    /* keep UTC */
  }
  return { timeZone, dayFirst: localeDayFirst() };
}

export const IST_OFFSET_MIN = 330;
const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

/** KTU exam sessions, as minutes after midnight. */
export const SESSIONS = {
  FN: { start: 9 * 60 + 30, end: 12 * 60 + 30 },
  AN: { start: 13 * 60 + 30, end: 16 * 60 + 30 },
} as const;
export const EOD_MIN = 17 * 60;
export const TONIGHT_MIN = 20 * 60;

export type Basis = 'explicit' | 'relative' | 'weekday';

export interface ResolvedDate {
  /** ISO with the class zone's offset at that time, e.g. 2026-12-16T09:30:00+05:30. */
  start: string;
  end?: string;
  /** True when no time of day was given. Then `start` is midnight (class zone) of that day. */
  allDay: boolean;
  /** The words in the notice this came from. */
  phrase: string;
  /** Why we cannot be sure which date is meant, or null. */
  ambiguous: string | null;
  /** explicit: a written date. relative: today, tomorrow, in 3 days. weekday: inferred from a day name. */
  basis: Basis;
  /** The other readings, when ambiguous. Each has `ambiguous: null`. */
  alternatives?: ResolvedDate[];
  /** Where the phrase starts in the text. */
  pos: number;
}

interface Ymd {
  y: number;
  m: number; // 1-12
  d: number;
}

export type TimeInput = Date | number | string;
export const toMs = (t: TimeInput) => (t instanceof Date ? t.getTime() : typeof t === 'number' ? t : new Date(t).getTime());

// ---------- Calendar arithmetic (UTC fields on a clock shifted into the class's zone) ----------

const fmtCache = new Map<string, Intl.DateTimeFormat>();
const dayOffset = new Map<string, number | null>();
/** Minutes the zone is ahead of UTC at that instant. Kept per zone and UTC day; null marks a day with a clock change, read afresh each time. */
function offsetMin(tz: string, utcMs: number): number {
  const day = Math.floor(utcMs / DAY_MS);
  if (!Number.isFinite(day)) return readOffset(tz, utcMs);
  const key = `${tz}|${day}`;
  let off = dayOffset.get(key);
  if (off === undefined) {
    const start = readOffset(tz, day * DAY_MS);
    off = start === readOffset(tz, (day + 1) * DAY_MS - 1000) ? start : null;
    if (dayOffset.size >= 2000) dayOffset.clear();
    dayOffset.set(key, off);
  }
  return off ?? readOffset(tz, utcMs);
}
function readOffset(tz: string, utcMs: number): number {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    fmtCache.set(tz, f);
  }
  const g: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(utcMs))) if (p.type !== 'literal') g[p.type] = +p.value;
  const asUtc = Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute, g.second);
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / MIN_MS);
}

/** Offset string like +05:30 or -05:00 for a wall-clock time in the zone (DST-safe). */
export function offsetAt(tz: string, x: Ymd, min: number): string {
  const wall = Date.UTC(x.y, x.m - 1, x.d, 0, min);
  let off = offsetMin(tz, wall);
  off = offsetMin(tz, wall - off * MIN_MS);
  const a = Math.abs(off);
  return `${off < 0 ? '-' : '+'}${p2(Math.floor(a / 60))}:${p2(a % 60)}`;
}

export function zonedParts(t: TimeInput, tz: string) {
  const ms = toMs(t);
  const s = new Date(ms + offsetMin(tz, ms) * MIN_MS);
  return { y: s.getUTCFullYear(), m: s.getUTCMonth() + 1, d: s.getUTCDate(), dow: s.getUTCDay(), min: s.getUTCHours() * 60 + s.getUTCMinutes() };
}

/** The same moment written in a zone's own clock. The server answers in UTC, where an all-day date in Kolkata starts the day before. */
export function inZone(t: TimeInput, tz: string): string {
  const p = zonedParts(t, tz);
  return iso(p, p.min, tz);
}

export const istParts = (t: TimeInput) => zonedParts(t, IST_CTX.timeZone);

const ord = (x: Ymd) => Date.UTC(x.y, x.m - 1, x.d) / DAY_MS;
const fromOrd = (o: number): Ymd => {
  const t = new Date(o * DAY_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};
const addDays = (x: Ymd, n: number) => fromOrd(ord(x) + n);
const dowOf = (x: Ymd) => new Date(Date.UTC(x.y, x.m - 1, x.d)).getUTCDay();
const valid = (x: Ymd) => x.m >= 1 && x.m <= 12 && x.d >= 1 && x.d <= 31 && (() => {
  const t = new Date(Date.UTC(x.y, x.m - 1, x.d));
  return t.getUTCMonth() === x.m - 1 && t.getUTCDate() === x.d;
})();

const p2 = (n: number) => String(n).padStart(2, '0');
function iso(x: Ymd, min = 0, tz: string = IST_CTX.timeZone) {
  return `${x.y}-${p2(x.m)}-${p2(x.d)}T${p2(Math.floor(min / 60))}:${p2(min % 60)}:00${offsetAt(tz, x, min)}`;
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_SHORT = MONTH_NAMES.map((m) => m.slice(0, 3));

function nth(n: number) {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}
const dayLabel = (x: Ymd) => `${DAY_SHORT[dowOf(x)]} ${x.d} ${MONTH_SHORT[x.m - 1]}`;

/** Parse an ISO string with any offset back into its wall-clock parts, without a Date. */
export function wallParts(isoStr: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(isoStr);
  if (!m) throw new Error(`not a local ISO string: ${isoStr}`);
  return { y: +m[1], m: +m[2], d: +m[3], min: +m[4] * 60 + +m[5] };
}

const clock = (min: number) => {
  const h = Math.floor(min / 60);
  const mm = min % 60;
  return `${h % 12 === 0 ? 12 : h % 12}${mm ? ':' + p2(mm) : ''} ${h >= 12 ? 'pm' : 'am'}`;
};

/** "Wed 16 Dec, 9:30 am to 12:30 pm". The year is shown only when it differs from `refYear`. */
export function formatWhen(r: Pick<ResolvedDate, 'start' | 'end' | 'allDay'>, refYear?: number): string {
  const s = wallParts(r.start);
  const day = (x: { y: number; m: number; d: number }) => `${dayLabel(x)}${refYear !== undefined && x.y !== refYear ? ' ' + x.y : ''}`;
  if (r.allDay) {
    if (r.end) {
      const e = wallParts(r.end);
      if (ord(s) !== ord(e)) return `${day(s)} to ${day(e)}`;
    }
    return day(s);
  }
  const e = r.end ? wallParts(r.end) : undefined;
  if (e && ord(s) === ord(e)) return `${day(s)}, ${clock(s.min)} to ${clock(e.min)}`;
  return `${day(s)}, ${clock(s.min)}`;
}

// ---------- Scanning ----------

const MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const SUF = '(?:st|nd|rd|th)?';
const SEP = '(?:-|\\u2013|\\u2014|to|till|until)';
const monthNo = (t: string) => MONTH_SHORT.findIndex((m) => m.toLowerCase() === t.slice(0, 3).toLowerCase()) + 1;
const WEEKDAY_FULL = '(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)';
const WEEKDAY_SHORT = '(?:sun|mon|tues?|wed|thur?s?|fri|sat)';
const dayNo = (t: string) => DAY_NAMES.findIndex((n) => n.slice(0, 3).toLowerCase() === t.slice(0, 3).toLowerCase());

interface Cand {
  from: Ymd;
  to?: Ymd;
}
interface DateHit {
  s: number;
  e: number;
  cands: Cand[];
  ambiguous: string | null;
  basis: Basis;
  /** Time of day that comes with the word itself (tonight). */
  fixedMin?: number;
  /** For numeric dates: only one order fits (a part over 12), so the writer used that order. */
  plainOrder?: 'dm' | 'md';
}
interface TimeHit {
  s: number; // includes a "by"/"before" prefix
  cs: number;
  e: number;
  start: number;
  end?: number;
  deadline: boolean;
  eod?: boolean;
}

function overlaps<T extends { s: number; e: number }>(hits: T[]): T[] {
  const sorted = [...hits].sort((a, b) => a.s - b.s || b.e - b.s - (a.e - a.s));
  const out: T[] = [];
  let last = -1;
  for (const h of sorted) {
    if (h.s >= last) {
      out.push(h);
      last = h.e;
    }
  }
  return out;
}

// A number straight after one of these words is a count (module 3, lab 5), not a day. A full stop
// only counts after short abbreviations, so "OS lab. 15 Dec" still has its date. "test 16/12" and "series 5 Dec" are dates too.
const NUM_BEFORE = /(?:\b(?:modules?|mods?|units?|part|parts|questions?|assignment)\s+|\b(?:no|nos|q|ques|exp|prog|ex|ch|pg|sem)\.?\s*)$/i;
const NUM_AFTER = /^\s*(?:marks?|points?|students?|present|credits?|%|percent|hrs?|hours?|questions?)\b/i;

function yearOf(y: string | undefined): number | undefined {
  if (!y) return undefined;
  const n = +y;
  return y.length === 2 ? 2000 + n : n;
}

/** The year-less date `m`/`d`: the next one on or after `now`. Also whether it just passed this year. */
function nextOn(m: number, d: number, now: Ymd): { at: Ymd; thisYear?: Ymd } | undefined {
  for (let y = now.y; y <= now.y + 8; y++) {
    const c = { y, m, d };
    if (!valid(c)) continue;
    if (ord(c) >= ord(now)) {
      const thisYear = y > now.y && valid({ y: now.y, m, d }) ? { y: now.y, m, d } : undefined;
      return { at: c, thisYear };
    }
  }
  return undefined;
}

/** Resolve a month/day with an optional explicit year into candidates (default reading first). */
function md(m: number, d: number, year: number | undefined, now: Ymd): { cands: Cand[]; ambiguous: string | null } | undefined {
  if (year !== undefined) {
    const c = { y: year, m, d };
    return valid(c) ? { cands: [{ from: c }], ambiguous: null } : undefined;
  }
  const r = nextOn(m, d, now);
  if (!r) return undefined;
  if (r.thisYear && ord(now) - ord(r.thisYear) <= 31) {
    return {
      cands: [{ from: r.at }, { from: r.thisYear }],
      ambiguous: `${nth(d)} ${MONTH_NAMES[m - 1]} has just passed. Did you mean ${r.at.y}, or ${r.thisYear.y}?`,
    };
  }
  return { cands: [{ from: r.at }], ambiguous: null };
}

function scanDates(text: string, now: Ymd, dayFirst: boolean): DateHit[] {
  const hits: DateHit[] = [];
  const push = (h: DateHit | undefined) => h && hits.push(h);
  const nowDow = dowOf(now);

  // --- 12-14 Dec, 12 to 14 December 2026
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})${SUF}\\s*${SEP}\\s*(\\d{1,2})${SUF}\\s*(?:of\\s+)?(${MON})\\b\\.?(?:,?\\s*(\\d{4})\\b)?`, 'gi'))) {
    const mo = monthNo(m[3]);
    const a = md(mo, +m[1], m[4] ? +m[4] : undefined, now);
    const b = a && md(mo, +m[2], m[4] ? +m[4] : undefined, now);
    if (a && b && ord(b.cands[0].from) >= ord(a.cands[0].from)) push({ s: m.index!, e: m.index! + m[0].length, cands: [{ from: a.cands[0].from, to: b.cands[0].from }], ambiguous: null, basis: 'explicit' });
  }
  // --- Dec 12-14
  for (const m of text.matchAll(new RegExp(`\\b(${MON})\\b\\.?\\s*(\\d{1,2})${SUF}\\s*${SEP}\\s*(\\d{1,2})${SUF}\\b(?:,?\\s*(\\d{4})\\b)?`, 'gi'))) {
    const mo = monthNo(m[1]);
    const a = md(mo, +m[2], m[4] ? +m[4] : undefined, now);
    const b = a && md(mo, +m[3], m[4] ? +m[4] : undefined, now);
    if (a && b && ord(b.cands[0].from) >= ord(a.cands[0].from)) push({ s: m.index!, e: m.index! + m[0].length, cands: [{ from: a.cands[0].from, to: b.cands[0].from }], ambiguous: null, basis: 'explicit' });
  }
  // --- 28 Nov - 2 Dec
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})${SUF}\\s*(${MON})\\b\\.?\\s*${SEP}\\s*(\\d{1,2})${SUF}\\s*(${MON})\\b\\.?(?:,?\\s*(\\d{4})\\b)?`, 'gi'))) {
    const y = m[5] ? +m[5] : undefined;
    const a = md(monthNo(m[2]), +m[1], y, now);
    if (!a) continue;
    // The end is the first such date on or after the start (so 28 Dec - 2 Jan crosses the year).
    const endYear = y ?? a.cands[0].from.y;
    let b = { y: endYear, m: monthNo(m[4]), d: +m[3] };
    if (valid(b) && ord(b) < ord(a.cands[0].from)) b = { ...b, y: b.y + 1 };
    if (valid(b)) push({ s: m.index!, e: m.index! + m[0].length, cands: [{ from: a.cands[0].from, to: b }], ambiguous: a.ambiguous, basis: 'explicit' });
  }
  // --- 12th Dec, 12 December 2026
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})${SUF}\\s*(?:of\\s+)?(${MON})\\b\\.?(?:,?\\s*(\\d{4})\\b)?`, 'gi'))) {
    const before = text.slice(Math.max(0, m.index! - 14), m.index!);
    // "Module 2 Dec 15" counts modules; "ml assignment 5 jan" is a date. ("may" with no year is usually the verb.)
    if (NUM_BEFORE.test(before) && !m[3] && (/^may$/i.test(m[2]) || /^\s*\d{1,2}(?!\d)/.test(text.slice(m.index! + m[0].length)))) continue;
    const r = md(monthNo(m[2]), +m[1], m[3] ? +m[3] : undefined, now);
    if (r) push({ s: m.index!, e: m.index! + m[0].length, cands: r.cands, ambiguous: r.ambiguous, basis: 'explicit' });
  }
  // --- Dec 12, December 12th, 2026
  for (const m of text.matchAll(new RegExp(`\\b(${MON})\\b\\.?\\s*(\\d{1,2})${SUF}\\b(?!\\s*:|\\d)(?:,?\\s*(\\d{4})\\b)?`, 'gi'))) {
    const r = md(monthNo(m[1]), +m[2], m[3] ? +m[3] : undefined, now);
    if (r) push({ s: m.index!, e: m.index! + m[0].length, cands: r.cands, ambiguous: r.ambiguous, basis: 'explicit' });
  }
  // --- 12/12, 12/12/26, 12-12-2026, 12.12.2026
  for (const m of text.matchAll(/(?<![\d/.\-:])(\d{1,2})([/.\-])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?![\d:]|[/.\-]\d)/g)) {
    const [raw, a, sep, b, yr] = m;
    if (!yr && sep !== '/') continue; // 10.30 is a time, 12-14 is a range of something
    const s = m.index!;
    const e = s + raw.length;
    if ((!yr && NUM_BEFORE.test(text.slice(Math.max(0, s - 14), s))) || NUM_AFTER.test(text.slice(e))) continue;
    const A = +a;
    const B = +b;
    const y = yearOf(yr);
    const dm = A >= 1 && A <= 31 && B >= 1 && B <= 12 ? md(B, A, y, now) : undefined;
    const mdr = A >= 1 && A <= 12 && B >= 1 && B <= 31 ? md(A, B, y, now) : undefined;
    if (dm && mdr && A !== B) {
      // The class's order is the default reading; the other one is the alternative.
      const first = dayFirst ? { c: dm.cands[0], d: A, m: B } : { c: mdr.cands[0], d: B, m: A };
      const second = dayFirst ? { c: mdr.cands[0], d: B, m: A } : { c: dm.cands[0], d: A, m: B };
      push({
        s,
        e,
        cands: [first.c, second.c],
        ambiguous: `Is ${raw} the ${nth(first.d)} of ${MONTH_NAMES[first.m - 1]} or ${nth(second.d)} of ${MONTH_NAMES[second.m - 1]}?`,
        basis: 'explicit',
      });
    } else if (dm && !(mdr && A === B)) {
      push({ s, e, cands: dm.cands, ambiguous: dm.ambiguous, basis: 'explicit', plainOrder: 'dm' });
    } else if (mdr && !dm) {
      push({ s, e, cands: mdr.cands, ambiguous: mdr.ambiguous, basis: 'explicit', plainOrder: 'md' });
    } else if (dm) {
      // 5/5: the same either way.
      push({ s, e, cands: dm.cands, ambiguous: dm.ambiguous, basis: 'explicit' });
    }
  }
  // --- today, tomorrow, nale, in 3 days
  const rel = (re: RegExp, days: (m: RegExpExecArray) => number, fixedMin?: number) => {
    for (const m of text.matchAll(re)) {
      push({ s: m.index!, e: m.index! + m[0].length, cands: [{ from: addDays(now, days(m as RegExpExecArray)) }], ambiguous: null, basis: 'relative', fixedMin });
    }
  };
  rel(/\bday\s+after\s+(?:tomm?orro?w|tmrw|tmr|tmw|2morrow)\b|\bmattannal\b/gi, () => 2);
  rel(/\b(?:tomm?orro?w|tmrw|tmr|tmw|2morrow|naa?le)\b/gi, () => 1);
  rel(/\b(?:today|innu|aaj)\b/gi, () => 0);
  rel(/\btonight\b/gi, () => 0, TONIGHT_MIN);
  const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 };
  rel(/\b(?:in|within|after)\s+(\d{1,3}|a|an|one|two|three|four|five|six|seven|ten)\s+(day|days|week|weeks)\b/gi, (m) => {
    const n = /^\d/.test(m[1]) ? +m[1] : WORDS[m[1].toLowerCase()];
    return n * (m[2].toLowerCase().startsWith('week') ? 7 : 1);
  });

  // --- weekdays
  const wdRe = new RegExp(`\\b(?:(this|next|coming|upcoming|on|by|before|till|until)\\s+)?(${WEEKDAY_FULL}|${WEEKDAY_SHORT})\\b`, 'gi');
  for (const m of text.matchAll(wdRe)) {
    const word = m[2];
    const full = word.length >= 5 || /^(tues|thurs|thur)$/i.test(word);
    if (!full && !m[1]) continue; // "sat" and "wed" alone are ordinary words
    if (/(?:every|each|all|last|every other)\s+$/i.test(text.slice(Math.max(0, m.index! - 12), m.index!))) continue;
    if (/^['’]s\b/.test(text.slice(m.index! + m[0].length))) continue;
    const q = (m[1] ?? '').toLowerCase();
    const target = dayNo(word);
    let delta = (target - nowDow + 7) % 7;
    let ambiguous: string | null = null;
    const cands: Cand[] = [];
    const lbl = `${DAY_NAMES[target]}`;
    if (q === 'this') {
      cands.push({ from: addDays(now, delta) });
    } else if (q === 'coming' || q === 'upcoming') {
      cands.push({ from: addDays(now, delta === 0 ? 7 : delta) });
    } else if (q === 'next') {
      // Weeks run Monday to Sunday.
      const idx = (d: number) => (d + 6) % 7;
      if (idx(target) > idx(nowDow)) {
        const soon = addDays(now, delta);
        const later = addDays(now, delta + 7);
        cands.push({ from: later }, { from: soon });
        ambiguous = `Does "next ${lbl}" mean ${dayLabel(soon)} or ${dayLabel(later)}?`;
      } else {
        cands.push({ from: addDays(now, delta === 0 ? 7 : delta) });
      }
    } else {
      if (delta === 0) {
        const week = addDays(now, 7);
        cands.push({ from: week }, { from: now });
        ambiguous = `It is already ${lbl}. Does "${m[0]}" mean today or ${dayLabel(week)}?`;
      } else cands.push({ from: addDays(now, delta) });
    }
    push({ s: m.index!, e: m.index! + m[0].length, cands, ambiguous, basis: 'weekday' });
  }
  return overlaps(hits);
}

const MERID = '(am|pm|a\\.m\\.|p\\.m\\.)';
const toH24 = (h: number, mer?: string) => {
  const pm = !!mer && mer.toLowerCase().startsWith('p');
  return mer ? (h % 12) + (pm ? 12 : 0) : h;
};

function scanTimes(text: string): TimeHit[] {
  const hits: TimeHit[] = [];
  const add = (m: RegExpMatchArray, start: number, end?: number, eod = false) => {
    let s = m.index!;
    const e = s + m[0].length;
    const cs = s;
    const pre = /\b(by|before|till|until|upto|up to)\s+$/i.exec(text.slice(0, s));
    if (pre) s -= pre[0].length;
    hits.push({ s, cs, e, start, end, deadline: !!pre || eod, eod });
  };
  // 10 am - 12 pm, 10-12 am
  for (const m of text.matchAll(new RegExp(`(?<![\\d:.])(\\d{1,2})(?:[:.](\\d{2}))?\\s*${MERID}?\\s*${SEP}\\s*(\\d{1,2})(?:[:.](\\d{2}))?\\s*${MERID}(?![a-z])`, 'gi'))) {
    const endMer = m[6];
    // "10-12 am" runs to noon: a range does not end at midnight.
    const noon = +m[4] === 12 && /^a/i.test(endMer) && +m[1] < 12;
    const e = (noon ? 12 : toH24(+m[4], endMer)) * 60 + +(m[5] ?? 0);
    let s = toH24(+m[1], m[3] ?? endMer) * 60 + +(m[2] ?? 0);
    if (!m[3] && s > e) s -= 12 * 60;
    add(m, s, e);
  }
  for (const m of text.matchAll(/(?<![\d:.])(\d{1,2}):(\d{2})\s*(?:-|–|—|to|till|until)\s*(\d{1,2}):(\d{2})(?![\d:])/gi)) {
    const bare = (h: number) => (h >= 1 && h <= 6 ? h + 12 : h);
    add(m, bare(+m[1]) * 60 + +m[2], bare(+m[3]) * 60 + +m[4]);
  }
  for (const m of text.matchAll(new RegExp(`(?<![\\d:.])(\\d{1,2})(?:[:.](\\d{2}))?\\s*${MERID}(?![a-z])`, 'gi'))) {
    if (+m[1] > 12 || (m[2] !== undefined && +m[2] > 59)) continue;
    add(m, toH24(+m[1], m[3]) * 60 + +(m[2] ?? 0));
  }
  for (const m of text.matchAll(/(?<![\d:.])(\d{1,2}):(\d{2})(?![\d:])(?!\s*(?:am|pm|a\.m|p\.m))/gi)) {
    const h = +m[1];
    if (h > 23 || +m[2] > 59) continue;
    add(m, (h >= 1 && h <= 6 ? h + 12 : h) * 60 + +m[2]);
  }
  for (const m of text.matchAll(/\b(?:12\s*)?noon\b/gi)) add(m, 12 * 60);
  for (const m of text.matchAll(/\b(FN|AN)\b/g)) add(m, SESSIONS[m[1] as 'FN' | 'AN'].start, SESSIONS[m[1] as 'FN' | 'AN'].end);
  for (const m of text.matchAll(/\b(fore\s?noon|after\s?noon)\b/gi)) {
    const w = /^fore/i.test(m[1]) ? SESSIONS.FN : SESSIONS.AN;
    add(m, w.start, w.end);
  }
  for (const m of text.matchAll(/\b(?:by\s+)?(?:eod|end of (?:the )?day|cob)\b/gi)) {
    hits.push({ s: m.index!, cs: m.index!, e: m.index! + m[0].length, start: EOD_MIN, deadline: true, eod: true });
  }
  return overlaps(hits);
}

const GAP_AFTER = /^[\s,;:()\-–@]*(?:(?:at|from|on|around|between)\s*)?[\s(]*$/i;
const GAP_BEFORE = /^[\s,;:()\-–]*(?:on|of)?[\s,;:()\-–]*$/i;

/**
 * Every date in `text`, resolved against when the notice was received (in the class's zone), in reading order.
 * Times of day next to a date (10 am, FN) are folded into it. A deadline with a time but no date
 * ("before 5 pm", "by EOD") is read as today, or tomorrow if that time has already gone.
 */
export function findDates(text: string, received: TimeInput, ctx: DateCtx = browserDateCtx()): ResolvedDate[] {
  const tz = ctx.timeZone;
  const rcv = zonedParts(received, tz);
  const now: Ymd = { y: rcv.y, m: rcv.m, d: rcv.d };
  let dates = scanDates(text, now, ctx.dayFirst);

  // A weekday next to an explicit date is a hint, not a second date.
  const weekdays = dates.filter((d) => d.basis === 'weekday');
  const explicit = dates.filter((d) => d.basis !== 'weekday');
  const hint = new Map<DateHit, number>();
  const drop = new Set<DateHit>();
  for (const w of weekdays) {
    const near = explicit.find((x) => (x.s >= w.e && /^[\s,()\-–]{0,4}$/.test(text.slice(w.e, x.s))) || (x.e <= w.s && /^[\s,()\-–]{0,4}$/.test(text.slice(x.e, w.s))));
    if (near) {
      drop.add(w);
      hint.set(near, dayNo(text.slice(w.s, w.e).replace(/^(this|next|coming|upcoming|on|by|before|till|until)\s+/i, '')));
    }
  }
  dates = dates.filter((d) => !drop.has(d));

  // Context that settles a numeric ambiguity.
  // Another numeric date that can only be read one way shows which order this writer uses.
  const plains = new Set(dates.map((d) => d.plainOrder).filter(Boolean));
  const plain = plains.size === 1 ? [...plains][0] : undefined;
  for (const d of dates) {
    if (!d.ambiguous || d.basis !== 'explicit' || d.cands.length !== 2 || d.cands[0].to) continue;
    if (!/^\d{1,2}[/.\-]\d{1,2}/.test(text.slice(d.s, d.e))) continue;
    const wd = hint.get(d);
    if (wd !== undefined) {
      const fit = d.cands.filter((c) => dowOf(c.from) === wd);
      if (fit.length === 1) {
        d.cands = fit;
        d.ambiguous = null;
        continue;
      }
    }
    if (plain) {
      // cands[0] is the class order, cands[1] the other. Keep the one that matches the writer.
      const writerIsClassOrder = (plain === 'dm') === ctx.dayFirst;
      d.cands = [writerIsClassOrder ? d.cands[0] : d.cands[1]];
      d.ambiguous = null;
    }
  }

  // Join "12/12 to 14/12" into one range.
  const joined: DateHit[] = [];
  for (let i = 0; i < dates.length; i++) {
    const a = dates[i];
    const b = dates[i + 1];
    if (b && a.basis !== 'weekday' && b.basis !== 'weekday' && !a.cands[0].to && !b.cands[0].to && /^\s*(?:-|–|—|to|till|until)\s*$/i.test(text.slice(a.e, b.s)) && ord(b.cands[0].from) >= ord(a.cands[0].from)) {
      joined.push({ ...a, e: b.e, cands: [{ from: a.cands[0].from, to: b.cands[0].from }], ambiguous: a.ambiguous ?? b.ambiguous });
      i++;
    } else joined.push(a);
  }
  dates = joined;

  // Times: drop any that sit inside a date, then attach.
  const times = scanTimes(text).filter((t) => !dates.some((d) => t.cs < d.e && d.s < t.e));
  const claimed = new Map<DateHit, TimeHit>();
  const taken = new Set<TimeHit>();
  for (const d of dates) {
    if (d.cands[0].to) continue;
    const t = times.find((x) => !taken.has(x) && x.s >= d.e && x.s - d.e <= 14 && GAP_AFTER.test(text.slice(d.e, x.s)));
    if (t) {
      claimed.set(d, t);
      taken.add(t);
    }
  }
  for (const d of dates) {
    if (d.cands[0].to || claimed.has(d)) continue;
    const t = [...times].reverse().find((x) => !taken.has(x) && x.e <= d.s && d.s - x.e <= 10 && GAP_BEFORE.test(text.slice(x.e, d.s)));
    if (t) {
      claimed.set(d, t);
      taken.add(t);
    }
  }

  const out: ResolvedDate[] = [];
  const mk = (c: Cand, t: TimeHit | undefined, fixedMin: number | undefined, phrase: string, basis: Basis, pos: number): ResolvedDate => {
    if (c.to) return { start: iso(c.from, 0, tz), end: iso(c.to, 0, tz), allDay: true, phrase, ambiguous: null, basis, pos };
    const startMin = t?.start ?? fixedMin;
    if (startMin === undefined) return { start: iso(c.from, 0, tz), allDay: true, phrase, ambiguous: null, basis, pos };
    return { start: iso(c.from, startMin, tz), end: t?.end !== undefined ? iso(c.from, t.end, tz) : undefined, allDay: false, phrase, ambiguous: null, basis, pos };
  };
  for (const d of dates) {
    const t = claimed.get(d);
    const s = t ? Math.min(d.s, t.s) : d.s;
    const e = t ? Math.max(d.e, t.e) : d.e;
    const phrase = text.slice(s, e);
    const all = d.cands.map((c) => mk(c, t, d.fixedMin, phrase, d.basis, s));
    const first = all[0];
    if (d.ambiguous) {
      first.ambiguous = d.ambiguous;
      first.alternatives = all.slice(1);
    }
    out.push(first);
  }
  for (const t of times) {
    if (taken.has(t) || !t.deadline) continue;
    let day = now;
    if (!t.eod && t.start <= rcv.min) day = addDays(now, 1);
    out.push({ start: iso(day, t.start, tz), end: t.end !== undefined ? iso(day, t.end, tz) : undefined, allDay: false, phrase: text.slice(t.s, t.e), ambiguous: null, basis: 'relative', pos: t.s });
  }
  return out.sort((a, b) => a.pos - b.pos);
}

/** Resolve one phrase on its own. Returns the first date found in it, or undefined. */
export function resolvePhrase(phrase: string, received: TimeInput, ctx?: DateCtx): ResolvedDate | undefined {
  return findDates(phrase, received, ctx)[0];
}
