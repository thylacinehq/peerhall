// ai-sweeper: claims pending ai_jobs rows and runs each through callAI. Kept free of Deno so vitest drives it.
// The result lands in ai_cache (callAI stores it); nothing is published from here. A person or a review step reads
// the cache later.
import type { CallAI, CallArgs } from '../_shared/ai/gateway.ts';

export interface JobRow { id: string; job: string; cache_key: string; file_id: string | null; page: number | null; class_id: string | null; attempts: number }

/** Turns a queue row (file id + page, never content) into callAI arguments by reading the page. null = nothing to do. */
export type Loader = (row: JobRow) => Promise<Omit<CallArgs, 'job'> | null>;

export interface SweepDeps {
  enabled: boolean;
  claim(limit: number): Promise<JobRow[]>;
  finish(id: string, status: 'done' | 'retry' | 'release' | 'failed', error?: string): Promise<void>;
  callAI: CallAI;
  loaders: Record<string, Loader>;
}

export async function sweep(d: SweepDeps, limit = 10) {
  const tally = { claimed: 0, done: 0, retry: 0, release: 0, failed: 0 };
  if (!d.enabled) return { ...tally, skipped: 'ai_off' as const };
  const rows = await d.claim(limit);
  tally.claimed = rows.length;
  for (const row of rows) {
    let status: 'done' | 'retry' | 'release' | 'failed';
    let error: string | undefined;
    const loader = d.loaders[row.job];
    try {
      const args = loader ? await loader(row) : null;
      if (!loader) { status = 'failed'; error = 'no_loader'; }
      else if (!args) { status = 'failed'; error = 'no_input'; }
      else {
        const r = await d.callAI({ ...args, job: row.job });
        if (r.outcome === 'ok') status = 'done';
        else if (r.outcome === 'ai_off' || r.outcome === 'over_cap') { status = 'release'; error = r.outcome; }
        else { status = 'retry'; error = r.reason.slice(0, 80); }
      }
    } catch {
      status = 'retry';
      error = 'loader_error';
    }
    await d.finish(row.id, status, error);
    tally[status]++;
  }
  return tally;
}
