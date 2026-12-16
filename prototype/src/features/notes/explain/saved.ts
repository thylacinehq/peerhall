/**
 * NOT SHOWN: the "Save to my notes" button was taken out (honesty pass, 2026-12-17) because nothing read the saved
 * sheets back. Kept for the real study-notes store (board plan P1), which should reuse this entry shape.
 *
 * "Save to my notes": the finished notebook sheet, kept as a note entry. One entry per page of a file (saving again
 * replaces it), newest first, at most 50.
 *
 * TODO(notes-store): the app has no store for a student's own study notes yet (store.ts `notes` is the guide's memory
 * of the student, not notes on a page). Until one exists the sheet is kept on this device only, in localStorage, in
 * the demo and in real builds alike. Move it into that store when it lands; the entry shape is meant to carry over.
 * Pure apart from the storage it is handed, for tests.
 */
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
const MAX = 50;

type Store = Pick<Storage, 'getItem' | 'setItem'>;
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

export function savedSheets(store: Store | null = local()): SavedSheet[] {
  try {
    const v = JSON.parse(store?.getItem(SAVED_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as SavedSheet[]).filter((e) => e && typeof e.id === 'string') : [];
  } catch {
    return [];
  }
}

/** Saves (or replaces) the entry. False when storage refused (private mode, full). */
export function saveSheet(e: SavedSheet, store: Store | null = local()): boolean {
  if (!store) return false;
  try {
    store.setItem(SAVED_KEY, JSON.stringify([e, ...savedSheets(store).filter((x) => x.id !== e.id)].slice(0, MAX)));
    return true;
  } catch {
    return false;
  }
}

export const isSaved = (fileId: string, page: number, store: Store | null = local()) => savedSheets(store).some((e) => e.id === `${fileId}#${page}`);
