import type { Plugin } from 'vite';

/**
 * Content-Security-Policy for the built site. GitHub Pages cannot set headers, so it ships as a meta
 * tag (which cannot carry frame-ancestors, report-uri or sandbox; clickjacking cover needs a host that
 * sends headers). Dev is left alone because Vite's React refresh injects an inline script.
 *
 *  - script-src 'self' 'wasm-unsafe-eval': our bundle only; pdf.js image codecs may use WebAssembly.
 *  - style-src 'unsafe-inline': React inline style attributes and Tailwind arbitrary values need it.
 *  - worker-src 'self' blob:: the pdf.js worker is a same-origin file.
 *  - img-src data: blob:: the inline favicon and rendered PDF pages.
 *  - Google Identity Services (real builds only): the one script file /gsi/client, its /gsi/style sheet, the /gsi/ button frame, and connect-src.
 *    COOP is same-origin-allow-popups so Google's sign-in popup can hand the token back.
 *  - connect-src: this origin, plus the Supabase project and Cloudflare R2 (file bytes, by signed URL) when one is configured.
 */
export const DEFAULT_SUPABASE_URL = 'https://hizpyulfrzhnzxitdscl.supabase.co';
/** The R2 S3 endpoint that presigned GET/PUT URLs point at. Only the Cloudflare build allows it. */
/** Google Identity Services: the sign-in script, its button frame, its stylesheet and its token calls. Only with a backend. */
export const GOOGLE_ORIGIN = 'https://accounts.google.com';
export const R2_ORIGIN = 'https://b03be6ad2818a62c16d9cbd01ca58d88.r2.cloudflarestorage.com';

export function buildCsp(supabaseUrl?: string, extra: { connect?: string[]; frameAncestors?: boolean } = {}): string {
  const connect = ["'self'", 'blob:', 'data:'];
  let google = false;
  if (supabaseUrl) {
    try {
      const u = new URL(supabaseUrl);
      // A local stack is plain http; a hosted project is https. File bytes come from our one R2 bucket's endpoint:
      // never a wildcard, which would let injected code send data to any R2 account in the world.
      const secure = u.protocol === 'https:';
      connect.push(`${u.protocol}//${u.host}`, `${secure ? 'wss' : 'ws'}://${u.host}`, R2_ORIGIN);
      google = true;
    } catch {
      /* a bad URL means no Supabase; the app falls back to demo data */
    }
  }
  connect.push(...(extra.connect ?? []));
  if (google) connect.push(GOOGLE_ORIGIN);
  return [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval'${google ? ` ${GOOGLE_ORIGIN}/gsi/client` : ''}`,
    `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com${google ? ` ${GOOGLE_ORIGIN}/gsi/style` : ''}`,
    ...(google ? [`frame-src ${GOOGLE_ORIGIN}/gsi/`] : []),
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "worker-src 'self' blob:",
    `connect-src ${connect.join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "manifest-src 'self'",
    ...(extra.frameAncestors ? ["frame-ancestors 'none'"] : []),
  ].join('; ');
}

export function cspPlugin(supabaseUrl?: string, extra?: { connect?: string[] }): Plugin {
  return {
    name: 'peerhall-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: buildCsp(supabaseUrl, extra) }, injectTo: 'head-prepend' },
    ],
  };
}

/** Security headers for Cloudflare Pages (_headers). Real headers can carry frame-ancestors; a meta tag cannot. */
export function buildHeadersFile(supabaseUrl: string = DEFAULT_SUPABASE_URL): string {
  const csp = buildCsp(supabaseUrl, { connect: [R2_ORIGIN], frameAncestors: true });
  return `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Cross-Origin-Opener-Policy: same-origin-allow-popups

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/index.html
  Cache-Control: no-cache

/
  Cache-Control: no-cache
${NOINDEX_PATHS.map((p) => `\n${p}\n  X-Robots-Tag: noindex, nofollow\n`).join('')}`;
}

/**
 * Kept out of search: the app behind sign-in, private invite links, developer pages and sample files. Not blocked in
 * robots.txt, so a crawler can read this header (a blocked URL can still be listed bare). The public pages are
 * the ones in src/seo/meta.ts PUBLIC_PAGES. /j/* is answered by a Function, which sets the same header itself;
 * this line covers the static fallback. Preview deployments (staging, hash URLs) get noindex from Cloudflare too.
 */
export const NOINDEX_PATHS = [
  '/j/*', '/welcome', '/today', '/classroom', '/classroom/*', '/me', '/messages', '/messages/*', '/notes', '/notes/*',
  '/search', '/practice/*', '/mod', '/takedown/log', '/dev/*', '/samples/*', '/previews/*',
];

/** Emits _redirects (SPA fallback) and _headers into the Cloudflare build only. */
export function cloudflarePlugin(supabaseUrl?: string): Plugin {
  return {
    name: 'peerhall-cloudflare',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_redirects', source: '/* /index.html 200\n' });
      this.emitFile({ type: 'asset', fileName: '_headers', source: buildHeadersFile(supabaseUrl || undefined) });
    },
  };
}
