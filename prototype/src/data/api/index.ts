import { demoApi } from './demo';
import { makeClient, supabaseEnv } from './client';
import { createSupabaseApi } from './supabase';
import { createAuthApi } from './auth';
import { createDemoAuth } from './demo-auth';
import { withLocalFiles } from './local-notes';
import type { Api } from './types';

/**
 * The one place that picks a backend. Demo is the default; Supabase is used only when both
 * VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set at build time.
 */
const cfg = supabaseEnv({
  // Named reads, not the whole env object: the demo build then sees both as constants and drops supabase-js.
  VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
  VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
});
const client = cfg ? makeClient(cfg) : null;

export const api: Api = withLocalFiles(client ? createSupabaseApi(client) : demoApi);
/** Sign-in. In demo it is a pretend one kept in this browser, so the public demo walks the real first-run flow. */
export const auth = client ? createAuthApi(client) : createDemoAuth();
export const isSupabase = client !== null;

export type { Api } from './types';
