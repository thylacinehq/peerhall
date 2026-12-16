import { describe, expect, it, vi } from 'vitest';
import { createFilesApi, FileError, pageRows, placementRows, topicIndex } from '../supabase-files';
import type { PlacedPage } from '../../../placement/review';
import type { LocalFile } from '../../local-db';
import type { Syllabus } from '../types';
import { fakeClient } from './fake-client';

const page = (n: number, o: Partial<PlacedPage> = {}): PlacedPage => ({ page: n, text: `text ${n}`, needsVision: false, module: 'M3', topic: 'Dijkstra', confidence: 'high', checked: false, ...o });

const NODES = [
  { id: 'm1', parent_id: null, ordinal: 1, title: 'Basics' },
  { id: 'm3', parent_id: null, ordinal: 3, title: 'Greedy' },
  { id: 't-dij', parent_id: 'm3', ordinal: 1, title: 'Dijkstra' },
  { id: 't-kru', parent_id: 'm3', ordinal: 2, title: 'Kruskal' },
  { id: 't-big', parent_id: 'm1', ordinal: 1, title: 'Asymptotic notation' },
];

describe('placement rows', () => {
  const topics = topicIndex(NODES);
  it('indexes topics by module ordinal and name', () => {
    expect(topics.get('3/Dijkstra')).toBe('t-dij');
    expect(topics.get('1/Asymptotic notation')).toBe('t-big');
    expect(topics.has('3/Basics')).toBe(false); // a module is not a topic
  });
  it('maps device pages to server topics with their confidence and source', () => {
    const rows = placementRows(
      [page(1), page(2, { confidence: 'medium' }), page(3, { confidence: 'low', topic: 'Kruskal' }), page(4, { checked: true, confidence: 'low' })],
      topics,
    );
    expect(rows).toEqual([
      { page: 1, topic: 't-dij', confidence: 0.9, source: 'bm25' },
      { page: 2, topic: 't-dij', confidence: 0.75, source: 'bm25' },
      { page: 3, topic: 't-kru', confidence: 0.5, source: 'bm25' },
      { page: 4, topic: 't-dij', confidence: 1, source: 'human' },
    ]);
  });
  it('leaves out photo pages, unplaced pages and topics the server does not have', () => {
    const rows = placementRows([page(1, { needsVision: true }), page(2, { module: null, topic: null }), page(3, { topic: 'Nope' }), page(4, { module: 'M9' }), page(5)], topics);
    expect(rows.map((r) => r.page)).toEqual([5]);
  });
  it('caps page text at the database limit', () => {
    expect(pageRows([page(1, { text: 'x'.repeat(9000) })])[0].text).toHaveLength(8000);
  });
});

const syllabus: Syllabus = {
  nodes: [{ id: 's-daa', kind: 'subject', name: 'Algorithms', code: 'DAA', parentId: null }],
  subjectIds: ['s-daa'],
  examPortion: [],
};
const local = (o: Partial<LocalFile> = {}): LocalFile => ({
  id: 'up-1', name: 'Greedy notes.pdf', subjectId: 'daa', size: 3, addedAt: '2026-12-13T00:00:00Z', ccBy: true,
  pages: [page(1), page(2)], timings: { text: 1, place: 1, total: 2 }, sha256: 'ab'.repeat(32),
  origin: 'own', share: 'ktu', attestedAt: '2026-12-13T00:00:00Z', ...o,
});

function setup(invoke: (name: string, opts: { body: Record<string, unknown> }) => Promise<{ data: unknown; error: unknown }>, fetchImpl?: typeof fetch) {
  const { client, calls, rpcCalls, raw } = fakeClient({ syllabus_nodes: NODES });
  (raw as unknown as { functions: unknown }).functions = { invoke };
  const api = createFilesApi({ client, ctx: async () => ({ classId: 'class-1' }), syllabus: async () => syllabus, fetch: fetchImpl });
  return { api, calls, rpcCalls };
}

