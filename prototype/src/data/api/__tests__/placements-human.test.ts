import { describe, expect, it, vi } from 'vitest';
import { createSupabaseApi } from '../supabase';
import { placementsToTags, preferHuman, type PlacementRow } from '../mappers';
import { callsTo, fakeClient, ops } from './fake-client';
import { fixToast, shareFix } from '../../../features/notes/wrong-topic';

const member = {
  role: 'student',
  class: { id: 'class-1', college_id: 'col-1', program_id: 'prog-1', semester: 5, division: 'B', program: { code: 'CSE' }, college: { short: 'PCE' } },
};
const base = {
  class_members: [member],
  curricula: [{ id: 'cur-1' }],
  curriculum_courses: [{ stage: 5, course: { id: 's-daa', code: 'PCCST502', short_code: 'DAA', title: 'Algorithms', credits: 4 } }],
  syllabus_nodes: [
    { id: 'm-3', course_id: 's-daa', parent_id: null, ordinal: 3, title: 'Greedy' },
    { id: 't-dij', course_id: 's-daa', parent_id: 'm-3', ordinal: 1, title: 'Dijkstra' },
    { id: 't-pr', course_id: 's-daa', parent_id: 'm-3', ordinal: 2, title: 'Prim' },
  ],
};

const row = (page_no: number, topic_id: string, source = 'bm25', created_at = '2026-12-01T00:00:00Z', confidence = 0.7): PlacementRow =>
  ({ file_id: 'f1', page_no, topic_id, confidence, source, created_at });

describe('a person placing a page beats the reader guess', () => {
  it('keeps only human rows on a page that has any; other pages keep the guess', () => {
    const rows = [row(1, 't-dij'), row(2, 't-dij'), row(2, 't-pr', 'human', '2026-12-02T00:00:00Z', 1)];
    expect(preferHuman(rows).map((r) => `${r.page_no}:${r.topic_id}`)).toEqual(['1:t-dij', '2:t-pr']);
  });
  it('most people win; a tie goes to the newest choice', () => {
    const two = [row(4, 't-dij', 'human', '2026-12-01T00:00:00Z', 1), row(4, 't-dij', 'human', '2026-12-02T00:00:00Z', 1), row(4, 't-pr', 'human', '2026-12-03T00:00:00Z', 1)];
    expect(new Set(preferHuman(two).map((r) => r.topic_id))).toEqual(new Set(['t-dij']));
    const tie = [row(4, 't-dij', 'human', '2026-12-01T00:00:00Z', 1), row(4, 't-pr', 'human', '2026-12-03T00:00:00Z', 1)];
    expect(preferHuman(tie).map((r) => r.topic_id)).toEqual(['t-pr']);
  });
  it('shows up in the tags the reader draws', () => {
    const topics = new Map([['t-dij', { name: 'Dijkstra', moduleId: 'm-3' }], ['t-pr', { name: 'Prim', moduleId: 'm-3' }]]);
    const tags = placementsToTags([row(1, 't-dij'), row(2, 't-dij'), row(2, 't-pr', 'human', '2026-12-02T00:00:00Z', 1)], topics);
    expect(tags.map((t) => `${t.from}-${t.to} ${t.topic}`)).toEqual(['1-1 Dijkstra', '2-2 Prim']);
  });
});

describe('placePages: "Wrong topic?" on a shared file reaches the server', () => {
  it('drops the person own earlier rows on those pages, then adds human rows on the topic', async () => {
    const { client, calls } = fakeClient(base);
    await createSupabaseApi(client).files.placePages!('f1', { from: 3, to: 4 }, { moduleId: 'm-3', topic: 'Prim' });
    const pp = callsTo(calls, 'page_placements');
    expect(ops(pp[0])).toEqual(['delete()', 'eq("file_id","f1")', 'eq("source","human")', 'eq("placed_by","u1")', 'in("page_no",[3,4])']);
    expect(pp[1].ops[0]).toEqual(['upsert', [
      { file_id: 'f1', page_no: 3, topic_id: 't-pr', confidence: 1, source: 'human', placed_by: 'u1' },
      { file_id: 'f1', page_no: 4, topic_id: 't-pr', confidence: 1, source: 'human', placed_by: 'u1' },
    ], { onConflict: 'file_id,page_no,topic_id', ignoreDuplicates: true }]);
  });
  it('null takes the person own placement back and adds nothing', async () => {
    const { client, calls } = fakeClient(base);
    await createSupabaseApi(client).files.placePages!('f1', { from: 2, to: 2 }, null);
    expect(callsTo(calls, 'page_placements')).toHaveLength(1);
  });
  it('refuses a topic the server does not have', async () => {
    // The fake answers every syllabus_nodes read; the by-name read for this topic finds nothing.
    const { client } = fakeClient(base, { respond: (c) => (c.table === 'syllabus_nodes' && c.ops.some(([n, , v]) => n === 'eq' && v === 'Kruskal') ? { data: [], error: null } : undefined) });
    await expect(createSupabaseApi(client).files.placePages!('f1', { from: 1, to: 1 }, { moduleId: 'm-3', topic: 'Kruskal' })).rejects.toThrow(/not in the syllabus/);
  });
  it('reads the source and time of each placement, so human rows can win', async () => {
    const file = { id: 'f1', uploader_id: 'u2', class_id: 'class-1', college_id: 'col-1', subject_id: 's-daa', title: 'f1', kind: 'notes', share_level: 'class', page_count: 4, created_at: '2026-12-01T00:00:00Z' };
    const { client, calls } = fakeClient({ ...base, files_shown: [file], page_placements: [], profiles: [], colleges: [] });
    await createSupabaseApi(client).notes.get('f1');
    expect(ops(callsTo(calls, 'page_placements')[0])[0]).toContain('source,created_at');
  });
});

describe('the toast says Moved only once the server took it', () => {
  it('moved when shared, device-only when refused or not a topic, plain moved in the demo', async () => {
    const ok = vi.fn().mockResolvedValue(undefined);
    const tag = { from: 3, to: 4, nodeId: 'm-3' };
    const shared = await shareFix(ok, 'f1', tag, { topic: 'Prim' });
    expect(shared).toEqual({ shared: true });
    expect(fixToast(shared, 'pages 3 to 4', 'Prim', true)).toBe('Moved pages 3 to 4 to Prim');

    const refused = await shareFix(vi.fn().mockRejectedValue(new Error('Sign in to see this.')), 'f1', tag, { topic: 'Prim' });
    expect(fixToast(refused, 'pages 3 to 4', 'Prim', true)).toMatch(/^Saved on this device only\./);

    const mod = await shareFix(ok, 'f1', tag, { module: 'M4 Graphs' });
    expect(mod.shared).toBe(false);
    expect(ok).toHaveBeenCalledTimes(1);
    expect(fixToast(mod, 'pages 3 to 4', 'M4 Graphs', true)).toBe('Saved on this device only. Only a move to a topic can be shared.');

    expect(fixToast(await shareFix(undefined, 'f1', tag, { topic: 'Prim' }), 'page 3', 'Prim', false)).toBe('Moved page 3 to Prim');
  });
});
