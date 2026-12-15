// Types shared by the AI gateway. Free of Deno and the network, so vitest can import it.

/** A JSON schema subset the gateway checks itself (see schema.ts). */
export type JsonSchema = {
  type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  enum?: readonly unknown[];
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  maxItems?: number;
};

export type CacheScope = 'global' | 'class' | 'none';

export interface JobConfig {
  /** Provider name, e.g. 'gemini' or 'anthropic'. NULL until the provider research picks one: the job is then off. */
  provider: string | null;
  /** Pinned model id. Never 'latest'. */
  model: string | null;
  maxTokens: number;
  /** Bump when the instruction changes, so old cached results stop matching. */
  promptVersion: number;
  /** USD per 1M tokens. */
  priceInPerM: number;
  priceOutPerM: number;
  cacheScope: CacheScope;
  /** Spend caps in micro-USD per UTC day, per job. */
  perUserDaily: number;
  perClassDaily: number;
  /** The fixed, trusted instruction. Uploaded or typed text never goes here. */
  instruction: string;
  timeoutMs?: number;
  /** Team only, on the provider's FREE dev key (`<PROVIDER>_FREE_DEV_KEY`), never a paid key and never a student.
   * callAI refuses it ('not_team') unless the caller passes the injected team check. Needs `callCaps`. */
  devOnly?: boolean;
  /** Caps by number of calls per UTC day, for a job that costs 0 USD (the money caps cannot bind at price 0). Used
   * instead of the money reservation when set. Every call is still a line in ai_usage. */
  callCaps?: { perUserDaily: number; perJobDaily: number };
}

/** What a caller hands over. `trusted` is text the caller wrote (e.g. a candidate list); `untrusted` is anything from
 * a person or an upload, each field fenced separately as data. */
export interface AIInput {
  trusted?: string;
  untrusted: Record<string, string>;
  /** Pictures sent with the text (a rendered page). Untrusted like any upload. Base64, no data: prefix. */
  images?: AIImage[];
}

export interface AIImage {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  data: string;
}

export type Outcome = 'ok' | 'ai_off' | 'not_team' | 'over_cap' | 'error';
export type AIResult<T> =
  | { outcome: 'ok'; data: T; cached: boolean }
  | { outcome: 'ai_off' | 'not_team' | 'over_cap' | 'error'; reason: string };

export interface ProviderRequest {
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  schema: JsonSchema;
  images?: AIImage[];
  /** The paid key (or, for a devOnly job, the free dev key), read by the gateway. Providers never read the environment themselves. */
  key: string;
  signal: AbortSignal;
}
export interface ProviderResponse {
  text: string;
  tokensIn: number;
  tokensOut: number;
}
export interface AIProvider {
  name: string;
  call(req: ProviderRequest): Promise<ProviderResponse>;
}

/** Throw this from an adapter. transient = worth one retry (429, 5xx, network). */
export class ProviderError extends Error {
  constructor(message: string, readonly transient: boolean) {
    super(message);
  }
}

/** The database side, service role only. supabase-store.ts is the real one; tests pass fakes or PGlite. */
export interface AIStore {
  cacheGet(job: string, key: string, scope: string): Promise<unknown | null>;
  /** false when a source file is gone (taken down or deleted); nothing is stored then. */
  cachePut(job: string, key: string, scope: string, result: unknown, sourceFileIds: string[]): Promise<boolean>;
  /** The ai_usage id, or null when a cap would be passed. */
  reserve(a: {
    job: string; provider: string; model: string; userId: string | null; classId: string | null;
    reserveMicros: number; userDailyMicros: number; classDailyMicros: number;
  }): Promise<string | null>;
  settle(usageId: string, a: { tokensIn: number; tokensOut: number; costMicros: number; outcome: 'ok' | 'error' | 'invalid_output' | 'timeout' }): Promise<void>;
  record(a: { job: string; provider: string; model: string; userId: string | null; classId: string | null; outcome: 'cache_hit' }): Promise<void>;
  /** Counted caps (jobs with `callCaps`): the ai_usage id, or null when a cap would be passed. */
  reserveCalls?(a: {
    job: string; provider: string; model: string; userId: string; classId: string | null; userDailyCalls: number; jobDailyCalls: number;
  }): Promise<string | null>;
}

/** Is this user on the team (roles admin or developer)? The real one asks SQL private.is_team through ai_is_team;
 * tests pass a stub. Anything but a plain true is treated as no. */
export type TeamCheck = (userId: string) => Promise<boolean>;

/** Read-only view of the environment. The gateway reads only AI_ENABLED and <PROVIDER>_PAID_KEY through it, and
 * <PROVIDER>_FREE_DEV_KEY for a devOnly job. */
export interface Env {
  get(name: string): string | undefined;
}
