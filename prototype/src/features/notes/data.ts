import { api } from '../../data/api';
import { useQuery, type Query } from '../../data/api/hooks';
import { useSyllabus, type SyllabusIndex } from '../../data/api/syllabus';
import type { Circle, NoteFile, NotesData, PageTag } from '../../data/api/types';

export type { Circle, NoteFile, NotesData, PageTag };

export interface NotesBundle {
  syl: SyllabusIndex;
  notes: NotesData;
}

/** Files and the syllabus they sit on, as one read for the library and its sidebar. */
export function useNotesBundle(circle: Circle): Query<NotesBundle> {
  const syl = useSyllabus();
  const notes = useQuery((report) => api.notes.list(circle, report), [circle], ['files']);
  if (syl.status === 'error') return syl;
  if (notes.status === 'error') return notes;
  if (notes.status === 'loading') return notes;
  if (syl.status === 'loading') return syl;
  return { status: 'ready', data: { syl: syl.data, notes: notes.data } };
}

/** "DAA M3" for a placed page range; empty when the module is not in this syllabus. */
export const whereTag = (syl: SyllabusIndex, t: PageTag) => syl.where(t.nodeId);
export const pagesText = (t: PageTag) => (t.from === t.to ? `p ${t.from}` : `p ${t.from}-${t.to}`);

/** A file with no placed pages (a scan, or text the reader could not place) still belongs to the subject it was filed under. */
export const unplacedUnder = (nf: NoteFile, syl: SyllabusIndex, node: string) =>
  nf.tags.length === 0 && !!nf.file.nodeId && (nf.file.nodeId === node || syl.node(nf.file.nodeId)?.parentId === node);

/** Files and the page ranges that match the current tree selection. */
export function matching(files: NoteFile[], syl: SyllabusIndex, node?: string, topic?: string) {
  return files
    .map((nf) => {
      // Nothing picked: the file's own array, so its card (memoised) sees the same tags again.
      const tags =
        !node && !topic
          ? nf.tags
          : nf.tags.filter((t) => !node || t.nodeId === node || syl.node(t.nodeId)?.parentId === node).filter((t) => !topic || t.topic === topic);
      return { f: nf.file, tags, all: nf.tags, unplaced: !!node && !topic && unplacedUnder(nf, syl, node) };
    })
    .filter((x) => (!node && !topic) || x.tags.length > 0 || x.unplaced);
}

/**
 * The class's own files first; files on a subject from another stage go to `other`, shown in one folded row under the
 * list. Never dropped: search still finds them, and the row opens to list them.
 */
export function byStage<T extends { f: { nodeId: string } }>(list: T[], syl: SyllabusIndex): { here: T[]; other: T[] } {
  const here: T[] = [];
  const other: T[] = [];
  for (const x of list) (syl.elsewhere(x.f.nodeId) ? other : here).push(x);
  return { here, other };
}

/** A file's stage when it is before the student's own. Undefined for this stage, a later one, or where stages are unknown. */
export function earlierStage(nodeId: string, syl: SyllabusIndex): number | undefined {
  const at = syl.elsewhere(nodeId)?.stage;
  const own = syl.subjects().flatMap((s) => (s.stage ? [s.stage] : []));
  return at && own.length && at < Math.min(...own) ? at : undefined;
}

/** Files from earlier stages, newest stage first. Empty when there are none, so nothing is offered that is not there. */
export function byEarlierStage<T extends { f: { nodeId: string } }>(list: T[], syl: SyllabusIndex): { stage: number; list: T[] }[] {
  const by = new Map<number, T[]>();
  for (const x of list) {
    const s = earlierStage(x.f.nodeId, syl);
    if (s) by.set(s, [...(by.get(s) ?? []), x]);
  }
  return [...by].sort((a, b) => b[0] - a[0]).map(([stage, l]) => ({ stage, list: l }));
}

/** The scheme's own word for a stage, from the class's label ("Semester 5" gives "Semester"). "Term" when it names none. */
export const stageWordOf = (termLabel: string): string => termLabel.replace(/\s*\d+\s*$/, '').trim() || 'Term';

/**
 * Where a file sits, as its card's chips: one per subject with its modules ("CN M2, M3"). A file with no placed pages
 * says the module or subject it was filed under; one filed above the subjects (an exam timetable) is for all of them.
 */
export function placeChips(syl: SyllabusIndex, tags: PageTag[], filedUnder: string | undefined): string[] {
  const by = new Map<string, Set<string>>();
  for (const id of tags.length ? tags.map((t) => t.nodeId) : [filedUnder ?? '']) {
    const n = syl.node(id);
    if (!n) continue;
    const subject = n.kind === 'subject' ? n : n.kind === 'module' ? syl.node(n.parentId ?? '') : undefined;
    const key = subject ? (subject.code ?? subject.name) : 'All subjects';
    if (!by.has(key)) by.set(key, new Set());
    if (n.kind === 'module' && n.code) by.get(key)!.add(n.code);
  }
  return [...by].map(([k, mods]) => [k, [...mods].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(', ')].filter(Boolean).join(' '));
}
