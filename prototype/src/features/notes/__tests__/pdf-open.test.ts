import { beforeEach, expect, it, vi } from 'vitest';

/** Closing files that take too much memory must never close the one on screen, nor hand a closed one back. */
const closed: string[] = [];
const sizes: Record<string, number> = {};
const MB = 1024 * 1024;

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  PDFWorker: { create: () => ({}) },
  RenderingCancelledException: class extends Error {},
  getDocument: ({ data }: { data: { id: string } }) => ({
    promise: Promise.resolve({ id: data.id, loadingTask: { destroy: async () => void closed.push(data.id) } }),
  }),
}));
vi.mock('../pdf-early', () => ({
  parsed: new Set<string>(),
  workerUrl: '',
  warmWorker: () => null,
  take: async (id: string) => ({ id, length: sizes[id] ?? MB }),
}));

beforeEach(async () => {
  closed.length = 0;
  vi.resetModules();
  (await import('../pdf-early')).parsed.clear();
});
const settle = () => new Promise((r) => setTimeout(r, 0));

it('keeps small files open', async () => {
  const { openPdf } = await import('../pdf');
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) await openPdf(id);
  await settle();
  expect(closed).toEqual([]);
});

it('closes the file opened longest ago, and opens it afresh when asked again', async () => {
  Object.assign(sizes, { big1: 40 * MB, big2: 40 * MB, big3: 40 * MB });
  const { openPdf } = await import('../pdf');
  const { parsed } = await import('../pdf-early');
  const first = await openPdf('big1');
  const second = await openPdf('big2');
  expect(await openPdf('big1')).toBe(first);
  await openPdf('big3');
  await settle();
  expect(closed).toEqual(['big2']);
  expect([...parsed].sort()).toEqual(['big1', 'big3']);
  expect(await openPdf('big2')).not.toBe(second);
});

it('never closes the last two, however big', async () => {
  Object.assign(sizes, { huge1: 100 * MB, huge2: 100 * MB });
  const { openPdf } = await import('../pdf');
  await openPdf('huge1');
  await openPdf('huge2');
  await settle();
  expect(closed).toEqual([]);
});
