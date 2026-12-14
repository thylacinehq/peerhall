// Migration 20261214000101: 150 MiB bucket limit, size_bytes and sha256 on files, per-user quota.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, C } from './setup.js';

const GIB = 1024 ** 3;
const SHA = 'a'.repeat(64);

describe('pdf size limits and quota', () => {
  let db;
  const q = (user, sql, params = []) => as(db, user, (d) => d.query(sql, params));
  const up = (user, n, size, sha = SHA) =>
    q(user, `insert into public.files (uploader_id, title, storage_path, size_bytes, sha256) values ($1, 't', $2, $3, $4)`,
      [user, `${user}/${n}-${Math.random()}.pdf`, size, sha]);
  beforeAll(async () => { db = await makeDb(); });

  it('the notes bucket allows 150 MiB', async () => {
    const r = await db.query(`select file_size_limit from storage.buckets where id = 'notes'`);
    expect(Number(r.rows[0].file_size_limit)).toBe(150 * 1024 * 1024);
  });

  it('a file over 150 MiB is refused by the table too', async () => {
    await expect(up(U.ana, 1, 150 * 1024 * 1024 + 1)).rejects.toThrow(/files_size_bytes_range|check/i);
    expect((await up(U.ana, 1, 150 * 1024 * 1024)).affectedRows).toBe(1);
  });

  it('sha256 must be 64 hex characters, and duplicates are allowed (credit is kept)', async () => {
    await expect(up(U.ana, 2, 1000, 'XYZ')).rejects.toThrow(/files_sha256_hex|check/i);
    await up(U.ana, 3, 1000);
    await up(U.ben, 3, 1000);
    const r = await db.query(`select count(*)::int as n from public.files where sha256 = $1`, [SHA]);
    expect(r.rows[0].n).toBeGreaterThanOrEqual(3);
  });

  it('sha256 is indexed', async () => {
    const r = await db.query(`select 1 from pg_indexes where tablename = 'files' and indexname = 'files_sha256_idx'`);
    expect(r.rows).toHaveLength(1);
  });

  it('a client cannot change size_bytes or sha256 after upload', async () => {
    await expect(q(U.ana, `update public.files set size_bytes = 1 where uploader_id = $1`, [U.ana])).rejects.toThrow(/permission denied/i);
    await expect(q(U.ana, `update public.files set sha256 = $2 where uploader_id = $1`, [U.ana, 'b'.repeat(64)])).rejects.toThrow(/permission denied/i);
  });

  it('an uploaded file must say its size (no skipping the quota by leaving it out)', async () => {
    await expect(q(U.cai, `insert into public.files (uploader_id, class_id, title, storage_path) values ($1, $2, 't', $3)`,
      [U.cai, C(2), `${U.cai}/nosize.pdf`])).rejects.toThrow(/size_bytes is required/);
  });

  it('total storage is capped at 2 GiB per user', async () => {
    for (let i = 0; i < 13; i++) await up(U.dev, i, 150 * 1024 * 1024); // 1.95 GiB
    await expect(up(U.dev, 99, 150 * 1024 * 1024)).rejects.toThrow(/storage quota reached/);
    // another user is not affected
    expect((await up(U.ben, 100, 150 * 1024 * 1024)).affectedRows).toBe(1);
    const u = (await q(U.dev, `select * from public.my_upload_usage()`)).rows[0];
    expect(Number(u.used_bytes)).toBe(13 * 150 * 1024 * 1024);
    expect(Number(u.quota_bytes)).toBe(2 * GIB);
  });

  it('50 uploads per day, and deleting a file does not give the upload back', async () => {
    for (let i = 0; i < 50; i++) await up(U.gus, i, 10);
    await expect(up(U.gus, 51, 10)).rejects.toThrow(/too many attempts/);
    // No uploader_id filter: clients cannot read that column (migration 20261214001350); RLS limits the delete to own rows.
    await q(U.gus, `delete from public.files`);
    await expect(up(U.gus, 52, 10)).rejects.toThrow(/too many attempts/);
    expect(Number((await q(U.gus, `select uploads_today from public.my_upload_usage()`)).rows[0].uploads_today)).toBe(50);
  });

  it('the service role (the worker) is not limited', async () => {
    const r = await db.query(`insert into public.files (uploader_id, class_id, title, size_bytes) values ($1, $2, 'w', 1)`, [U.cai, C(2)]);
    expect(r.affectedRows).toBe(1);
  });
});
