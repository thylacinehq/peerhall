/**
 * Deletes that wait out an undo window. A delete is written down first (localStorage), then done after the window.
 * If the tab closes inside the window the note is still there, and the next load does the delete: an intent is
 * never lost. A delete that fails (offline) stays written down and is tried again on the next load.
 */

/** Starts with `peerhall-`, so "delete my account" clears it. api/index.ts reads this key by its literal text. */
export const PENDING_KEY = 'peerhall-pending-delete';
export const UNDO_MS = 6000;

export interface PendingItem {
  /** The id the cards show (the server id once shared, else the device id). */
  id: string;
  title: string;
  /** Present when the file is on the server: the row and the stored bytes go. */
  serverId?: string;
  /** Present when a copy is on this device. */
  localId?: string;
}

interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

interface Deps {
  storage: Store | null;
  perform: (item: PendingItem) => Promise<void>;
  windowMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

export function readPending(storage: Store | null): PendingItem[] {
  try {
    const v: unknown = JSON.parse(storage?.getItem(PENDING_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is PendingItem => !!x && typeof x.id === 'string' && typeof x.title === 'string') : [];
  } catch {
    return [];
  }
}

export function createPendingDeletes(d: Deps) {
  const windowMs = d.windowMs ?? UNDO_MS;
  const setTimer = d.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = d.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  /** Those still inside their undo window, with the timer that will run them. */
  const waiting = new Map<string, { item: PendingItem; timer: unknown }>();
  /** Everything written down and not yet done: the cards hide these. */
  let hidden: PendingItem[] = [];
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const save = (list: PendingItem[]) => {
    try {
      d.storage?.setItem(PENDING_KEY, JSON.stringify(list));
    } catch {
      /* full or private: the delete still runs this visit */
    }
  };
  const drop = (id: string) => {
    hidden = hidden.filter((x) => x.id !== id);
    save(readPending(d.storage).filter((x) => x.id !== id));
    emit();
  };
  const run = async (item: PendingItem) => {
    waiting.delete(item.id);
    try {
      await d.perform(item);
      drop(item.id);
    } catch {
      /* stays written down; the next load tries again */
    }
  };

  return {
    /** What is hidden right now. A new array only when it changes, so it can feed useSyncExternalStore. */
    snapshot: () => hidden,
    subscribe: (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn)),
    /** True while the undo window is still open for this id. */
    canUndo: (id: string) => waiting.has(id),
    schedule(item: PendingItem) {
      if (waiting.has(item.id)) return;
      hidden = [...hidden.filter((x) => x.id !== item.id), item];
      save([...readPending(d.storage).filter((x) => x.id !== item.id), item]);
      waiting.set(item.id, { item, timer: setTimer(() => void run(item), windowMs) });
      emit();
    },
    /**
     * Ends the window early and deletes now: the toast that offered Undo has run out. The toast's clock pauses while
     * it is hovered, so the toast decides when the window ends and the timer here is only a backstop.
     */
    commit(id: string) {
      const w = waiting.get(id);
      if (!w) return false;
      clearTimer(w.timer);
      void run(w.item);
      return true;
    },
    /** Cancels a delete inside its window. False if it already ran or started. */
    undo(id: string) {
      const w = waiting.get(id);
      if (!w) return false;
      clearTimer(w.timer);
      waiting.delete(id);
      drop(id);
      return true;
    },
    /** On load: every delete written down by an earlier visit is done now; the window belonged to that visit. */
    async resume() {
      const old = readPending(d.storage).filter((x) => !waiting.has(x.id));
      hidden = [...hidden, ...old.filter((x) => !hidden.some((h) => h.id === x.id))];
      if (old.length) emit();
      await Promise.all(old.map(run));
    },
  };
}
