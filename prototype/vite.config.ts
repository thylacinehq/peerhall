/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json';
import { cspPlugin, cloudflarePlugin, DEFAULT_SUPABASE_URL, R2_ORIGIN } from './vite-csp';
import { seoPlugin } from './vite-seo';

// GitHub Pages serves the site at /peerhall/; Cloudflare Pages (CF=1 or DEPLOY_TARGET=cloudflare) at /
// into dist-cf with _headers and _redirects; local dev stays at /.
const CF = !!process.env.CF || process.env.DEPLOY_TARGET === 'cloudflare';

/** public/first.js, before anything else loads: signed-out visitors to / see the landing page (/about/) first. */
const landingFirst = { name: 'landing-first', transformIndexHtml: () => [{ tag: 'script', attrs: { src: '/first.js' }, injectTo: 'head-prepend' as const }] };

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const supabaseUrl = env.VITE_SUPABASE_URL;
  // Dev demo only: the local explain proxy (VITE_EXPLAIN_PROXY, a loopback http origin) may be called. Never with a
  // backend or on Cloudflare, and never anything but 127.0.0.1 / localhost.
  const devProxy = !CF && !supabaseUrl && /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(env.VITE_EXPLAIN_PROXY ?? '') ? env.VITE_EXPLAIN_PROXY : undefined;
  return {
  base: process.env.PAGES && !CF ? '/peerhall/' : '/',
  build: CF ? { outDir: 'dist-cf' } : undefined,
  plugins: [react(), cspPlugin(CF ? supabaseUrl || DEFAULT_SUPABASE_URL : supabaseUrl, CF ? { connect: [R2_ORIGIN] } : devProxy ? { connect: [devProxy] } : undefined), ...(CF ? [cloudflarePlugin(supabaseUrl)] : []), seoPlugin(CF), ...(CF && env.VITE_LANDING_FIRST === '1' ? [landingFirst] : [])],
  // Shown on the Me page so the team can say which version they looked at.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Same localStorage on every Node version the tests run on (src/test-setup/storage.ts).
  test: { setupFiles: ['./src/test-setup/storage.ts'] },
  };
});
