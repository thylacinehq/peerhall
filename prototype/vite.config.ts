import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json';

// GitHub Pages serves the site at /peerhall/; local dev stays at /.
export default defineConfig({
  base: process.env.PAGES ? '/peerhall/' : '/',
  plugins: [react()],
  // Shown on the Me page so the team can say which version they looked at.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
});
