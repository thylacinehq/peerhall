// callAI: the only way a Peerhall function talks to a model. Free of Deno and the network (both are injected), so
// vitest drives it with the fake provider. index.ts wires the real environment and database.
//
// Order: job -> kill switch -> team check (devOnly jobs) -> cache -> reserve worst case (caps) -> call (timeout, one retry on a transient error,
// same provider) -> validate against the schema -> settle actual cost -> cache. A call that does not end ok is settled
// with a short reason code (ai_usage.reason: 'http_429', 'timeout', 'bad_output'...), so a failure can be told apart
// later without logging any content. Every non-ok result is a typed refusal
// ('ai_off' | 'not_team' | 'over_cap' | 'error'): the caller shows its non-AI fallback. Nothing here publishes anything.
//
// devOnly jobs (founder decision 2026-12-15) run on the provider's FREE dev key, which Google may train on and people
// may read. So the check lives here, not in callers: a devOnly job needs a user, and that user must pass the injected
// team check. A check that is missing, throws, or answers anything but true is a refusal.
import { JOBS } from './jobs.ts';
import { buildPrompt } from './prompt.ts';
import { PROVIDERS } from './providers.ts';
import { parseReply, validate } from './schema.ts';
import { ProviderError, type AIInput, type AIProvider, type AIResult, type AIStore, type Env, type JobConfig, type JsonSchema, type TeamCheck } from './types.ts';

export interface GatewayDeps {
  env: Env;
  store: AIStore;
  providers?: Record<string, AIProvider>;
  jobs?: Record<string, JobConfig>;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  /** Error classes only, never content. */
  log?: (msg: string) => void;
  /** Required for devOnly jobs. index.ts wires it to SQL ai_is_team (private.is_team). */
  isTeam?: TeamCheck;
}

