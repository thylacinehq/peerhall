// ai-sweeper: runs queued AI work (ai_jobs). NOT deployed and NOT scheduled; the pg_cron call is written, commented
// out, in migration 20261215000100_ai_gateway.sql.
//
// POST with header x-sweeper-secret = AI_SWEEPER_SECRET (a project secret). Body { "limit": n } optional (max 100).
// Does nothing while AI is off. No job has a loader yet: each needs one that reads the page (text or image) for a
// file id and page number; a claimed row for a job without a loader is failed with 'no_loader'.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { callAI } from '../_shared/ai/index.ts';
import { sweep, type JobRow, type Loader } from './logic.ts';

const MAX_ATTEMPTS = 3;

// ==== LOADERS GO HERE (one per background job: scan_page, placement). None yet. ====
const LOADERS: Record<string, Loader> = {};

Deno.serve(async (req) => {
  const secret = Deno.env.get('AI_SWEEPER_SECRET');
  if (!secret || req.headers.get('x-sweeper-secret') !== secret) return new Response('no', { status: 401 });
  let limit = 10;
  try { limit = Math.min(Math.max(Number((await req.json())?.limit) || 10, 1), 100); } catch { /* default */ }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    const tally = await sweep({
      enabled: Deno.env.get('AI_ENABLED') === '1',
      async claim(n) {
        const { data, error } = await db.rpc('ai_claim_jobs', { p_limit: n, p_max_attempts: MAX_ATTEMPTS });
        if (error) throw error;
        return (data ?? []) as JobRow[];
      },
      async finish(id, status, err) {
        const { error } = await db.rpc('ai_finish_job', { p_id: id, p_status: status, p_error: err ?? null, p_max_attempts: MAX_ATTEMPTS });
        if (error) throw error;
      },
      callAI,
      loaders: LOADERS,
    }, limit);
    return new Response(JSON.stringify(tally), { headers: { 'content-type': 'application/json' } });
  } catch (e) {
    console.error('ai-sweeper failed', e instanceof Error ? e.message : 'unknown');
    return new Response('retry', { status: 502 });
  }
});
