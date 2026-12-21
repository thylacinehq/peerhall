/**
 * "What to read next": at most three page ranges for this student, scored by one pure function, each with a
 * plain reason. It is the generalisation of the daily suggestion's `openNotes` candidate in reveal.ts: that one
 * picks a module, this picks the module and the pages (see `shelfTop` on reveal's Content).
 *
 *   score = need(module) x quality x kind fit x scope x (1 + popularity)
 *   need  = 0.5 x urgency (is the module in the next exam's portion, and how soon)
 *         + 0.3 x weakness (the student's own practice, at least 3 answers before calling anything weak)
 *         + 0.2 x unopened (in the portion and not opened for 14 days)
 *         + BASE_NEED when the module belongs to the student's current subjects, so the shelf has something to
 *           offer before any exam date or practice exists (without it nothing ever cleared NEED_MIN)
 *
 * Privacy (research 2026-12-14, section 4): the weakness and unopened terms use the student's own data and are
 * switched on only by the `personalise` consent; without it the shelf runs on the exam portion and date alone.
 * Class counts ("kept by 9") are used only at 5 or more in a class of at least 8, and popularity can add at
 * most 15% to a score. No marks, attendance or other student's data goes in. Runs on the device.
 *
 * Weights and thresholds are hand-set starting values, to be tuned on the judged set and the student interviews.
 */
import { aggregateShown } from './legal-rules';
import { DAY_MS, type Content } from './reveal';
import type { Form, Role } from './tags';

export type ShelfScope = 'class' | 'college' | 'syllabus';
export type ShelfConfidence = 'checked' | 'high' | 'medium' | 'low';

export interface Candidate {
  fileId: string;
  title: string;
  /** The page range, from the file's placements. */
  from: number;
  to: number;
  moduleId: string;
  /** "DAA Module 3" */
  moduleLabel: string;
  role: Role;
  form?: Form;
  /** Curriculum version: a scheme name from the syllabus data. */
  scheme?: string;
  confidence: ShelfConfidence;
  /** 0 to 1, how much of it can be read. */
  legibility: number;
  /** The uploader's track record, 0.8 to 1.2. 1 when unknown. */
  trust?: number;
  scope: ShelfScope;
  /** Files with the same fingerprint share a key; only the best of them is shown. */
  dupKey?: string;
  /** How many in the student's class kept it / said it helped. Used only at COUNT_MIN or more, in a class of K_CLASS or more. */
  kept?: number;
  helpful?: number;
  takenDown?: boolean;
}

export interface ShelfInput {
  now: Date;
  candidates: Candidate[];
  /** The next exam, how far away it is and the module ids it covers. Absent when no date is known. */
  exam?: { name: string; daysLeft: number; portion: string[] };
  /** The student's own answers per module id. Read only with `personalise`. */
  practice: Record<string, { right: number; wrong: number }>;
  /** Last opened: a file id, or `node:<moduleId>`. Read only with `personalise`. */
  openedAt: Record<string, string>;
  personalise: boolean;
  /** The student's own curriculum version. A file for another version is left out. */
  scheme?: string;
  /** Module ids of the student's current subjects. Each gets BASE_NEED. Absent: no base need. */
  current?: string[];
  /** People in the student's class, for the k rule on counts. */
  classSize: number;
  max?: number;
}

export interface Pick {
  candidate: Candidate;
  score: number;
  slot: 'need' | 'explore';
  /** At most two plain sentences. */
  reasons: string[];
}

export const SHELF_MAX = 3;
/** A module needs at least this much `need` to be worth a place. About four weeks out, with no other signal. */
export const NEED_MIN = 0.1;
/** What every module of the current subjects needs with no other signal: just enough to clear NEED_MIN. */
export const BASE_NEED = 0.12;
export const MIN_ATTEMPTS = 3;
export const UNOPENED_DAYS = 14;
/** Within this many days of the exam, papers and solutions beat notes. */
export const NEAR_EXAM_DAYS = 7;
/** Popularity can lift a score by at most this share. */
export const POP_CAP = 0.15;
/** Exploration picks only items at least this good. */
export const EXPLORE_QUALITY = 0.9;
/** No more than this many from one module or one role in three. */
export const PER_MODULE = 2;
export const PER_ROLE = 2;
/** Below this legibility a file is not recommended. */
export const MIN_LEGIBILITY = 0.3;

const CONF: Record<ShelfConfidence, number> = { checked: 1, high: 0.9, medium: 0.6, low: 0 };
const SCOPE: Record<ShelfScope, number> = { class: 1, college: 0.85, syllabus: 0.7 };

type Fit = Partial<Record<Role, number>>;
const NEAR: Fit = { paper: 1.2, solutions: 1.2, notes: 1, textbook: 0.7, lab: 0.6, assignment: 0.7 };
const EARLY: Fit = { notes: 1.1, textbook: 0.8, paper: 0.9, solutions: 0.9, lab: 0.7, assignment: 0.7 };
/** Not study material: never on the shelf. */
const NEVER: Role[] = ['notice', 'syllabus'];

