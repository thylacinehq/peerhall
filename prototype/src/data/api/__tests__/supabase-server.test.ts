import { describe, expect, it } from 'vitest';
import { createSupabaseApi } from '../supabase';
import { callsTo, fakeClient, ops } from './fake-client';

const member = {
  role: 'student',
  class: { id: 'class-1', college_id: 'col-1', program_id: 'prog-1', semester: 5, division: 'A', program: { code: 'CSE' }, college: { short: 'MITS' } },
};
const item = { id: 'i-1', class_id: 'class-1', kind: 'series-test', title: 'DAA test', subject_id: 's-daa', due: '2026-12-16T04:00:00Z', all_day: false, date_state: 'inferred', seen_via: 2, flag_count: 0, created_at: '2026-12-10T00:00:00Z' };

describe('notes list hides unfinished uploads', () => {
  it('asks only for uploaded and ready files', async () => {
    const { client, calls } = fakeClient({ class_members: [member], files_shown: [], colleges: [] });
    await createSupabaseApi(client).notes.list('class');
    expect(ops(callsTo(calls, 'files_shown')[0])).toContain('in("status",["uploaded","ready"])');
  });
});

describe('notices on the server', () => {
  it('lists the class items newest first with the server ids', async () => {
    const { client, calls } = fakeClient({ class_members: [member], class_items: [item, { ...item, id: 'i-2' }], item_sightings: [{ item_id: 'i-2' }] });
    const out = await createSupabaseApi(client).notices.list();
    expect(out?.[0]).toEqual({ id: 'i-1', kind: 'series-test', title: 'DAA test', subjectId: 's-daa', due: { start: '2026-12-16T04:00:00Z', allDay: false }, dateState: 'inferred', seenVia: 2, createdAt: '2026-12-10T00:00:00Z', seenByMe: false, postedByMe: false, postedBy: undefined });
    // Only the person's own sightings decide whether "Looks right" is still offered.
    expect(out?.map((i) => i.seenByMe)).toEqual([false, true]);
    // The class's items plus the wider ones RLS lets this person read (20261221000100).
    const [own, wide] = callsTo(calls, 'class_items').map(ops);
    expect(own).toContain('eq("class_id","class-1")');
    expect(own).toContain('eq("layer","class")');
    // Only this person's own circles: a moderator's RLS shows every college's, hidden ones included.
    expect(wide).toContain('or("and(layer.eq.college,college_id.eq.col-1)")');
    for (const q of [own, wide]) expect(q).toContain('is("hidden_at",null)');
    expect(ops(callsTo(calls, 'item_sightings')[0])).toContain('eq("user_id","u1")');
  });

  it('marks a college item that one person posted as waiting, and one two people posted as shown', async () => {
    const wide = { ...item, id: 'w-1', layer: 'college', seen_via: 1 };
    const { client } = fakeClient({ class_members: [member], class_items: [wide, { ...wide, id: 'w-2', seen_via: 2 }, { ...item, id: 'c-1', layer: 'class' }], item_sightings: [] });
    const out = await createSupabaseApi(client).notices.list();
    expect(out?.map((i) => [i.id, i.layer, i.waiting])).toEqual([['w-1', 'college', true], ['w-2', 'college', false], ['c-1', undefined, undefined]]);
  });

  it('names the first poster, and only the poster (first, or again) may take it back', async () => {
    const items = [
      { ...item, id: 'i-a', created_by: 'u2' },
      { ...item, id: 'i-b', created_by: 'u1' },
      { ...item, id: 'i-c', created_by: 'u2' },
      { ...item, id: 'i-d', created_by: 'u2' },
      { ...item, id: 'i-e', created_by: null },
      { ...item, id: 'i-f', created_by: 'u1' },
    ];
    // i-b: first posted by u1, who later took their post back from the merged notice; created_by still says u1.
    const sightings = [{ item_id: 'i-c', kind: 'merge' }, { item_id: 'i-d', kind: 'confirm' }, { item_id: 'i-f', kind: 'post' }];
    const { client, calls } = fakeClient({ class_members: [member], class_items: items, item_sightings: sightings, profiles: [{ id: 'u2', display_name: ' Meera ' }] });
    const out = (await createSupabaseApi(client).notices.list())!;
    expect(out.map((i) => [i.id, i.postedBy, i.postedByMe, i.seenByMe])).toEqual([
      ['i-a', 'Meera', false, false],
      ['i-b', undefined, false, false],
      ['i-c', 'Meera', true, true],
      ['i-d', 'Meera', false, true],
      ['i-e', undefined, false, false],
      ['i-f', undefined, true, true],
    ]);
    expect(ops(callsTo(calls, 'class_items')[0])[0]).toContain('created_by');
    // Only other people's names are read, never the reader's own.
    expect(ops(callsTo(calls, 'profiles')[0])).toContain('in("id",["u2"])');
  });

  it('a failed name read keeps the notices, without names', async () => {
    const { client } = fakeClient(
      { class_members: [member], class_items: [{ ...item, created_by: 'u2' }], item_sightings: [] },
      { respond: (c) => (c.table === 'profiles' ? { data: null, error: { message: 'boom' } } : undefined) },
    );
    const out = (await createSupabaseApi(client).notices.list())!;
    expect(out[0]).toMatchObject({ id: 'i-1', postedByMe: false });
    expect(out[0].postedBy).toBeUndefined();
  });

  it('posts a card through post_or_merge with its source, and returns the merged item', async () => {
    const { client, rpcCalls } = fakeClient({ class_members: [member] }, { rpc: () => ({ data: item, error: null }) });
    const card = { id: 'h', kind: 'series-test', title: 'DAA test', sourceText: 'DAA test 16/12', due: { start: '2026-12-16T04:00:00Z', allDay: false }, dueConfirmed: true, subjectId: 's-daa', from: { kind: 'whatsapp', author: 'A', sentAt: '' } };
    const out = await createSupabaseApi(client).notices.post(card as never);
    expect(out?.id).toBe('i-1');
    expect(rpcCalls[0].fn).toBe('post_or_merge');
    expect(rpcCalls[0].args).toMatchObject({ p_class: 'class-1', p_due_checked: true, p_subject: 's-daa', p_source_kind: 'chat' });
  });

  it('posts a college card through post_wide_item, without a subject, and a calendar row as an upload', async () => {
    const { client, rpcCalls } = fakeClient({ class_members: [member] }, { rpc: () => ({ data: { ...item, layer: 'college', seen_via: 1 }, error: null }) });
    const card = { id: 'h', kind: 'event', title: 'Commencement of classes', sourceText: 'Commencement of classes 16.12.2026', reasons: ['A row of a calendar'], due: { start: '2026-12-16T00:00:00+05:30', allDay: true }, dueConfirmed: true, subjectId: 's-daa', layer: 'college' };
    const out = await createSupabaseApi(client).notices.post(card as never);
    expect(rpcCalls[0].fn).toBe('post_wide_item');
    expect(rpcCalls[0].args).toMatchObject({ p_class: 'class-1', p_layer: 'college', p_source_kind: 'upload', p_all_day: true });
    expect(rpcCalls[0].args).not.toHaveProperty('p_subject');
    expect(out).toMatchObject({ layer: 'college', waiting: true });
  });

  it('confirms and retracts by the server id', async () => {
    const { client, rpcCalls } = fakeClient({ class_members: [member] }, { rpc: () => ({ data: { ...item, date_state: 'checked' }, error: null }) });
    const api = createSupabaseApi(client);
    const confirmed = await api.notices.confirm('i-1');
    expect(confirmed).toMatchObject({ dateState: 'checked', seenByMe: true });
    await api.notices.retract('i-1');
    expect(rpcCalls.map((c) => c.fn)).toEqual(['confirm_item', 'retract_item']);
    expect(rpcCalls[0].args).toEqual({ p_item: 'i-1' });
  });
});

