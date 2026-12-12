import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json';
import { cspPlugin } from './vite-csp';

// GitHub Pages serves the site at /peerhall/; local dev stays at /.
export default defineConfig(({ mode }) => ({
  base: process.env.PAGES ? '/peerhall/' : '/',
  plugins: [react(), cspPlugin(loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL)],
  // Shown on the Me page so the team can say which version they looked at.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
}));
