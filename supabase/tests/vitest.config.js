import { defineConfig } from 'vitest/config';

// Each test file boots its own PGlite and applies every migration; give slow machines room.
export default defineConfig({ test: { hookTimeout: 120000, testTimeout: 60000 } });
