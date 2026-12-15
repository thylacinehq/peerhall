// explain-page: what a request does, free of Deno and the network so vitest drives it with fakes. index.ts supplies
// the file lookup (under the caller's own JWT, so row-level security decides what they may read) and callAI (the
// gateway, service role). The gateway, not this file, enforces that the job is team only.
import { EXPLAIN_SCHEMA, cleanExplanation, cleanFocus, focusScope, itemLines, itemsInPolygon, polygonBounds, type Explanation } from '../_shared/ai/explain-core.ts';
import type { AIResult, JsonSchema } from '../_shared/ai/types.ts';
import type { CallArgs } from '../_shared/ai/gateway.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ITEM_ID = /^t\d{1,4}$/;
export const MAX_ITEMS = 400;
export const MAX_ITEM_CHARS = 300;
export const MAX_PAGE_CHARS = 16000;
export const MAX_QUESTION = 300;
export const MAX_TOPIC = 120;
/** Base64 characters of the page picture (about 300 KB of JPEG). The reader sends a small one. */
export const MAX_IMAGE_CHARS = 400_000;

export type OffState = 'ai_off' | 'not_team' | 'over_cap' | 'error';
export type Reply =
  | { status: 200; body: { team: boolean } }
  | { status: 200; body: { state: 'ok'; cached: boolean } & Explanation }
  | { status: 200; body: { state: OffState } }
  | { status: 400 | 404; body: { error: string } };

export interface FileRow { id: string; class_id: string | null; status: string; taken_down_at: string | null }
export interface Deps {
  /** Under the caller's JWT: a row they may not read is null. */
  getFile(id: string): Promise<FileRow | null>;
  callAI<T>(args: CallArgs): Promise<AIResult<T>>;
  /** The same team check callAI uses (SQL ai_is_team). Only answers the reader's "show the button?" probe. */
  isTeam(userId: string): Promise<boolean>;
}

interface Item { id: string; str: string; box: [number, number, number, number] }

function items(v: unknown): Item[] | null {
  if (!Array.isArray(v) || v.length > MAX_ITEMS) return null;
  const out: Item[] = [];
  const seen = new Set<string>();
  let chars = 0;
  for (const it of v) {
    if (!it || typeof it !== 'object') return null;
    const o = it as Record<string, unknown>;
    if (typeof o.id !== 'string' || !ITEM_ID.test(o.id) || seen.has(o.id)) return null;
    if (typeof o.str !== 'string' || o.str.length > MAX_ITEM_CHARS) return null;
    if (!Array.isArray(o.box) || o.box.length !== 4 || !o.box.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1)) return null;
    seen.add(o.id);
    chars += o.str.length;
    out.push({ id: o.id, str: o.str, box: o.box as Item['box'] });
  }
  return chars <= MAX_PAGE_CHARS ? out : null;
}

const optText = (v: unknown, max: number): string | null | undefined =>
  v === undefined || v === null || v === '' ? undefined : typeof v === 'string' && v.length <= max ? v.trim() : null;

export async function handle(body: unknown, userId: string, deps: Deps): Promise<Reply> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const bad = (error: string): Reply => ({ status: 400, body: { error } });
  // The reader asks once whether to show the button at all. No model call, nothing read but the caller's role.
  if (b.check === true) {
    let team = false;
    try {
      team = (await deps.isTeam(userId)) === true;
    } catch { /* no is the safe answer */ }
    return { status: 200, body: { team } };
  }
  if (typeof b.fileId !== 'string' || !UUID.test(b.fileId)) return bad('fileId');
  if (typeof b.page !== 'number' || !Number.isInteger(b.page) || b.page < 1 || b.page > 5000) return bad('page');
  const list = items(b.items);
  if (!list) return bad('items');
  const question = optText(b.question, MAX_QUESTION);
  const topic = optText(b.topic, MAX_TOPIC);
  if (question === null) return bad('question');
  if (topic === null) return bad('topic');
  let image: { mime: 'image/jpeg'; data: string } | undefined;
  if (b.image !== undefined && b.image !== null) {
    const im = b.image as Record<string, unknown>;
    if (im.mime !== 'image/jpeg' || typeof im.data !== 'string' || !im.data || im.data.length > MAX_IMAGE_CHARS) return bad('image');
    image = { mime: 'image/jpeg', data: im.data };
  }
  if (!list.length && !image) return bad('empty page');
  // Optional: the student looped one part of the page and asked about it. The words inside are worked out here from
  // the loop, not taken from the request, with the same function the reader uses.
  const focus = cleanFocus(b.focus, new Set(list.map((i) => i.id)));
  if (focus === null) return bad('focus');
  const caught = focus ? itemsInPolygon(focus.polygon, list) : [];
  if (focus && !caught.length && !image) return bad('focus');
  const ask = focus ? focus.question : question;

  const file = await deps.getFile(b.fileId);
  if (!file || file.taken_down_at || !['ready', 'uploaded'].includes(file.status)) return { status: 404, body: { error: 'file' } };
  // The cache is per class; a file whose class is gone has nowhere to keep an answer.
  if (!file.class_id) return { status: 200, body: { state: 'error' } };

  const r = await deps.callAI<unknown>({
    job: 'explain_page',
    input: {
      trusted: `Page ${b.page} of the file.`,
      untrusted: {
        page_items: itemLines(list),
        ...(topic ? { topic } : {}),
        ...(ask ? { question: ask } : {}),
        ...(focus ? { focus: focusLines(focus.polygon, caught) } : {}),
      },
      ...(image ? { images: [image] } : {}),
    },
    cacheKey: `${file.id.toLowerCase()}#${b.page}`,
    sourceFileIds: [file.id],
    classId: file.class_id,
    userId,
    schema: EXPLAIN_SCHEMA as JsonSchema,
  });
  if (r.outcome !== 'ok') return { status: 200, body: { state: r.outcome } };
  const clean = cleanExplanation(r.data, new Set(list.map((i) => i.id)), focus ? focusScope(focus.polygon, list) : undefined);
  if (!clean.explanation && !clean.steps.length) return { status: 200, body: { state: 'error' } };
  return { status: 200, body: { state: 'ok', cached: r.cached, ...clean } };
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
/** The looped part as the model reads it: its box on the page, then the ids inside, one item per line. */
export function focusLines(polygon: { x: number; y: number }[], caught: Item[]): string {
  const [x0, y0, x1, y1] = polygonBounds(polygon);
  return `box [${[x0, y0, x1 - x0, y1 - y0].map(r3).join(', ')}]\n${itemLines(caught)}`;
}
