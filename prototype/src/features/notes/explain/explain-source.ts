/**
 * Where an explanation comes from. Demo build (no backend): the hand-written script for the bundled sample page, ten
 * AI-made plans for other sample pages (fixtures/examples.json), or, with the dev proxy, a live answer on any page, so
 * the feature can be seen and tested offline. Real build: the explain-page Edge Function, which only answers the
 * team (it runs on a free-tier key that must never see a student's notes). Either way the page's own text items are
 * read here first, and every answer goes through the same cleaner, so nothing is drawn on words the page lacks.
 */
import { REAL } from '../../../data/mode';
import { cleanExplanation, type Explanation } from './explain-core';
import { DEMO_EXPLANATION, DEMO_FILE, DEMO_PAGE } from './demo-script';
import { pageItems, type PageItem, type RawItem } from './page-items';

/** The steps the loading state names, in order. Each is real work, shown as it happens. */
export type Phase = 'reading' | 'looking' | 'planning';
export const PHASE_TEXT: Record<Phase, string> = {
  reading: 'Reading the page',
  looking: 'Looking at the picture',
  planning: 'Planning the drawing',
};

/** 'busy': the model was rate limited or overloaded (the server already retried once). Like 'error', it offers Retry. */
export type OffState = 'ai_off' | 'not_team' | 'over_cap' | 'error' | 'busy' | 'demo_page' | 'no_text' | 'local_file' | 'demo_only';
/** The states that end in a Retry button. */
export const RETRYABLE: ReadonlySet<string> = new Set(['error', 'busy']);
/** The longest the reader waits for an answer, from "Reading the page" on. Then it says so and offers Retry, so it
 * never sits on "Planning the drawing" for good. The server's own budget (two tries of 30 s) can run past this; a
 * late answer is still cached there, so Retry often gets it at once. */
export const EXPLAIN_TIMEOUT_MS = 45_000;
/** redo: the dev proxy's stream failed after some steps were drawn and its second answer starts differently, so the
 * reader goes back to step 1 (the first step says "let me redo that"). */
export type Outcome = { state: 'ok'; ex: Explanation; items: PageItem[]; cached: boolean; redo?: boolean } | { state: OffState };

/** The part of a pdf.js document this needs. */
export interface DocLike {
  getPage(n: number): Promise<{
    rotate: number;
    getViewport(o: { scale: number; rotation?: number }): { width: number; height: number; transform: number[] };
    getTextContent(): Promise<{ items: unknown[] }>;
    render?(o: { canvas: HTMLCanvasElement; viewport: unknown }): { promise: Promise<unknown> };
  }>;
}

