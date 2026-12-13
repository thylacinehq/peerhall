import { describe, expect, it } from 'vitest';
import { ANSWER_DRAFTS_KEY, LAST_SIGNIN_KEY, START_DRAFT_KEY, clearOnSignOut } from '../signout-clear';
import { clearOwnedKeys } from '../wipe';
import { COUNT_KEY } from '../../features/home/home-logic';

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return {
    m,
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

describe('clearOnSignOut', () => {
  it('drops both drafts and forgets the email, keeps the method', () => {
    const local = store({ [LAST_SIGNIN_KEY]: JSON.stringify({ method: 'email', email: 'a@b.co' }), theme: 'dark' });
    const session = store({ [START_DRAFT_KEY]: '{}', [ANSWER_DRAFTS_KEY]: '{"q1":"half an answer"}', other: '1' });
    clearOnSignOut(local, session);
    expect(session.m.has(START_DRAFT_KEY)).toBe(false);
    expect(session.m.has(ANSWER_DRAFTS_KEY)).toBe(false);
    expect(session.m.get('other')).toBe('1');
    expect(JSON.parse(local.m.get(LAST_SIGNIN_KEY)!)).toEqual({ method: 'email' });
    expect(local.m.get('theme')).toBe('dark');
  });
  it('leaves a Google memory alone and survives junk', () => {
    const g = store({ [LAST_SIGNIN_KEY]: '{"method":"google"}' });
    clearOnSignOut(g, null);
    expect(g.m.get(LAST_SIGNIN_KEY)).toBe('{"method":"google"}');
    const junk = store({ [LAST_SIGNIN_KEY]: '{nope' });
    clearOnSignOut(junk, null);
    expect(junk.m.has(LAST_SIGNIN_KEY)).toBe(false);
  });
});

describe('wipe covers every Batch 1 key', () => {
  it('removes drafts, last sign-in and the count-up day', () => {
    const local = store({ [LAST_SIGNIN_KEY]: '{}', [COUNT_KEY]: '2026-12-14' });
    const session = store({ [START_DRAFT_KEY]: '{}', [ANSWER_DRAFTS_KEY]: '{}' });
    clearOwnedKeys([local, session]);
    expect(local.m.size).toBe(0);
    expect(session.m.size).toBe(0);
  });
});
