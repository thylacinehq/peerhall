/**
 * The cleanup list: files worth removing from the student's own view, built from the sha256 and page
 * fingerprints files already carry. Never deletes anything; the suggestion is one tap to hide.
 */
import { CONTAINED_AT, MIN_COMPARABLE_PAGES, containment } from '../ingest/fingerprint';
import { DAY_MS, OLD_TERM_DAYS, OLD_UNOPENED_DAYS, isHidden, type LibraryPrefs } from './library';

export interface CleanupFile {
  id: string;
  name: string;
  bytes: number;
  /** When it came in (ISO). */
  at: string;
  sha256?: string;
  hashes: (string | null)[];
  /** True when the student added it. Only these are ever suggested: a classmate's copy is theirs. */
  mine: boolean;
}

export type CleanupKind = 'duplicate' | 'superseded' | 'old-term';
export interface CleanupItem {
  fileId: string;
  name: string;
  kind: CleanupKind;
  reason: string;
  bytes: number;
  /** The copy that stays, for duplicates and superseded files. */
  keepId?: string;
}

const base = (n: string) => n.replace(/\.pdf$/i, '');

/**
 * Files worth removing from my view, each with the reason and the size. Order of judgement: an exact or
 * contained duplicate first, then an older version that a newer file fully contains, then an old-term file
 * nobody opened lately. A file appears once. Already-hidden files are left out. The earlier copy keeps the
 * credit, so it is the later copy that is suggested.
 */
export function cleanupList(files: CleanupFile[], p: LibraryPrefs, now: Date): CleanupItem[] {
  const mine = files.filter((f) => f.mine && !isHidden(p, f.id)).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const out = new Map<string, CleanupItem>();
  const add = (i: CleanupItem) => {
    if (!out.has(i.fileId)) out.set(i.fileId, i);
  };

  // 1. duplicates: the same bytes, or every hashable page already in an earlier file
  for (let i = 0; i < mine.length; i++) {
    const later = mine[i];
    for (let j = 0; j < i; j++) {
      const first = mine[j];
      if (out.has(first.id)) continue; // never keep a copy that is itself going
      if (later.sha256 && later.sha256 === first.sha256) {
        add({ fileId: later.id, name: later.name, kind: 'duplicate', reason: `Same file as "${base(first.name)}".`, bytes: later.bytes, keepId: first.id });
        break;
      }
      const c = containment(later.hashes, first.hashes);
      if (Math.min(c.aPages, c.bPages) >= MIN_COMPARABLE_PAGES && c.aInB >= CONTAINED_AT && !(c.bInA >= CONTAINED_AT && c.bPages > c.aPages)) {
        add({ fileId: later.id, name: later.name, kind: 'duplicate', reason: `Every page is already in "${base(first.name)}".`, bytes: later.bytes, keepId: first.id });
        break;
      }
    }
  }
  // 2. superseded: an older file whose pages are all in a newer, bigger one
  for (let i = 0; i < mine.length; i++) {
    const older = mine[i];
    if (out.has(older.id)) continue;
    for (let j = i + 1; j < mine.length; j++) {
      const newer = mine[j];
      if (out.has(newer.id)) continue;
      const c = containment(older.hashes, newer.hashes);
      if (Math.min(c.aPages, c.bPages) >= MIN_COMPARABLE_PAGES && c.aInB >= CONTAINED_AT && c.bPages > c.aPages) {
        const extra = c.bPages - c.shared;
        add({ fileId: older.id, name: older.name, kind: 'superseded', reason: `A newer version, "${base(newer.name)}", has all its pages and ${extra} more.`, bytes: older.bytes, keepId: newer.id });
        break;
      }
    }
  }
  // 3. old term: added long ago and not opened for a quarter
  for (const f of mine) {
    if (out.has(f.id)) continue;
    const age = (now.getTime() - Date.parse(f.at)) / DAY_MS;
    const last = p.opened[f.id] ? Date.parse(p.opened[f.id]) : Date.parse(f.at);
    if (age >= OLD_TERM_DAYS && (now.getTime() - last) / DAY_MS >= OLD_UNOPENED_DAYS) {
      add({ fileId: f.id, name: f.name, kind: 'old-term', reason: `Added ${Math.round(age / 30)} months ago and not opened since.`, bytes: f.bytes });
    }
  }
  return [...out.values()].sort((a, b) => b.bytes - a.bytes);
}

export const reclaimable = (items: CleanupItem[]) => items.reduce((n, i) => n + i.bytes, 0);

