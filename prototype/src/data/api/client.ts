import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** The two build-time variables that switch the app from demo data to Supabase. Both must be set. */
export function supabaseEnv(env: Record<string, string | undefined>): { url: string; anonKey: string } | null {
  const url = env.VITE_SUPABASE_URL?.trim();
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();
  return url && anonKey ? { url, anonKey } : null;
}

export function makeClient(cfg: { url: string; anonKey: string }): SupabaseClient {
  // Only the public (anon) key ever ships to the browser. RLS is what protects the data.
  return createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
}
