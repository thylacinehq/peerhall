/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import pkg from './package.json';
import { cspPlugin, cloudflarePlugin, DEFAULT_SUPABASE_URL, R2_ORIGIN } from './vite-csp';
import { seoPlugin } from './vite-seo';

// GitHub Pages serves the site at /peerhall/; Cloudflare Pages (CF=1 or DEPLOY_TARGET=cloudflare) at /
// into dist-cf with _headers and _redirects; local dev stays at /.
const CF = !!process.env.CF || process.env.DEPLOY_TARGET === 'cloudflare';

/** public/first.js, before anything else loads: signed-out visitors to / see the landing page (/about/) first. */
const landingFirst = {
  name: 'landing-first',
  // The dev server would answer /about/ with the app.
  configureServer: (s: ViteDevServer) => void s.middlewares.use((req, _res, next) => {
    req.url = req.url?.replace(/^\/about\/(?=$|\?)/, '/about/index.html');
    next();
  }),
  transformIndexHtml: () => [{ tag: 'script', attrs: { src: '/first.js' }, injectTo: 'head-prepend' as const }],
};

/** Supabase code the app never uses, swapped for small stand-ins in builds only. */
const lite = ['@supabase/realtime-js', '@supabase/storage-js'].map((find) => ({ find, replacement: fileURLToPath(new URL('./supabase-lite.ts', import.meta.url)) }));

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const supabaseUrl = env.VITE_SUPABASE_URL;
  // Dev demo only: the local explain proxy (VITE_EXPLAIN_PROXY, a loopback http origin) may be called. Never with a
  // backend or on Cloudflare, and never anything but 127.0.0.1 / localhost.
  const devProxy = !CF && !supabaseUrl && /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(env.VITE_EXPLAIN_PROXY ?? '') ? env.VITE_EXPLAIN_PROXY : undefined;
  return {
  base: process.env.PAGES && !CF ? '/peerhall/' : '/',
  resolve: command === 'build' ? { alias: lite } : undefined,
  build: CF ? { outDir: 'dist-cf' } : undefined,
  plugins: [react(), cspPlugin(CF ? supabaseUrl || DEFAULT_SUPABASE_URL : supabaseUrl, CF ? { connect: [R2_ORIGIN] } : devProxy ? { connect: [devProxy] } : undefined), ...(CF ? [cloudflarePlugin(supabaseUrl)] : []), seoPlugin(CF), ...((CF || command === 'serve') && env.VITE_LANDING_FIRST === '1' ? [landingFirst] : [])],
  // Shown on the Me page so the team can say which version they looked at.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Same localStorage on every Node version the tests run on (src/test-setup/storage.ts).
  test: { setupFiles: ['./src/test-setup/storage.ts'] },
  };
});
