/**
 * The logic behind "Start your class", free of React so it can be tested: the division normalised the same
 * way the server does it, the stage wording from a curriculum's label pack, the invite link and its WhatsApp
 * text, and the little record that lets Today show the invite card on a new class's first days.
 */
import type { StageInfo } from '../../data/api/classes-types';
import type { StorageLike } from './onboarding';

/**
 * "div b", "Division B", " b " all mean B. Mirrors private.norm_division in the database: drop a leading
 * Division / Div / Section / Sec, keep letters, digits, space and dash, collapse spaces, upper-case.
 * More than MAX_DIVISION characters is refused, not cut.
 */
export const MAX_DIVISION = 8;
export function normalizeDivision(raw: string): string {
  return raw
    .replace(/^\s*(division|div|section|sec)\.?\s*/i, '')
    .replace(/[^\p{L}\p{N} -]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/** A label pack is { stage: 'Semester', ... }. Anything missing falls back to a neutral word, never a guess. */
export function stageWord(pack: unknown): string {
  return termWordOf(pack) ?? 'Stage';
}
export const stageName = (word: string, n: number) => `${word} ${n}`;
/** The pack's own word for a stage, or nothing when the curriculum does not name one. */
export function termWordOf(pack: unknown): string | undefined {
  const w = pack && typeof pack === 'object' ? (pack as { stage?: unknown }).stage : undefined;
  return typeof w === 'string' && w.trim() ? w.trim().slice(0, 24) : undefined;
}
/**
 * A class's short name from data: "<term word> <n> <programme> <division>". With no term word from the curriculum,
 * just the programme and division: the stage is never written as a code the data did not give.
 */
export function classLabelOf(c: { word?: string; stage?: number; programme: string; division?: string | null }): string {
  const head = c.word && c.stage ? `${stageName(c.word, c.stage)} ` : '';
  return `${head}${c.programme}${c.division ? ' ' + c.division : ''}`.trim();
}
export const stageOptions = (info: StageInfo) => Array.from({ length: info.count }, (_, i) => ({ n: i + 1, label: stageName(info.label, i + 1) }));

/** Case-blind, accent-blind, any-order word match for the search boxes. */
export function matches(name: string, query: string, extra: string[] = []): boolean {
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const hay = fold([name, ...extra].join(' '));
  return fold(query).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

// ---------- the invite ----------

/** Where the link opens: this site's own address plus /j/CODE. */
export function inviteLink(code: string, origin: string, base = '/'): string {
  return `${origin}${base.endsWith('/') ? base : `${base}/`}j/${encodeURIComponent(code)}`;
}
export const inviteText = (link: string) => `I started our class on Peerhall. Join with this link: ${link}`;
export const whatsappShare = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

// ---------- the first-days card ----------

export interface NewClassRecord {
  classId: string;
  code: string;
  at: string;
  /** "B.Tech CSE, Semester 3, Division A": what Home's header names until the class list loads. Older records lack it. */
  label?: string;
  college?: string;
}
const NEW_KEY = 'peerhall-new-class';
export const NEW_CLASS_DAYS = 7;
const safe = <T,>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};
const local = (): StorageLike | null => safe(() => globalThis.localStorage ?? null, null);

export const saveNewClass = (r: NewClassRecord, st: StorageLike | null = local()) => st && safe(() => st.setItem(NEW_KEY, JSON.stringify(r)), undefined);
export const clearNewClass = (st: StorageLike | null = local()) => st && safe(() => st.removeItem(NEW_KEY), undefined);
/** The record while it is still fresh; an old or broken one is dropped. */
export function loadNewClass(now = Date.now(), st: StorageLike | null = local()): NewClassRecord | null {
  if (!st) return null;
  const r = safe(() => JSON.parse(st.getItem(NEW_KEY) ?? 'null') as NewClassRecord | null, null);
  if (!r || typeof r.code !== 'string' || typeof r.at !== 'string') return null;
  if (!(now - Date.parse(r.at) < NEW_CLASS_DAYS * 86_400_000)) {
    clearNewClass(st);
    return null;
  }
  return r;
}

/** The rollout order: their college's university first, then everything else as the list gave it. */
export const ROLLOUT_FIRST = ['KTU'];
export const rolloutFirst = <T extends { short: string }>(xs: T[]): T[] =>
  [...xs].sort((a, b) => Number(ROLLOUT_FIRST.includes(b.short)) - Number(ROLLOUT_FIRST.includes(a.short)));

/** The highlighted row of a result list after a key press: arrows wrap round, -1 means none. */
export function moveActive(key: 'ArrowDown' | 'ArrowUp', active: number, count: number): number {
  if (count <= 0) return -1;
  if (key === 'ArrowDown') return (active + 1) % count;
  return active <= 0 ? count - 1 : active - 1;
}
