/**
 * Where an explanation comes from. Demo build (no backend): the hand-written script for the bundled sample page, so
 * the feature can be seen and tested offline. Real build: the explain-page Edge Function, which only answers the
 * team (it runs on a free-tier key that must never see a student's notes). Either way the page's own text items are
 * read here first, and every answer goes through the same cleaner, so nothing is drawn on words the page lacks.
 */
import { REAL } from '../../../data/mode';
import { cleanExplanation, type Explanation } from './explain-core';
import { DEMO_EXPLANATION, DEMO_FILE, DEMO_PAGE } from './demo-script';
import { LITTLE_TEXT, pageItems, textLength, type PageItem, type RawItem } from './page-items';

/** The steps the loading state names, in order. Each is real work, shown as it happens. */
export type Phase = 'reading' | 'looking' | 'planning';
export const PHASE_TEXT: Record<Phase, string> = {
  reading: 'Reading the page',
  looking: 'Looking at the picture',
  planning: 'Planning the drawing',
};

export type OffState = 'ai_off' | 'not_team' | 'over_cap' | 'error' | 'demo_page' | 'no_text' | 'local_file';
export type Outcome = { state: 'ok'; ex: Explanation; items: PageItem[]; cached: boolean } | { state: OffState };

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
  (body: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A question about a figure sends the page picture even when the page has text. */
const ABOUT_A_PICTURE = /diagram|figure|graph|picture|image|drawing|draw|chart|sketch|tree|circuit/i;
const OFF = new Set(['ai_off', 'not_team', 'over_cap', 'error']);

export async function readItems(doc: DocLike, page: number): Promise<PageItem[]> {
  const pg = await doc.getPage(page);
  const tc = await pg.getTextContent();
  const vp = pg.getViewport({ scale: 1, rotation: pg.rotate });
  return pageItems(tc.items.filter((i): i is RawItem => !!i && typeof i === 'object' && 'str' in i && 'transform' in i), vp);
}

/** A small JPEG of the page (768 px wide), base64 without the data: prefix. */
async function pageJpeg(doc: DocLike, page: number): Promise<string | null> {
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
    return data.length > 380_000 ? null : data;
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
  /** Demo only: how long "Planning the drawing" stays up (the script is instant). */
  demoPauseMs?: number;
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
    if (a.fileId !== DEMO_FILE || a.page !== DEMO_PAGE) return { state: 'demo_page' };
    a.onPhase('planning');
    await new Promise((r) => setTimeout(r, a.demoPauseMs ?? 450));
    return { state: 'ok', ex: cleanExplanation(DEMO_EXPLANATION, ids), items, cached: true };
  }

  if (!UUID.test(a.fileId)) return { state: 'local_file' };
  const question = a.question?.trim().slice(0, 300) || undefined;
  let image: string | null = null;
  if (textLength(items) < LITTLE_TEXT || (question && ABOUT_A_PICTURE.test(question))) {
    a.onPhase('looking');
    image = await pageJpeg(a.doc, a.page);
  }
  if (!items.length && !image) return { state: 'no_text' };
  a.onPhase('planning');
  const { data, error } = await a.invoke({
    fileId: a.fileId,
    page: a.page,
    items,
    ...(question ? { question } : {}),
    ...(a.topic ? { topic: a.topic.slice(0, 120) } : {}),
    ...(image ? { image: { mime: 'image/jpeg', data: image } } : {}),
  }).catch(() => ({ data: null, error: true }));
  const d = (data ?? {}) as Record<string, unknown>;
  if (error || typeof d.state !== 'string') return { state: 'error' };
  if (d.state !== 'ok') return { state: OFF.has(d.state) ? (d.state as OffState) : 'error' };
  const ex = cleanExplanation(d, ids);
  if (!ex.explanation && !ex.steps.length) return { state: 'error' };
  return { state: 'ok', ex, items, cached: d.cached === true };
}

export const OFF_TEXT: Record<OffState, string> = {
  ai_off: 'The tutor is switched off right now.',
  not_team: 'Explain this page is for the Peerhall team while it is being tested.',
  over_cap: "Today's explanations are used up. Try again tomorrow.",
  error: "Couldn't explain this page just now.",
  demo_page: 'In the demo the tutor has one page ready: Greedy method notes, page 4 (Dijkstra).',
  no_text: 'This page has no text the tutor can read yet.',
  local_file: 'Only files shared with your class can be explained.',
};
