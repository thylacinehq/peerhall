// Home's pure rules (docs/specs/apple/home-today.md). No React here, so each rule has a test.
import { localDay, timeOfDay } from '../../ui/intl';
import { differenceInCalendarDays } from '../../ui/datefmt';

// ---------- A1/A2: greeting ----------

/**
 * "Good morning, Aditi" by day; "Still up, Aditi?" from 23:00 to 04:59, with a nudge toward sleep.
 * Device clock only. The late window is the shared one in ui/intl (00-system conflict 11).
 */
export function homeGreeting(hour: number, first?: string): { title: string; late: boolean } {
  const part = timeOfDay(hour);
  const who = first ? `, ${first}` : '';
  if (part === 'late') return { title: `Still up${who}?`, late: true };
  return { title: `Good ${part}${who}`, late: false };
}

export const LATE_LINE = '15 minutes, then sleep counts as revision.';

// ---------- A3: the stat strip ----------

export interface Stat {
  value: string;
  sub: string;
  /** The number a count-up runs to, when the value is a plain count. */
  n?: number;
}

/** Exam countdown. The night before it says "Tomorrow", not "1 days". */
export function examStat(days: number, examName: string, startsLabel: string): Stat {
  if (days <= 0) return { value: 'Today', sub: `${examName} starts` };
  if (days === 1) return { value: 'Tomorrow', sub: `${examName} starts` };
  return { value: `${days} days`, sub: `from ${startsLabel}`, n: days };
}

/**
 * Studied this week. A zero on Monday reads as failure, so it says "New week" instead; a zero later in the week
 * says plainly that nothing is logged yet. The week starts Monday, like weekMinutes in data/week.
 */
export function studiedStat(mins: number | undefined, status: 'loading' | 'ready' | 'error', now: Date): Stat {
  if (status === 'error') return { value: '-', sub: 'could not load' };
  if (mins === undefined) return { value: '', sub: 'this week' };
  if (mins === 0) return { value: '-', sub: now.getDay() === 1 ? 'New week' : 'Nothing yet this week' };
  return { value: `${Math.floor(mins / 60)}h ${mins % 60}m`, sub: 'this week' };
}

/** Count-ups run on the first Home visit of the local day only, never on back-navigation (00-system section 1). */
// One key holding the day, not one key per day, so it never piles up. `peerhall-` so wipeThisDevice() removes it.
export const COUNT_KEY = 'peerhall-home-counted';

export function firstVisitToday(store: Pick<Storage, 'getItem' | 'setItem'> | null, now: Date): boolean {
  if (!store) return false;
  try {
    const day = localDay(now);
    if (store.getItem(COUNT_KEY) === day) return false;
    store.setItem(COUNT_KEY, day);
    return true;
  } catch {
    return false;
  }
}

/** The value at time t (0..1) of a count-up to n: integer steps, ease-out, never above n. */
export function countAt(n: number, t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return Math.min(n, Math.round(n * (1 - (1 - c) ** 3)));
}

// ---------- C: the one next step ----------

export type HeroMode = 'exam-eve' | 'daily' | 'guide' | 'rest';

/** C1, the eyebrow over the hero's one action. */
export function heroEyebrow(mode: HeroMode, examDays: number | undefined, done = false): string {
  if (mode === 'exam-eve') return examDays !== undefined && examDays <= 0 ? 'Exam today' : 'Exam tomorrow';
  if (mode === 'rest' || done) return 'Done for today';
  return 'For today';
}

/** Exam eve: an exam starts today or tomorrow. Then nothing else on Home matters as much. */
export const isExamEve = (examDays: number | undefined) => examDays !== undefined && examDays >= 0 && examDays <= 1;

/** The line under "Something else" after it is pressed: proof that the press did something. */
export function somethingElseLine(presses: number): string | undefined {
  if (presses === 1) return 'Here is something lighter.';
  if (presses >= 2) return 'Rest counts too. Back tomorrow.';
  return undefined;
}

// ---------- Resume ----------

export interface LastRead {
  fileId: string;
  page: number;
  at: string;
}

export interface Resume {
  fileId: string;
  page: number;
  title: string;
}

