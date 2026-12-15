import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseApi } from '../supabase';
import { createAuthApi } from '../auth';
import { createSupabaseClasses } from '../supabase-classes';
import { sendRateMessage, sessionDead } from '../../../features/auth/onboarding';
import { callsTo, fakeClient, ops } from './fake-client';

describe('consent for a signed-in person with NO class', () => {
  it('record writes the two consent rows, and current reads them back', async () => {
    const { client, calls } = fakeClient({ class_members: [], consents: [] }, { userId: 'u-new' });
    const api = createSupabaseApi(client);
    await api.consent.record('2026-12-draft-1', 'adult');
    const insert = callsTo(calls, 'consents').find((c) => c.ops.some(([n]) => n === 'insert'));
    expect(insert?.ops[0][1]).toEqual([
      { user_id: 'u-new', kind: 'terms', terms_version: '2026-12-draft-1', granted: true },
      { user_id: 'u-new', kind: 'age_18', granted: true },
    ]);

    const rows = [
      { kind: 'terms', terms_version: '2026-12-draft-1', granted: true, created_at: '2026-12-13T00:00:00Z' },
      { kind: 'age_18', terms_version: null, granted: true, created_at: '2026-12-13T00:00:00Z' },
    ];
    const read = createSupabaseApi(fakeClient({ class_members: [], consents: rows }, { userId: 'u-new' }).client);
    expect(await read.consent.current()).toEqual({ version: '2026-12-draft-1', acceptedAt: '2026-12-13T00:00:00Z', age: 'adult' });
    // Never went through class membership.
    expect(callsTo(calls, 'class_members')).toHaveLength(0);
  });
  it('current is null with no session, and record refuses', async () => {
    const { client } = fakeClient({}, { userId: null });
    const api = createSupabaseApi(client);
    expect(await api.consent.current()).toBeNull();
    await expect(api.consent.record('v', 'adult')).rejects.toThrow();
  });
});

