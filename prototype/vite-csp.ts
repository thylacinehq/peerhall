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
 *  - connect-src: this origin, plus the Supabase project and Cloudflare R2 (file bytes, by signed URL) when one is configured.
 */
export function buildCsp(supabaseUrl?: string): string {
  const connect = ["'self'", 'blob:', 'data:'];
  if (supabaseUrl) {
    try {
      const u = new URL(supabaseUrl);
      // A local stack is plain http; a hosted project is https. R2 serves every account at its own subdomain.
      const secure = u.protocol === 'https:';
      connect.push(`${u.protocol}//${u.host}`, `${secure ? 'wss' : 'ws'}://${u.host}`, 'https://*.r2.cloudflarestorage.com');
    } catch {
      /* a bad URL means no Supabase; the app falls back to demo data */
    }
  }
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "worker-src 'self' blob:",
    `connect-src ${connect.join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "manifest-src 'self'",
  ].join('; ');
}

export function cspPlugin(supabaseUrl?: string): Plugin {
  return {
    name: 'peerhall-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: buildCsp(supabaseUrl) }, injectTo: 'head-prepend' },
    ],
  };
}
