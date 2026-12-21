import { useMemo } from 'react';
import type { ID, KNode } from '../types';
import { makeStageLookup } from '../stage';
import { useQuery, type Query } from './hooks';
import { api } from './index';
import type { Syllabus } from './types';

/** Lookups over a syllabus, the same shape the screens used from the store (nodesById, subjectOf, modulesOf). */
export interface SyllabusIndex {
  nodes: KNode[];
  /** The class's own scheme. Undefined when the syllabus does not name one. */
  scheme?: string;
  /** Every scheme the data names, own first. */
  schemes: string[];
  examPortion: ID[];
  node(id: ID | undefined): KNode | undefined;
  /** Root first. */
  path(id: ID | undefined): KNode[];
  subjectOf(id: ID | undefined): KNode | undefined;
  modulesOf(subjectId: ID): KNode[];
  /** The student's own subjects, in order. */
  subjects(): KNode[];
  /** "DAA M3": a module's subject code and its own. Empty when the node is not in this syllabus. */
  where(id: ID | undefined): string;
  /** The subject of `id` when it sits in another stage than the student's own subjects (an S5 file in an S6 class). */
  elsewhere(id: ID | undefined): KNode | undefined;
}

export function buildIndex(s: Syllabus): SyllabusIndex {
  const byId = new Map(s.nodes.map((n) => [n.id, n]));
  const modules = new Map<ID, KNode[]>();
  for (const n of s.nodes) if (n.kind === 'module' && n.parentId) modules.set(n.parentId, [...(modules.get(n.parentId) ?? []), n]);
  const path = (id: ID | undefined) => {
    const out: KNode[] = [];
    let cur = id ? byId.get(id) : undefined;
    while (cur) {
      out.unshift(cur);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return out;
  };
  const subjectOf = (id: ID | undefined) => path(id).find((n) => n.kind === 'subject');
  const { elsewhere } = makeStageLookup(s.nodes, s.subjectIds);
  return {
    nodes: s.nodes,
    ...(s.scheme ? { scheme: s.scheme } : {}),
    schemes: [...new Set([s.scheme, ...(s.schemes ?? [])].filter((x): x is string => !!x))],
    examPortion: s.examPortion,
    node: (id) => (id ? byId.get(id) : undefined),
    path,
    subjectOf,
    modulesOf: (id) => modules.get(id) ?? [],
    subjects: () => s.subjectIds.map((id) => byId.get(id)).filter((n): n is KNode => !!n),
    where: (id) => {
      const n = id ? byId.get(id) : undefined;
      return n ? `${subjectOf(id)?.code ?? ''} ${n.code ?? ''}`.trim() : '';
    },
    elsewhere,
  };
}

const cache = new WeakMap<Syllabus, SyllabusIndex>();
const indexOf = (s: Syllabus) => cache.get(s) ?? (cache.set(s, buildIndex(s)), cache.get(s)!);

/** The syllabus for the student's class, with lookups. Ready on the first render in demo mode. Read again after an elective pick or a stage move. */
export function useSyllabus(): Query<SyllabusIndex> {
  const q = useQuery((report) => api.syllabus(report), [], ['syllabus']);
  return useMemo<Query<SyllabusIndex>>(() => (q.status === 'ready' ? { status: 'ready', data: indexOf(q.data) } : q), [q]);
}
