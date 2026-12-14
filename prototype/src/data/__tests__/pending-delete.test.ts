import { describe, expect, it, vi } from 'vitest';
import { createPendingDeletes, readPending, PENDING_KEY, type PendingItem } from '../pending-delete';

function rig(perform: (i: PendingItem) => Promise<void> = async () => {}) {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const timers: { fn: () => void; ms: number; live: boolean }[] = [];
  const make = () =>
    createPendingDeletes({
      storage,
      perform,
      windowMs: 6000,
      setTimer: (fn, ms) => (timers.push({ fn, ms, live: true }), timers.length - 1),
      clearTimer: (t) => void (timers[t as number].live = false),
    });
  return { storage, timers, make };
}
const item: PendingItem = { id: 'f1', title: 'M1 AI', serverId: 'f1' };
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('pending delete queue', () => {
  it('hides the file at once and writes the intent down, but does not delete yet', () => {
    const perform = vi.fn(async () => {});
    const r = rig(perform);
    const q = r.make();
    q.schedule(item);
    expect(q.snapshot()).toEqual([item]);
    expect(readPending(r.storage)).toEqual([item]);
    expect(r.timers[0].ms).toBe(6000);
    expect(perform).not.toHaveBeenCalled();
  });

  it('undo cancels: nothing is performed and the note is gone', async () => {
    const perform = vi.fn(async () => {});
    const r = rig(perform);
    const q = r.make();
    q.schedule(item);
    expect(q.undo('f1')).toBe(true);
    r.timers.filter((t) => t.live).forEach((t) => t.fn());
    await flush();
    expect(perform).not.toHaveBeenCalled();
    expect(q.snapshot()).toEqual([]);
    expect(readPending(r.storage)).toEqual([]);
  });

  it('timeout performs it, then forgets it', async () => {
    const perform = vi.fn(async () => {});
    const r = rig(perform);
    const q = r.make();
    q.schedule(item);
    r.timers[0].fn();
    await flush();
    expect(perform).toHaveBeenCalledWith(item);
    expect(q.snapshot()).toEqual([]);
    expect(readPending(r.storage)).toEqual([]);
    expect(q.undo('f1')).toBe(false);
  });

  it('survives a reload: a delete written down by a closed tab is performed on the next load', async () => {
    const perform = vi.fn(async () => {});
    const r = rig(perform);
    r.make().schedule(item); // first visit: the tab closes before the timer fires
    const next = r.make(); // second visit
    expect(next.snapshot()).toEqual([]);
    await next.resume();
    expect(perform).toHaveBeenCalledWith(item);
    expect(readPending(r.storage)).toEqual([]);
  });

  it('a failed delete stays written down for the next load', async () => {
    let fail = true;
    const perform = vi.fn(async () => {
      if (fail) throw new Error('offline');
    });
    const r = rig(perform);
    const q = r.make();
    q.schedule(item);
    r.timers[0].fn();
    await flush();
    expect(readPending(r.storage)).toEqual([item]);
    fail = false;
    await r.make().resume();
    expect(readPending(r.storage)).toEqual([]);
  });

  it('resume does not touch a delete still inside its window in this visit', async () => {
    const perform = vi.fn(async () => {});
    const r = rig(perform);
    const q = r.make();
    q.schedule(item);
    await q.resume();
    expect(perform).not.toHaveBeenCalled();
    expect(q.canUndo('f1')).toBe(true);
  });

  it('ignores a damaged note', () => {
    const r = rig();
    r.storage.setItem(PENDING_KEY, '{nope');
    expect(readPending(r.storage)).toEqual([]);
  });

  it('commit ends the window early: the toast ran out, so the delete runs now and undo is gone', async () => {
    const perform = vi.fn(async () => {});
    const r = rig(perform);
    const q = r.make();
    q.schedule(item);
    expect(q.commit('f1')).toBe(true);
    await flush();
    expect(perform).toHaveBeenCalledTimes(1);
    expect(r.timers[0].live).toBe(false);
    expect(q.undo('f1')).toBe(false);
    expect(q.snapshot()).toEqual([]);
    expect(q.commit('f1')).toBe(false);
  });
});
