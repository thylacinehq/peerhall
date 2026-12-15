// The AIStore over the SQL functions in migration 20261215000100_ai_gateway.sql (ai_settle with a reason: 20261216000100). Takes any rpc function shaped like
// supabase-js's (service role), so tests can run it against PGlite.
import type { AIStore, TeamCheck } from './types.ts';

export type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

export function rpcStore(rpc: Rpc): AIStore {
  const call = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  };
  return {
    async cacheGet(job, key, scope) {
      return (await call('ai_cache_get', { p_job: job, p_key: key, p_scope: scope })) ?? null;
    },
    async cachePut(job, key, scope, result, sources) {
      return (await call('ai_cache_put', { p_job: job, p_key: key, p_scope: scope, p_result: result, p_sources: sources })) === true;
    },
    async reserve(a) {
      const id = await call('ai_reserve', {
        p_job: a.job, p_provider: a.provider, p_model: a.model, p_user: a.userId, p_class: a.classId,
        p_reserve_micros: a.reserveMicros, p_user_daily_micros: a.userDailyMicros, p_class_daily_micros: a.classDailyMicros,
      });
      return typeof id === 'string' ? id : null;
    },
    async settle(id, a) {
      const base = { p_usage: id, p_tokens_in: a.tokensIn, p_tokens_out: a.tokensOut, p_cost_micros: a.costMicros, p_outcome: a.outcome };
      if (!a.reason) {
        await call('ai_settle', base);
        return;
      }
      // With a reason: the 6-argument ai_settle (migration 20261216000100). Until that migration is applied the call
      // fails, and the reservation is still settled the old way, without the reason.
      try {
        await call('ai_settle', { ...base, p_reason: a.reason });
      } catch {
        await call('ai_settle', base);
      }
    },
    async record(a) {
      await call('ai_record', { p_job: a.job, p_provider: a.provider, p_model: a.model, p_user: a.userId, p_class: a.classId, p_outcome: a.outcome });
    },
    async reserveCalls(a) {
      const id = await call('ai_reserve_calls', {
        p_job: a.job, p_provider: a.provider, p_model: a.model, p_user: a.userId, p_class: a.classId,
        p_user_daily_calls: a.userDailyCalls, p_job_daily_calls: a.jobDailyCalls,
      });
      return typeof id === 'string' ? id : null;
    },
  };
}

/** The team check over SQL ai_is_team (migration 20261215000200), which asks private.is_team. Only a plain true
 * passes; an error throws, and callAI treats a throw as no. */
export function rpcTeamCheck(rpc: Rpc): TeamCheck {
  return async (userId) => {
    const { data, error } = await rpc('ai_is_team', { p_user: userId });
    if (error) throw new Error(`ai_is_team: ${error.message}`);
    return data === true;
  };
}
