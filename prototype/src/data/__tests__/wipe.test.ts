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
  const make = (rpcError: { message: string } | null) => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const rpc = vi.fn().mockResolvedValue({ data: null, error: rpcError });
    const client = { rpc, auth: { signOut } } as unknown as SupabaseClient;
    vi.stubGlobal('window', { location: { origin: 'https://x.test' } });
    return { api: createAuthApi(client), rpc, signOut };
  };
  it('erases on the server, then drops the local session', async () => {
    const { api, rpc, signOut } = make(null);
    await api.deleteAccount();
    expect(rpc).toHaveBeenCalledWith('delete_my_account');
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
  it('keeps the session when the server refuses', async () => {
    const { api, signOut } = make({ message: 'boom' });
    await expect(api.deleteAccount()).rejects.toThrow();
    expect(signOut).not.toHaveBeenCalled();
  });
});
