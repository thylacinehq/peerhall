// The Storage half of account deletion, against a fake bucket. The real Storage API is not available here.
import { describe, it, expect } from 'vitest';
import { drainQueue } from '../functions/delete-account/drain.ts';

function fakeStorage(objects, { failOn } = {}) {
  const store = new Set(objects.map(([b, p]) => `${b}:${p}`));
  return {
    store,
    async list(bucket, folder, _o, limit) {
      const names = [...store].filter((k) => k.startsWith(`${bucket}:${folder}/`)).map((k) => k.slice(`${bucket}:${folder}/`.length));
      return { names: names.slice(0, limit) };
    },
    async remove(bucket, paths) {
      if (failOn && paths.some((p) => p.includes(failOn))) return { error: 'boom' };
      for (const p of paths) store.delete(`${bucket}:${p}`);
      return {};
    },
  };
}

describe('drainQueue', () => {
  it('removes a notes object and a whole previews folder (more than one page), and reports them done', async () => {
    const previews = Array.from({ length: 250 }, (_, i) => ['previews', `f1/${i}.webp`]);
    const s = fakeStorage([['notes', 'u1/a.pdf'], ['notes', 'u1/keep.pdf'], ...previews, ['previews', 'f2/0.webp']]);
    const r = await drainQueue(s, [
      { id: 'r1', bucket: 'notes', path: 'u1/a.pdf' },
      { id: 'r2', bucket: 'previews', path: 'f1/' },
    ]);
    expect(r).toEqual({ done: ['r1', 'r2'], failed: [] });
    expect([...s.store].sort()).toEqual(['notes:u1/keep.pdf', 'previews:f2/0.webp']);
  });
  it('a failing row stays open, the others still finish', async () => {
    const s = fakeStorage([['notes', 'u1/a.pdf'], ['notes', 'u1/bad.pdf']], { failOn: 'bad' });
    const r = await drainQueue(s, [{ id: 'r1', bucket: 'notes', path: 'u1/bad.pdf' }, { id: 'r2', bucket: 'notes', path: 'u1/a.pdf' }]);
    expect(r.done).toEqual(['r2']);
    expect(r.failed).toEqual([{ id: 'r1', why: 'boom' }]);
  });
  it('an empty or missing folder is simply done', async () => {
    const r = await drainQueue(fakeStorage([]), [{ id: 'r1', bucket: 'previews', path: 'nothing/' }]);
    expect(r.done).toEqual(['r1']);
  });
});
