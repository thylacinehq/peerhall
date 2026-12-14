import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fakeClient, callsTo, ops } from './fake-client';
import { createAuthApi, DELETE_SLOW, DELETE_UNAVAILABLE, deleteFailure } from '../auth';
import { EXPORT_TABLES, exportMyData } from '../export-data';
import { FACTS, LEGAL_COMPLETE } from '../../../features/legal/LegalDoc';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('delete account fails honestly', () => {
  it('says so when the function is not deployed (404)', async () => {
    const msg = await deleteFailure({ name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: { status: 404, json: async () => ({ message: 'Requested function was not found' }) } });
    expect(msg).toBe(DELETE_UNAVAILABLE);
    expect(msg).toMatch(/Nothing was deleted/);
  });
  it('says so when the network is down', async () => {
    expect(await deleteFailure({ name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' })).toMatch(/Could not reach the server.*Nothing was deleted/);
  });
  it('never shows the library words "non-2xx"', async () => {
    expect(await deleteFailure({ message: 'Edge Function returned a non-2xx status code' })).not.toMatch(/non-2xx/);
  });
  it('does not hang: gives up after the wait and keeps the session', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { location: { origin: 'https://x.test' }, setTimeout, clearTimeout });
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const invoke = vi.fn(() => new Promise(() => {}));
    const api = createAuthApi({ functions: { invoke }, auth: { signOut } } as unknown as SupabaseClient);
    const p = api.deleteAccount();
    const seen = expect(p).rejects.toThrow(DELETE_SLOW);
    await vi.advanceTimersByTimeAsync(26_000);
    await seen;
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe('sign out', () => {
  it('ends THIS device only, so a phone and a laptop do not sign each other out', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://x.test' } });
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const api = createAuthApi({ auth: { signOut } } as unknown as SupabaseClient);
    await api.signOut();
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
  it('"everywhere" asks the server to end every session, and still ends this one if the server cannot be told', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://x.test' } });
    const signOut = vi.fn().mockResolvedValueOnce({ error: new Error('network') }).mockResolvedValue({ error: null });
    const api = createAuthApi({ auth: { signOut } } as unknown as SupabaseClient);
    await expect(api.signOutEverywhere()).resolves.toBeUndefined();
    expect(signOut).toHaveBeenNthCalledWith(1, { scope: 'global' });
    expect(signOut).toHaveBeenLastCalledWith({ scope: 'local' });
  });
});

describe('data export', () => {
  const user = { id: 'u1', email: 'a@b.test' };
  it('reads every table by the column that says whose it is', async () => {
    const { client, calls } = fakeClient({ profiles: [{ id: 'u1' }], consents: [{ id: 'c1' }] });
    const out = await exportMyData(client, user, new Date('2026-12-15T00:00:00Z'));
    expect(out.missing).toEqual([]);
    expect(out.data.consents).toEqual([{ id: 'c1' }]);
    expect(out.data.study_sessions).toEqual([]);
    for (const [table, col] of EXPORT_TABLES) expect(ops(callsTo(calls, table)[0])).toContain(`eq("${col}","u1")`);
  });
  it('lists a table the server would not read instead of pretending the export is whole', async () => {
    const { client } = fakeClient({}, { respond: (c) => (c.table === 'files_shown' ? { data: null, error: { message: 'x' } } : undefined) });
    const out = await exportMyData(client, user);
    expect(out.missing).toEqual(['files_shown']);
    expect(out.data.files).toBeUndefined();
  });
  it('throws when nothing could be read at all', async () => {
    const { client } = fakeClient({}, { respond: () => ({ data: null, error: { message: 'down' } }) });
    await expect(exportMyData(client, user)).rejects.toThrow(/Could not reach the server/);
  });
});

describe('legal facts', () => {
  it('keeps the Draft marker while any fact is missing, and never invents one', () => {
    const missing = Object.entries(FACTS).filter(([, v]) => !v).map(([k]) => k);
    expect(LEGAL_COMPLETE).toBe(missing.length === 0);
    for (const v of Object.values(FACTS)) if (v) expect(v).not.toMatch(/to be added|\[/);
  });
});
