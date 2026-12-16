/**
 * Turns what the notes reads return into shelf candidates, and runs the shelf. Loaded on demand (a dynamic
 * import from the reveal boot), so the shelf's code stays out of the first load. Pure.
 */
import type { NoteFile } from './api/types';
import type { KNode } from './types';
import { inMyView, type LibraryPrefs } from './library';
import { shelf, type Candidate, type Pick, type ShelfConfidence, type ShelfScope } from './shelf';
import type { FileTags, Form, Role } from './tags';

export interface BuildInput {
  /** Files of the student's own class, and the widest circle (class, college and everyone on the syllabus). */
  classFiles: NoteFile[];
  allFiles: NoteFile[];
  homeCollege: string;
  nodes: KNode[];
  prefs: LibraryPrefs;
  /** Tags of files held on this device, by id. */
  localTags: Record<string, { tags?: FileTags; sha256?: string }>;
  now: Date;
  exam?: { name: string; daysLeft: number; portion: string[] };
  practice: Record<string, { right: number; wrong: number }>;
  personalise: boolean;
  scheme?: string;
  classSize: number;
  /** The student's current subjects: their modules get the shelf's base need. */
  subjectIds?: string[];
}

export const confidenceOf = (conf: number): ShelfConfidence => (conf >= 1 ? 'checked' : conf >= 0.85 ? 'high' : conf >= 0.7 ? 'medium' : 'low');

const KIND_ROLE: Record<string, { role: Role; form?: Form }> = {
  notes: { role: 'notes' },
  'question-paper': { role: 'paper' },
  slides: { role: 'notes', form: 'slides' },
  'lab-manual': { role: 'lab' },
  notice: { role: 'notice' },
};

export function buildCandidates(i: BuildInput): Candidate[] {
  const byId = new Map(i.nodes.map((n) => [n.id, n]));
  const moduleLabel = (id: string) => {
    const n = byId.get(id);
    const subject = n?.parentId ? byId.get(n.parentId) : undefined;
    return `${subject?.code ?? ''} Module ${n?.code?.replace(/^M/, '') ?? ''}`.trim();
  };
  const inClass = new Set(i.classFiles.map((f) => f.file.id));
  const mine = inMyView(i.allFiles.map((f) => ({ id: f.file.id, at: f.file.at, nf: f })), i.prefs).map((x) => x.nf);
  const out: Candidate[] = [];
  for (const nf of mine) {
    const f = nf.file;
    const local = i.localTags[f.id];
    const t = local?.tags;
    const fromKind = KIND_ROLE[f.kind] ?? { role: 'notes' as Role };
    const role = (t?.role.value ?? fromKind.role) as Role;
    const form = (t?.form.value ?? fromKind.form) as Form | undefined;
    const scope: ShelfScope = inClass.has(f.id) ? 'class' : f.institutionId === i.homeCollege ? 'college' : 'syllabus';
    for (const tag of nf.tags) {
      if (!byId.has(tag.nodeId)) continue;
      out.push({
        fileId: f.id,
        title: f.title,
        from: tag.from,
        to: tag.to,
        moduleId: tag.nodeId,
        moduleLabel: moduleLabel(tag.nodeId),
        role,
        form,
        scheme: t?.scheme.value ?? undefined,
        confidence: confidenceOf(tag.conf),
        legibility: t?.legibility ?? 1,
        scope,
        dupKey: local?.sha256,
      });
    }
  }
  return out;
}

/** Modules under the given subjects. */
export function currentModules(nodes: KNode[], subjectIds: string[]): string[] {
  const mine = new Set(subjectIds);
  return nodes.filter((n) => n.kind === 'module' && !!n.parentId && mine.has(n.parentId)).map((n) => n.id);
}

/** Candidates in, picks out. */
export function pick(i: BuildInput): Pick[] {
  return shelf({
    now: i.now,
    candidates: buildCandidates(i),
    exam: i.exam,
    practice: i.practice,
    openedAt: i.prefs.opened,
    personalise: i.personalise,
    scheme: i.scheme,
    classSize: i.classSize,
    current: i.subjectIds ? currentModules(i.nodes, i.subjectIds) : undefined,
  });
}
