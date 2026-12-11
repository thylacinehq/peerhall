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

/** Files and the page ranges that match the current tree selection. */
export function matching(files: NoteFile[], syl: SyllabusIndex, node?: string, topic?: string) {
  return files
    .map((nf) => {
      const tags = nf.tags
        .filter((t) => !node || t.nodeId === node || syl.node(t.nodeId)?.parentId === node)
        .filter((t) => !topic || t.topic === topic);
      return { f: nf.file, tags, all: nf.tags };
    })
    .filter((x) => (!node && !topic) || x.tags.length > 0);
}
