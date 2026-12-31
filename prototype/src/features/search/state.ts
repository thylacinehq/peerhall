import { useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router';
import type { Circle } from '../../data/seed-notes';
import type { Kind } from '../../data/search';
import { nodesById } from '../../data/store';
import { boardShort, circleLabel } from '../notes/library-text';
import { REAL } from '../../data/mode';
import { plural } from '../../ui/plural';

/** Search state lives in the URL (q, in, kind, exact), so back, refresh and shared links all work. */

/**
 * A circle's name. The widest is named from the syllabus data ("All <board short name>", or "Everyone on your
 * syllabus" when the data has none), never a literal university. Read at render: the real build fills the lookups
 * after boot.
 */
export const circleName = (c: Circle): string => circleLabel(c, boardShort([...nodesById.values()]));
export const CIRCLES: Circle[] = ['class', 'college', 'ktu'];

export const KINDS: { id: Kind | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'page', label: 'Notes pages' },
  { id: 'pyq', label: 'Past questions' },
  { id: 'kept', label: 'Kept answers' },
  { id: 'message', label: 'Messages' },
];

/** The filter chips a mode may offer. A signed-in class hides kept answers (#42), so it gets no chip for them. */
export const kindChips = (real: boolean) => KINDS.filter((k) => !(real && k.id === 'kept'));

export function useSearchState() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const circle = (params.get('in') as Circle) || 'class';
  const kind = (params.get('kind') as Kind | null) ?? undefined;
  // "Search djikstra instead": the words as typed, no typo matching.
  const exact = params.get('exact') === '1';
  const set = (next: { q?: string; in?: Circle; kind?: Kind | null; exact?: '1' | null }) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v === null || v === undefined || v === '') p.delete(k);
      else p.set(k, v);
    }
    setParams(p, { replace: true });
  };
  return { q, circle, kind, exact, set };
}

/** The most hits one server search returns (server.ts asks for this many). */
export const SERVER_LIMIT = 60;

/**
 * A scope count with its unit (#13). Every scope number counts matches: one page, question, answer or message. A
 * signed-in class indexes only pages, so there a match is a page and says so ("25 pages"); the demo mixes kinds, so
 * it says "matches". The server answers with at most SERVER_LIMIT hits, so from there up the number is "60+". `more` reads "5 more pages". Tabs name their own unit in the label ("Notes pages 25").
 */
export const scopeCount = (n: number, more = false, real = REAL) => {
  const pre = more ? 'more ' : '';
  if (real && n >= SERVER_LIMIT) return `${n}+ ${pre}pages`;
  return real ? plural(n, `${pre}page`) : plural(n, `${pre}match`, `${pre}matches`);
};

/** The bare number, for a column whose heading names the unit. "60+" where the server stopped counting. */
export const countOnly = (n: number, real = REAL) => (real && n >= SERVER_LIMIT ? `${n}+` : String(n));

/** The line under a page count: "in 2 files". Only where every match is a page, so the two numbers line up. */
export const inFiles = (files: number, real = REAL) => (real && files > 0 ? `in ${plural(files, 'file')}` : '');

/** A file card's own count: "21 pages match", "1 page matches". */
export const pagesMatch = (n: number) => `${plural(n, 'page')} ${n === 1 ? 'matches' : 'match'}`;

export interface ScopeCounts {
  matches: Record<Circle, number>;
  files: Record<Circle, number>;
}

// The result counts per circle, published by the search page for the laptop sidebar. The sidebar loads with the
// shell, so it cannot import the search index itself; null means no query yet.
let counts: ScopeCounts | null = null;
const subs = new Set<() => void>();

export function publishCounts(next: ScopeCounts | null) {
  const same = (a: ScopeCounts, b: ScopeCounts) => CIRCLES.every((c) => a.matches[c] === b.matches[c] && a.files[c] === b.files[c]);
  if (counts === next || (counts && next && same(counts, next))) return;
  counts = next;
  subs.forEach((f) => f());
}

export function useScopeCounts() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => counts,
    () => null,
  );
}

/**
 * Arrow keys in a radiogroup: Up/Left go back, Down/Right go forward (wrapping), Home and End jump.
 * Returns the index to select, or undefined for any other key.
 */
export function radioKey(key: string, at: number, n: number): number | undefined {
  if (key === 'ArrowDown' || key === 'ArrowRight') return (at + 1) % n;
  if (key === 'ArrowUp' || key === 'ArrowLeft') return (at - 1 + n) % n;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return undefined;
}

/**
 * Where a wider look finds more, how much more, and whose files those are. Everyone's count holds the college's too, so
 * where nothing lies beyond the college, the college is the place to look.
 */
export function widerThan(circle: Circle, counts: Record<Circle, number>): { next: Circle; more: number; where: string } | null {
  const beyond = counts.ktu > counts.college;
  const next: Circle = beyond ? 'ktu' : 'college';
  if (circle === 'ktu' || (circle === 'college' && !beyond) || counts[next] <= counts[circle]) return null;
  const inCollege = circle === 'class' && counts.college > counts.class;
  return { next, more: counts[next] - counts[circle], where: !beyond ? 'your college' : inCollege ? 'your college and others' : 'other colleges' };
}