describe('a session the server no longer honours', () => {
  it.each([
    [{ status: 403, code: 'session_not_found', message: 'Session from session_id claim in JWT does not exist' }],
    [{ status: 400, code: 'refresh_token_not_found', message: 'Invalid Refresh Token: Refresh Token Not Found' }],
    [{ message: 'Auth session missing!' }],
    [{ status: 401, message: 'whatever' }],
  ])('is dead: %j', (e) => expect(sessionDead(e)).toBe(true));
  it.each([[{ message: 'Failed to fetch' }], [{ status: 500, message: 'oops' }], [{ code: 'user_not_found', status: 403, message: 'User from sub claim in JWT does not exist' }], [null]])('is not dead: %j', (e) => expect(sessionDead(e)).toBe(false));

  it('userStatus says revoked for a 403 session_not_found, gone for a deleted user, unknown for a network error', async () => {
    const mk = (userError: object) => createAuthApi(fakeClient({}, { userError }).client);
    expect(await mk({ status: 403, code: 'session_not_found', message: 'x' }).userStatus()).toBe('revoked');
    expect(await mk({ status: 403, code: 'user_not_found', message: 'x' }).userStatus()).toBe('gone');
    expect(await mk({ message: 'Failed to fetch' }).userStatus()).toBe('unknown');
  });
  it('dropLocalSession can keep the "was signed in" marker so the next screen reads as a dropped session', async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const api = createAuthApi({ auth: { signOut } } as unknown as SupabaseClient);
    await api.dropLocalSession({ keepMarker: true });
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});

describe('what a 429 on "email me a code" means', () => {
  it('names the wait when this address asked too soon', () => {
    expect(sendRateMessage({ status: 429, code: 'over_email_send_rate_limit', message: 'For security purposes, you can only request this after 42 seconds.' })).toMatch(/Wait 42 seconds/);
    expect(sendRateMessage({ status: 429, message: 'you can only request this after 1 second' })).toMatch(/Wait 1 second,/);
  });
  it('says the project cap is not the student\'s fault and points to Google', () => {
    const m = sendRateMessage({ status: 429, code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' });
    expect(m).toMatch(/Use Google/);
    expect(m).not.toMatch(/sent/i);
  });
  it('never claims a code was sent', () => {
    expect(sendRateMessage({ status: 429, message: 'Too many requests' })).not.toMatch(/was sent|sent a moment/i);
  });
});

describe('stage availability and college search', () => {
  const table = (extra: Record<string, unknown[]> = {}) => ({ curricula: [{ id: 'cur1', label_pack: { stage: 'Semester' } }], curriculum_courses: [{ stage: 5 }, { stage: 5 }, { stage: 99 }], ...extra });
  it('offers only the stages the curriculum has courses for, read from the data', async () => {
    const info = await createSupabaseClasses(fakeClient(table()).client).stageInfo('p1');
    expect(info).toEqual({ label: 'Semester', count: 8, available: [5] });
  });
  it('a programme with no published curriculum has no available stage', async () => {
    const info = await createSupabaseClasses(fakeClient({ curricula: [] }).client).stageInfo('p1');
    expect(info.available).toEqual([]);
  });
  it('the college picker uses search_colleges for 2+ letters, and the plain search when the function is not there yet', async () => {
    const rpc = vi.fn().mockReturnValue({ data: [{ id: 'c1', name: 'Muthoot Institute', city: null, confirmed: true, timezone: 'Asia/Kolkata', date_order: 'dmy', score: 0.8 }], error: null });
    const fc = fakeClient({ colleges: [{ id: 'c2', name: 'Other', city: null, confirmed: true, timezone: null, date_order: null }] }, { rpc });
    const api = createSupabaseClasses(fc.client);
    const hit = await api.colleges('u1', ' muthot ');
    expect(hit.map((c) => c.name)).toEqual(['Muthoot Institute']);
    expect(rpc).toHaveBeenCalledWith('search_colleges', { q: 'muthot', lim: 30, p_university: 'u1' });
    expect(hit[0]).toMatchObject({ timezone: 'Asia/Kolkata', dateOrder: 'dmy' });

    rpc.mockReturnValue({ data: null, error: { code: 'PGRST202', message: 'not found' } });
    const old = await api.colleges('u1', 'muthot');
    expect(old.map((c) => c.name)).toEqual(['Other']);
    expect(ops(callsTo(fc.calls, 'colleges').at(-1)!).join(' ')).toMatch(/or\(/);
    // One letter: no function call, plain list.
    rpc.mockClear();
    await api.colleges('u1', 'm');
    expect(rpc).not.toHaveBeenCalled();
  });
  it('myClass reads the CURRENT code from the server, and requestSyllabus falls back to the grievance box when the table is missing', async () => {
    const fc = fakeClient({ class_members: [{ class_id: 'cl1' }], classes: [{ college_id: 'col', program_id: 'prog', semester: 3 }], class_join_codes: [{ code: 'fresh123' }] });
    expect(await createSupabaseClasses(fc.client).myClass()).toMatchObject({ classId: 'cl1', collegeId: 'col', programId: 'prog', stage: 3, code: 'fresh123', codeExpiresAt: undefined });
    // The expiry and the college's date order come along, so the card can say when the link stops working.
    const dated = fakeClient({
      class_members: [{ class_id: 'cl1' }], classes: [{ college_id: 'col', program_id: 'prog', semester: 3 }],
      class_join_codes: [{ code: 'fresh123', expires_at: '2027-01-14T10:00:00Z' }],
      colleges: [{ id: 'col', name: 'X', city: null, confirmed: true, timezone: null, date_order: null, universities: { timezone: 'Asia/Kolkata', date_order: 'dmy' } }],
    });
    expect(await createSupabaseClasses(dated.client).myClass()).toMatchObject({ codeExpiresAt: '2027-01-14T10:00:00Z', dateOrder: 'dmy', timezone: 'Asia/Kolkata' });
    expect(ops(callsTo(dated.calls, 'class_join_codes')[0])[0]).toContain('expires_at');

    const gone = fakeClient({}, { respond: (c) => (c.table === 'syllabus_requests' ? { data: null, error: { message: 'no table', code: 'PGRST205' } } : undefined) });
    await createSupabaseClasses(gone.client).requestSyllabus({ collegeId: 'col', programId: 'prog', stage: 3 });
    const g = callsTo(gone.calls, 'grievances')[0];
    expect(JSON.stringify(g.ops[0][1])).toMatch(/Syllabus request: programme prog, stage 3/);
  });
});

describe('in-app browsers', () => {
  it('spots Instagram and Facebook webviews, not Chrome or Safari', async () => {
    const { inAppBrowser } = await import('../../../features/auth/SignInPanel');
    expect(inAppBrowser('Mozilla/5.0 (Linux; Android 13; wv) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 Instagram 300.0.0')).toBe(true);
    expect(inAppBrowser('Mozilla/5.0 (iPhone) AppleWebKit/605 Mobile/15E148 [FBAN/FBIOS;FBAV/450.0]')).toBe(true);
    expect(inAppBrowser('Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36')).toBe(false);
    expect(inAppBrowser('Mozilla/5.0 (iPhone) AppleWebKit/605 Version/17 Mobile/15E148 Safari/604.1')).toBe(false);
  });
});
