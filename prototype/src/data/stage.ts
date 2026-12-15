import type { ID, KNode } from './types';

/**
 * Which stage a node's subject sits in, against the student's own subjects. A file on a subject from another stage
 * (an S6 class holding an S5 file) is kept, but out of the class's main list. Only real curricula carry stages; the
 * demo seed has none, so nothing there is ever "elsewhere".
 */
export function makeStageLookup(nodes: KNode[], mine: ID[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const subjectOf = (id: ID | undefined) => {
    let cur = id ? byId.get(id) : undefined;
    while (cur && cur.kind !== 'subject') cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    return cur;
  };
  const current = new Set(mine.map((id) => byId.get(id)?.stage).filter((s): s is number => !!s));
  /** The subject of `id` when it is known to sit in a stage none of the student's subjects is in. */
  const elsewhere = (id: ID | undefined): KNode | undefined => {
    if (current.size === 0) return undefined;
    const s = subjectOf(id);
    return s?.stage && !current.has(s.stage) ? s : undefined;
  };
  return { elsewhere };
}

/** "S5": the short stage code the class label already uses. */
export const stageCode = (stage: number) => `S${stage}`;
