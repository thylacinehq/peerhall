// The entry for Edge Functions (Deno):
//
//   import { callAI } from '../_shared/ai/index.ts';
//   const r = await callAI({ job: 'placement', input: { trusted: list, untrusted: { page: text } }, cacheKey: syllabusVersion,
//                            sourceFileIds: [fileId], classId, userId, schema: { type: 'object', required: ['choice'], ... } });
//   if (r.outcome !== 'ok') return showNonAiFallback();   // 'ai_off' | 'not_team' | 'over_cap' | 'error'
//
// Uses SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (injected by the platform), AI_ENABLED and <PROVIDER>_PAID_KEY
// (or <PROVIDER>_FREE_DEV_KEY for a devOnly job, which also needs the caller on the team: SQL ai_is_team).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createGateway, type CallArgs } from './gateway.ts';
import { rpcStore, rpcTeamCheck } from './store.ts';
import type { AIResult } from './types.ts';

export type { AIResult, CallArgs };

let gateway: ReturnType<typeof createGateway> | null = null;
function get() {
  if (!gateway) {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const rpc = (fn: string, args: Record<string, unknown>) => db.rpc(fn, args);
    gateway = createGateway({
      env: { get: (name) => Deno.env.get(name) },
      store: rpcStore(rpc),
      isTeam: rpcTeamCheck(rpc),
    });
  }
  return gateway;
}

export function callAI<T = unknown>(args: CallArgs): Promise<AIResult<T>> {
  return get()<T>(args);
}
