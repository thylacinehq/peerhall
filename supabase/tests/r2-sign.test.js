// r2-sign's handler against an in-memory store and a fake R2. The real database rules are covered in r2-and-reference.test.js.
import { describe, it, expect, beforeEach } from 'vitest';
import { handle, StoreError, MAX_BYTES } from '../functions/r2-sign/logic.ts';

const ME = '11111111-1111-4111-8111-aaaaaaaaaaaa';
const OTHER = '11111111-1111-4111-8111-bbbbbbbbbbbb';
const CLS = '22222222-2222-4222-8222-222222222222';
const SHA = 'ab'.repeat(32);

function world() {
  const rows = new Map();
  const bytes = new Map();
  const queue = [];
  let n = 0;
  const w = {
    rows, bytes, queue, swept: 0, failInsert: null,
    store: {
      async sweepStale() { w.swept++; },
      async insertFile(row) {
        if (w.failInsert) throw w.failInsert;
        const id = `33333333-3333-4333-8333-${String(++n).padStart(12, '0')}`;
        rows.set(id, { id, uploader_id: row.uploader_id, class_id: row.class_id, size_bytes: row.size_bytes, storage_path: null, status: 'uploaded', taken_down_at: null, row });
        return { id, class_id: row.class_id, uploader_id: row.uploader_id };
      },
      async reserve(id, path) { Object.assign(rows.get(id), { storage_path: path, status: 'queued' }); },
      async getFile(id) { return rows.get(id) ?? null; },
      async markReady(id) { rows.get(id).status = 'ready'; },
      async deleteFile(id) {
        const r = rows.get(id);
        if (!r) return false;
        rows.delete(id);
        if (r.storage_path) queue.push(r.storage_path.slice(3));
        return true;
      },
      async queueDone(key) { queue.splice(queue.indexOf(key), 1); },
    },
    r2: {
      async presignPut(key, len) { return `https://r2.test/put/${key}?len=${len}`; },
      async presignGet(key) { return `https://r2.test/get/${key}`; },
      async size(key) { return bytes.has(key) ? bytes.get(key) : null; },
      async delete(key) { bytes.delete(key); },
    },
  };
  return w;
}

const up = (extra = {}) => ({ action: 'upload', classId: CLS, title: 'DAA notes', kind: 'notes', pageCount: 4, sizeBytes: 5000, sha256: SHA, ccBy: false, origin: 'own', shareLevel: 'ktu', attest: true, ...extra });

