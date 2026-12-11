import { demoApi } from './demo';
import { makeClient, supabaseEnv } from './client';
import { createSupabaseApi } from './supabase';
import { createAuthApi } from './auth';
import { withLocalFiles } from './local-notes';
import type { Api } from './types';

/**
 * The one place that picks a backend. Demo is the default; Supabase is used only when both
 * VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set at build time.
 */
const cfg = supabaseEnv(import.meta.env as Record<string, string | undefined>);
const client = cfg ? makeClient(cfg) : null;

export const api: Api = withLocalFiles(client ? createSupabaseApi(client) : demoApi);
/** Present only in supabase mode. Screens that need sign-in check this, not `api.backend`. */
export const auth = client ? createAuthApi(client) : null;
export const isSupabase = client !== null;

export type { Api } from './types';
