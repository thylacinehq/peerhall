// A shared past paper writes its questions through publish_past_questions (migration 20261217000600).
import { describe, expect, it } from 'vitest';
import { createFilesApi } from '../supabase-files';
import type { PlacedPage } from '../../../placement/review';
import type { LocalFile } from '../../local-db';
import type { Syllabus } from '../types';
import { fakeClient } from './fake-client';

const NODES = [
  { id: 'm1', parent_id: null, ordinal: 1, title: 'Basics' },
  { id: 'm3', parent_id: null, ordinal: 3, title: 'Greedy' },
  { id: 't-dij', parent_id: 'm3', ordinal: 1, title: 'Dijkstra' },
  { id: 't-kru', parent_id: 'm3', ordinal: 2, title: 'Kruskal' },
  { id: 't-big', parent_id: 'm1', ordinal: 1, title: 'Asymptotic notation' },
];
const syllabus: Syllabus = {
  nodes: [
    { id: 's-daa', kind: 'subject', name: 'Algorithms', code: 'DAA', parentId: null },
    { id: 'n-m1', kind: 'module', name: 'Basics', code: 'M1', parentId: 's-daa', topics: ['Asymptotic notation'] },
    { id: 'n-m3', kind: 'module', name: 'Greedy', code: 'M3', parentId: 's-daa', topics: ['Dijkstra', 'Kruskal'] },
  ],
  subjectIds: ['s-daa'],
  examPortion: [],
};

const PAPER = [
  'APJ ABDUL KALAM TECHNOLOGICAL UNIVERSITY Fifth Semester B.Tech Degree Examination December 2025 (2024 Scheme) PART A (Each question carries 3 marks) 1 Define big O notation. (3)',
  'PART B Module 3 2 a) Trace Dijkstra shortest path from vertex A with relaxation. (6) b) Explain Kruskal minimum spanning tree with union find. (8)',
];
const page = (n: number, text: string): PlacedPage => ({ page: n, text, needsVision: false, module: null, topic: null, confidence: 'low', checked: false });
const local = (o: Partial<LocalFile> = {}): LocalFile => ({
  id: 'up-1', name: 'DAA Dec 2025.pdf', subjectId: 'daa', size: 3, addedAt: '2026-12-13T00:00:00Z', ccBy: false,
  pages: PAPER.map((t, i) => page(i + 1, t)), timings: { text: 1, place: 1, total: 2 }, sha256: 'ab'.repeat(32),
  origin: 'past_paper', share: 'ktu', attestedAt: '2026-12-13T00:00:00Z', ...o,
});

function setup(rpc?: (fn: string) => { data: unknown; error: { message: string; code?: string } | null } | undefined) {
  const { client, rpcCalls, raw } = fakeClient({ syllabus_nodes: NODES }, { rpc: (fn) => rpc?.(fn) ?? { data: fn === 'publish_past_questions' ? 3 : null, error: null } });
  (raw as unknown as { functions: unknown }).functions = {
    invoke: async (_n: string, o: { body: Record<string, unknown> }) => ({ data: o.body.action === 'upload' ? { fileId: 'f-1', url: 'https://r2.test/put' } : { ok: true }, error: null }),
  };
  const api = createFilesApi({ client, ctx: async () => ({ classId: 'class-1' }), syllabus: async () => syllabus, fetch: (async () => new Response(null, { status: 200 })) as unknown as typeof fetch });
  return { api, rpcCalls };
}
const send = (api: ReturnType<typeof setup>['api'], file = local()) => api.publish({ local: file, bytes: new ArrayBuffer(3), subjectCode: 'DAA' });

describe('publishing a past paper', () => {
  it('splits it into questions, places them and writes them after the pages', async () => {
    const { api, rpcCalls } = setup();
    await expect(send(api)).resolves.toEqual({ fileId: 'f-1' });
    expect(rpcCalls.map((c) => c.fn)).toEqual(['publish_file_pages', 'publish_past_questions']);
    expect(rpcCalls[1].args).toEqual({
      p_file: 'f-1',
      p_year: 2025,
      p_exam: 'university',
      p_questions: [
        { number: '1', body: 'Define big O notation.', marks: 3, page: 1, module: 1, topic: 't-big' },
        { number: '2(a)', body: 'Trace Dijkstra shortest path from vertex A with relaxation.', marks: 6, page: 2, module: 3, topic: 't-dij' },
        { number: '2(b)', body: 'Explain Kruskal minimum spanning tree with union find.', marks: 8, page: 2, module: 3, topic: 't-kru' },
      ],
    });
  });

  it('own notes, teacher slides and books never write questions', async () => {
    for (const origin of ['own', 'teacher', 'book'] as const) {
      const { api, rpcCalls } = setup();
      await send(api, local({ origin, share: origin === 'book' ? 'class' : 'ktu' }));
      expect(rpcCalls.map((c) => c.fn)).toEqual(['publish_file_pages']);
    }
  });

  it('a paper with no year writes nothing rather than guess one', async () => {
    const { api, rpcCalls } = setup();
    await send(api, local({ pages: [page(1, 'PART A 1 Define big O notation. (3)')] }));
    expect(rpcCalls.map((c) => c.fn)).toEqual(['publish_file_pages']);
  });

  it('the file is still shared when the server has no such function yet, or refuses', async () => {
    for (const error of [{ message: 'Could not find the function', code: 'PGRST202' }, { message: 'that file is not a past paper', code: '22023' }]) {
      const { api, rpcCalls } = setup((fn) => (fn === 'publish_past_questions' ? { data: null, error } : undefined));
      await expect(send(api)).resolves.toEqual({ fileId: 'f-1' });
      expect(rpcCalls.map((c) => c.fn)).toEqual(['publish_file_pages', 'publish_past_questions']);
    }
  });
});