describe('publish', () => {
  it('reserves, PUTs the exact bytes, confirms, then writes the pages', async () => {
    const seen: string[] = [];
    const invoke = vi.fn(async (_n: string, o: { body: Record<string, unknown> }) => {
      seen.push(String(o.body.action));
      return { data: o.body.action === 'upload' ? { fileId: 'f-1', url: 'https://r2.test/put' } : { ok: true }, error: null };
    });
    const put = vi.fn(async () => new Response(null, { status: 200 }));
    const { api, rpcCalls, calls } = setup(invoke, put as unknown as typeof fetch);
    const steps: string[] = [];
    const out = await api.publish({ local: local(), bytes: new Uint8Array([1, 2, 3]).buffer, subjectCode: 'DAA', onStep: (s) => steps.push(s) });

    expect(out).toEqual({ fileId: 'f-1' });
    expect(seen).toEqual(['upload', 'confirm']);
    expect(steps).toEqual(['reserve', 'send', 'confirm', 'pages']);
    const upload = invoke.mock.calls[0][1].body;
    expect(upload).toMatchObject({ classId: 'class-1', subjectId: 's-daa', title: 'Greedy notes', pageCount: 2, sizeBytes: 3, ccBy: true, kind: 'notes', origin: 'own', shareLevel: 'ktu', attest: true });
    const [url, init] = put.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://r2.test/put');
    expect(init.method).toBe('PUT');
    expect(init.headers).toEqual({ 'content-type': 'application/pdf' });
    expect((init.body as Blob).size).toBe(3);
    expect(rpcCalls[0].fn).toBe('publish_file_pages');
    expect(rpcCalls[0].args).toMatchObject({ p_file: 'f-1', p_placements: [{ page: 1, topic: 't-dij' }, { page: 2, topic: 't-dij' }] });
    expect(calls.some((c) => c.table === 'syllabus_nodes' && c.ops.some((o) => o[0] === 'eq' && o[2] === 's-daa'))).toBe(true);
  });

  it('gives the reservation back when the PUT fails, and says so in plain words', async () => {
    const seen: string[] = [];
    const invoke = async (_n: string, o: { body: Record<string, unknown> }) => (seen.push(String(o.body.action)), { data: { fileId: 'f-1', url: 'https://r2.test/put' }, error: null });
    const { api, rpcCalls } = setup(invoke, (async () => new Response(null, { status: 403 })) as unknown as typeof fetch);
    await expect(api.publish({ local: local(), bytes: new ArrayBuffer(3), subjectCode: 'DAA' })).rejects.toThrow(/would not take the file/);
    expect(seen).toEqual(['upload', 'delete']);
    expect(rpcCalls).toHaveLength(0);
  });

  it('surfaces the function error body (quota, membership) instead of a generic one', async () => {
    const invoke = async () => ({ data: null, error: { context: new Response(JSON.stringify({ error: 'You have used all your upload space (2 GiB).', reason: 'quota' }), { status: 413 }) } });
    const { api } = setup(invoke);
    const err = await api.publish({ local: local(), bytes: new ArrayBuffer(3), subjectCode: 'DAA' }).catch((e) => e);
    expect(err).toBeInstanceOf(FileError);
    expect(err.message).toMatch(/upload space/);
    expect(err.reason).toBe('quota');
  });

  it('refuses a subject this class does not have, before asking for any room', async () => {
    const invoke = vi.fn();
    const { api } = setup(invoke as never);
    await expect(api.publish({ local: local(), bytes: new ArrayBuffer(3), subjectCode: 'XYZ' })).rejects.toThrow(/no subject XYZ/);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('maps a paper to question_paper and slides to slides', async () => {
    const bodies: Record<string, unknown>[] = [];
    const invoke = async (_n: string, o: { body: Record<string, unknown> }) => (bodies.push(o.body), { data: { fileId: 'f', url: 'u' }, error: null });
    const { api } = setup(invoke, (async () => new Response(null, { status: 200 })) as unknown as typeof fetch);
    const tag = (role: string | null, form: string | null) => ({ role: { value: role }, form: { value: form }, language: { value: 'en' }, scheme: { value: '2024' }, modules: ['M3'], legibility: 0.9 }) as never;
    await api.publish({ local: local({ tags: tag('paper', 'typed') }), bytes: new ArrayBuffer(3), subjectCode: 'DAA' });
    await api.publish({ local: local({ tags: tag('notes', 'slides') }), bytes: new ArrayBuffer(3), subjectCode: 'DAA' });
    expect(bodies.filter((b) => b.action === 'upload').map((b) => b.kind)).toEqual(['question_paper', 'slides']);
    expect((bodies[0].tags as Record<string, unknown>).scheme).toBe('2024');
  });
});

describe('url, setPlacements, remove', () => {
  it('asks for a download URL once and reuses it for four minutes', async () => {
    const invoke = vi.fn(async () => ({ data: { url: 'https://r2.test/get' }, error: null }));
    const { api } = setup(invoke as never);
    expect(await api.url('f-1')).toBe('https://r2.test/get');
    expect(await api.url('f-1')).toBe('https://r2.test/get');
    expect(invoke).toHaveBeenCalledTimes(1);
  });
  it('replaces the placements through the one write path', async () => {
    const { api, rpcCalls } = setup((async () => ({ data: {}, error: null })) as never);
    await api.setPlacements('f-1', 'DAA', [page(1, { checked: true })]);
    expect(rpcCalls[0]).toMatchObject({ fn: 'publish_file_pages', args: { p_file: 'f-1', p_placements: [{ page: 1, source: 'human', confidence: 1 }] } });
  });
  it('removes through the function', async () => {
    const invoke = vi.fn(async () => ({ data: { ok: true }, error: null }));
    const { api } = setup(invoke as never);
    await api.remove('f-1');
    expect(invoke).toHaveBeenCalledWith('r2-sign', { body: { action: 'delete', fileId: 'f-1' } });
  });
});

describe('upload standing, reach, removals', () => {
  const withRpc = (rpc: (fn: string, args: unknown) => { data: unknown; error: null }, tables: Record<string, unknown[]> = {}) => {
    const { client, rpcCalls } = fakeClient({ syllabus_nodes: NODES, ...tables }, { rpc });
    return { api: createFilesApi({ client, ctx: async () => ({ classId: 'class-1' }), syllabus: async () => syllabus }), rpcCalls };
  };
  it('reads upload_check, with and without a hash', async () => {
    const { api, rpcCalls } = withRpc(() => ({ data: { can_upload: false, strikes: 3, limit: 3, blocked: true }, error: null }));
    expect(await api.check('ab'.repeat(32))).toEqual({ canUpload: false, strikes: 3, limit: 3, blocked: true });
    await api.check();
    expect(rpcCalls.map((c) => c.args)).toEqual([{ p_sha256: 'ab'.repeat(32) }, {}]);
  });
  it('reads share_reach for the class it would go to', async () => {
    const { api, rpcCalls } = withRpc(() => ({ data: { class_members: 61, syllabus_students: 312, label: 'KTU' }, error: null }));
    expect(await api.reach()).toEqual({ classMembers: 61, syllabusStudents: 312, label: 'KTU' });
    expect(rpcCalls[0]).toEqual({ fn: 'share_reach', args: { p_class: 'class-1' } });
  });
  it('reads how many in the class may be counted, and gives no number when the function is missing', async () => {
    const { api, rpcCalls } = withRpc(() => ({ data: 6, error: null }));
    expect(await api.countable()).toBe(6);
    expect(rpcCalls[0]).toEqual({ fn: 'class_stats_members', args: { p_class: 'class-1' } });
    const missing = withRpc(() => ({ data: null, error: { message: 'function public.class_stats_members does not exist' } } as never));
    expect(await missing.api.countable()).toBeNull();
  });
  it('objects through the one function', async () => {
    const { api, rpcCalls } = withRpc(() => ({ data: null, error: null }));
    await api.object('rm-1', 'I wrote these myself');
    expect(rpcCalls[0]).toEqual({ fn: 'object_to_removal', args: { p_removal: 'rm-1', p_text: 'I wrote these myself' } });
  });
  it('maps a removal row', async () => {
    const { toRemoval } = await import('../supabase-files');
    expect(toRemoval({ id: 'r', file_id: 'f', lane: 'copyright', sha256: 'ab'.repeat(32), removed_at: 'x', objected_at: 'y', objection: 'mine', restored_at: null, files: { title: 'DAA' } }))
      .toEqual({ id: 'r', fileId: 'f', title: 'DAA', lane: 'copyright', sha256: 'ab'.repeat(32), removedAt: 'x', objectedAt: 'y', objection: 'mine' });
    expect(toRemoval({ id: 'r', file_id: null, lane: 'general', sha256: null, removed_at: 'x', objected_at: null, objection: null, restored_at: null }).title).toBe('A file you shared');
    expect(toRemoval({ id: 'r', file_id: 'f', lane: 'copyright', sha256: null, removed_at: 'x', objected_at: 'y', objection: 'mine', restored_at: null, kept_down_at: 'z' }).keptDownAt).toBe('z');
  });
  it('reads kept_down_at with the removals, and reads again without it on a server that lacks the column', async () => {
    const row = { id: 'r', file_id: 'f', lane: 'copyright', sha256: null, removed_at: '2026-11-01T00:00:00Z', objected_at: '2026-11-02T00:00:00Z', objection: 'mine', restored_at: null, kept_down_at: '2026-11-20T00:00:00Z', files: { title: 'DAA' } };
    const kept = fakeClient({ syllabus_nodes: NODES, file_removals: [row] });
    const api = createFilesApi({ client: kept.client, ctx: async () => ({ classId: 'class-1' }), syllabus: async () => syllabus });
    expect((await api.removals())[0]).toMatchObject({ keptDownAt: '2026-11-20T00:00:00Z' });
    expect(kept.calls.filter((c) => c.table === 'file_removals')).toHaveLength(1);
    expect(JSON.stringify(kept.calls.find((c) => c.table === 'file_removals')!.ops)).toContain('kept_down_at');
    const old = fakeClient({ syllabus_nodes: NODES, file_removals: [{ ...row, kept_down_at: undefined }] }, {
      respond: (c) => (c.table === 'file_removals' && JSON.stringify(c.ops).includes('kept_down_at') ? { data: null, error: { message: 'column file_removals.kept_down_at does not exist', code: '42703' } } : undefined),
    });
    const oldApi = createFilesApi({ client: old.client, ctx: async () => ({ classId: 'class-1' }), syllabus: async () => syllabus });
    const got = await oldApi.removals();
    expect(got[0]).toMatchObject({ id: 'r', title: 'DAA' });
    expect(got[0].keptDownAt).toBeUndefined();
    expect(old.calls.filter((c) => c.table === 'file_removals')).toHaveLength(2);
  });
});
