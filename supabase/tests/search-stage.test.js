import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { makeDb, as, U, F } from './setup.js';

// search_all's optional subject and kind filters (migration 20261216000100).
let db;
beforeAll(async () => {
  db = await makeDb();
  // A second ring-0 file for ana's class on the other seeded subject, so the subject preference has something to reorder.
  await db.exec(`insert into public.files (id, uploader_id, class_id, subject_id, title, share_level, status) values
    ('f0000000-0000-4000-8000-000000000009', '${U.ana}', 'c0000000-0000-4000-8000-000000000001', '${ALG}', 'LIT A old stage notes', 'class', 'ready');
    insert into public.file_pages (file_id, page_no, body) values
    ('f0000000-0000-4000-8000-000000000009', 1, 'Dijkstra dijkstra dijkstra shortest path dijkstra worked again and again.');`);
});

const DAA = '40000000-0000-4000-8000-000000000001';
const ALG = '40000000-0000-4000-8000-000000000002';
const F9 = 'f0000000-0000-4000-8000-000000000009';
const F10 = 'f0000000-0000-4000-8000-000000000010';
const q = (uid, sql, params = []) => as(db, uid, (d) => d.query(sql, params));

describe('search_all filters', () => {
  it('the two-argument call still works and keeps rings in order', async () => {
    const r = await q(U.ana, `select kind, ref_id, ring from public.search_all('dijkstra', 30)`);
    expect(r.rows.map((x) => x.ring)).toEqual([...r.rows.map((x) => x.ring)].sort());
    expect(r.rows.some((x) => x.ref_id === F(4))).toBe(false);
  });

  it('only one search_all exists, so PostgREST never sees two candidates', async () => {
    const r = await db.query(`select p.oid::regprocedure::text as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'search_all'`);
    expect(r.rows.map((x) => x.sig)).toEqual(['search_all(text,integer,uuid[],text[])']);
  });

  it('without a subject the more repeated old-stage page ranks first in the class ring', async () => {
    const r = await q(U.ana, `select ref_id from public.search_all('dijkstra', 30, null, array['page']) where ring = 0`);
    expect(r.rows.map((x) => x.ref_id)).toEqual([F9, F(1)]);
  });

  it('the current-stage subjects come first within a ring, and other subjects still come back', async () => {
    const r = await q(U.ana, `select ref_id, ring from public.search_all('dijkstra', 30, $1::uuid[], array['page'])`, [[DAA]]);
    const ring0 = r.rows.filter((x) => x.ring === 0).map((x) => x.ref_id);
    expect(ring0).toEqual([F(1), F9]);
    expect(r.rows.map((x) => x.ring)).toEqual([...r.rows.map((x) => x.ring)].sort());
  });

  it('the subject preference decides what survives a small limit', async () => {
    const r = await q(U.ana, `select ref_id from public.search_all('dijkstra', 1, $1::uuid[], array['page'])`, [[DAA]]);
    expect(r.rows.map((x) => x.ref_id)).toEqual([F(1)]);
  });

  it('a file with no subject does not jump ahead of the current-stage subjects', async () => {
    await db.exec(`insert into public.files (id, uploader_id, class_id, subject_id, title, share_level, status) values
      ('${F10}', '${U.ana}', 'c0000000-0000-4000-8000-000000000001', null, 'Loose sheet', 'class', 'ready');
      insert into public.file_pages (file_id, page_no, body) values
      ('${F10}', 1, 'Dijkstra dijkstra dijkstra dijkstra dijkstra shortest path dijkstra.');`);
    try {
      const r = await q(U.ana, `select ref_id from public.search_all('dijkstra', 30, $1::uuid[], array['page']) where ring = 0`, [[DAA]]);
      expect(r.rows[0].ref_id).toBe(F(1));
      expect(r.rows.map((x) => x.ref_id)).toContain(F10);
    } finally {
      await db.exec(`delete from public.files where id = '${F10}'`);
    }
  });

  it('p_kinds leaves out messages and other kinds', async () => {
    expect((await q(U.ana, `select kind from public.search_all('assignment')`)).rows.map((x) => x.kind)).toEqual(['message']);
    expect((await q(U.ana, `select kind from public.search_all('assignment', 30, null, array['page','pyq','kept'])`)).rows).toEqual([]);
  });

  it('RLS still decides what comes back: another college never sees class or college files', async () => {
    const r = await q(U.dev, `select ref_id from public.search_all('dijkstra', 30, $1::uuid[], array['page'])`, [[DAA]]);
    const got = r.rows.map((x) => x.ref_id);
    expect(got).not.toContain(F(1));
    expect(got).not.toContain(F(2));
    expect(got).not.toContain(F9);
  });

  it('signed-out visitors may still call it', async () => {
    await expect(q(null, `select 1 from public.search_all('dijkstra', 5, null, array['page'])`)).resolves.toBeTruthy();
  });

  it('running the migration a second time changes nothing', async () => {
    const sql = readFileSync(new URL('../migrations/20261216000100_search_all_subject_filter.sql', import.meta.url), 'utf8');
    await db.exec(sql);
    const r = await q(U.ana, `select ref_id from public.search_all('dijkstra', 1, $1::uuid[], array['page'])`, [[DAA]]);
    expect(r.rows.map((x) => x.ref_id)).toEqual([F(1)]);
  });
});
