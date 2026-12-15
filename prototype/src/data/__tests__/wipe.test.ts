import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { clearOwnedKeys } from '../wipe';
import { createAuthApi } from '../api/auth';

function fakeStorage(init: Record<string, string>) {
  const m = new Map(Object.entries(init));
  return {
    m,
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
  };
}

describe('wipe: clearOwnedKeys', () => {
  it('removes our keys and the Supabase session, leaves others alone', () => {
    const ls = fakeStorage({ 'peerhall-legal': '{}', 'sb-abcd-auth-token': 'jwt', theme: 'dark' });
    const ss = fakeStorage({ 'peerhall-x': '1' });
    clearOwnedKeys([ls, ss]);
    expect([...ls.m.keys()]).toEqual(['theme']);
    expect(ss.m.size).toBe(0);
  });
});

describe('auth.deleteAccount', () => {
  const make = (error: { message: string; context?: unknown } | null) => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const invoke = vi.fn().mockResolvedValue({ data: null, error });
    const client = { functions: { invoke }, auth: { signOut } } as unknown as SupabaseClient;
    vi.stubGlobal('window', { location: { origin: 'https://x.test' } });
    return { api: createAuthApi(client), invoke, signOut };
  };
  it('calls the delete-account function (shared files kept by default), then drops the local session', async () => {
    const { api, invoke, signOut } = make(null);
    await api.deleteAccount();
    expect(invoke).toHaveBeenCalledWith('delete-account', { body: { deleteShared: false } });
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
  it('passes the "delete my shared files too" choice through', async () => {
    const { api, invoke } = make(null);
    await api.deleteAccount({ deleteShared: true });
    expect(invoke).toHaveBeenCalledWith('delete-account', { body: { deleteShared: true } });
  });
  it('keeps the session when the server refuses', async () => {
    const { api, signOut } = make({ message: 'boom' });
    await expect(api.deleteAccount()).rejects.toThrow();
    expect(signOut).not.toHaveBeenCalled();
  });
  it('a failure after the data step says it may be part-way, never "nothing was deleted"', async () => {
    const { api } = make({ message: 'non-2xx', context: { status: 502, json: async () => ({ error: 'some stored files could not be removed yet', step: 'storage' }) } });
    await expect(api.deleteAccount()).rejects.toThrow(/part-way/);
    const again = make({ message: 'non-2xx', context: { status: 502, json: async () => ({ step: 'storage' }) } });
    await expect(again.api.deleteAccount()).rejects.not.toThrow(/Nothing was deleted/);
  });
});
