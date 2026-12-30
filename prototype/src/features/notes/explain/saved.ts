/**
 * "Save to my notes": the finished notebook sheet, kept as a note entry. One entry per page of a file (saving again
 * replaces it), newest first. When the device is full, saving says so; nothing saved is dropped to make room. Read back in two places: the reader shows the saved sheet for the page
 * on screen (SavedSheetRow), and Notes > Saved lists every one (SavedSheetsTile). Both can delete it.
 *
 * Kept on this device only, in localStorage, in the demo and in real builds alike: it is never sent to the server,
 * so another device does not see it. It is one person's data (device-keys.ts, scope `user`), so every sign-out
 * clears it. TODO(notes-store): move it into the student's own notes store when one exists; the entry shape is meant
 * to carry over. Pure apart from the storage it is handed, for tests. */
import type { Explanation } from './explain-core';
import { blockText } from './player';

export interface SavedSheet {
  id: string;
  fileId: string;
  page: number;
  /** ISO time. */
  savedAt: string;
  /** The tutor's whole explanation. */
  summary: string;
  /** The sheet's blocks as text, in order, numbered by step. */
  items: { step: number; text: string }[];
}

export const SAVED_KEY = 'peerhall.explain.saved.v1';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

// Screens that show saved sheets re-read when one is saved or deleted (same tab; storage events cover others).
const listeners = new Set<() => void>();
export function onSavedChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const changed = () => listeners.forEach((fn) => fn());
const local = (): Store | null => (typeof localStorage === 'undefined' ? null : localStorage);

/** The sheet as an entry: every step's sheet blocks, and the summary. */
export function sheetEntry(ex: Explanation, blocks: readonly { step: number; prim: Parameters<typeof blockText>[0] }[], fileId: string, page: number, now = new Date()): SavedSheet {
  return {
    id: `${fileId}#${page}`,
    fileId,
    page,
    savedAt: now.toISOString(),
    summary: ex.explanation,
    items: blocks.map((b) => ({ step: b.step + 1, text: blockText(b.prim) })).filter((i) => i.text),
  };
}

/** One bad entry must not take down the reader page that shows it. */
const whole = (e: SavedSheet | null) =>
  !!e && typeof e.id === 'string' && typeof e.fileId === 'string' && Number.isInteger(e.page) && typeof e.summary === 'string' &&
  Array.isArray(e.items) && e.items.every((i) => i && typeof i.step === 'number' && typeof i.text === 'string');

export function savedSheets(store: Store | null = local()): SavedSheet[] {
  try {
    const v = JSON.parse(store?.getItem(SAVED_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as SavedSheet[]).filter(whole) : [];
  } catch {
    return [];
  }
}

/** Saves (or replaces) the entry. False when storage refused (private mode, full). */
export function saveSheet(e: SavedSheet, store: Store | null = local()): boolean {
  if (!store) return false;
  try {
    store.setItem(SAVED_KEY, JSON.stringify([e, ...savedSheets(store).filter((x) => x.id !== e.id)]));
    changed();
    return true;
  } catch {
    return false;
  }
}

export const isSaved = (fileId: string, page: number, store: Store | null = local()) => savedSheets(store).some((e) => e.id === `${fileId}#${page}`);

/** The saved sheet for one page of a file, if there is one. */
export const sheetFor = (fileId: string, page: number, store: Store | null = local()) => savedSheets(store).find((e) => e.id === `${fileId}#${page}`);

/** Deletes one saved sheet. False when storage refused. */
export function removeSheet(id: string, store: Store | null = local()): boolean {
  if (!store) return false;
  try {
    store.setItem(SAVED_KEY, JSON.stringify(savedSheets(store).filter((x) => x.id !== id)));
    changed();
    return true;
  } catch {
    return false;
  }
}
