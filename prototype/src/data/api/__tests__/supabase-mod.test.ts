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
    expect(read).toContain('is("kept_down_at",null)');
  });
  it('without the kept_down_at column the objections still list, unfiltered', async () => {
    const { client, calls } = fakeClient({ file_removals: [removal] }, {
      rpc: () => ({ data: [], error: null }),
      respond: (c) => (c.table === 'file_removals' && c.ops.some(([n, col]) => n === 'is' && col === 'kept_down_at') ? { data: null, error: { message: 'column does not exist', code: '42703' } } : undefined),
    });
    const q = await createSupabaseMod(client).queue();
    expect(q.map((c) => c.ref)).toEqual(['r1']);
    expect(callsTo(calls, 'file_removals')).toHaveLength(3);
  });
  it('opens an objection through mod_open_objection, which writes the audit row', async () => {
    const opened = { kind: 'objection', ref: 'r1', lane: 'copyright', removed_at: removal.removed_at, objected_at: removal.objected_at, objection: 'My own notes.', file_title: 'Unit 4 notes', account: null };
    const { client, calls, rpcCalls } = fakeClient({ file_removals: [removal] }, { rpc: () => ({ data: opened, error: null }) });
    const d = await createSupabaseMod(client).open('objection', 'r1');
    expect(rpcCalls).toEqual([{ fn: 'mod_open_objection', args: { p_removal: 'r1' } }]);
    expect(callsTo(calls, 'file_removals')).toHaveLength(0);
    expect(d).toMatchObject({ kind: 'objection', title: 'Unit 4 notes', body: 'My own notes.', lane: 'copyright', removedAt: removal.removed_at, restoreFrom: '2026-12-01T00:00:00.000Z' });
  });
  it('falls back to the direct read on a server without mod_open_objection', async () => {
    const { client, calls } = fakeClient({ file_removals: [removal] }, { rpc: () => ({ data: null, error: { message: 'not found', code: 'PGRST202' } }) });
    const d = await createSupabaseMod(client).open('objection', 'r1');
    expect(d.body).toBe('My own notes.');
    expect(callsTo(calls, 'file_removals')).toHaveLength(1);
  });
  it('a closed objection is not read around: the server refusal stands', async () => {
    const { client, calls } = fakeClient({ file_removals: [removal] }, { rpc: () => ({ data: null, error: { message: 'no open case', code: 'P0002' } }) });
    await expect(createSupabaseMod(client).open('objection', 'r1')).rejects.toThrow(/already dealt/);
    expect(callsTo(calls, 'file_removals')).toHaveLength(0);
  });
  it('keep down calls mod_keep_down with the note, and needs one', async () => {
    const { client, rpcCalls } = fakeClient({}, { rpc: () => ({ data: null, error: null }) });
    const mod = createSupabaseMod(client);
    await mod.act('objection', 'r1', 'keep_down', ' a court order came in ');
    expect(rpcCalls).toEqual([{ fn: 'mod_keep_down', args: { p_removal: 'r1', p_note: 'a court order came in' } }]);
    await expect(mod.act('objection', 'r1', 'keep_down', ' ')).rejects.toThrow(/note is required/);
    await expect(mod.act('takedown', 't1', 'keep_down', 'x')).rejects.toThrow(/objection/);
    const old = createSupabaseMod(fakeClient({}, { rpc: () => ({ data: null, error: { message: 'nf', code: 'PGRST202' } }) }).client);
    await expect(old.act('objection', 'r1', 'keep_down', 'court order')).rejects.toThrow(/latest update/);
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
    const { client } = fakeClient({}, { rpc: (fn) => ({ data: fn === 'mod_queue' ? [td] : [], error: null }), respond: (c) => (c.table === 'file_removals' ? { data: null, error: { message: 'denied' } } : undefined) });
    expect((await createSupabaseMod(client).queue()).map((c) => c.kind)).toEqual(['takedown']);
  });
});

const gRow = { ref: 'g1', category: 'privacy', status: 'open', created_at: '2026-12-16T00:00:00Z', ack_due_at: '2026-12-17T00:00:00Z', resolve_due_at: '2026-12-23T00:00:00Z', due_at: '2026-12-17T00:00:00Z', acknowledged_at: null, has_reply: false };

describe('grievances against Supabase (migration 20261217100000)', () => {
  it('queues grievances from mod_grievance_queue with both due times and no text', async () => {
    const { client } = fakeClient({ file_removals: [] }, { rpc: (fn) => ({ data: fn === 'mod_grievance_queue' ? [gRow] : [], error: null }) });
    const q = await createSupabaseMod(client).queue();
    expect(q).toEqual([{
      kind: 'grievance', ref: 'g1', severity: 2, dueAt: gRow.ack_due_at, createdAt: gRow.created_at, reasons: [], reportCount: 0, category: 'privacy',
      ackDueAt: gRow.ack_due_at, resolveDueAt: gRow.resolve_due_at, hasReply: false,
    }]);
  });
  it('a server without the migration still shows the rest of the queue', async () => {
    const { client } = fakeClient({ file_removals: [] }, {
      rpc: (fn) => (fn === 'mod_queue' ? { data: [td], error: null } : { data: null, error: { message: 'nf', code: 'PGRST202' } }),
    });
    expect((await createSupabaseMod(client).queue()).map((c) => c.kind)).toEqual(['takedown']);
  });
  it('says so when the grievance read fails, instead of "nothing waiting"', async () => {
    const { client } = fakeClient({ file_removals: [] }, { rpc: (fn) => (fn === 'mod_queue' ? { data: [], error: null } : { data: null, error: { message: 'timeout', code: '57014' } }) });
    await expect(createSupabaseMod(client).queue()).rejects.toThrow('timeout');
  });

  it('opens through mod_open_grievance (the audited read) and acts through mod_grievance_act', async () => {
    const opened = { ref: 'g1', category: 'privacy', body: 'My number is on a page.', status: 'acknowledged', created_at: gRow.created_at, ack_due_at: gRow.ack_due_at, resolve_due_at: gRow.resolve_due_at, acknowledged_at: '2026-12-16T05:00:00Z', response: null, contact: null, signed_in: true };
    const { client, rpcCalls } = fakeClient({}, { rpc: () => ({ data: opened, error: null }) });
    const mod = createSupabaseMod(client);
    const d = await mod.open('grievance', 'g1');
    expect(d).toMatchObject({ kind: 'grievance', body: 'My number is on a page.', dueAt: gRow.resolve_due_at, acknowledgedAt: '2026-12-16T05:00:00Z', signedIn: true });
    await mod.act('grievance', 'g1', 'reply', ' Taken off. ');
    await mod.act('grievance', 'g1', 'resolve');
    expect(rpcCalls).toEqual([
      { fn: 'mod_open_grievance', args: { p_grievance: 'g1' } },
      { fn: 'mod_grievance_act', args: { p_grievance: 'g1', p_action: 'reply', p_note: 'Taken off.' } },
      { fn: 'mod_grievance_act', args: { p_grievance: 'g1', p_action: 'resolve', p_note: null } },
    ]);
    await expect(mod.act('grievance', 'g1', 'remove')).rejects.toThrow(/not for this case/);
    await expect(mod.act('chat', 'c1', 'acknowledge')).rejects.toThrow(/not for this case/);
  });
});