export interface CallArgs {
  job: string;
  input: AIInput;
  /** Extra key material the input itself does not show: syllabus version, hashes of the chunks used. The input is
   * always hashed into the key as well, so a cacheKey can only narrow a match, never widen it. */
  cacheKey?: string;
  /** Files the input came from. A takedown or deletion of any of them purges the cached result. */
  sourceFileIds?: string[];
  /** A class-scoped job asked about public content (a file shared publicly): cache it globally instead, so everyone who
   * sends the same input shares one answer. Only widens a 'class' job; the key still holds the whole input. */
  globalCache?: boolean;
  classId?: string | null;
  userId?: string | null;
  schema: JsonSchema;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROVIDER_NAME = /^[a-z][a-z0-9]{1,20}$/;
const RETRY_BASE_MS = 250;
const RETRY_JITTER_MS = 500;
/** Rate limited (429) or overloaded (503): the provider needs a moment, so the one retry waits longer. A Retry-After
 * is kept if it is at most BUSY_MAX_WAIT_MS; a longer one means the retry would fail too, so there is none. */
export const BUSY_BASE_MS = 1500;
export const BUSY_JITTER_MS = 1500;
export const BUSY_MAX_WAIT_MS = 5000;
/** The provider codes that mean "busy, try again soon". */
export const BUSY_CODES: ReadonlySet<string> = new Set(['http_429', 'http_503']);
const DEFAULT_TIMEOUT_MS = 20000;
const PROMPT_OVERHEAD_TOKENS = 50;
/** Worst case for one picture. Gemini bills 258 tokens per 768px tile; a small page JPEG is a few tiles. */
export const IMAGE_TOKENS = 1600;
const MAX_IMAGES = 2;
/** Base64 characters per picture (about 450 KB of JPEG). The reader sends far less. */
export const MAX_IMAGE_CHARS = 600_000;
const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function imagesOk(input: AIInput): boolean {
  const imgs = input.images ?? [];
  if (!Array.isArray(imgs) || imgs.length > MAX_IMAGES) return false;
  return imgs.every((i) => !!i && IMAGE_MIME.has(i.mime) && typeof i.data === 'string' && i.data.length > 0 &&
    i.data.length <= MAX_IMAGE_CHARS && i.data.length % 4 === 0 && BASE64.test(i.data));
}

/** The kill switch. On only when AI_ENABLED is exactly '1' and the provider's paid key secret exists. There is no
 * other flag: the stored paid key is the guard. A devOnly job reads `<PROVIDER>_FREE_DEV_KEY` instead, and only a
 * devOnly job ever reads it. Reads nothing else from the environment. */
export function aiSwitch(env: Env, provider: string, devOnly = false): { on: true; key: string } | { on: false; reason: string } {
  if (env.get('AI_ENABLED') !== '1') return { on: false, reason: 'AI_ENABLED is not 1' };
  if (!PROVIDER_NAME.test(provider)) return { on: false, reason: 'bad provider name' };
  const name = `${provider.toUpperCase()}_${devOnly ? 'FREE_DEV' : 'PAID'}_KEY`;
  const key = env.get(name);
  if (!key) return { on: false, reason: `${name} is not set` };
  return { on: true, key };
}

const enc = new TextEncoder();
export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Same text, same bytes: NFC, LF line ends, no trailing spaces, fields in name order. */
export function normalizeInput(input: AIInput): string {
  const n = (s: string) => s.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();
  const fields = Object.keys(input.untrusted).sort().map((k) => [k, n(input.untrusted[k])]);
  return JSON.stringify([n(input.trusted ?? ''), fields]);
}

/** Micro-USD for a token count: price is USD per 1M tokens, so tokens * price is already micro-USD. */
export const costMicros = (cfg: JobConfig, tokensIn: number, tokensOut: number) =>
  Math.ceil(tokensIn * cfg.priceInPerM + tokensOut * cfg.priceOutPerM);

class Timeout extends Error {}

/** How long to wait before the one retry, or null for no retry. A busy provider (429, 503) gets 1.5 to 3 s, or its own
 * Retry-After when that is 5 s or less; a longer Retry-After means no retry. Anything else transient: 250 to 750 ms. */
export function retryWait(e: unknown, random: () => number): number | null {
  const after = e instanceof ProviderError ? e.retryAfterMs : undefined;
  if (after !== undefined && Number.isFinite(after)) return after > BUSY_MAX_WAIT_MS ? null : Math.max(0, Math.round(after));
  if (e instanceof ProviderError && BUSY_CODES.has(e.code)) return BUSY_BASE_MS + Math.floor(random() * BUSY_JITTER_MS);
  return RETRY_BASE_MS + Math.floor(random() * RETRY_JITTER_MS);
}

export function createGateway(deps: GatewayDeps) {
  const jobs = deps.jobs ?? (JOBS as Record<string, JobConfig>);
  const providers = deps.providers ?? PROVIDERS;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = deps.random ?? Math.random;
  const log = deps.log ?? ((m: string) => console.error(m));

  return async function callAI<T = unknown>(args: CallArgs): Promise<AIResult<T>> {
    const cfg = jobs[args.job];
    if (!cfg) return { outcome: 'error', reason: 'unknown job' };
    if (!cfg.provider || !cfg.model) return { outcome: 'ai_off', reason: 'no provider chosen for this job' };
    const devOnly = cfg.devOnly === true;
    const sw = aiSwitch(deps.env, cfg.provider, devOnly);
    if (!sw.on) return { outcome: 'ai_off', reason: sw.reason };
    const adapter = providers[cfg.provider];
    if (!adapter) return { outcome: 'error', reason: 'no adapter for this provider' };

    const userId = args.userId ?? null;
    const classId = args.classId ?? null;
    if ((userId && !UUID.test(userId)) || (classId && !UUID.test(classId))) return { outcome: 'error', reason: 'bad id' };

    // Team only, before anything is read or charged: not even a cached answer goes to someone outside the team.
    if (devOnly) {
      if (!cfg.callCaps) return { outcome: 'error', reason: 'a devOnly job needs call caps' };
      if (!userId) return { outcome: 'not_team', reason: 'a devOnly job needs a signed-in team member' };
      let team = false;
      try {
        team = deps.isTeam ? (await deps.isTeam(userId)) === true : false;
      } catch {
        log('ai: team check failed');
      }
      if (!team) return { outcome: 'not_team', reason: 'this job is for the team only' };
    }
    if (cfg.callCaps && !userId) return { outcome: 'error', reason: 'a counted job needs a user' };
    if (!imagesOk(args.input)) return { outcome: 'error', reason: 'bad input' };
    const sources = args.sourceFileIds ?? [];
    if (!sources.every((s) => UUID.test(s))) return { outcome: 'error', reason: 'bad source id' };
    let scope: string | null = null;
    if (cfg.cacheScope === 'global') scope = 'global';
    if (cfg.cacheScope === 'class') {
      if (!classId) return { outcome: 'error', reason: 'class-scoped job needs a class' };
      scope = args.globalCache === true ? 'global' : classId.toLowerCase();
    }

    let prompt;
    try {
      prompt = buildPrompt(cfg.instruction, args.input);
    } catch {
      return { outcome: 'error', reason: 'bad input' };
    }
    const images = args.input.images ?? [];
    const key = await sha256Hex(JSON.stringify([args.job, cfg.model, cfg.promptVersion, scope ?? 'none',
      await sha256Hex(normalizeInput(args.input)), args.cacheKey ?? '',
      ...(images.length ? [await sha256Hex(images.map((i) => `${i.mime}:${i.data}`).join('|'))] : [])]));

    // Cache first: a hit costs nothing and is checked against the schema again (a schema can tighten).
    if (scope) {
      try {
        const hit = await deps.store.cacheGet(args.job, key, scope);
        if (hit !== null && hit !== undefined && validate(hit, args.schema) === null) {
          await deps.store.record({ job: args.job, provider: cfg.provider, model: cfg.model, userId, classId, outcome: 'cache_hit' })
            .catch(() => log('ai: could not record a cache hit'));
          return { outcome: 'ok', data: hit as T, cached: true };
        }
      } catch {
        return { outcome: 'error', reason: 'cache unavailable' };
      }
    }

    // Worst case: every input byte a token (byte-level tokenizers never exceed that), full maxTokens out, and room
    // for the one retry. Settled to the real cost afterwards.
    const inEstimate = enc.encode(prompt.system).length + enc.encode(prompt.user).length + PROMPT_OVERHEAD_TOKENS + images.length * IMAGE_TOKENS;
    const perCall = costMicros(cfg, inEstimate, cfg.maxTokens);
    let usageId: string | null;
    try {
      if (cfg.callCaps) {
        // A 0 USD job: the money caps cannot bind, so calls are counted instead.
        if (!deps.store.reserveCalls) return { outcome: 'error', reason: 'ledger unavailable' };
        usageId = await deps.store.reserveCalls({
          job: args.job, provider: cfg.provider, model: cfg.model, userId: userId!, classId,
          userDailyCalls: cfg.callCaps.perUserDaily, jobDailyCalls: cfg.callCaps.perJobDaily,
        });
      } else {
        usageId = await deps.store.reserve({
          job: args.job, provider: cfg.provider, model: cfg.model, userId, classId, reserveMicros: perCall * 2,
          userDailyMicros: cfg.perUserDaily, classDailyMicros: cfg.perClassDaily,
        });
      }
    } catch {
      return { outcome: 'error', reason: 'ledger unavailable' };
    }
    if (!usageId) return { outcome: 'over_cap', reason: 'a spending cap would be passed' };

    const settle = (tokensIn: number, tokensOut: number, cost: number, outcome: 'ok' | 'error' | 'invalid_output' | 'timeout', reason?: string) =>
      deps.store.settle(usageId!, { tokensIn, tokensOut, costMicros: cost, outcome, ...(reason ? { reason } : {}) })
        .catch(() => log('ai: settle failed; the reservation stands'));

    let res = null;
    let timeouts = 0;
    let lastFail: 'timeout' | 'error' = 'error';
    let lastCode = 'provider';
    for (let attempt = 0; attempt < 2 && !res; attempt++) {
      const ctrl = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_r, rej) => {
        timer = setTimeout(() => { ctrl.abort(); rej(new Timeout()); }, cfg.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      });
      try {
        res = await Promise.race([
          adapter.call({ model: cfg.model, system: prompt.system, user: prompt.user, maxTokens: cfg.maxTokens, schema: args.schema, key: sw.key, signal: ctrl.signal, ...(images.length ? { images } : {}) }),
          timeout,
        ]);
      } catch (e) {
        const transient = e instanceof Timeout || (e instanceof ProviderError && e.transient);
        if (e instanceof Timeout) { timeouts++; lastFail = 'timeout'; } else { lastFail = 'error'; }
        lastCode = e instanceof Timeout ? 'timeout' : e instanceof ProviderError ? e.code : 'adapter';
        log(`ai: ${args.job} attempt ${attempt + 1} failed (${e instanceof Timeout ? 'timeout' : transient ? 'transient' : 'fatal'}, ${lastCode})`);
        if (!transient || attempt > 0) break;
        const wait = retryWait(e, random);
        if (wait === null) break;
        await sleep(wait);
      } finally {
        clearTimeout(timer);
      }
    }
    // A call that timed out may still have been billed: count it at the worst case.
    const unknownCost = timeouts * perCall;
    if (!res) {
      await settle(0, 0, unknownCost, lastFail, lastCode);
      return { outcome: 'error', reason: lastFail === 'timeout' ? 'timed out' : 'provider error', code: lastCode };
    }
    const cost = costMicros(cfg, res.tokensIn, res.tokensOut) + unknownCost;

    let data: unknown;
    try {
      data = parseReply(res.text);
    } catch {
      await settle(res.tokensIn, res.tokensOut, cost, 'invalid_output', 'bad_output');
      return { outcome: 'error', reason: 'output is not JSON', code: 'bad_output' };
    }
    const bad = validate(data, args.schema);
    if (bad) {
      await settle(res.tokensIn, res.tokensOut, cost, 'invalid_output', 'bad_output');
      return { outcome: 'error', reason: 'output does not match the schema', code: 'bad_output' };
    }
    await settle(res.tokensIn, res.tokensOut, cost, 'ok');

    if (scope) {
      try {
        const kept = await deps.store.cachePut(args.job, key, scope, data, sources);
        // A source was taken down while the model was working: its output must not be shown either.
        if (!kept) return { outcome: 'error', reason: 'a source file was removed' };
      } catch {
        log('ai: cache write failed');
      }
    }
    return { outcome: 'ok', data: data as T, cached: false };
  };
}

export type CallAI = ReturnType<typeof createGateway>;
