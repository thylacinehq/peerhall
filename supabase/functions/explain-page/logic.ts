// explain-page: what a request does, free of Deno and the network so vitest drives it with fakes. index.ts supplies
// the file lookup (under the caller's own JWT, so row-level security decides what they may read) and callAI (the
// gateway, service role).
//
// Two sites share this one function, so the site decides the key:
//   main site, or any origin not listed in siteOf   explain_page_live only (GEMINI_PAID_KEY), for anyone who can open
//                                                   the file. Never the free key, not even for the team.
//   staging and localhost                           team only. explain_page (the free key) first, then explain_page_live.
// An Origin header can be forged, so it only ever chooses between those two lists. What keeps a student's content off
// the free key is the team check, made here and again by the gateway for every devOnly job.
// The function does not stream (the gemini adapter calls generateContent), so a reply cut off mid-JSON is an invalid
// reply to the gateway, not a half-drawn plan. Only the dev proxy streams; its truncation retry is resumePlan().
import {
  EXPLAIN_ASK_SCHEMA, cleanExplanation, cleanFocus, focusScope, itemLines, itemsInPolygon, planProblems, polygonBounds, retryNote, retryProblems,
  type Explanation,
} from '../_shared/ai/explain-core.ts';
import type { AIResult, JsonSchema } from '../_shared/ai/types.ts';
import { BUSY_CODES, type CallArgs } from '../_shared/ai/gateway.ts';
import type { JobName } from '../_shared/ai/jobs.ts';
import { DEMO_FOOTER, DEMO_SAMPLE_SHA256 } from './samples.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ITEM_ID = /^t\d{1,4}$/;
export const MAX_ITEMS = 400;
export const MAX_ITEM_CHARS = 300;
export const MAX_PAGE_CHARS = 16000;
export const MAX_QUESTION = 300;
export const MAX_TOPIC = 120;
/** Base64 characters of the page picture (about 300 KB of JPEG). The reader sends a small one. */
export const MAX_IMAGE_CHARS = 400_000;

/** 'busy': the provider was rate limited or overloaded (429, 503) even after the gateway's one retry. The reader says
 * "try again in a moment". A reader from before 'busy' shows its plain error, which is also right. */
export type OffState = 'ai_off' | 'not_team' | 'over_cap' | 'error' | 'busy';
/** The corrective retry (a second model call) is skipped once the first answer took this long: the reader gives up at
 * 45 s, and a plan that is late is worth less than one that is a little worse. */
export const RETRY_WITHIN_MS = 20000;
/** What the reader shows for 'demo_only'. */
export const DEMO_ONLY_MESSAGE = 'Explain on real notes turns on when the paid AI is connected.';
export type Reply =
  | { status: 200; body: { team: boolean; show: boolean } }
  | { status: 200; body: { state: 'ok'; cached: boolean } & Explanation }
  | { status: 200; body: { state: OffState } }
  | { status: 403; body: { error: 'demo_only'; state: 'demo_only'; message: string } }
  | { status: 400 | 404; body: { error: string } };

export interface FileRow {
  id: string;
  class_id: string | null;
  status: string;
  taken_down_at: string | null;
  /** Hex sha256 of the uploaded bytes, written once at upload (null for old rows). */
  sha256?: string | null;
  /** 'class' | 'college' | 'ktu' | 'public'. */
  share_level?: string | null;
}
export interface Deps {
  /** Under the caller's JWT: a row they may not read is null. */
  getFile(id: string): Promise<FileRow | null>;
  callAI<T>(args: CallArgs): Promise<AIResult<T>>;
  /** Which site asked (siteOf). Anything but 'staging' is treated as the main site. */
  site: Site;
  /** Is the live key connected (AI_ENABLED=1 and GEMINI_PAID_KEY set)? Only answers the main site's probe. */
  liveOn: boolean;
  /** The same team check callAI uses (SQL ai_is_team): the staging gate, and the "show the button?" probe. */
  isTeam(userId: string): Promise<boolean>;
  /** Secret FREE_KEY_REAL_CONTENT=1: the founder allows real notes on the free key. Unset: demo samples only. */
  freeKeyRealContent?: boolean;
  /** Tests: the clock. */
  now?: () => number;
}

/** The reader's state for a refusal from the gateway. */
export function offState(r: { outcome: 'ai_off' | 'not_team' | 'over_cap' | 'error'; code?: string }): OffState {
  return r.outcome === 'error' && BUSY_CODES.has(r.code ?? '') ? 'busy' : r.outcome;
}

export type Site = 'main' | 'staging';
/** The site behind an Origin header: staging and localhost by exact match; missing, unknown or odd is the main site. */
export function siteOf(origin: string | null | undefined): Site {
  return origin === 'https://staging.peerhall.pages.dev' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin ?? '') ? 'staging' : 'main';
}

const FREE: JobName = 'explain_page';
const LIVE: JobName = 'explain_page_live';
/** The free key cannot answer now: no key, its call cap is used up, or Google is rate limiting it. Any other failure
 * (a bad reply, a timeout) is not a reason to spend money. */
const freeIsOut = (r: AIResult<unknown>) =>
  r.outcome === 'ai_off' || r.outcome === 'over_cap' || (r.outcome === 'error' && r.code === 'http_429');

/**
 * A bundled demo sample, known on the server: the stored sha256 is one of the sample PDFs' AND the page sent carries
 * the sample footer (samples.ts says why both). Everything else is real content: a student's notes.
 */
