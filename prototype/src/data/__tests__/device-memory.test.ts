import { describe, expect, it } from 'vitest';
import { useApp } from '../store';
import { DONE_PREFIX, LAST_READ_PREFIX, PRACTICE_DUE_PREFIX, bindDeviceMemory, bindPracticeDue, parseCardDue, parseLastRead } from '../device-memory';
import { clearOwnedKeys } from '../wipe';

const mem = () => {
  const m = new Map<string, string>();
  return { m, st: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } };
};

describe('device memory: Mark done and resume survive a reload', () => {
  it('saves a tick and a page, and a fresh bind (the reload) brings them back', () => {
    const { m, st } = mem();
    useApp.setState({ done: {}, lastRead: {} });
    const stop = bindDeviceMemory('u-a', st);
    useApp.getState().toggleDone('n-card-1');
    useApp.getState().markRead('sub-1', 'file-1', 7);
    stop();
    expect(JSON.parse(m.get(`${DONE_PREFIX}u-a`)!)).toEqual({ 'n-card-1': true });
    expect(JSON.parse(m.get(`${LAST_READ_PREFIX}u-a`)!)['sub-1']).toMatchObject({ fileId: 'file-1', page: 7 });

    // The reload: an empty store, then the next user binds. A different user never sees u-a's tick.
    useApp.setState({ done: {}, lastRead: {} });
    bindDeviceMemory('u-b', st)();
    expect(useApp.getState().done).toEqual({});
    bindDeviceMemory('u-a', st)();
    expect(useApp.getState().done).toEqual({ 'n-card-1': true });
    expect(useApp.getState().lastRead['sub-1']?.page).toBe(7);
  });

  it('drops bad entries from a tampered key', () => {
    expect(parseLastRead({ a: { fileId: 'f', page: 0, at: '2026-01-01' }, b: { fileId: 'f', page: 2, at: 'nope' }, c: { fileId: 'f', page: 2, at: '2026-01-01T00:00:00Z' } })).toEqual({
      c: { fileId: 'f', page: 2, at: '2026-01-01T00:00:00Z' },
    });
  });

  it('both keys are cleared by wipeThisDevice, like every peerhall- key', () => {
    const keys = [`${DONE_PREFIX}u`, `${LAST_READ_PREFIX}u`, 'other'];
    const removed: string[] = [];
    clearOwnedKeys([{ length: keys.length, key: (i) => keys[i] ?? null, removeItem: (k) => void removed.push(k) }]);
    expect(removed).toEqual(keys.slice(0, 2));
  });
});

describe('device memory: the practice schedule survives a reload, per user', () => {
  it('saves a scheduled card and brings it back for the same user only', () => {
    const { m, st } = mem();
    useApp.setState({ cardDue: {} });
    const stop = bindPracticeDue('u-a', st);
    useApp.getState().scheduleAnswer('p1', 'missed', 2);
    stop();
    const saved = JSON.parse(m.get(`${PRACTICE_DUE_PREFIX}u-a`)!);
    expect(saved.p1).toMatchObject({ step: 0, sureMiss: true });

    useApp.setState({ cardDue: {} });
    bindPracticeDue('u-b', st)();
    expect(useApp.getState().cardDue).toEqual({});
    bindPracticeDue('u-a', st)();
    expect(useApp.getState().cardDue.p1).toEqual(saved.p1);
  });

  it('drops bad entries from a tampered key', () => {
    expect(parseCardDue({ a: { due: '2026-12-15', step: 0, sureMiss: true }, b: { due: 'tomorrow', step: 1 }, c: { due: '2026-12-15', step: -1 }, d: 'x' })).toEqual({
      a: { due: '2026-12-15', step: 0, sureMiss: true },
    });
  });

  it('is cleared by wipeThisDevice', () => {
    const keys = [`${PRACTICE_DUE_PREFIX}u`];
    const removed: string[] = [];
    clearOwnedKeys([{ length: keys.length, key: (i) => keys[i] ?? null, removeItem: (k) => void removed.push(k) }]);
    expect(removed).toEqual(keys);
  });
});