export interface Need {
  urgency: number;
  weakness: number;
  unopened: number;
  need: number;
  /** The student's own accuracy on the module, or null with fewer than MIN_ATTEMPTS answers or without consent. */
  accuracy: number | null;
  inPortion: boolean;
}

export function needOf(moduleId: string, input: ShelfInput): Need {
  const inPortion = !!input.exam && input.exam.portion.includes(moduleId);
  const urgency = inPortion && input.exam ? 1 / (1 + Math.max(0, input.exam.daysLeft) / NEAR_EXAM_DAYS) : 0;
  const p = input.personalise ? input.practice[moduleId] : undefined;
  const attempts = p ? p.right + p.wrong : 0;
  const accuracy = p && attempts >= MIN_ATTEMPTS ? p.right / attempts : null;
  const weakness = !input.personalise ? 0 : p && attempts >= MIN_ATTEMPTS ? 1 - (p.right + 1.2) / (attempts + 2) : 0.3;
  const last = input.personalise ? input.openedAt[`node:${moduleId}`] : undefined;
  const stale = !last || input.now.getTime() - Date.parse(last) > UNOPENED_DAYS * DAY_MS;
  const unopened = input.personalise && inPortion && stale ? 1 : 0;
  const base = input.current?.includes(moduleId) ? BASE_NEED : 0;
  return { urgency, weakness, unopened, need: 0.5 * urgency + 0.3 * weakness + 0.2 * unopened + base, accuracy, inPortion };
}

export const qualityOf = (c: Candidate) => CONF[c.confidence] * Math.min(1, Math.max(0, c.legibility)) * Math.min(1.2, Math.max(0.8, c.trust ?? 1));

function kindFit(c: Candidate, input: ShelfInput, n: Need): number {
  const near = !!input.exam && input.exam.daysLeft <= NEAR_EXAM_DAYS && n.inPortion;
  const base = (near ? NEAR : EARLY)[c.role] ?? 0.7;
  const form = c.form === 'slides' && !near ? 1 : c.form === 'slides' ? 0.9 : 1;
  // A module the student is weak on is helped most by worked solutions.
  const weak = n.accuracy !== null && n.accuracy < 0.6 && c.role === 'solutions' ? 1.1 : 1;
  return base * form * weak;
}

/** 0 to POP_CAP. Needs enough classmates to be an aggregate at all. */
export function popularity(c: Candidate, classSize: number): number {
  const n = Math.max(c.helpful ?? 0, c.kept ?? 0);
  if (!aggregateShown(n, classSize)) return 0;
  return (POP_CAP * Math.min(Math.log2(1 + n), 3)) / 3;
}

export function eligible(c: Candidate, input: ShelfInput): boolean {
  if (c.takenDown || c.confidence === 'low' || NEVER.includes(c.role)) return false;
  if (c.legibility < MIN_LEGIBILITY) return false;
  // The wrong curriculum version is the most harmful miss: never recommended.
  if (input.scheme && c.scheme && c.scheme !== input.scheme) return false;
  return true;
}

export function scoreOf(c: Candidate, input: ShelfInput): { score: number; need: Need } {
  const need = needOf(c.moduleId, input);
  const score = need.need * qualityOf(c) * kindFit(c, input, need) * SCOPE[c.scope] * (1 + popularity(c, input.classSize));
  return { score, need };
}

