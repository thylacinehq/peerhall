/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json';
import { cspPlugin, cloudflarePlugin, DEFAULT_SUPABASE_URL, R2_ORIGIN } from './vite-csp';
import { seoPlugin } from './vite-seo';

// GitHub Pages serves the site at /peerhall/; Cloudflare Pages (CF=1 or DEPLOY_TARGET=cloudflare) at /
// into dist-cf with _headers and _redirects; local dev stays at /.
const CF = !!process.env.CF || process.env.DEPLOY_TARGET === 'cloudflare';

export default defineConfig(({ mode }) => {
  const supabaseUrl = loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL;
  return {
  base: process.env.PAGES && !CF ? '/peerhall/' : '/',
  build: CF ? { outDir: 'dist-cf' } : undefined,
  plugins: [react(), cspPlugin(CF ? supabaseUrl || DEFAULT_SUPABASE_URL : supabaseUrl, CF ? { connect: [R2_ORIGIN] } : undefined), ...(CF ? [cloudflarePlugin(supabaseUrl)] : []), seoPlugin(CF)],
  // Shown on the Me page so the team can say which version they looked at.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Same localStorage on every Node version the tests run on (src/test-setup/storage.ts).
  test: { setupFiles: ['./src/test-setup/storage.ts'] },
  };
});
