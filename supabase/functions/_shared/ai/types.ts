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
}

/** What a caller hands over. `trusted` is text the caller wrote (e.g. a candidate list); `untrusted` is anything from
 * a person or an upload, each field fenced separately as data. */
export interface AIInput {
  trusted?: string;
  untrusted: Record<string, string>;
}

export type Outcome = 'ok' | 'ai_off' | 'over_cap' | 'error';
export type AIResult<T> =
  | { outcome: 'ok'; data: T; cached: boolean }
  | { outcome: 'ai_off' | 'over_cap' | 'error'; reason: string };

export interface ProviderRequest {
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  schema: JsonSchema;
  /** The paid key, read by the gateway. Providers never read the environment themselves. */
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
}

/** Read-only view of the environment. The gateway reads only AI_ENABLED and <PROVIDER>_PAID_KEY through it. */
export interface Env {
  get(name: string): string | undefined;
}