describe('r2-sign', () => {
  let w;
  beforeEach(() => { w = world(); });

  it('upload reserves the row, sweeps stale reservations, and returns a PUT for exactly that size', async () => {
    const r = await handle(up(), ME, w.store, w.r2);
    expect(r.status).toBe(200);
    expect(w.swept).toBe(1);
    expect(r.body.key).toBe(`classes/${CLS}/files/${r.body.fileId}.pdf`);
    expect(r.body.url).toContain('len=5000');
    expect(r.body.headers).toEqual({ 'content-type': 'application/pdf', 'content-length': '5000' });
    const row = w.rows.get(r.body.fileId);
    expect(row.storage_path).toBe(`r2:${r.body.key}`);
    expect(row.status).toBe('queued');
    expect(row.row).toMatchObject({ uploader_id: ME, size_bytes: 5000, sha256: SHA, share_level: 'ktu', origin: 'own' });
  });

  it('upload validates what it was sent', async () => {
    for (const bad of [{ title: '' }, { sizeBytes: 0 }, { sizeBytes: MAX_BYTES + 1 }, { sizeBytes: 1.5 }, { pageCount: 1501 }, { sha256: 'zz' }, { kind: 'movie' }, { classId: 'not-a-uuid' }]) {
      expect((await handle(up(bad), ME, w.store, w.r2)).status).toBe(400);
    }
    expect(w.rows.size).toBe(0);
  });

  it('upload needs who made it, the tick, and a share level the step offers', async () => {
    for (const bad of [{ origin: undefined }, { origin: 'friend' }, { attest: undefined }, { attest: 'yes' }, { shareLevel: 'public' }, { shareLevel: undefined }]) {
      expect((await handle(up(bad), ME, w.store, w.r2)).status).toBe(400);
    }
    expect(w.rows.size).toBe(0);
  });

  it('a book or website stays in the class, and only own notes can be CC BY', async () => {
    const book = await handle(up({ origin: 'book', shareLevel: 'ktu' }), ME, w.store, w.r2);
    expect(book.status).toBe(400);
    expect(book.body.error).toMatch(/stays in your class/);
    expect((await handle(up({ origin: 'teacher', ccBy: true }), ME, w.store, w.r2)).status).toBe(400);
    const ok = await handle(up({ origin: 'book', shareLevel: 'class' }), ME, w.store, w.r2);
    expect(ok.status).toBe(200);
    expect(w.rows.get(ok.body.fileId).row).toMatchObject({ origin: 'book', share_level: 'class' });
  });

  it('a removed file and a lost upload right come back in plain words', async () => {
    w.failInsert = new StoreError('this file was removed after a complaint and cannot be shared again', 'PHBLK');
    const b = await handle(up(), ME, w.store, w.r2);
    expect([b.status, b.body.reason]).toEqual([409, 'blocked']);
    expect(b.body.error).toMatch(/cannot be shared again/);
    w.failInsert = new StoreError('uploads are off for this account: 3 files were removed after copyright complaints', 'PHUPL');
    const u = await handle(up(), ME, w.store, w.r2);
    expect([u.status, u.body.reason]).toEqual([403, 'upload_off']);
  });

  it('maps membership, quota and rate refusals to plain statuses', async () => {
    w.failInsert = new StoreError('new row violates row-level security policy', '42501');
    expect((await handle(up(), ME, w.store, w.r2)).status).toBe(403);
    w.failInsert = new StoreError('storage quota reached: 2 GiB used', '54000');
    const q = await handle(up(), ME, w.store, w.r2);
    expect(q.status).toBe(413);
    expect(q.body.reason).toBe('quota');
    w.failInsert = new StoreError('too many attempts, try again later', '54000');
    expect((await handle(up(), ME, w.store, w.r2)).status).toBe(429);
  });

  it('rolls the reservation back when the path cannot be set', async () => {
    w.store.reserve = async () => { throw new StoreError('boom'); };
    expect((await handle(up(), ME, w.store, w.r2)).status).toBe(500);
    expect(w.rows.size).toBe(0);
  });

  it('confirm: not there yet, wrong size (removed), right size (ready)', async () => {
    const { body } = await handle(up(), ME, w.store, w.r2);
    const missing = await handle({ action: 'confirm', fileId: body.fileId }, ME, w.store, w.r2);
    expect(missing.status).toBe(409);
    w.bytes.set(body.key, 4999);
    const wrong = await handle({ action: 'confirm', fileId: body.fileId }, ME, w.store, w.r2);
    expect(wrong.status).toBe(409);
    expect(w.rows.has(body.fileId)).toBe(false);
    expect(w.bytes.has(body.key)).toBe(false);

    const again = (await handle(up(), ME, w.store, w.r2)).body;
    w.bytes.set(again.key, 5000);
    expect((await handle({ action: 'confirm', fileId: again.fileId }, ME, w.store, w.r2)).status).toBe(200);
    expect(w.rows.get(again.fileId).status).toBe('ready');
  });

  it('confirm is for the uploader only', async () => {
    const { body } = await handle(up(), ME, w.store, w.r2);
    expect((await handle({ action: 'confirm', fileId: body.fileId }, OTHER, w.store, w.r2)).status).toBe(404);
  });

  it('download gives a GET only for a ready file the store lets the caller read', async () => {
    const { body } = await handle(up(), ME, w.store, w.r2);
    expect((await handle({ action: 'download', fileId: body.fileId }, ME, w.store, w.r2)).status).toBe(409); // still queued
    w.rows.get(body.fileId).status = 'uploaded'; // never confirmed: not served either
    expect((await handle({ action: 'download', fileId: body.fileId }, ME, w.store, w.r2)).status).toBe(409);
    w.rows.get(body.fileId).status = 'ready';
    const ok = await handle({ action: 'download', fileId: body.fileId }, OTHER, w.store, w.r2); // store (RLS) decides who can read
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ url: `https://r2.test/get/${body.key}`, expiresIn: 300 });
    w.store.getFile = async () => null; // what RLS returns for someone outside the class
    expect((await handle({ action: 'download', fileId: body.fileId }, OTHER, w.store, w.r2)).status).toBe(404);
  });

  it('download refuses a taken-down file and a file stored the old way', async () => {
    const { body } = await handle(up(), ME, w.store, w.r2);
    const row = w.rows.get(body.fileId);
    row.status = 'ready';
    row.taken_down_at = '2026-12-13T00:00:00Z';
    expect((await handle({ action: 'download', fileId: body.fileId }, ME, w.store, w.r2)).status).toBe(404);
    row.taken_down_at = null;
    row.storage_path = `${ME}/old.pdf`;
    expect((await handle({ action: 'download', fileId: body.fileId }, ME, w.store, w.r2)).status).toBe(400);
  });

  it('never signs a key that is not one this system wrote', async () => {
    const { body } = await handle(up(), ME, w.store, w.r2);
    const row = w.rows.get(body.fileId);
    row.status = 'ready';
    row.storage_path = 'r2:classes/../../../other/secret.pdf';
    expect((await handle({ action: 'download', fileId: body.fileId }, ME, w.store, w.r2)).status).toBe(400);
  });

  it('delete removes the row, the bytes and the queue entry; only the uploader may', async () => {
    const { body } = await handle(up(), ME, w.store, w.r2);
    w.bytes.set(body.key, 5000);
    expect((await handle({ action: 'delete', fileId: body.fileId }, OTHER, w.store, w.r2)).status).toBe(404);
    expect((await handle({ action: 'delete', fileId: body.fileId }, ME, w.store, w.r2)).status).toBe(200);
    expect(w.rows.size).toBe(0);
    expect(w.bytes.size).toBe(0);
    expect(w.queue).toEqual([]);
  });

  it('an unknown action or a non-object body is a 400, never a crash', async () => {
    expect((await handle({ action: 'nope' }, ME, w.store, w.r2)).status).toBe(400);
    expect((await handle(null, ME, w.store, w.r2)).status).toBe(400);
    expect((await handle('x', ME, w.store, w.r2)).status).toBe(400);
  });
});
