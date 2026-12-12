import { describe, expect, it, vi } from 'vitest';
import { createAuthApi, joinMessage } from '../auth';
import { isDemoAuth } from '../demo-auth';
import { supabaseEnv } from '../client';
import { demoApi } from '../demo';
import { settled } from '../types';
import { fakeClient } from './fake-client';

describe('backend selection', () => {
  it('uses supabase only when both variables are set', () => {
    expect(supabaseEnv({})).toBeNull();
    expect(supabaseEnv({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toBeNull();
    expect(supabaseEnv({ VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull();
    expect(supabaseEnv({ VITE_SUPABASE_URL: ' ', VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull();
    expect(supabaseEnv({ VITE_SUPABASE_URL: ' https://x.supabase.co ', VITE_SUPABASE_ANON_KEY: 'k' })).toEqual({ url: 'https://x.supabase.co', anonKey: 'k' });
  });
  it('is demo in this test run (no variables set)', async () => {
    const { api, isSupabase, auth } = await import('../index');
    expect(api.backend).toBe('demo');
    expect(isSupabase).toBe(false);
    expect(isDemoAuth(auth)).toBe(true);
  });
});

describe('demo adapter', () => {
  it('returns settled promises so a screen renders on the first frame', () => {
    expect(settled(3).value).toBe(3);
    for (const p of [demoApi.syllabus(), demoApi.notes.list('class'), demoApi.timetable.get(), demoApi.sessions.list(), demoApi.studyBlocks.list()]) {
      expect('value' in p).toBe(true);
    }
  });
  it('wraps the seed: five subjects, class circle files, the rep timetable', async () => {
    const s = await demoApi.syllabus();
    expect(s.subjectIds).toHaveLength(5);
    expect(s.examPortion.length).toBeGreaterThan(0);
    const n = await demoApi.notes.list('class');
    expect(n.files.length).toBeGreaterThan(0);
    expect(n.files.every((f) => f.file.institutionId === n.homeCollege)).toBe(true);
    expect((await demoApi.notes.list('ktu')).files.length).toBeGreaterThan(n.files.length);
    expect(n.arrivals?.length).toBeGreaterThan(0);
    const t = await demoApi.timetable.get();
    expect(t.editableBy).toBe('self');
    expect(t.slots['daa'].code).toBe('DAA');
    expect(t.slots['lab-nw'].lab).toBe(true);
  });
  it('passes a block through the store and notifies subscribers', async () => {
    const before = (await demoApi.studyBlocks.list()).length;
    const cb = vi.fn();
    const off = demoApi.subscribe('blocks', cb);
    await demoApi.studyBlocks.add({ day: 1, start: '20:00', minutes: 20 });
    expect(cb).toHaveBeenCalledTimes(1);
    const list = await demoApi.studyBlocks.list();
    expect(list).toHaveLength(before + 1);
    await demoApi.studyBlocks.remove(list.at(-1)!.id);
    expect(cb).toHaveBeenCalledTimes(2);
    off();
    await demoApi.studyBlocks.add({ day: 1, start: '20:00', minutes: 20 });
    expect(cb).toHaveBeenCalledTimes(2);
  });
  it('does not notify the timetable topic for a block change', async () => {
    const cb = vi.fn();
    const off = demoApi.subscribe('timetable', cb);
    await demoApi.studyBlocks.add({ day: 2, start: '20:00', minutes: 20 });
    expect(cb).not.toHaveBeenCalled();
    off();
  });
});

describe('auth api', () => {
  it('sends a six-digit code, not a link, and trims the address', async () => {
    const { client, raw } = fakeClient({});
    await createAuthApi(client).sendEmailCode('  a@b.in ');
    expect((raw.auth as { otp?: unknown }).otp).toEqual({ email: 'a@b.in' });
  });
  it('verifies the code as an email OTP', async () => {
    const { client, raw } = fakeClient({});
    await createAuthApi(client).verifyEmailCode(' a@b.in ', ' 123456 ');
    expect((raw.auth as { verify?: unknown }).verify).toEqual({ email: 'a@b.in', token: '123456', type: 'email' });
  });
  it('rejects a wrong code with the server error', async () => {
    const { client } = fakeClient({}, { verifyError: { message: 'Token has expired or is invalid', status: 403 } });
    await expect(createAuthApi(client).verifyEmailCode('a@b.in', '000000')).rejects.toMatchObject({ status: 403 });
  });
  it('reads whether the server still knows this person', async () => {
    expect(await createAuthApi(fakeClient({}).client).userStatus()).toBe('ok');
    const gone = fakeClient({}, { userError: { message: 'User from sub claim in JWT does not exist', status: 403 } });
    expect(await createAuthApi(gone.client).userStatus()).toBe('gone');
    const offline = fakeClient({}, { userError: { message: 'Failed to fetch' } });
    expect(await createAuthApi(offline.client).userStatus()).toBe('unknown');
  });
  it('starts Google sign-in with a redirect', async () => {
    const { client, raw } = fakeClient({});
    await createAuthApi(client).signInWithGoogle('https://app.test/');
    expect((raw.auth as { oauth?: unknown }).oauth).toEqual({ provider: 'google', options: { redirectTo: 'https://app.test/' } });
  });
  it('joins a class through join_class and returns the class id', async () => {
    const { client, rpcCalls } = fakeClient({});
    expect(await createAuthApi(client).joinClass(' a1b2c3d4 ')).toBe('class-1');
    expect(rpcCalls).toEqual([{ fn: 'join_class', args: { p_code: 'a1b2c3d4' } }]);
  });
  it.each([
    ['P0002', /does not match a class/],
    ['42501', /different college/],
    ['28000', /Sign in again/],
  ])('explains join_class error %s', async (code, text) => {
    const { client } = fakeClient({}, { rpc: () => ({ data: null, error: { message: 'raw', code } }) });
    await expect(createAuthApi(client).joinClass('x')).rejects.toThrow(text);
  });
  it('falls back to the server message for an unknown error', () => {
    expect(joinMessage({ message: 'boom' })).toBe('boom');
  });
  it('reads and saves the display name on the profile', async () => {
    const { client, calls } = fakeClient({ profiles: [{ display_name: ' Asha ' }] });
    const a = createAuthApi(client);
    expect(await a.profileName('u1')).toBe('Asha');
    await a.setName('u1', ' Asha K ');
    expect(JSON.stringify(calls.at(-1)?.ops)).toContain('"display_name":"Asha K"');
  });
  it('knows whether a person already has a class', async () => {
    expect(await createAuthApi(fakeClient({ class_members: [{ class_id: 'c' }] }).client).hasClass('u1')).toBe(true);
    expect(await createAuthApi(fakeClient({ class_members: [] }).client).hasClass('u1')).toBe(false);
  });
});

describe('explain', () => {
  it('rewrites a dropped connection and keeps other messages', async () => {
    const { explain } = await import('../errors');
    expect(explain(new TypeError('Failed to fetch'))).toMatch(/Could not reach the server/);
    expect(explain(new Error('permission denied'))).toBe('permission denied');
    expect(explain(undefined)).toMatch(/Something went wrong/);
  });
});