describe('progress on the server', () => {
  it('reads own rows into the app shape', async () => {
    const { client } = fakeClient({ class_members: [member], module_progress: [{ node_id: 'm-3', state: 'shaky', right_count: 2, wrong_count: 1, last_practised: '2026-12-12T00:00:00Z' }] }, { userId: 'u1' });
    expect(await createSupabaseApi(client).progress.list()).toEqual([{ nodeId: 'm-3', state: 'shaky', right: 2, wrong: 1, lastPractised: '2026-12-12T00:00:00Z' }]);
  });
  it('upserts one module for the signed-in person', async () => {
    const { client, calls } = fakeClient({ class_members: [member] });
    await createSupabaseApi(client).progress.save({ nodeId: 'm-3', state: 'solid', right: 5, wrong: 1 });
    const op = callsTo(calls, 'module_progress')[0].ops[0];
    expect(op[0]).toBe('upsert');
    expect(op[1]).toMatchObject({ user_id: 'u1', node_id: 'm-3', state: 'solid', right_count: 5, wrong_count: 1, last_practised: null });
    expect(op[2]).toEqual({ onConflict: 'user_id,node_id' });
  });
});

describe('page search on the server', () => {
  it('calls search_all and maps the hits; an empty query asks nothing', async () => {
    const { client, rpcCalls } = fakeClient({}, { rpc: () => ({ data: [{ kind: 'page', ref_id: 'f-1', page_no: 4, ring: 0, rank: 0.5, snippet: 'a <b>dijkstra</b>' }], error: null }) });
    const api = createSupabaseApi(client);
    expect(await api.search.pages('  ')).toEqual([]);
    expect(rpcCalls).toHaveLength(0);
    expect(await api.search.pages('dijkstra', 10)).toEqual([{ kind: 'page', refId: 'f-1', page: 4, ring: 0, rank: 0.5, snippet: 'a <b>dijkstra</b>' }]);
    expect(rpcCalls[0]).toEqual({ fn: 'search_all', args: { p_query: 'dijkstra', p_limit: 10 } });
  });

  const S1 = '40000000-0000-4000-8000-000000000001';
  const fileRow = { id: 'f-1', uploader_id: null, class_id: 'c-9', college_id: 'col-2', subject_id: S1, title: 'Shortest paths', kind: 'notes', share_level: 'ktu', page_count: 9, created_at: '2026-12-01' };

  it('passes the current subjects and kinds, and attaches each page hit to its file', async () => {
    const rows = [
      { kind: 'page', ref_id: 'f-1', page_no: 4, ring: 2, rank: 0.5, snippet: 'a <b>dijkstra</b>' },
      { kind: 'message', ref_id: 'm-1', page_no: null, ring: 0, rank: 0.4, snippet: 'x' },
    ];
    const { client, rpcCalls, calls } = fakeClient({ files_shown: [fileRow] }, { rpc: () => ({ data: rows, error: null }) });
    const hits = await createSupabaseApi(client).search.pages('dijkstra', 60, { subjects: [S1, 'daa'], kinds: ['page'] });
    // A demo-style id is dropped before the uuid[] cast could fail on it.
    expect(rpcCalls[0].args).toEqual({ p_query: 'dijkstra', p_limit: 60, p_subjects: [S1], p_kinds: ['page'] });
    expect(hits).toHaveLength(1);
    expect(hits![0]).toMatchObject({ kind: 'page', refId: 'f-1', page: 4, ring: 2, file: { id: 'f-1', title: 'Shortest paths', nodeId: S1, institutionId: 'col-2' } });
    expect(ops(callsTo(calls, 'files_shown')[0])).toContain('in("id",["f-1"])');
  });

  it('falls back to the two-argument call on a server without the filter migration', async () => {
    const { client, rpcCalls } = fakeClient({ files_shown: [fileRow] }, {
      rpc: (_fn, args) => ('p_kinds' in (args as object)
        ? { data: null, error: { message: 'Could not find the function', code: 'PGRST202' } }
        : { data: [{ kind: 'message', ref_id: 'm-1', page_no: null, ring: 0, rank: 0.9, snippet: 'x' }, { kind: 'page', ref_id: 'f-1', page_no: 1, ring: 0, rank: 0.2, snippet: 'y' }], error: null }),
    });
    const hits = await createSupabaseApi(client).search.pages('dijkstra', 30, { kinds: ['page'] });
    expect(rpcCalls.map((c) => c.args)).toEqual([{ p_query: 'dijkstra', p_limit: 30, p_kinds: ['page'] }, { p_query: 'dijkstra', p_limit: 30 }]);
    expect(hits!.map((h) => h.refId)).toEqual(['f-1']);
  });

  it('any other server error is thrown, so the screen can say so', async () => {
    const { client } = fakeClient({}, { rpc: () => ({ data: null, error: { message: 'boom', code: '500' } }) });
    await expect(createSupabaseApi(client).search.pages('dijkstra', 30, { kinds: ['page'] })).rejects.toThrow('boom');
  });
});