/** "today", "tomorrow", "in 6 days". */
export const daysPhrase = (d: number) => (d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`);
/** The exam name opens some reasons; "your next exam" (an unnamed exam) needs its capital there. */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** ISO week key, so the exploration pick holds still for a week. */
export function weekKey(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = Date.UTC(t.getUTCFullYear(), 0, 1);
  return `${t.getUTCFullYear()}-W${Math.ceil(((t.getTime() - y0) / DAY_MS + 1) / 7)}`;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function reasons(c: Candidate, n: Need, input: ShelfInput, explore: boolean, again = false): string[] {
  const out: string[] = [];
  const exam = input.exam;
  if (again) out.push(`More for ${c.moduleLabel}.`);
  else if (explore) out.push(`Something new for ${c.moduleLabel}, picked from what your class has not looked at yet.`);
  else {
    const parts = [
      { k: 'urgency' as const, v: 0.5 * n.urgency },
      { k: 'weak' as const, v: n.accuracy !== null ? 0.3 * n.weakness : 0 },
      { k: 'unopened' as const, v: 0.2 * n.unopened },
    ].sort((a, b) => b.v - a.v);
    const top = parts[0].k;
    const pct = n.accuracy !== null ? Math.round(n.accuracy * 100) : null;
    if (top === 'urgency' && exam) {
      out.push(`${cap(exam.name)} covers ${c.moduleLabel} ${daysPhrase(exam.daysLeft)}.`);
      if (pct !== null) out.push(`Your last practice there was ${pct}%.`);
    } else if (top === 'weak' && pct !== null) {
      out.push(`Your practice on ${c.moduleLabel} is at ${pct}%.`);
      if (exam && n.inPortion) out.push(`It is in ${exam.name}, ${daysPhrase(exam.daysLeft)}.`);
    } else if (top === 'unopened' && exam) {
      out.push(`${c.moduleLabel} is in ${exam.name} and you have not opened it this fortnight.`);
    } else if (exam && n.inPortion) {
      out.push(`${cap(exam.name)} covers ${c.moduleLabel} ${daysPhrase(exam.daysLeft)}.`);
    }
  }
  const more: string[] = [];
  // Material from outside the class is always labelled as such, so it comes before anything else.
  if (c.scope !== 'class') more.push(`From another college${c.scheme ? `, same ${c.scheme} scheme` : ''}.`);
  if (c.role === 'paper') more.push(`Past questions for ${c.moduleLabel}.`);
  else if (c.role === 'solutions') more.push(`Worked solutions for ${c.moduleLabel}.`);
  const n5 = Math.max(c.helpful ?? 0, c.kept ?? 0);
  if (aggregateShown(n5, input.classSize)) more.push(`Kept by ${n5} in your class.`);
  if (c.confidence === 'checked') more.push('Its pages were checked by a person.');
  for (const m of more) if (out.length < 2) out.push(m);
  if (out.length === 0) out.push(`Notes on ${c.moduleLabel}.`);
  return out.slice(0, 2);
}

/** The shelf: up to three picks, best first, the exploration pick last. */
export function shelf(input: ShelfInput): Pick[] {
  const max = Math.min(input.max ?? SHELF_MAX, SHELF_MAX);
  // 1. score everything eligible with enough need; collapse copies of the same pages to the best one
  const scored = input.candidates
    .filter((c) => eligible(c, input))
    .map((c) => ({ c, ...scoreOf(c, input) }))
    .filter((x) => x.need.need >= NEED_MIN && x.score > 0);
  const byKey = new Map<string, (typeof scored)[number]>();
  for (const x of scored) {
    const key = x.c.dupKey ? `${x.c.dupKey}:${x.c.from}-${x.c.to}` : `${x.c.fileId}:${x.c.from}-${x.c.to}`;
    const cur = byKey.get(key);
    if (!cur || x.score > cur.score) byKey.set(key, x);
  }
  const SC = { class: 0, college: 1, syllabus: 2 } as const;
  const ranked = [...byKey.values()].sort((a, b) => b.score - a.score || SC[a.c.scope] - SC[b.c.scope] || a.c.fileId.localeCompare(b.c.fileId) || a.c.from - b.c.from);

  // 2. fill need slots, one module and one role at most twice
  const picks: { x: (typeof ranked)[number]; slot: Pick['slot'] }[] = [];
  const mods = new Map<string, number>();
  const roles = new Map<Role, number>();
  const room = (x: (typeof ranked)[number]) => (mods.get(x.c.moduleId) ?? 0) < PER_MODULE && (roles.get(x.c.role) ?? 0) < PER_ROLE && !picks.some((p) => p.x === x);
  const take = (x: (typeof ranked)[number], slot: Pick['slot']) => {
    picks.push({ x, slot });
    mods.set(x.c.moduleId, (mods.get(x.c.moduleId) ?? 0) + 1);
    roles.set(x.c.role, (roles.get(x.c.role) ?? 0) + 1);
  };
  const needSlots = max >= 3 ? max - 1 : max;
  for (const x of ranked) {
    if (picks.length >= needSlots) break;
    if (room(x)) take(x, 'need');
  }
  // 3. one exploration slot: a good item the student has not seen, chosen by the week, never random per visit
  if (max >= 3 && picks.length >= needSlots) {
    const seen = (x: (typeof ranked)[number]) => input.personalise && !!input.openedAt[x.c.fileId];
    const pool = ranked.filter((x) => room(x) && qualityOf(x.c) >= EXPLORE_QUALITY && !seen(x)).sort((a, b) => a.c.fileId.localeCompare(b.c.fileId) || a.c.from - b.c.from);
    if (pool.length) take(pool[hash(`${weekKey(input.now)}:${input.exam?.name ?? ''}`) % pool.length], 'explore');
    else {
      const next = ranked.find(room);
      if (next) take(next, 'need');
    }
  }
  const seenMods = new Set<string>();
  return picks.map(({ x, slot }) => {
    const again = seenMods.has(x.c.moduleId);
    seenMods.add(x.c.moduleId);
    // A second pick in the same module does not repeat the first one's sentence about the exam.
    const r = reasons(x.c, x.need, input, slot === 'explore', again && slot !== 'explore');
    return { candidate: x.c, score: Math.round(x.score * 1000) / 1000, slot, reasons: r };
  });
}

/** What the daily suggestion needs from the shelf: the top pick, as reveal.ts's `shelfTop`. */
export function shelfTop(picks: Pick[]): Content['shelfTop'] {
  const p = picks[0];
  return p ? { fileId: p.candidate.fileId, label: p.candidate.moduleLabel, from: p.candidate.from, to: p.candidate.to, reason: p.reasons[0] ?? '' } : undefined;
}

export const pagesPhrase = (c: Pick['candidate']) => (c.from === c.to ? `page ${c.from}` : `pages ${c.from}-${c.to}`);
