/**
 * Files a student added on this device, folded into the notes reads of whichever backend is active.
 * They live in IndexedDB (see data/local-files.ts) and never leave the browser, so they are merged
 * here, at the seam, and screens see them as ordinary files marked "Only on this device".
 */
import { asResource, asTags, isLocalId, useLocalFiles } from '../local-files';
import type { Api, NoteFile, NotesData, Syllabus } from './types';
import { settled } from './types';

const isSettled = <T,>(p: Promise<T>): p is Promise<T> & { value: T } => 'value' in p;

function localNotes(home: string, known: Set<string>): NoteFile[] {
  return useLocalFiles.getState().files.map((l) => ({
    // Same shape as any other file; it belongs to the student's own college so it is never "from" elsewhere.
    file: { ...asResource(l), institutionId: home },
    // A page range on a module this backend's syllabus does not have cannot be shown, so it is dropped.
    tags: asTags(l).filter((t) => known.has(t.nodeId)),
  }));
}

const merge = (d: NotesData, syl: Syllabus): NotesData => ({
  ...d,
  files: [...localNotes(d.homeCollege, new Set(syl.nodes.map((n) => n.id))), ...d.files],
});

/** Both reads come back settled in demo mode once the device's files have been read from storage. */
function both<A, B, R>(a: Promise<A>, b: Promise<B>, fn: (a: A, b: B) => R): Promise<R> {
  const ready = useLocalFiles.getState().ready;
  if (ready && isSettled(a) && isSettled(b)) return settled(fn(a.value, b.value));
  return Promise.all([a, b, useLocalFiles.getState().load()]).then(([x, y]) => fn(x, y));
}

export function withLocalFiles(base: Api): Api {
  // Start reading IndexedDB at once, so by the time the library opens the files are usually ready.
  void useLocalFiles.getState().load();
  return {
    ...base,
    subscribe: (topic, cb) => {
      const off = base.subscribe(topic, cb);
      if (topic !== 'files') return off;
      const offLocal = useLocalFiles.subscribe((s, prev) => s.files !== prev.files && cb());
      return () => {
        off();
        offLocal();
      };
    },
    notes: {
      list: (circle, report) => both(base.notes.list(circle, report), base.syllabus(), merge),
      get: (id) => {
        if (!isLocalId(id)) return base.notes.get(id);
        // A device file needs no server read, only the syllabus its page ranges are checked against.
        return both(base.syllabus(), settled(0), (syl) => {
          const nf = localNotes('', new Set(syl.nodes.map((n) => n.id))).find((x) => x.file.id === id);
          return nf ? { data: nf } : undefined;
        });
      },
    },
  };
}
