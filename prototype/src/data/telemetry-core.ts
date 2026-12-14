/**
 * Crash reports with no personal data and no running cost. This is the body; `telemetry.ts` is the small
 * front that is in the first load and loads this file only when an error happens or a sink is plugged in.
 *
 * What leaves this device (only in Supabase mode, only after scrubbing): a short message with emails,
 * numbers, URLs and long tokens removed, up to six `file:line` stack frames, the ROUTE PATTERN (`/notes/:id`,
 * never the real address), the app version, the browser family and the time. No user id, no name, no file
 * names, no query strings. In demo mode the same reports stay in this browser and show on /dev/errors.
 *
 * Nothing is sent until the page has been idle, and the sink (the Supabase insert) is plugged in by
 * `api/index.ts`, so this file never imports supabase-js.
 */

export type ErrorSource = 'error' | 'rejection' | 'boundary';

export interface ErrorReport {
  source: ErrorSource;
  message: string;
  frames: string[];
  route: string;
  app_version: string;
  browser: string;
  /** ISO time of the first sighting. */
  occurred_at: string;
  /** How many times this same error was seen (duplicates are merged, not stored again). */
  seen: number;
}

/** Sends reports; resolves true when the server took them. */
export type ErrorSink = (rows: ErrorReport[]) => Promise<boolean>;

export const ERRORS_KEY = 'peerhall-errors';
/** New distinct reports kept per day. Repeats of one are merged and do not count. */
export const MAX_PER_DAY = 20;
const MAX_STORED = 40;
const MAX_FRAMES = 6;

interface Store {
  day: string;
  today: number;
  items: ErrorReport[];
}

// ---------- scrubbing ----------

/** Removes what could identify a person or a file, and caps the length. */
export function scrubMessage(raw: unknown): string {
  let s = typeof raw === 'string' ? raw : raw instanceof Error ? `${raw.name}: ${raw.message}` : String(raw ?? '');
  s = s
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '<email>')
    // A URL keeps its host and path, never its query string or fragment.
    .replace(/\bhttps?:\/\/[^\s"'<>)]+/gi, (u) => u.replace(/[?#].*$/, ''))
    .replace(/\b[\w-]{24,}\b/g, '<token>')
    .replace(/\d{3,}/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
  return (s || 'Unknown error').slice(0, 300);
}

/** `file:line` for each frame, without the folder, query string or column. Works for V8 and Firefox/Safari stacks. */
export function stackFrames(stack: unknown): string[] {
  if (typeof stack !== 'string') return [];
  const out: string[] = [];
  for (const line of stack.split('\n')) {
    const m = /([^\s/\\()@]+?)(?:\?[^:\s)]*)?:(\d+):\d+\)?\s*$/.exec(line.trim());
    if (m) out.push(`${m[1]}:${m[2]}`);
    if (out.length >= MAX_FRAMES) break;
  }
  return out;
}

const LITERAL = new Set(['timetable', 'review', 'log', 'states', 'errors']);

