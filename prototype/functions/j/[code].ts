/**
 * Cloudflare Pages Function for invite links (/j/:code). Chat apps read a link's preview from the HTML without
 * running JavaScript, so this rewrites the SPA's index.html with "Join <class> on Peerhall" before it is sent.
 *
 * - Data: the public peek_class RPC (institution, programme, term, group, member count; never a member's name),
 *   called with the publishable anon key. Answers (misses too) are cached for 5 minutes per code, so a link
 *   pasted into a busy group asks the server once.
 * - Any failure (no key set, server down, bad code, odd answer) sends the generic "Join your class" card.
 * - Invites are private: every answer says noindex, nofollow, in the HTML and in X-Robots-Tag.
 * - _headers does not apply to Function responses, so the security headers are set here as well.
 *
 * Pages variables (Settings > Variables, or `wrangler pages secret put`, production and preview):
 *   SUPABASE_URL       optional, defaults to the production project
 *   SUPABASE_ANON_KEY  the publishable key (the same value as the repo variable VITE_SUPABASE_ANON_KEY)
 */
import { DEFAULT_SUPABASE_URL } from '../../vite-csp';
import { injectHead, inviteMeta, isPlausibleCode, readPeek } from '../../src/seo/meta';
import type { ClassPreview } from '../../src/data/api/types';

interface Env {
  ASSETS: { fetch: (req: Request | string) => Promise<Response> };
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
}
interface Ctx {
  request: Request;
  env: Env;
  params: { code?: string | string[] };
  waitUntil: (p: Promise<unknown>) => void;
}

const TTL = 300;
const TIMEOUT_MS = 2500;

function decode(raw: string): string {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return '';
  }
}

async function peek(code: string, env: Env, ctx: Ctx): Promise<ClassPreview | null> {
  const key = env.SUPABASE_ANON_KEY;
  if (!key || !isPlausibleCode(code)) return null;
  const base = (env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  // Codes are case-insensitive on the server, so one cache entry per lower-cased code.
  const cacheKey = new Request(`https://peek.cache.invalid/${encodeURIComponent(code.toLowerCase())}`);
  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const hit = await cache?.match(cacheKey).catch(() => undefined);
  if (hit) return readPeek(await hit.json().catch(() => null));

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/rest/v1/rpc/peek_class`, {
      method: 'POST',
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ p_code: code }),
      signal: ctl.signal,
    });
    // A refusal (rate limit, server error) is not cached: the next paste may get the real card.
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (cache) {
      const stored = new Response(JSON.stringify(data), {
        headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${TTL}` },
      });
      ctx.waitUntil(cache.put(cacheKey, stored).catch(() => undefined));
    }
    return readPeek(data);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
};

export async function onRequestGet(ctx: Ctx): Promise<Response> {
  const { request, env, params } = ctx;
  const page = await env.ASSETS.fetch(new URL('/', request.url).toString());
  const raw = Array.isArray(params.code) ? params.code[0] : params.code;
  const code = decode(raw ?? '');

  const headers = new Headers(page.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!headers.has(k)) headers.set(k, v);
  // The full policy is the <meta> tag in the HTML; a meta tag cannot carry frame-ancestors, so this header adds it.
  if (!headers.has('Content-Security-Policy')) headers.set('Content-Security-Policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.set('Cache-Control', 'no-cache');
  headers.set('content-type', 'text/html; charset=utf-8');
  // The body is rewritten: its old length, encoding and tag no longer describe it.
  for (const h of ['content-length', 'content-encoding', 'etag', 'last-modified']) headers.delete(h);

  if (!page.ok) return new Response(page.body, { status: page.status, headers });
  const html = await page.text();
  const preview = await peek(code, env, ctx).catch(() => null);
  return new Response(injectHead(html, inviteMeta(preview, isPlausibleCode(code) ? code : '')), { status: 200, headers });
}

export const onRequestHead = async (ctx: Ctx) => {
  const res = await onRequestGet(ctx);
  return new Response(null, { status: res.status, headers: res.headers });
};
