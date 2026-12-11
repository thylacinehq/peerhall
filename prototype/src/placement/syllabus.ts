// The syllabus shape the placement code works on, and how to read it out of the app's node tree.
// scripts/placement/syllabus.mjs builds the same shape from seed.ts text for Node.

export interface SyllabusModule {
  id: string;
  code: string;
  name: string;
  topics: string[];
}
export interface SyllabusSubject {
  id: string;
  name: string;
  modules: SyllabusModule[];
}
export type Subjects = Record<string, SyllabusSubject>;

export interface Candidate {
  moduleId: string;
  module: string;
  moduleName: string;
  topic: string;
}

interface NodeLike {
  id: string;
  kind: string;
  name: string;
  code?: string;
  parentId: string | null;
  topics?: string[];
}

/** Subjects with their modules and topics, from the app's node tree. */
export function syllabusFromNodes(nodes: NodeLike[]): Subjects {
  const out: Subjects = {};
  for (const n of nodes) if (n.kind === 'subject') out[n.id] = { id: n.id, name: n.name, modules: [] };
  for (const n of nodes) {
    if (n.kind !== 'module' || !n.parentId) continue;
    out[n.parentId]?.modules.push({ id: n.id, code: n.code ?? '', name: n.name, topics: n.topics ?? [] });
  }
  return out;
}

/** Flat candidate list for one subject: one entry per topic. */
export function candidatesFor(subjects: Subjects, subjectId: string): Candidate[] {
  const s = subjects[subjectId];
  if (!s) throw new Error(`unknown subject "${subjectId}" (have: ${Object.keys(subjects).join(', ')})`);
  return s.modules.flatMap((m) => m.topics.map((t) => ({ moduleId: m.id, module: m.code, moduleName: m.name, topic: t })));
}
