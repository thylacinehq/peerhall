// Provider adapters. Each one turns a ProviderRequest into one HTTP call and throws ProviderError on failure
// (transient = 429, 5xx, network; anything else is fatal). Adapters never read the environment: the gateway hands
// them the key.
import { ProviderError, type AIProvider, type JsonSchema, type ProviderRequest, type ProviderResponse } from './types.ts';

// ===================================================================================================================
// REAL ADAPTERS GO HERE.
// Each one: `export const name: AIProvider = { name, async call(req) { ... } }`, fetch with req.signal, registered in
// PROVIDERS below. The gateway hands it the key; an adapter never reads the environment. It never puts prompt or
// response text in an error message (logs carry error classes only).
//
// gemini: Gemini API generateContent (REST, v1beta). JSON out through responseMimeType + responseSchema, pictures as
// inline_data parts. Today only devOnly jobs use it, on GEMINI_FREE_DEV_KEY (team only, see gateway.ts). Paid jobs
// will read GEMINI_PAID_KEY. Never GEMINI_API_KEY: that is the founder's personal free-tier key.
// ===================================================================================================================
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

type GeminiSchema = Record<string, unknown>;

/** Our schema subset to Gemini's (an OpenAPI 3 subset): types, properties, required, items and enums. Gemini has no
 * additionalProperties and chokes on nested bounds; the gateway still checks the reply against the full schema, so
 * dropping them here only loosens what the model is steered to, not what passes. */
export function toGeminiSchema(s: JsonSchema): GeminiSchema {
  const out: GeminiSchema = {};
  if (s.type) out.type = s.type.toUpperCase();
  if (s.enum) {
    out.enum = s.enum.map(String);
    if (!s.type) out.type = 'STRING';
  }
  if (s.properties) {
    out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
    out.propertyOrdering = Object.keys(s.properties);
  }
  if (s.required?.length) out.required = s.required;
  if (s.items) out.items = toGeminiSchema(s.items);
  // No maxItems, minimum or maximum: nested bounds make Gemini refuse the schema ("too many states for serving",
  // seen 2026-12-15 on explain_page). The gateway checks them on the reply.
  return out;
}

interface GeminiReply {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}

export const gemini: AIProvider = {
  name: 'gemini',
  async call(req: ProviderRequest): Promise<ProviderResponse> {
    if (!/^[a-z0-9][a-z0-9.-]{1,80}$/.test(req.model)) throw new ProviderError('gemini: bad model id', false);
    const parts: Record<string, unknown>[] = [{ text: req.user }];
    for (const img of req.images ?? []) parts.push({ inline_data: { mime_type: img.mime, data: img.data } });
    const body = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: toGeminiSchema(req.schema),
        maxOutputTokens: req.maxTokens,
        temperature: 0.2,
      },
    };
    let res: Response;
    try {
      res = await fetch(`${GEMINI_BASE}/${req.model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': req.key },
        body: JSON.stringify(body),
        signal: req.signal,
      });
    } catch {
      // An abort (the gateway's timeout) lands here too; the gateway records that one as 'timeout'.
      throw new ProviderError('gemini: network', true, 'network');
    }
    if (!res.ok) {
      const after = retryAfterMs(res.headers.get('retry-after'));
      await res.body?.cancel().catch(() => {});
      throw new ProviderError(`gemini: http ${res.status}`, res.status === 429 || res.status >= 500, `http_${res.status}`, after);
    }
    let j: GeminiReply;
    try {
      j = (await res.json()) as GeminiReply;
    } catch {
      throw new ProviderError('gemini: unreadable reply', true, 'bad_reply');
    }
    if (j.promptFeedback?.blockReason) throw new ProviderError('gemini: prompt blocked', false, 'blocked');
    const c = j.candidates?.[0];
    const text = (c?.content?.parts ?? []).filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('');
    const finish = String(c?.finishReason ?? 'none').slice(0, 30);
    if (!text) throw new ProviderError(`gemini: no text (${finish})`, false, `no_text_${finish}`);
    if (c?.finishReason && c.finishReason !== 'STOP') throw new ProviderError(`gemini: stopped (${finish})`, false, `stopped_${finish}`);
    const u = j.usageMetadata ?? {};
    return { text, tokensIn: u.promptTokenCount ?? 0, tokensOut: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
  },
};

/** A Retry-After header in ms: seconds or an HTTP date. Missing or unreadable: undefined. */
export function retryAfterMs(v: string | null, now = Date.now()): number | undefined {
  if (!v) return undefined;
  const t = v.trim();
  if (/^\d{1,6}$/.test(t)) return Number(t) * 1000;
  const at = Date.parse(t);
  return Number.isFinite(at) ? Math.max(0, at - now) : undefined;
}

export const PROVIDERS: Record<string, AIProvider> = { gemini };

export interface FakeOptions {
  /** The reply: a fixed value (serialised as JSON), raw text, or a function of the request. */
  reply?: unknown | ((req: ProviderRequest) => unknown);
  raw?: boolean;
  /** Fail this many calls with a transient error before answering. */
  failTransient?: number;
  /** The HTTP status those transient failures carry (429 or 503 wait longer before the retry). Unset: a network error. */
  failStatus?: number;
  /** The Retry-After those failures carry, in ms. */
  retryAfterMs?: number;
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
      if (opts.failFatal) throw new ProviderError('fake fatal', false, 'http_400');
      if (transientLeft > 0) {
        transientLeft--;
        throw new ProviderError('fake transient', true, opts.failStatus ? `http_${opts.failStatus}` : 'network', opts.retryAfterMs);
      }
      const v = typeof opts.reply === 'function' ? (opts.reply as (r: ProviderRequest) => unknown)(req) : (opts.reply ?? {});
      const text = opts.raw ? String(v) : JSON.stringify(v);
      return { text, tokensIn: opts.tokensIn ?? 100, tokensOut: opts.tokensOut ?? 20 };
    },
  };
}