/** The newest file opened in the last 24 hours and not read to its last page. Stays on this device. */
export function pickResume(
  lastRead: Record<string, LastRead>,
  files: { id: string; title: string; pages?: number }[],
  now: Date,
): Resume | undefined {
  const byId = new Map(files.map((f) => [f.id, f]));
  const fresh = Object.values(lastRead)
    .filter((r) => {
      const age = now.getTime() - Date.parse(r.at);
      return age >= 0 && age <= 24 * 60 * 60 * 1000;
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  for (const r of fresh) {
    const f = byId.get(r.fileId);
    if (!f) continue;
    if (f.pages !== undefined && r.page >= f.pages) continue;
    return { fileId: f.id, page: r.page, title: f.title.replace(/\.pdf$/i, '') };
  }
  return undefined;
}

// ---------- C6 and DaysRing: arcs ----------

/**
 * An arc's dash for a share 0..1 of a circle of length L. At 0 there is no arc at all: a round cap on a zero-length
 * dash draws a dot, which read as "started" when nothing was.
 */
export function arc(pct: number, L: number): { draw: boolean; dash: string; cap: 'round' | 'butt' } {
  const p = Math.min(1, Math.max(0, pct));
  if (p === 0) return { draw: false, dash: `0 ${L}`, cap: 'butt' };
  return { draw: true, dash: `${L * p} ${L}`, cap: p >= 1 ? 'butt' : 'round' };
}

/** DaysRing for a deadline: how full, and what it says. */
export function daysRing(left: number, done: boolean): { pct: number; label: string; late: boolean } {
  if (done) return { pct: 1, label: '', late: false };
  if (left < 0) return { pct: 1, label: 'late', late: true };
  if (left === 0) return { pct: 1, label: 'today', late: false };
  return { pct: Math.max(0.08, 1 - left / 7), label: String(left), late: false };
}

// ---------- D2: coming up ----------

/**
 * "Due this week": of the Coming up rows (the same list, from the class's dated notices and deadlines), the ones not
 * done that fall today or within the next 7 calendar days. One source, so the number and the list agree.
 */
export function dueThisWeek(rows: { id: string; due: string }[], done: Record<string, boolean>, now: Date): number {
  return rows.filter((r) => {
    if (done[r.id]) return false;
    const d = differenceInCalendarDays(new Date(r.due), now);
    return d >= 0 && d <= 7;
  }).length;
}

/**
 * Date order, with done rows sunk to the bottom (still in date order among themselves). Rows in `holding` stay where
 * they were for the settle beat, so a tick does not yank the row out from under the pointer.
 */
export function sortComingUp<T extends { id: string; due: string }>(rows: T[], done: Record<string, boolean>, holding: ReadonlySet<string> = new Set()): T[] {
  const byDate = [...rows].sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
  const sunk = (r: T) => !!done[r.id] && !holding.has(r.id);
  return [...byDate.filter((r) => !sunk(r)), ...byDate.filter(sunk)];
}

// ---------- D: the grid ----------

export type GridTile = 'shelf' | 'comingUp' | 'ready' | 'subjects' | 'today';

const WIDE: ReadonlySet<GridTile> = new Set(['shelf', 'ready', 'subjects']);

/**
 * The 2-column grid (1.65fr | 1fr) never leaves an empty cell. When the count is odd, the first wide tile (Read next,
 * readiness, subjects) takes a whole row at the top; the rest pair up in reading order, the wide one of each pair in
 * the wide column. Returns the laptop order, each tile with whether it spans both columns.
 */
export function gridPlan(present: GridTile[]): { tile: GridTile; span: boolean }[] {
  const order: GridTile[] = ['shelf', 'comingUp', 'ready', 'subjects', 'today'];
  let list = order.filter((t) => present.includes(t));
  const out: { tile: GridTile; span: boolean }[] = [];
  if (list.length % 2 === 1) {
    const lone = list.find((t) => WIDE.has(t)) ?? list[0];
    out.push({ tile: lone, span: true });
    list = list.filter((t) => t !== lone);
  }
  for (let i = 0; i < list.length; i += 2) {
    const pair = [list[i], list[i + 1]];
    if (!WIDE.has(pair[0]) && WIDE.has(pair[1])) pair.reverse();
    out.push(...pair.map((tile) => ({ tile, span: false })));
  }
  return out;
}

// ---------- D4: today's classes ----------

/** How far through the current period we are, 0..1, from "HH:MM" bounds and the minutes since midnight. */
export function periodProgress(start: string, end: string, nowMin: number): number {
  const m = (s: string) => {
    const [h, mm] = s.split(':').map(Number);
    return h * 60 + (mm || 0);
  };
  const a = m(start);
  const b = m(end);
  if (b <= a) return 0;
  return Math.min(1, Math.max(0, (nowMin - a) / (b - a)));
}

// ---------- D5: asked you ----------

export const ANSWER_MIN = 4;
export const answerHint = (text: string) => (text.trim().length < ANSWER_MIN ? 'A bit more, so it helps.' : undefined);

// ---------- Fallback hero (signed in, nothing else to say) ----------

export interface Fallback {
  kind: 'file' | 'notice' | 'period' | 'calm';
  eyebrow: string;
  title: string;
  reason: string;
  cta?: { label: string; to: string };
}

/**
 * When Home has no guide, no daily suggestion and nothing to resume, it still says one true thing: the newest file or
 * notice a classmate added since the last visit, else the next class today, else a calm line. Never someone else's
 * stand-in, never the student's own upload as "new".
 */
export function pickFallback(i: {
  since?: string;
  me?: string | null;
  files: { id: string; title: string; at: string; uploaderId?: string }[];
  notices: { id: string; title: string; receivedAt: string; postedByMe?: boolean }[];
  next?: { code: string; name: string; clock: string; now: boolean };
}): Fallback {
  const since = i.since ? Date.parse(i.since) : NaN;
  if (Number.isFinite(since)) {
    const file = i.files.filter((f) => f.uploaderId !== i.me && Date.parse(f.at) > since).sort((a, b) => b.at.localeCompare(a.at))[0];
    const notice = i.notices.filter((n) => !n.postedByMe && Date.parse(n.receivedAt) > since).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))[0];
    if (file && (!notice || Date.parse(file.at) >= Date.parse(notice.receivedAt)))
      return { kind: 'file', eyebrow: 'New since your last visit', title: file.title, reason: 'A classmate added it to your class notes.', cta: { label: 'Open it', to: `/notes/${file.id}` } };
    if (notice) return { kind: 'notice', eyebrow: 'New since your last visit', title: notice.title, reason: 'Posted in your class.', cta: { label: 'See notices', to: '/classroom' } };
  }
  if (i.next)
    return i.next.now
      ? { kind: 'period', eyebrow: 'Now', title: `${i.next.code}, until ${i.next.clock}`, reason: i.next.name, cta: { label: 'See the week', to: '/classroom/timetable' } }
      : { kind: 'period', eyebrow: 'Next class', title: `${i.next.code} at ${i.next.clock}`, reason: i.next.name, cta: { label: 'See the week', to: '/classroom/timetable' } };
  return { kind: 'calm', eyebrow: 'Today', title: 'All caught up.', reason: 'Nothing new from your class since your last visit.' };
}
