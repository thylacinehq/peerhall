/**
 * True in the production build, where Supabase is configured and every screen must show real data or an honest
 * empty state. The demo (staging, e2e) is the only place seed content may appear. Same test as `api/index.ts`, on
 * the two raw reads so the bundler can fold it; kept apart from it so the seed files can import it without a cycle.
 */
export const REAL: boolean = !!(import.meta.env?.VITE_SUPABASE_URL && import.meta.env?.VITE_SUPABASE_ANON_KEY);
