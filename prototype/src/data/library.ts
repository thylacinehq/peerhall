/**
 * The student's own view of the library: what they have hidden, saved and archived, and what they have opened.
 * Pure functions plus a parser, small enough for the first load (the cleanup list lives in library-cleanup.ts,
 * which pulls in the fingerprint code). Every
 * action here changes only this student's view: it never deletes a classmate's copy, and nothing is deleted
 * without a second, separate tap (and never for a file somebody else shared).
 */
export const DAY_MS = 24 * 60 * 60 * 1000;
/** A term is about five months. A file older than this, and not opened for OLD_UNOPENED_DAYS, is "old term". */
export const OLD_TERM_DAYS = 150;
export const OLD_UNOPENED_DAYS = 90;

export interface LibraryPrefs {
  v: 1;
  /** Removed from my view, by id and when. Undoable. */
  hidden: Record<string, string>;
  saved: Record<string, string>;
  /** "Close the term": everything added before this moment is archived in my view. */
  archivedBefore?: string;
  /** Last time I opened a file, and a module's notes (key `node:<id>`). Used for "not opened this fortnight". */
  opened: Record<string, string>;
}

export const emptyPrefs = (): LibraryPrefs => ({ v: 1, hidden: {}, saved: {}, opened: {} });
export const PREFS_KEY = 'peerhall-library';

const obj = (x: unknown): Record<string, string> => {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(x)) if (typeof v === 'string' && Number.isFinite(Date.parse(v))) out[k] = v;
  return out;
};

/** Whatever was in storage, reduced to a record. A hand-edited value cannot break the library. */
export function parsePrefs(raw: string | null): LibraryPrefs {
  if (!raw) return emptyPrefs();
  try {
    const o = JSON.parse(raw) as Partial<LibraryPrefs> | null;
    if (!o || o.v !== 1) return emptyPrefs();
    const before = typeof o.archivedBefore === 'string' && Number.isFinite(Date.parse(o.archivedBefore)) ? o.archivedBefore : undefined;
    return { v: 1, hidden: obj(o.hidden), saved: obj(o.saved), opened: obj(o.opened), ...(before ? { archivedBefore: before } : {}) };
  } catch {
    return emptyPrefs();
  }
}

const put = (m: Record<string, string>, k: string, at: string) => ({ ...m, [k]: at });
const drop = (m: Record<string, string>, k: string) => {
  if (!(k in m)) return m;
  const { [k]: _gone, ...rest } = m;
  void _gone;
  return rest;
};

export const hide = (p: LibraryPrefs, id: string, at: Date): LibraryPrefs => ({ ...p, hidden: put(p.hidden, id, at.toISOString()) });
export const unhide = (p: LibraryPrefs, id: string): LibraryPrefs => (id in p.hidden ? { ...p, hidden: drop(p.hidden, id) } : p);
export const toggleSaved = (p: LibraryPrefs, id: string, at: Date): LibraryPrefs => ({ ...p, saved: id in p.saved ? drop(p.saved, id) : put(p.saved, id, at.toISOString()) });
export const closeTerm = (p: LibraryPrefs, at: Date): LibraryPrefs => ({ ...p, archivedBefore: at.toISOString() });
export const reopenTerm = (p: LibraryPrefs): LibraryPrefs => {
  if (!p.archivedBefore) return p;
  const { archivedBefore: _a, ...rest } = p;
  void _a;
  return rest;
};
export const markOpened = (p: LibraryPrefs, keys: string[], at: Date): LibraryPrefs => ({ ...p, opened: keys.reduce((m, k) => put(m, k, at.toISOString()), p.opened) });

/** Anything with an id and a date it came in. */
export interface Dated {
  id: string;
  at: string;
}

export const isArchived = (p: LibraryPrefs, item: Dated) => !!p.archivedBefore && item.at < p.archivedBefore;
export const isHidden = (p: LibraryPrefs, id: string) => id in p.hidden;

/** What shows by default: not hidden, not archived. `archived: true` adds the archived ones back. */
export function inMyView<T extends Dated>(items: T[], p: LibraryPrefs, opts: { archived?: boolean } = {}): T[] {
  return items.filter((i) => !isHidden(p, i.id) && (opts.archived || !isArchived(p, i)));
}

// ---------- sizes ----------

export interface Meter {
  used: number;
  total: number;
  /** 0 to 1, for the bar. */
  frac: number;
  /** Over 80%: say so. */
  warn: boolean;
}
export const WARN_AT = 0.8;
export function meter(used: number, total: number): Meter {
  const u = Math.max(0, used);
  const frac = total > 0 ? Math.min(1, u / total) : 0;
  return { used: u, total, frac, warn: frac >= WARN_AT };
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0 KB';
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(n >= 10 * 1024 ** 3 ? 0 : 1)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(n >= 100 * 1024 ** 2 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}
