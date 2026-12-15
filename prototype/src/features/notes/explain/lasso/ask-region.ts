/**
 * Explain, scoped to the part of the page the student looped. Same three sources as a whole-page explanation, kept
 * apart from explain-source.ts so the two can change without stepping on each other:
 *  - real build: the explain-page function, with `focus` (team only, like the rest of Explain);
 *  - dev demo with VITE_EXPLAIN_PROXY set: the local proxy that mimics that function (it may ignore focus; the
 *    answer is cleaned to the loop either way);
 *  - demo: the hand-written answers in demo-focus.ts, or "Live answers need the AI connection".
 * Every answer goes through the same cleaner with the loop's scope, so marks far from the loop are never drawn.
 */
import { REAL } from '../../../../data/mode';
import { cleanExplanation, focusScope, itemsInPolygon, type Focus } from '../explain-core';
import { OFF_TEXT, readItems, type DocLike, type Invoke, type Outcome, type OffState, type Phase } from '../explain-source';
import { demoFocusAnswer } from './demo-focus';

export type FocusState = OffState | 'demo_region' | 'empty_region';

export const FOCUS_TEXT: Record<'demo_region' | 'empty_region', string> = {
  demo_region: 'Live answers need the AI connection. In the demo, loop the relaxation line or the first graph on Greedy method notes, page 4.',
  empty_region: 'There are no words inside that loop to ask about.',
};
/** The note for a state, whole-page or looped. */
export const offText = (s: string) => (FOCUS_TEXT as Record<string, string>)[s] ?? (OFF_TEXT as Record<string, string>)[s] ?? OFF_TEXT.error;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OFF = new Set(['ai_off', 'not_team', 'over_cap', 'error']);

/** Dev demo only: the local explain proxy. Unset in every real and public build. A bare flag means the usual port. */
function proxyBase(): string | null {
  if (REAL) return null;
  const v = (import.meta.env?.VITE_EXPLAIN_PROXY as string | undefined)?.trim();
  if (!v) return null;
  return (/^https?:\/\//.test(v) ? v : 'http://127.0.0.1:5765').replace(/\/$/, '');
}

export interface FocusRunArgs {
  doc: DocLike;
  fileId: string;
  page: number;
  focus: Focus;
  topic?: string;
  onPhase: (p: Phase) => void;
  invoke?: Invoke;
  demoPauseMs?: number;
  /** Tests: a fetch to use for the proxy. */
  fetcher?: typeof fetch;
  proxy?: string | null;
}

/** The state is a FocusState; typed as Outcome so the layer's view needs no new branch. */
export async function runFocused(a: FocusRunArgs): Promise<Outcome> {
  a.onPhase('reading');
  let items;
  try {
    items = await readItems(a.doc, a.page);
  } catch {
    return { state: 'error' };
  }
  const ids = new Set(items.map((i) => i.id));
  const caught = itemsInPolygon(a.focus.polygon, items).map((i) => i.id);
  // A loop round nothing never reaches a model (the lasso already says so; this is the backstop).
  if (!caught.length) return { state: 'empty_region' as OffState };
  const scope = focusScope(a.focus.polygon, items);
  const focus: Focus = { ...a.focus, items: caught, question: a.focus.question.trim().slice(0, 300) };
  const body = {
    fileId: a.fileId,
    page: a.page,
    items,
    question: focus.question,
    ...(a.topic ? { topic: a.topic.slice(0, 120) } : {}),
    focus,
  };
  const fromReply = (d: Record<string, unknown>, cached: boolean): Outcome | null => {
    const ex = cleanExplanation(d, ids, scope);
    return ex.explanation || ex.steps.length ? { state: 'ok', ex, items, cached } : null;
  };

  if (REAL && a.invoke) {
    if (!UUID.test(a.fileId)) return { state: 'local_file' };
    a.onPhase('planning');
    const { data, error } = await a.invoke(body).catch(() => ({ data: null, error: true }));
    const d = (data ?? {}) as Record<string, unknown>;
    if (error || typeof d.state !== 'string') return { state: 'error' };
    if (d.state !== 'ok') return { state: OFF.has(d.state) ? (d.state as OffState) : 'error' };
    return fromReply(d, d.cached === true) ?? { state: 'error' };
  }

  const base = a.proxy === undefined ? proxyBase() : a.proxy;
  if (base) {
    a.onPhase('planning');
    try {
      const res = await (a.fetcher ?? fetch)(`${base}/explain-page`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const d = (await res.json()) as Record<string, unknown>;
      const live = res.ok && d.state === 'ok' ? fromReply(d, d.cached === true) : null;
      if (live) return live;
    } catch {
      /* falls through to the written answers */
    }
  }

  const written = demoFocusAnswer(a.fileId, a.page, caught, focus.question);
  if (!written) return { state: 'demo_region' as OffState };
  a.onPhase('planning');
  await new Promise((r) => setTimeout(r, a.demoPauseMs ?? 450));
  return fromReply(written as unknown as Record<string, unknown>, true) ?? { state: 'demo_region' as OffState };
}
