import { describe, expect, it } from 'vitest';
import { createSupabaseMod } from '../supabase-mod';
import { callsTo, fakeClient, ops } from './fake-client';

const td = { kind: 'takedown', ref: 't1', severity: 3, due_at: '2026-12-16T02:00:00Z', created_at: '2026-12-16T00:00:00Z', label: 'File', reasons: ['personal\nmy number'], report_count: 0, category: null, source: 'in_review', lane: 'urgent', hidden_at: '2026-12-16T00:00:00Z' };
const removal = { id: 'r1', lane: 'copyright', removed_at: '2026-11-01T00:00:00Z', objected_at: '2026-11-10T00:00:00Z', objection: 'My own notes.', file_id: 'f1', uploader_id: 'u2', file: { title: 'Unit 4 notes' } };

describe('moderator console against Supabase', () => {
  it('queues takedowns with their lane and hidden time, and objections from file_removals with their restore date', async () => {
    const { client, calls } = fakeClient({ file_removals: [removal] }, { rpc: (fn) => (fn === 'mod_queue' ? { data: [td], error: null } : { data: null, error: null }) });
    const q = await createSupabaseMod(client).queue();
    expect(q[0]).toMatchObject({ kind: 'takedown', lane: 'urgent', hiddenAt: '2026-12-16T00:00:00Z' });
    expect(q[1]).toMatchObject({ kind: 'objection', ref: 'r1', label: 'Unit 4 notes', lane: 'copyright', restoreFrom: '2026-12-01T00:00:00.000Z' });
    const read = ops(callsTo(calls, 'file_removals')[0]);
    expect(read).toContain('not("objected_at","is",null)');
    expect(read).toContain('is("restored_at",null)');
  });
  it('works against a server without the lane columns (migration not applied)', async () => {
    const { lane: _l, hidden_at: _h, ...old } = td;
    const { client } = fakeClient({ file_removals: [] }, { rpc: () => ({ data: [old], error: null }) });
    const [c] = await createSupabaseMod(client).queue();
    expect(c.lane).toBeUndefined();
    expect(c.hiddenAt).toBeUndefined();
  });
  it('hide and restore call their own functions; everything else goes through mod_act', async () => {
    const { client, rpcCalls } = fakeClient({}, { rpc: () => ({ data: null, error: null }) });
    const mod = createSupabaseMod(client);
    await mod.act('takedown', 't1', 'hide');
    await mod.act('objection', 'r1', 'restore', ' no court order ');
    await mod.act('file', 'f1', 'dismiss');
    expect(rpcCalls).toEqual([
      { fn: 'admin_hide_for_takedown', args: { p_request: 't1' } },
      { fn: 'admin_restore_file', args: { p_removal: 'r1', p_note: 'no court order' } },
      { fn: 'mod_act', args: { p_kind: 'file', p_ref: 'f1', p_action: 'dismiss', p_note: null } },
    ]);
    await expect(mod.act('chat', 'c1', 'hide')).rejects.toThrow(/takedown/);
  });
  it('a failed objection read leaves objections out instead of failing the queue', async () => {
    const { client } = fakeClient({}, { rpc: () => ({ data: [td], error: null }), respond: (c) => (c.table === 'file_removals' ? { data: null, error: { message: 'denied' } } : undefined) });
    expect((await createSupabaseMod(client).queue()).map((c) => c.kind)).toEqual(['takedown']);
  });
});
