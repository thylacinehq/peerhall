// Provider adapters. Each one turns a ProviderRequest into one HTTP call and throws ProviderError on failure
// (transient = 429, 5xx, network; anything else is fatal). Adapters never read the environment: the gateway hands
// them the paid key.
import { ProviderError, type AIProvider, type ProviderRequest, type ProviderResponse } from './types.ts';

// ===================================================================================================================
// REAL ADAPTERS GO HERE. None yet: the provider choice is still being researched.
// To add one (e.g. 'gemini'): write `export const gemini: AIProvider = { name: 'gemini', async call(req) { ... } }`
// using fetch with req.signal, put it in PROVIDERS below, set the job's provider/model/prices in jobs.ts, and set the
// GEMINI_PAID_KEY secret. Never read GEMINI_API_KEY: that is the free-tier key and must never see student content.
// ===================================================================================================================
export const PROVIDERS: Record<string, AIProvider> = {};

export interface FakeOptions {
  /** The reply: a fixed value (serialised as JSON), raw text, or a function of the request. */
  reply?: unknown | ((req: ProviderRequest) => unknown);
  raw?: boolean;
  /** Fail this many calls with a transient error before answering. */
  failTransient?: number;
  /** Every call fails with a fatal error. */
  failFatal?: boolean;
  /** Never answer (until the gateway's timeout aborts). */
  hang?: boolean;
  tokensIn?: number;
  tokensOut?: number;
}

/** A deterministic provider for tests. Records every request it was given. */
export function fakeProvider(opts: FakeOptions = {}): AIProvider & { calls: ProviderRequest[] } {
  let transientLeft = opts.failTransient ?? 0;
  const calls: ProviderRequest[] = [];
  return {
    name: 'fake',
    calls,
    async call(req): Promise<ProviderResponse> {
      calls.push(req);
      if (opts.hang) {
        await new Promise((_res, rej) => req.signal.addEventListener('abort', () => rej(new ProviderError('aborted', true))));
      }
      if (opts.failFatal) throw new ProviderError('fake fatal', false);
      if (transientLeft > 0) {
        transientLeft--;
        throw new ProviderError('fake 503', true);
      }
      const v = typeof opts.reply === 'function' ? (opts.reply as (r: ProviderRequest) => unknown)(req) : (opts.reply ?? {});
      const text = opts.raw ? String(v) : JSON.stringify(v);
      return { text, tokensIn: opts.tokensIn ?? 100, tokensOut: opts.tokensOut ?? 20 };
    },
  };
}