/** `/notes/abc123/review` becomes `/notes/:id/review`. Anything after the first segment that is not a known word is an id. */
export function routePattern(pathname: string, base = '/'): string {
  let p = pathname.startsWith(base) ? pathname.slice(base.length - 1) : pathname;
  p = p.split(/[?#]/)[0];
  const seg = p.split('/').filter(Boolean);
  if (!seg.length) return '/';
  return ('/' + seg.map((s, i) => (i === 0 || LITERAL.has(s) ? s.replace(/[^\w-]/g, '').slice(0, 24) : ':id')).join('/')).slice(0, 80);
}

export function browserFamily(ua: string): string {
  if (/Edg\//.test(ua)) return 'edge';
  if (/OPR\/|Opera/.test(ua)) return 'opera';
  if (/Firefox\/|FxiOS/.test(ua)) return 'firefox';
  if (/Chrome\/|CriOS/.test(ua)) return 'chrome';
  if (/Safari\//.test(ua)) return 'safari';
  return 'other';
}

// ---------- queue ----------

const today = (now: number) => new Date(now).toISOString().slice(0, 10);

function read(storage: Pick<Storage, 'getItem'>, now: number): Store {
  try {
    const s = JSON.parse(storage.getItem(ERRORS_KEY) ?? 'null') as Store | null;
    if (s && Array.isArray(s.items)) return s.day === today(now) ? s : { ...s, day: today(now), today: 0 };
  } catch {
    /* corrupt: start again */
  }
  return { day: today(now), today: 0, items: [] };
}

const sameError = (a: ErrorReport, b: ErrorReport) => a.source === b.source && a.message === b.message && a.frames[0] === b.frames[0] && a.route === b.route;

/** Adds a report to the queue. Merges a repeat, drops anything past the daily cap. Returns whether it was stored or merged. */
export function enqueue(storage: Pick<Storage, 'getItem' | 'setItem'>, r: ErrorReport, now = Date.now()): boolean {
  const s = read(storage, now);
  const dup = s.items.find((x) => sameError(x, r));
  if (dup) dup.seen = Math.min(dup.seen + 1, 1000);
  else {
    if (s.today >= MAX_PER_DAY) return false;
    s.today++;
    s.items.push(r);
    if (s.items.length > MAX_STORED) s.items.shift();
  }
  try {
    storage.setItem(ERRORS_KEY, JSON.stringify(s));
  } catch {
    return false;
  }
  return true;
}

export function queued(storage: Pick<Storage, 'getItem'> = localStorage, now = Date.now()): ErrorReport[] {
  return read(storage, now).items;
}

export function clearQueue(storage: Pick<Storage, 'removeItem'> = localStorage) {
  storage.removeItem(ERRORS_KEY);
}

/** Sends everything queued; keeps it if the server did not take it. Only the reports that were sent are removed. */
export async function flush(sink: ErrorSink, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage, now = Date.now()): Promise<boolean> {
  const s = read(storage, now);
  if (!s.items.length) return true;
  const batch = s.items.slice();
  let ok = false;
  try {
    ok = await sink(batch);
  } catch {
    ok = false;
  }
  if (ok) {
    const cur = read(storage, now);
    // Keep a report only if it was seen again after the batch was taken.
    cur.items = cur.items.filter((x) => !batch.some((b) => sameError(b, x) && x.seen <= b.seen));
    try {
      storage.setItem(ERRORS_KEY, JSON.stringify(cur));
    } catch {
      /* the reports were sent; a full disk only means they may be sent again */
    }
  }
  return ok;
}

// ---------- the browser side ----------

let sink: ErrorSink | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let busy = false;

/** Plug in where reports go. Supabase mode only; demo never calls this, so demo reports stay on the device. */
export function setErrorSink(s: ErrorSink | null) {
  sink = s;
  if (s) schedule(1000);
}

function schedule(ms: number) {
  if (!sink || timer || typeof window === 'undefined') return;
  timer = setTimeout(() => {
    timer = undefined;
    const run = () => {
      if (!sink || busy) return;
      busy = true;
      void flush(sink).finally(() => (busy = false));
    };
    // The window can be gone by the time this fires (a test environment torn down under a pending timer).
    if (typeof window === 'undefined') return;
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
    ric ? ric(run) : run();
  }, ms);
}

/** Records one error. Never throws: a reporter that crashes the app would be worse than none. */
export function reportError(source: ErrorSource, err: unknown, pathname?: string): void {
  try {
    const stack = err instanceof Error ? err.stack : undefined;
    const version = typeof __APP_VERSION__ === 'undefined' ? 'dev' : __APP_VERSION__;
    const r: ErrorReport = {
      source,
      message: scrubMessage(err),
      frames: stackFrames(stack),
      route: routePattern(pathname ?? location.pathname, import.meta.env.BASE_URL),
      app_version: version.slice(0, 24),
      browser: browserFamily(navigator.userAgent),
      occurred_at: new Date().toISOString(),
      seen: 1,
    };
    if (enqueue(localStorage, r)) schedule(3000);
  } catch {
    /* ignore */
  }
}
