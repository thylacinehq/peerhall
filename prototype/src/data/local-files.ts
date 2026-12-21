import { create } from 'zustand';
import { LOCAL_PREFIX, isLocalId, dbClear, dbDeleteFile, dbListFiles, dbSaveFile, dbSaveMeta, type LocalFile } from './local-db';
import { runs, type PlacedPage } from '../placement/review';
import { modulesOf } from './store';
import type { Resource } from './types';
import type { PageTag } from './seed-notes';

/**
 * Files a student added in this browser. They are read from IndexedDB once, then held here so the
 * Notes library, the viewer and the review screen all see the same list. Nothing leaves the device.
 */

export { LOCAL_PREFIX, isLocalId };

/**
 * What to tell the server when a file that is already on it changes here. Set once by data/api when a backend
 * exists; this file cannot import the api (the api imports this one).
 */
export interface SyncHooks {
  pagesChanged?: (file: LocalFile) => void;
  removed?: (file: LocalFile) => void;
}
let hooks: SyncHooks = {};
export const setSyncHooks = (h: SyncHooks) => {
  hooks = h;
};

interface LocalState {
  files: LocalFile[];
  ready: boolean;
  load: () => Promise<void>;
  add: (file: LocalFile, bytes: ArrayBuffer) => Promise<void>;
  /** Saves changed details of a file (credit for a later copy, say). Not its bytes. */
  update: (file: LocalFile) => Promise<void>;
  setPages: (id: string, pages: PlacedPage[]) => Promise<void>;
  /** `skipServer` when the caller has already deleted (or is deleting) the server copy itself. */
  remove: (id: string, opts?: { skipServer?: boolean }) => Promise<void>;
  clearAll: () => Promise<void>;
}

let loading: Promise<void> | null = null;

export const useLocalFiles = create<LocalState>((set, get) => ({
  files: [],
  ready: false,
  load: () => {
    loading ??= dbListFiles()
      .then((files) => set({ files: files.sort((a, b) => b.addedAt.localeCompare(a.addedAt)), ready: true }))
      .catch(() => set({ ready: true }));
    return loading;
  },
  add: async (file, bytes) => {
    await dbSaveFile(file, bytes);
    set((s) => ({ files: [file, ...s.files] }));
  },
  update: async (file) => {
    set((s) => ({ files: s.files.map((f) => (f.id === file.id ? file : f)) }));
    await dbSaveMeta(file);
  },
  setPages: async (id, pages) => {
    const cur = get().files.find((f) => f.id === id);
    if (!cur) return;
    const next = { ...cur, pages };
    set((s) => ({ files: s.files.map((f) => (f.id === id ? next : f)) }));
    await dbSaveMeta(next);
    if (next.serverId) hooks.pagesChanged?.(next);
  },
  remove: async (id, opts) => {
    const gone = get().files.find((f) => f.id === id);
    await dbDeleteFile(id);
    if (gone?.serverId && !opts?.skipServer) hooks.removed?.(gone);
    set((s) => ({ files: s.files.filter((f) => f.id !== id) }));
  },
  clearAll: async () => {
    await dbClear();
    set({ files: [] });
  },
}));

/** Subject, then the module that holds most of the file, for the library card and the viewer header. */
function mainNodeId(f: LocalFile): string {
  const mods = modulesOf(f.subjectId);
  const byCode = new Map(mods.map((m) => [m.code, m.id]));
  const n = new Map<string, number>();
  for (const p of f.pages) if (p.module && byCode.has(p.module)) n.set(p.module, (n.get(p.module) ?? 0) + 1);
  const best = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return (best && byCode.get(best)) || mods[0]?.id || f.subjectId;
}

/** A local file in the same shape as the demo files, so every existing screen can show it. */
export function asResource(f: LocalFile): Resource {
  return {
    id: f.id,
    title: f.name.replace(/\.pdf$/i, ''),
    kind: f.tags?.role?.value === 'paper' || f.tags?.role?.value === 'solutions' ? 'question-paper' : f.tags?.form?.value === 'slides' ? 'slides' : f.tags?.role?.value === 'lab' ? 'lab-manual' : 'notes',
    nodeId: mainNodeId(f),
    institutionId: 'pce',
    uploaderId: 'u-me',
    at: f.addedAt,
    scope: 'private',
    pages: f.pages.length,
    // A file that went to the server is not only here any more.
    source: { kind: 'native', label: f.serverId ? undefined : 'Only on this device' },
    excerpt: '',
    ...(f.tags?.scheme?.value ? { scheme: f.tags.scheme.value } : {}),
  };
}

const CONF = { high: 0.9, medium: 0.75, low: 0.5 } as const;

/** Page ranges as the viewer's tags. Photo pages and unplaced pages get no tag. */
export function asTags(f: LocalFile): PageTag[] {
  const mods = new Map(modulesOf(f.subjectId).map((m) => [m.code, m.id]));
  return runs(f.pages, (p) => !!p.module && mods.has(p.module))
    .map((r) => {
      const confs = f.pages.filter((p) => p.page >= r.from && p.page <= r.to);
      const conf = confs.every((p) => p.checked) ? 1 : Math.min(...confs.map((p) => CONF[p.confidence]));
      return { from: r.from, to: r.to, nodeId: mods.get(r.module as string) as string, topic: r.topic ?? undefined, conf };
    });
}

