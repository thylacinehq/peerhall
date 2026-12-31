/** What the ask sheet works out from the margin: kept answers close to the question, and classmates who could help. Pure. */
import { ME } from '../../data/seed';
import { marginOf, peopleById } from '../../data/store';
import type { ID, KnowledgeEntry } from '../../data/types';

const STOP = new Set(
  'a an the is are was were be been do does did why how what when where which who whom whose can could should would will of in on at to for from with without by and or but if then so as it its this that these those i my me we our you your not no vs about into than'.split(
    ' ',
  ),
);

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 4 ? w.replace(/(ing|es|s)$/, '') : w));

/** A kept answer this close is offered first. */
export const STRONG = 3;

function score(typed: string, k: KnowledgeEntry) {
  const q = new Set(words(typed));
  if (!q.size) return 0;
  const title = new Set(words(k.title));
  const body = new Set(words(k.body));
  let s = 0;
  q.forEach((w) => {
    if (title.has(w)) s += 2;
    else if (body.has(w)) s += 1;
  });
  return s;
}

/** Kept answers on this module, the closest to what is typed first; before anything is typed, the most used. */
export function matches(nodeId: ID | undefined, typed: string): { k: KnowledgeEntry; s: number }[] {
  const kept = nodeId ? marginOf(nodeId).kept : [];
  return kept.map((k) => ({ k, s: score(typed, k) })).sort((a, b) => b.s - a.s || b.k.usedBy - a.k.usedBy);
}

/** Up to three classmates whose answers are kept on this module. Only a classmate can be asked by name. */
export function helpers(nodeId: ID | undefined): { id: ID; name: string }[] {
  const me = peopleById.get(ME);
  const tally = new Map<ID, number>();
  for (const k of nodeId ? marginOf(nodeId).kept : []) tally.set(k.authorId, (tally.get(k.authorId) ?? 0) + 1);
  return [...tally]
    .sort((a, b) => b[1] - a[1])
    .flatMap(([id]) => {
      const p = peopleById.get(id);
      return p && me && id !== ME && !!p.cohort && p.cohort === me.cohort && p.institutionId === me.institutionId ? [{ id, name: p.name }] : [];
    })
    .slice(0, 3);
}
