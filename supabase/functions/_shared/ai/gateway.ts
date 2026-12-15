// callAI: the only way a Peerhall function talks to a model. Free of Deno and the network (both are injected), so
// vitest drives it with the fake provider. index.ts wires the real environment and database.
//
// Order: job -> kill switch -> cache -> reserve worst case (caps) -> call (timeout, one retry on a transient error,
// same provider) -> validate against the schema -> settle actual cost -> cache. Every non-ok result is a typed refusal
// ('ai_off' | 'over_cap' | 'error'): the caller shows its non-AI fallback. Nothing here publishes anything.
import { JOBS } from './jobs.ts';
import { buildPrompt } from './prompt.ts';
import { PROVIDERS } from './providers.ts';
import { parseReply, validate } from './schema.ts';
import { ProviderError, type AIInput, type AIProvider, type AIResult, type AIStore, type Env, type JobConfig, type JsonSchema } from './types.ts';

export interface GatewayDeps {
  env: Env;
  store: AIStore;
  providers?: Record<string, AIProvider>;
  jobs?: Record<string, JobConfig>;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  /** Error classes only, never content. */
  log?: (msg: string) => void;
}

export interface CallArgs {
  job: string;
  input: AIInput;
  /** Extra key material the input itself does not show: syllabus version, hashes of the chunks used. The input is
   * always hashed into the key as well, so a cacheKey can only narrow a match, never widen it. */
  cacheKey?: string;
  /** Files the input came from. A takedown or deletion of any of them purges the cached result. */
  sourceFileIds?: string[];
  classId?: string | null;
  userId?: string | null;
  schema: JsonSchema;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROVIDER_NAME = /^[a-z][a-z0-9]{1,20}$/;
const RETRY_BASE_MS = 250;
const RETRY_JITTER_MS = 500;
const DEFAULT_TIMEOUT_MS = 20000;
const PROMPT_OVERHEAD_TOKENS = 50;

/** The kill switch. On only when AI_ENABLED is exactly '1' and the provider's paid key secret exists. There is no
 * other flag: the stored paid key is the guard. Reads nothing else from the environment. */
export function aiSwitch(env: Env, provider: string): { on: true; key: string } | { on: false; reason: string } {
  if (env.get('AI_ENABLED') !== '1') return { on: false, reason: 'AI_ENABLED is not 1' };
  if (!PROVIDER_NAME.test(provider)) return { on: false, reason: 'bad provider name' };
  const key = env.get(`${provider.toUpperCase()}_PAID_KEY`);
  if (!key) return { on: false, reason: `${provider.toUpperCase()}_PAID_KEY is not set` };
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
    const sw = aiSwitch(deps.env, cfg.provider);
    if (!sw.on) return { outcome: 'ai_off', reason: sw.reason };
    const adapter = providers[cfg.provider];
    if (!adapter) return { outcome: 'error', reason: 'no adapter for this provider' };

    const userId = args.userId ?? null;
    const classId = args.classId ?? null;
    if ((userId && !UUID.test(userId)) || (classId && !UUID.test(classId))) return { outcome: 'error', reason: 'bad id' };
    const sources = args.sourceFileIds ?? [];
    if (!sources.every((s) => UUID.test(s))) return { outcome: 'error', reason: 'bad source id' };
    let scope: string | null = null;
    if (cfg.cacheScope === 'global') scope = 'global';
    if (cfg.cacheScope === 'class') {
      if (!classId) return { outcome: 'error', reason: 'class-scoped job needs a class' };
      scope = classId.toLowerCase();
    }

    let prompt;
    try {
      prompt = buildPrompt(cfg.instruction, args.input);
    } catch {
      return { outcome: 'error', reason: 'bad input' };
    }
    const key = await sha256Hex(JSON.stringify([args.job, cfg.model, cfg.promptVersion, scope ?? 'none',
      await sha256Hex(normalizeInput(args.input)), args.cacheKey ?? '']));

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
    const inEstimate = enc.encode(prompt.system).length + enc.encode(prompt.user).length + PROMPT_OVERHEAD_TOKENS;
    const perCall = costMicros(cfg, inEstimate, cfg.maxTokens);
    let usageId: string | null;
    try {
      usageId = await deps.store.reserve({
        job: args.job, provider: cfg.provider, model: cfg.model, userId, classId, reserveMicros: perCall * 2,
        userDailyMicros: cfg.perUserDaily, classDailyMicros: cfg.perClassDaily,
      });
    } catch {
      return { outcome: 'error', reason: 'ledger unavailable' };
    }
    if (!usageId) return { outcome: 'over_cap', reason: 'a spending cap would be passed' };

    const settle = (tokensIn: number, tokensOut: number, cost: number, outcome: 'ok' | 'error' | 'invalid_output' | 'timeout') =>
      deps.store.settle(usageId!, { tokensIn, tokensOut, costMicros: cost, outcome }).catch(() => log('ai: settle failed; the reservation stands'));

    let res = null;
    let timeouts = 0;
    let lastFail: 'timeout' | 'error' = 'error';
    for (let attempt = 0; attempt < 2 && !res; attempt++) {
      const ctrl = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_r, rej) => {
        timer = setTimeout(() => { ctrl.abort(); rej(new Timeout()); }, cfg.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      });
      try {
        res = await Promise.race([
          adapter.call({ model: cfg.model, system: prompt.system, user: prompt.user, maxTokens: cfg.maxTokens, schema: args.schema, key: sw.key, signal: ctrl.signal }),
          timeout,
        ]);
      } catch (e) {
        const transient = e instanceof Timeout || (e instanceof ProviderError && e.transient);
        if (e instanceof Timeout) { timeouts++; lastFail = 'timeout'; } else { lastFail = 'error'; }
        log(`ai: ${args.job} attempt ${attempt + 1} failed (${e instanceof Timeout ? 'timeout' : transient ? 'transient' : 'fatal'})`);
        if (!transient) break;
        if (attempt === 0) await sleep(RETRY_BASE_MS + Math.floor(random() * RETRY_JITTER_MS));
      } finally {
        clearTimeout(timer);
      }
    }
    // A call that timed out may still have been billed: count it at the worst case.
    const unknownCost = timeouts * perCall;
    if (!res) {
      await settle(0, 0, unknownCost, lastFail);
      return { outcome: 'error', reason: lastFail === 'timeout' ? 'timed out' : 'provider error' };
    }
    const cost = costMicros(cfg, res.tokensIn, res.tokensOut) + unknownCost;

    let data: unknown;
    try {
      data = parseReply(res.text);
    } catch {
      await settle(res.tokensIn, res.tokensOut, cost, 'invalid_output');
      return { outcome: 'error', reason: 'output is not JSON' };
    }
    const bad = validate(data, args.schema);
    if (bad) {
      await settle(res.tokensIn, res.tokensOut, cost, 'invalid_output');
      return { outcome: 'error', reason: 'output does not match the schema' };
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