export interface Invoke {
  /** `signal` aborts the request (the reader gave up, or the panel closed). */
  (body: Record<string, unknown>, signal?: AbortSignal): Promise<{ data: unknown; error: unknown }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OFF = new Set(['ai_off', 'not_team', 'over_cap', 'error', 'busy', 'demo_only']);

/** One call to the explain-page function: its reply when the state is ok, else the off state. A throw, an error, a
 * reply with no state or a state this reader does not know are all 'error'. */
export async function callFunction(invoke: Invoke, body: Record<string, unknown>, signal?: AbortSignal): Promise<{ state: 'ok'; d: Record<string, unknown> } | { state: OffState }> {
  const { data, error } = await invoke(body, signal).catch(() => ({ data: null, error: true }));
  if (error) return { state: await invokeError(error) };
  const d = (data ?? {}) as Record<string, unknown>;
  if (typeof d.state !== 'string') return { state: 'error' };
  if (d.state !== 'ok') return { state: OFF.has(d.state) ? (d.state as OffState) : 'error' };
  return { state: 'ok', d };
}

/**
 * Runs an explanation with a time limit. Past `ms` the request is aborted and the answer is { state: 'error' }, which
 * the reader shows with Retry. `streaming`: steps are already on screen (the dev proxy), so the stream is left to end
 * on its own instead. A run that throws is 'error' too.
 */
export function withDeadline(run: (signal: AbortSignal) => Promise<Outcome>, ms = EXPLAIN_TIMEOUT_MS, ctrl = new AbortController(), streaming?: () => boolean): Promise<Outcome> {
  return new Promise((resolve) => {
    let over = false;
    const timer = setTimeout(() => {
      if (streaming?.()) return;
      over = true;
      ctrl.abort();
      resolve({ state: 'error' });
    }, ms);
    const end = (o: Outcome) => {
      if (over) return;
      clearTimeout(timer);
      resolve(o);
    };
    run(ctrl.signal).then(end, () => end({ state: 'error' }));
  });
}

/**
 * The off state for a failed function call. supabase-js hands a non-2xx reply back as an error whose `context` is the
 * Response; the one that is not a plain failure is the free-key guard's 403 { error: "demo_only" } (explain-page runs
 * on a free key that only gets the bundled demo samples until the paid AI is connected).
 */
export async function invokeError(error: unknown): Promise<OffState> {
  const res = (error as { context?: unknown } | null)?.context as { status?: number; clone?: () => { json(): Promise<unknown> } } | undefined;
  // The platform itself turned the call away: too many requests, or no worker free just now.
  if (res?.status === 429 || res?.status === 503) return 'busy';
  if (res?.status === 403 && typeof res.clone === 'function') {
    try {
      if (((await res.clone().json()) as { error?: unknown } | null)?.error === 'demo_only') return 'demo_only';
    } catch {
      /* not JSON: a plain failure */
    }
  }
  return 'error';
}

export async function readItems(doc: DocLike, page: number): Promise<PageItem[]> {
  const pg = await doc.getPage(page);
  const tc = await pg.getTextContent();
  const vp = pg.getViewport({ scale: 1, rotation: pg.rotate });
  return pageItems(tc.items.filter((i): i is RawItem => !!i && typeof i === 'object' && 'str' in i && 'transform' in i), vp);
}

/** Base64 characters of the page picture at most (about 280 KB of JPEG); the server takes up to 400,000. */
export const MAX_JPEG_CHARS = 380_000;

/** A small JPEG of the page (768 px wide), base64 without the data: prefix. Null when it cannot be drawn or is too big:
 * the page then goes as text only. */
export async function pageJpeg(doc: DocLike, page: number): Promise<string | null> {
  try {
    const pg = await doc.getPage(page);
    const base = pg.getViewport({ scale: 1, rotation: pg.rotate });
    const vp = pg.getViewport({ scale: 768 / base.width, rotation: pg.rotate });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    const ctx = c.getContext('2d');
    if (!ctx || !pg.render) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvas: c, viewport: vp }).promise;
    const url = c.toDataURL('image/jpeg', 0.7);
    c.width = 0;
    c.height = 0;
    const data = url.slice(url.indexOf(',') + 1);
    return data.length > MAX_JPEG_CHARS ? null : data;
  } catch {
    return null;
  }
}

export interface RunArgs {
  doc: DocLike;
  fileId: string;
  page: number;
  question?: string;
  topic?: string;
  onPhase: (p: Phase) => void;
  /** Real build only: calls the explain-page function. */
  invoke?: Invoke;
  /** Aborts the request (see withDeadline). */
  signal?: AbortSignal;
  /** Demo only: how long "Planning the drawing" stays up (the script is instant). */
  demoPauseMs?: number;
  /** Dev proxy only: the steps that have arrived so far, while the rest of the answer is still being written. */
  onPartial?: (o: Outcome) => void;
}

/** Dev demo only: the local explain proxy (scratchpad proxy.mjs), same request and reply as the explain-page function.
 * Unset in every real and public build. */
export const DEV_PROXY: string | undefined = (() => {
  const v = REAL ? undefined : (import.meta.env?.VITE_EXPLAIN_PROXY as string | undefined);
  return v && /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(v) ? v : undefined;
})();

/** Asks the dev proxy. It streams NDJSON: `{"step": {...}}` lines as each step is complete (so the pen can start on
 * step 1 while the rest is written), then one line shaped like the function's reply. Proxy down: null (the caller
 * falls back to the saved plans). Proxy up but the answer failed: an honest error, even after steps were shown. */
