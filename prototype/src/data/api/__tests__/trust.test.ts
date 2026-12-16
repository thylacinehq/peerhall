import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fakeClient, callsTo, ops } from './fake-client';
import { createAuthApi, DELETE_DROPPED, DELETE_PART_WAY, DELETE_SLOW, DELETE_UNAVAILABLE, deleteFailure } from '../auth';
import { GRIEVANCE } from '../../grievance';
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
  it('a dropped connection may have been part-way, so it never says nothing was deleted', async () => {
    const msg = await deleteFailure({ name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' });
    expect(msg).toBe(DELETE_DROPPED);
    expect(msg).toMatch(/part-way/);
    expect(msg).not.toMatch(/Nothing was deleted/);
  });
  it('only the first step (one SQL call, all or nothing) can promise that nothing was deleted', async () => {
    const res = (status: number, body?: unknown) => ({ name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: { status, json: async () => body ?? Promise.reject(new Error('no body')) } });
    expect(await deleteFailure(res(500, { error: 'could not erase your data', step: 'data' }))).toMatch(/Nothing was deleted/);
    for (const r of [res(500, { step: 'queue' }), res(502, { step: 'storage' }), res(500, { step: 'auth' }), res(503), res(500, {})]) {
      const msg = await deleteFailure(r);
      expect(msg).toBe(DELETE_PART_WAY);
      expect(msg).not.toMatch(/Nothing was deleted/);
    }
    // The function checks the sign-in before it erases anything.
    expect(await deleteFailure(res(401, { error: 'not signed in' }))).toMatch(/sign-in has expired, so nothing was deleted/);
  });
  it('the slow message does not claim nothing was deleted, because the server may still be working', () => {
    expect(DELETE_SLOW).toMatch(/part-way/);
    expect(DELETE_SLOW).not.toMatch(/Nothing was deleted/);
  });
  it('never points at an address that does not exist while no grievance officer is named', () => {
    if (GRIEVANCE.email) return;
    expect(DELETE_UNAVAILABLE).not.toMatch(/grievance officer|address/);
    expect(DELETE_UNAVAILABLE).toMatch(/Report a problem/);
  });
  it('a retry after a delete that did finish counts as done: the session is dropped, no error', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://x.test' } });
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const getUser = vi.fn().mockResolvedValue({ data: { user: null }, error: { code: 'user_not_found', message: 'User from sub claim in JWT does not exist', status: 403 } });
    const invoke = vi.fn().mockResolvedValue({ data: null, error: { name: 'FunctionsHttpError', message: 'non-2xx', context: { status: 401, json: async () => ({ error: 'not signed in' }) } } });
    const api = createAuthApi({ functions: { invoke }, auth: { signOut, getUser } } as unknown as SupabaseClient);
    await expect(api.deleteAccount()).resolves.toBeUndefined();
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
  it('a 401 for a user who still exists (an expired sign-in) is still an error and keeps the session', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://x.test' } });
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const getUser = vi.fn().mockResolvedValue({ data: { user: null }, error: { code: 'session_expired', message: 'JWT expired', status: 401 } });
    const invoke = vi.fn().mockResolvedValue({ data: null, error: { name: 'FunctionsHttpError', message: 'non-2xx', context: { status: 401, json: async () => ({ error: 'not signed in' }) } } });
    const api = createAuthApi({ functions: { invoke }, auth: { signOut, getUser } } as unknown as SupabaseClient);
    await expect(api.deleteAccount()).rejects.toThrow(/sign-in has expired/);
    expect(signOut).not.toHaveBeenCalled();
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
    for (const [table, col] of EXPORT_TABLES) expect(callsTo(calls, table).some((c) => ops(c).includes(`eq("${col}","u1")`))).toBe(true);
  });
  it('covers the user tables the audit found missing, and requests sent through their function', async () => {
    const tables = new Set(EXPORT_TABLES.map(([t]) => t));
    for (const t of ['enrolments', 'college_emails', 'staff_roles', 'file_removals', 'file_flags', 'tag_events', 'class_items', 'item_sightings', 'item_flags', 'class_reports', 'join_requests', 'syllabus_requests', 'proposals', 'conversation_members', 'conversation_invites', 'chat_mutes', 'chat_reports', 'class_stage_changes']) {
      expect(tables.has(t), t).toBe(true);
    }
    const sent = [{ id: 'r1', recipient_name: 'Asha', topic_label: 'DAA', status: 'pending' }];
    const { client, rpcCalls } = fakeClient({}, { rpc: (fn) => ({ data: fn === 'my_sent_requests' ? sent : null, error: null }) });
    const out = await exportMyData(client, user);
    expect(rpcCalls.map((c) => c.fn)).toContain('my_sent_requests');
    expect(out.data.message_requests_sent).toEqual(sent);
    expect(out.data.conversation_invites_received).toEqual([]);
    expect(out.data.conversation_invites_sent).toEqual([]);
  });
  it('a table this server does not have yet is empty, not missing', async () => {
    const { client } = fakeClient({}, { respond: (c) => (c.table === 'staff_roles' ? { data: null, error: { message: 'Could not find the table', code: 'PGRST205' } } : undefined) });
    const out = await exportMyData(client, user);
    expect(out.missing).toEqual([]);
    expect(out.data.staff_roles).toEqual([]);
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
