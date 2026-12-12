import { describe, expect, it } from 'vitest';
import { createSupabaseApi } from '../supabase';
import { demoApi } from '../demo';
import { peekMissing, toClassPreview } from '../peek';
import { fakeClient } from './fake-client';

describe('peek_class', () => {
  it('maps the row the server returns', () => {
    expect(toClassPreview([{ college_name: 'Periyar College', program_name: 'CSE', semester: 5, group_name: 'B', member_count: 31 }])).toEqual({
      institution: 'Periyar College', programme: 'CSE', termLabel: 'Semester 5', groupName: 'B', memberCount: 31,
    });
  });
  it('returns null for an empty answer', () => {
    expect(toClassPreview([])).toBeNull();
    expect(toClassPreview(null)).toBeNull();
    expect(toClassPreview({ member_count: 3 })).toBeNull();
  });
  it('asks the server with the cleaned code', async () => {
    const { client, rpcCalls } = fakeClient({}, { rpc: () => ({ data: [{ institution: 'X', semester: 2 }], error: null }) });
    const c = await createSupabaseApi(client).peekClass(' https://x.test/j/a1b2c3d4 ');
    expect(rpcCalls).toEqual([{ fn: 'peek_class', args: { p_code: 'a1b2c3d4' } }]);
    expect(c?.termLabel).toBe('Semester 2');
  });
  it('says a bad code is null, not an error', async () => {
    const { client } = fakeClient({}, { rpc: () => ({ data: null, error: { message: 'no class', code: 'P0002' } }) });
    expect(await createSupabaseApi(client).peekClass('zzzzzz')).toBeNull();
  });
  it('explains clearly when the server function is missing', async () => {
    const { client } = fakeClient({}, { rpc: () => ({ data: null, error: { message: 'Could not find the function public.peek_class', code: 'PGRST202' } }) });
    await expect(createSupabaseApi(client).peekClass('a1b2c3d4')).rejects.toThrow(/not available yet/);
    expect(peekMissing({ code: '42883' })).toBe(true);
  });
  it('previews the seed class in demo for DEMO1234 only', async () => {
    expect((await demoApi.peekClass('demo1234'))?.institution).toMatch(/Periyar/);
    expect(await demoApi.peekClass('nope1234')).toBeNull();
  });
});
