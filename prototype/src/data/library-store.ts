import { create } from 'zustand';
import { PREFS_KEY, closeTerm, hide, markOpened, parsePrefs, reopenTerm, toggleSaved, unhide, type LibraryPrefs } from './library';

const ls = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

function load(): LibraryPrefs {
  try {
    return parsePrefs(ls()?.getItem(PREFS_KEY) ?? null);
  } catch {
    return parsePrefs(null);
  }
}

interface State {
  prefs: LibraryPrefs;
  hide: (id: string) => void;
  unhide: (id: string) => void;
  toggleSaved: (id: string) => void;
  closeTerm: () => void;
  reopenTerm: () => void;
  opened: (keys: string[]) => void;
}

/** The student's view settings, kept in this browser. The key starts with `peerhall-`, so "delete my account" clears it. */
export const useLibrary = create<State>((set, get) => {
  const apply = (fn: (p: LibraryPrefs) => LibraryPrefs) => {
    const next = fn(get().prefs);
    if (next === get().prefs) return;
    try {
      ls()?.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      /* full or private: the view still works for this visit */
    }
    set({ prefs: next });
  };
  return {
    prefs: load(),
    hide: (id) => apply((p) => hide(p, id, new Date())),
    unhide: (id) => apply((p) => unhide(p, id)),
    toggleSaved: (id) => apply((p) => toggleSaved(p, id, new Date())),
    closeTerm: () => apply((p) => closeTerm(p, new Date())),
    reopenTerm: () => apply((p) => reopenTerm(p)),
    opened: (keys) => apply((p) => markOpened(p, keys, new Date())),
  };
});