export function isDemoSample(file: FileRow, items: readonly { str: string }[]): boolean {
  const sha = typeof file.sha256 === 'string' ? file.sha256.toLowerCase() : '';
  return DEMO_SAMPLE_SHA256.has(sha) && items.some((i) => i.str.replace(/\s+/g, ' ').trim() === DEMO_FOOTER);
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
  const staging = deps.site === 'staging';
  const isTeam = async () => {
    try {
      return (await deps.isTeam(userId)) === true;
    } catch {
      return false; // no is the safe answer
    }
  };
  // The reader asks once whether to show the button at all. No model call, nothing read but the caller's role. `team`
  // stays in the reply for readers built before `show`.
  if (b.check === true) {
    const team = await isTeam();
    return { status: 200, body: { team, show: staging ? team : deps.liveOn === true } };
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
  const asked = focus ? focus.question : question;

  // The live job has no team check in the gateway, so staging's is here, before the file or any key.
  if (staging && !(await isTeam())) return { status: 200, body: { state: 'not_team' } };
  const file = await deps.getFile(b.fileId);
  if (!file || file.taken_down_at || !['ready', 'uploaded'].includes(file.status)) return { status: 404, body: { error: 'file' } };
  // The founder has not approved sending real student content to the free key (Google may train on free-tier prompts
  // and have people read them). On it, only the bundled demo samples go, unless the secret says otherwise. Other
  // files skip the free key and go straight to the live one.
  const freeAllowed = staging && (deps.freeKeyRealContent === true || isDemoSample(file, list));
  let jobs: JobName[] = freeAllowed ? [FREE, LIVE] : [LIVE];
  // The ledger counts per class; a file whose class is gone has nowhere to count against.
  if (!file.class_id) return { status: 200, body: { state: 'error' } };
  // A public file's answer is the same for everyone who opens the same bytes: cached once, globally, by the file's
  // sha256, page and (in the gateway's key) prompt version. Any other file stays cached per class. The prompt holds
  // the page, the topic and the question only, never who asked.
  const sha = typeof file.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(file.sha256) ? file.sha256.toLowerCase() : null;
  const shared = file.share_level === 'public' && sha !== null;
  const keyBase = shared ? `sha256:${sha}#${b.page}` : `${file.id.toLowerCase()}#${b.page}`;

  const trusted = `Page ${b.page} of the file.`;
  const request = (job: JobName, extra?: string, tag?: string) => deps.callAI<unknown>({
    job,
    input: {
      trusted: extra ? `${trusted}\n\n${extra}` : trusted,
      untrusted: {
        page_items: itemLines(list),
        ...(topic ? { topic } : {}),
        ...(asked ? { question: asked } : {}),
        ...(focus ? { focus: focusLines(focus.polygon, caught) } : {}),
      },
      ...(image ? { images: [image] } : {}),
    },
    // The retry's input differs (the correction is in it), so it is cached apart from the first answer.
    cacheKey: `${keyBase}${tag ? `#${tag}` : ''}`,
    ...(shared ? { globalCache: true } : {}),
    sourceFileIds: [file.id],
    classId: file.class_id,
    userId,
    // Prompt v6 does not ask for the optional `work` field, so the request schema leaves it out.
    schema: EXPLAIN_ASK_SCHEMA as JsonSchema,
  });
  // The first key on the list that can answer; the corrective retry below starts where the first answer came from. With
  // no live key connected the free key's own refusal stands ("used up", "busy").
  const ask = async (extra?: string, tag?: string): Promise<AIResult<unknown>> => {
    const r = await request(jobs[0], extra, tag);
    if (jobs.length < 2 || !freeIsOut(r)) return r;
    const live = await request(LIVE, extra, tag);
    if (live.outcome === 'ai_off') return r;
    jobs = [LIVE];
    return live;
  };
  const ids = new Set(list.map((i) => i.id));
  const now = deps.now ?? Date.now;
  const started = now();
  const r = await ask();
  if (r.outcome === 'ai_off' && staging && !freeAllowed)
    return { status: 403, body: { error: 'demo_only', state: 'demo_only', message: DEMO_ONLY_MESSAGE } };
  if (r.outcome !== 'ok') return { status: 200, body: { state: offState(r) } };
  // A looped part: marks far from it are dropped (the retry is held to the same part).
  const scope = focus ? focusScope(focus.polygon, list) : undefined;
  let clean = cleanExplanation(r.data, ids, list, scope);
  let cached = r.cached;
  if (!clean.explanation && !clean.steps.length) return { status: 200, body: { state: 'error' } };
  // One corrective retry at most, for a plan that wrote nothing on the sheet (it only marked the page) or that never
  // redrew the page's figure: asked once more with the corrections for both. The retry is a second callAI call, so it
  // counts against the caps like any call; if it fails or fixes fewer of the problems, the first stays. The sketch
  // check looks at the looped part only, when there is one.
  const about = focus ? caught : list;
  const why = retryProblems(planProblems(clean, about));
  if (why.length && now() - started < RETRY_WITHIN_MS) {
    const r2 = await ask(retryNote(why), why.join('+'));
    if (r2.outcome === 'ok') {
      const c2 = cleanExplanation(r2.data, ids, list, scope);
      if (c2.steps.length && retryProblems(planProblems(c2, about)).length < why.length) {
        clean = c2;
        cached = r2.cached;
      }
    }
  }
  return { status: 200, body: { state: 'ok', cached, ...clean } };
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
/** The looped part as the model reads it: its box on the page, then the ids inside, one item per line. */
export function focusLines(polygon: { x: number; y: number }[], caught: Item[]): string {
  const [x0, y0, x1, y1] = polygonBounds(polygon);
  return `box [${[x0, y0, x1 - x0, y1 - y0].map(r3).join(', ')}]\n${itemLines(caught)}`;
}
