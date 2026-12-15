import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetServerAnswers, runServerSearch, type ServerSearch } from '../server';
import type { ServerHit } from '../../../data/api/types';
import { READ_STALL_MS } from '../../../data/api/hooks';
import { SUBJECTS } from '../../../data/seed-student';

const HIT: ServerHit = { kind: 'page', refId: 'f1', page: 2, ring: 0, rank: 0.5, snippet: '<b>x</b>' };

describe('runServerSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    forgetServerAnswers();
  });
  afterEach(() => vi.useRealTimers());

  const start = (q: string, fetch: (q: string) => Promise<ServerHit[] | null>) => {
    const seen: ServerSearch[] = [];
    const retry = vi.fn();
    const cancel = runServerSearch(q, fetch, (s) => seen.push(s), retry, 300);
    return { seen, retry, cancel };
  };

  it('waits for the pause in typing, then reports the hits', async () => {
    const fetch = vi.fn(async () => [HIT]);
    const { seen } = start(' dijkstra ', fetch);
    expect(seen).toEqual([{ status: 'loading', q: 'dijkstra' }]);
    await vi.advanceTimersByTimeAsync(299);
    expect(fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledWith('dijkstra');
    expect(seen.at(-1)).toEqual({ status: 'ready', q: 'dijkstra', hits: [HIT] });
  });

  it('a newer keystroke cancels the older ask before it goes out', async () => {
    const fetch = vi.fn(async () => [HIT]);
    const first = start('dij', fetch);
    first.cancel();
    await vi.advanceTimersByTimeAsync(500);
    expect(fetch).not.toHaveBeenCalled();
    expect(first.seen).toEqual([{ status: 'loading', q: 'dij' }]);
  });

  it('an answer that lands after the query changed is ignored', async () => {
    let finish: (h: ServerHit[]) => void = () => {};
    const fetch = vi.fn(() => new Promise<ServerHit[]>((r) => (finish = r)));
    const a = start('old', fetch);
    await vi.advanceTimersByTimeAsync(300);
    a.cancel();
    finish([HIT]);
    await vi.advanceTimersByTimeAsync(0);
    expect(a.seen).toEqual([{ status: 'loading', q: 'old' }]);
  });

  it('a failure says so and offers the retry', async () => {
    const { seen, retry } = start('tcp', vi.fn(async () => Promise.reject(new Error('offline'))));
    await vi.advanceTimersByTimeAsync(300);
    const last = seen.at(-1)!;
    expect(last.status).toBe('error');
    if (last.status === 'error') last.retry();
    expect(retry).toHaveBeenCalled();
  });

  it('an answer that never comes turns into the retry line', async () => {
    const { seen } = start('slow', vi.fn(() => new Promise<ServerHit[]>(() => {})));
    await vi.advanceTimersByTimeAsync(300 + READ_STALL_MS);
    expect(seen.at(-1)?.status).toBe('error');
  });

  it('asks once per query: the same words again come from memory at once', async () => {
    const fetch = vi.fn(async () => [HIT]);
    start('knapsack', fetch);
    await vi.advanceTimersByTimeAsync(300);
    const again = start('knapsack', fetch);
    expect(again.seen).toEqual([{ status: 'ready', q: 'knapsack', hits: [HIT] }]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('an empty box asks nothing, and a backend without server search turns it off', async () => {
    const fetch = vi.fn(async () => null);
    expect(start('   ', fetch).seen).toEqual([{ status: 'off' }]);
    const { seen } = start('graphs', fetch);
    await vi.advanceTimersByTimeAsync(300);
    expect(seen.at(-1)).toEqual({ status: 'off' });
  });

  it('keeps an answer for the same class, but asks again once the class subjects change', async () => {
    const fetch = vi.fn(async () => [HIT]);
    start('graphs', fetch);
    await vi.advanceTimersByTimeAsync(300);
    expect(start('graphs', fetch).seen).toEqual([{ status: 'ready', q: 'graphs', hits: [HIT] }]);
    expect(fetch).toHaveBeenCalledTimes(1);
    SUBJECTS.push('another-class-subject');
    try {
      expect(start('graphs', fetch).seen).toEqual([{ status: 'loading', q: 'graphs' }]);
      await vi.advanceTimersByTimeAsync(300);
      expect(fetch).toHaveBeenCalledTimes(2);
    } finally {
      SUBJECTS.pop();
    }
  });
});