async function askProxy(base: string, a: RunArgs, items: PageItem[], ids: ReadonlySet<string>): Promise<Outcome | null> {
  let res: Response;
  try {
    res = await fetch(`${base.replace(/\/$/, '')}/explain-page`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/x-ndjson' },
      body: JSON.stringify({ fileId: a.fileId, page: a.page, items, ...(a.topic ? { topic: a.topic.slice(0, 120) } : {}) }),
      signal: a.signal,
    });
  } catch {
    return null;
  }
  if (!res.ok || !res.body) return { state: 'error' };
  const steps: unknown[] = [];
  let final: Record<string, unknown> | null = null;
  const take = (line: string) => {
    if (!line.trim()) return;
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    if (o.step && typeof o.step === 'object') {
      steps.push(o.step);
      const ex = cleanExplanation({ explanation: '', steps }, ids, items);
      if (ex.steps.length) a.onPartial?.({ state: 'ok', ex, items, cached: false });
    } else if (typeof o.state === 'string') final = o;
  };
  try {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        take(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
      }
    }
    take(buf);
  } catch {
    return { state: 'error' };
  }
  const d = final as Record<string, unknown> | null;
  if (!d || d.state !== 'ok') return { state: d && OFF.has(d.state as string) ? (d.state as OffState) : 'error' };
  const ex = cleanExplanation(d, ids, items);
  return ex.explanation || ex.steps.length ? { state: 'ok', ex, items, cached: d.cached === true, ...(d.redo === true ? { redo: true } : {}) } : { state: 'error' };
}

export async function runExplain(a: RunArgs): Promise<Outcome> {
  a.onPhase('reading');
  let items: PageItem[];
  try {
    items = await readItems(a.doc, a.page);
  } catch {
    return { state: 'error' };
  }
  const ids = new Set(items.map((i) => i.id));

  if (!REAL || !a.invoke) {
    // Dev demo with the local proxy (VITE_EXPLAIN_PROXY): the AI is asked live, on any demo page.
    if (!REAL && DEV_PROXY) {
      a.onPhase('planning');
      const live = await askProxy(DEV_PROXY, a, items, ids);
      if (live) return live;
    }
    if (a.fileId === DEMO_FILE && a.page === DEMO_PAGE) {
      a.onPhase('planning');
      await new Promise((r) => setTimeout(r, a.demoPauseMs ?? 450));
      return { state: 'ok', ex: cleanExplanation(DEMO_EXPLANATION, ids), items, cached: true };
    }
    // Ten more pages with a plan the AI made earlier, loaded only when asked (kept out of the first-load bundle).
    if (!REAL) {
      const plan = await import('./fixtures/examples.json')
        .then((m) => (m.default.plans as Record<string, unknown>)[`${a.fileId}#${a.page}`])
        .catch(() => undefined);
      if (plan) {
        a.onPhase('planning');
        const ex = cleanExplanation(plan, ids);
        if (ex.explanation || ex.steps.length) return { state: 'ok', ex, items, cached: true };
      }
    }
    return { state: 'demo_page' };
  }

  if (!UUID.test(a.fileId)) return { state: 'local_file' };
  const question = a.question?.trim().slice(0, 300) || undefined;
  // The picture always goes: the text layer misses figures, scans and math (LaTeX formulas extract as junk), and the
  // model reads those from the picture. If it cannot be drawn, the page goes as text only.
  a.onPhase('looking');
  const image = await pageJpeg(a.doc, a.page);
  if (!items.length && !image) return { state: 'no_text' };
  a.onPhase('planning');
  const r = await callFunction(a.invoke, {
    fileId: a.fileId,
    page: a.page,
    items,
    ...(question ? { question } : {}),
    ...(a.topic ? { topic: a.topic.slice(0, 120) } : {}),
    ...(image ? { image: { mime: 'image/jpeg', data: image } } : {}),
  }, a.signal);
  if (r.state !== 'ok') return r;
  const d = r.d;
  const ex = cleanExplanation(d, ids, items);
  if (!ex.explanation && !ex.steps.length) return { state: 'error' };
  return { state: 'ok', ex, items, cached: d.cached === true };
}

export const OFF_TEXT: Record<OffState, string> = {
  ai_off: 'The tutor is switched off right now.',
  not_team: 'Explain this page is for the Peerhall team while it is being tested.',
  over_cap: "Today's explanations are used up. Try again tomorrow.",
  error: 'The tutor could not answer just now.',
  busy: 'Busy right now. Try again in a moment.',
  demo_page: 'In the demo the tutor has a few pages ready, such as Greedy method notes, page 4 (Dijkstra).',
  no_text: 'This page has no text the tutor can read yet.',
  local_file: 'Only files shared with your class can be explained.',
  demo_only: 'Explain on real notes turns on when the paid AI is connected.',
};
