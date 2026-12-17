/**
 * Small things the student did on this device that must survive a reload: the "Mark done" ticks on Coming up and the
 * last page read in each subject (the resume hero). One localStorage key per signed-in user, so a shared laptop never
 * shows one student's ticks to the next. Both keys start with `peerhall-`, so wipeThisDevice() removes them.
 */
import { useApp } from './store';
import type { ID } from './types';
import type { CardDue } from '../features/practice/practice-logic';

export const DONE_PREFIX = 'peerhall-done:';
export const LAST_READ_PREFIX = 'peerhall-last-read:';
export const HOME_VISIT_PREFIX = 'peerhall-home-visit:';
export const PRACTICE_DUE_PREFIX = 'peerhall-practice-due:';
/** Enough for a year of deadlines; the oldest ticks drop first. */
const MAX_DONE = 400;
const MAX_READ = 60;

type Store = Pick<Storage, 'getItem' | 'setItem'>;
type LastRead = Record<ID, { fileId: ID; page: number; at: string }>;

const local = (): Store | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

const readJson = (st: Store | null, key: string): unknown => {
  try {
    const raw = st?.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Only `id: true` entries; anything else in the key is dropped. */
export function parseDone(v: unknown): Record<ID, true> {
  const out: Record<ID, true> = {};
  if (isObj(v)) for (const [k, x] of Object.entries(v)) if (x === true) out[k] = true;
  return out;
}

/** Only well-formed entries: a file id, a page of 1 or more, and a time. */
export function parseLastRead(v: unknown): LastRead {
  const out: LastRead = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) {
    if (!isObj(x)) continue;
    const { fileId, page, at } = x;
    if (typeof fileId === 'string' && typeof page === 'number' && Number.isFinite(page) && page >= 1 && typeof at === 'string' && Number.isFinite(Date.parse(at))) out[k] = { fileId, page, at };
  }
  return out;
}

/** Only well-formed entries: a YYYY-MM-DD day, a whole step of 0 or more, and an optional sureMiss flag. */
export function parseCardDue(v: unknown): Record<ID, CardDue> {
  const out: Record<ID, CardDue> = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) {
    if (!isObj(x)) continue;
    const { due, step, sureMiss } = x;
    if (typeof due !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(due) || typeof step !== 'number' || !Number.isInteger(step) || step < 0) continue;
    out[k] = sureMiss === true ? { due, step, sureMiss: true } : { due, step };
  }
  return out;
}

const write = (st: Store | null, key: string, value: unknown) => {
  try {
    st?.setItem(key, JSON.stringify(value));
  } catch {
    /* full or blocked storage: the state still holds for this visit */
  }
};

const trimDone = (d: Record<ID, true>) => {
  const keys = Object.keys(d);
  return keys.length <= MAX_DONE ? d : Object.fromEntries(keys.slice(-MAX_DONE).map((k) => [k, true as const]));
};
const trimRead = (r: LastRead) => {
  const e = Object.entries(r);
  return e.length <= MAX_READ ? r : Object.fromEntries(e.sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, MAX_READ));
};

let unbind: (() => void) | undefined;
let bound: string | undefined;

/**
 * Loads this user's saved ticks and resume pages into the app store, then saves every later change. Calling it again
 * for another user switches keys; for the same user it does nothing. Returns the unbind function (tests use it).
 */
export function bindDeviceMemory(userId: string, st: Store | null = local()): () => void {
  if (bound === userId && unbind) return unbind;
  // A switch from another user starts clean: their ticks must not carry into this account.
  const carry = bound === undefined;
  unbind?.();
  bound = userId;
  const doneKey = DONE_PREFIX + userId;
  const readKey = LAST_READ_PREFIX + userId;
  const savedDone = parseDone(readJson(st, doneKey));
  const savedRead = parseLastRead(readJson(st, readKey));
  // Anything ticked before the user was known stays ticked; on the same subject the newer page wins.
  useApp.setState((s) => {
    if (!carry) return { done: savedDone, lastRead: savedRead };
    const lastRead: LastRead = { ...savedRead };
    for (const [k, v] of Object.entries(s.lastRead)) if (!lastRead[k] || v.at > lastRead[k].at) lastRead[k] = v;
    return { done: { ...savedDone, ...s.done }, lastRead };
  });
  const stop = useApp.subscribe((s, prev) => {
    if (s.done !== prev.done) write(st, doneKey, trimDone(s.done));
    if (s.lastRead !== prev.lastRead) write(st, readKey, trimRead(s.lastRead));
  });
  unbind = () => {
    stop();
    unbind = undefined;
  };
  return unbind;
}

let unbindDue: (() => void) | undefined;
let boundDue: string | undefined;

/**
 * The practice schedule (when each card is due), per user, in both modes: "comes back tomorrow" has to hold after a
 * reload, or the summary would promise a day nothing remembers. Same rules as bindDeviceMemory: a switch to another
 * user starts from that user's own key, and answers given before the user was known are kept.
 */
export function bindPracticeDue(userId: string, st: Store | null = local()): () => void {
  if (boundDue === userId && unbindDue) return unbindDue;
  const carry = boundDue === undefined;
  unbindDue?.();
  boundDue = userId;
  const key = PRACTICE_DUE_PREFIX + userId;
  const saved = parseCardDue(readJson(st, key));
  useApp.setState((s) => ({ cardDue: carry ? { ...saved, ...s.cardDue } : saved }));
  const stop = useApp.subscribe((s, prev) => {
    if (s.cardDue !== prev.cardDue) write(st, key, s.cardDue);
  });
  unbindDue = () => {
    stop();
    unbindDue = undefined;
  };
  return unbindDue;
}

const visits = new Map<string, string | undefined>();

/**
 * When this user last opened the app on this device, before this page load. Read once per load and per user, then
 * the key moves to now, so "new since your last visit" holds still while the student moves between pages.
 */
export function lastVisit(userId: string, st: Store | null = local(), now = new Date()): string | undefined {
  if (visits.has(userId)) return visits.get(userId);
  const key = HOME_VISIT_PREFIX + userId;
  let prev: string | undefined;
  try {
    const raw = st?.getItem(key) ?? null;
    prev = raw && Number.isFinite(Date.parse(raw)) ? raw : undefined;
  } catch {
    prev = undefined;
  }
  try {
    st?.setItem(key, now.toISOString());
  } catch {
    /* blocked storage: every visit reads as the first */
  }
  visits.set(userId, prev);
  return prev;
}
