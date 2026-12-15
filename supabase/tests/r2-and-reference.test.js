// Migrations 20261214000600 (R2 file storage, publish_file_pages, module_progress) and 20261214000610 (KTU reference data).
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDb, as, U, C } from './setup.js';

const here = dirname(fileURLToPath(import.meta.url));
const n = async (db, sql) => (await db.query(`select count(*)::int as n from ${sql}`)).rows[0].n;

describe('KTU reference data (production migration, no seed)', () => {
  let db;
  beforeAll(async () => { db = await makeDb({ seed: false }); });

  // 20261215000030 (S1 to S8, ktu-s1-s8.test.js) adds to it; these counts are the S5 rows 20261214000610 loaded.
  const S5 = `('AI', 'CN', 'DAA', 'ML', 'MC')`;
  const s5 = `public.subjects where code in ${S5}`;
  it('loads the S5 CSE scheme the app ships', async () => {
    expect(await n(db, 'public.universities')).toBe(1);
    expect(await n(db, 'public.programs')).toBe(1);
    expect(await n(db, s5)).toBe(5);
    expect(await n(db, `public.modules where subject_id in (select id from ${s5})`)).toBe(20);
    expect(await n(db, `public.topics where module_id in (select m.id from public.modules m where m.subject_id in (select id from ${s5}))`)).toBe(111);
    expect(await n(db, 'public.topic_keys')).toBe(111);
    const codes = (await db.query(`select code, course_code, semester from public.subjects where code in ${S5} order by code`)).rows;
    expect(codes.map((r) => r.code)).toEqual(['AI', 'CN', 'DAA', 'ML', 'MC'].sort());
    expect(codes.find((r) => r.code === 'DAA')).toMatchObject({ course_code: 'PCCST502', semester: 5 });
  });

  it('mirrors it into the academic model', async () => {
    expect(await n(db, `public.curricula where name = 'KTU B.Tech 2024' and status = 'published'`)).toBe(1);
    expect(await n(db, `public.courses where id in (select id from ${s5})`)).toBe(5);
    expect(await n(db, `public.syllabus_nodes where kind = 'module' and course_id in (select id from ${s5})`)).toBe(20);
    expect(await n(db, `public.syllabus_nodes where kind = 'topic' and course_id in (select id from ${s5})`)).toBe(111);
    expect(await n(db, 'public.concepts')).toBe(111);
    expect(await n(db, 'public.orgs')).toBe(2);
  });

  it('has exactly one college, real, and marked unconfirmed', async () => {
    const r = await db.query(`select name, short, city from public.colleges`);
    expect(r.rows).toEqual([{ name: 'Muthoot Institute of Technology and Science', short: 'MITS', city: 'Varikoli, Puthencruz, Ernakulam' }]);
    const o = await db.query(`select trust, source from public.orgs where kind = 'college'`);
    expect(o.rows).toEqual([{ trust: 'unconfirmed', source: 'legacy-seed' }]);
  });

  it('contains no people, classes or files, and nothing fictional', async () => {
    for (const t of ['auth.users', 'public.classes', 'public.class_members', 'public.files', 'public.profiles']) expect(await n(db, t)).toBe(0);
    const names = (await db.query(`select name from public.orgs union all select name from public.subjects`)).rows.map((r) => r.name).join('|');
    expect(names).not.toMatch(/fictional|example/i);
  });

  it('is idempotent: running it again changes nothing', async () => {
    const sql = readFileSync(join(here, '..', 'migrations', '20261214000610_ktu_reference_data.sql'), 'utf8');
    const before = [await n(db, 'public.topics'), await n(db, 'public.syllabus_nodes'), await n(db, 'public.orgs'), await n(db, 'public.concepts')];
    await db.exec(sql);
    expect([await n(db, 'public.topics'), await n(db, 'public.syllabus_nodes'), await n(db, 'public.orgs'), await n(db, 'public.concepts')]).toEqual(before);
  });

  it('keeps the two topic keys the cross-college lookup relies on', async () => {
    const r = await db.query(`select t.name, k.key from public.topics t join public.topic_keys k on k.id = t.topic_key_id where t.name in ('Dijkstra', '0/1 knapsack') order by 1`);
    expect(r.rows).toEqual([{ name: '0/1 knapsack', key: 'knapsack-dp' }, { name: 'Dijkstra', key: 'single-source-shortest-path' }]);
  });
});

describe('R2 file storage', () => {
  let db;
  const q = (user, sql, params = []) => as(db, user, (d) => d.query(sql, params));
  const TOPIC = '70000000-0000-4000-8000-000000000001';
  const SHA = 'c'.repeat(64);
  beforeAll(async () => { db = await makeDb(); });

  const reserve = async (user, cls, pages = 3) => {
    const r = await q(user, `insert into public.files (uploader_id, class_id, title, page_count, size_bytes, sha256) values ($1, $2, 'r2 note', $3, 1234, $4) returning id`, [user, cls, pages, SHA]);
    const id = r.rows[0].id;
    // What r2-sign does with the service role next.
    await db.query(`update public.files set storage_path = $2, status = 'queued' where id = $1`, [id, `r2:classes/${cls}/files/${id}.pdf`]);
    return id;
  };

  it('a reserved (queued) file is visible only to its uploader until confirmed', async () => {
    const id = await reserve(U.ana, C(1));
    expect((await q(U.ana, `select 1 from public.files where id = $1`, [id])).rows).toHaveLength(1);
    expect((await q(U.ben, `select 1 from public.files where id = $1`, [id])).rows).toHaveLength(0);
    await db.query(`update public.files set status = 'ready' where id = $1`, [id]);
    expect((await q(U.ben, `select 1 from public.files where id = $1`, [id])).rows).toHaveLength(1);
    expect((await q(U.cai, `select 1 from public.files where id = $1`, [id])).rows).toHaveLength(0);
  });

  it('a client cannot mark its own file ready or set its storage path', async () => {
    const r = await q(U.ana, `insert into public.files (uploader_id, class_id, title, page_count, size_bytes) values ($1, $2, 'x', 1, 10) returning id`, [U.ana, C(1)]);
    await expect(q(U.ana, `update public.files set status = 'ready' where id = $1`, [r.rows[0].id])).rejects.toThrow(/permission denied/i);
    await expect(q(U.ana, `update public.files set storage_path = 'r2:evil' where id = $1`, [r.rows[0].id])).rejects.toThrow(/permission denied/i);
  });

  it('deleting a file queues its R2 key without the prefix', async () => {
    const id = await reserve(U.ana, C(1));
    await q(U.ana, `delete from public.files where id = $1`, [id]);
    const r = await db.query(`select bucket, path from public.pending_storage_deletions where path = $1`, [`classes/${C(1)}/files/${id}.pdf`]);
    expect(r.rows).toEqual([{ bucket: 'r2', path: `classes/${C(1)}/files/${id}.pdf` }]);
  });

  it('publish_file_pages writes page text and placements for the uploader, and search finds the page', async () => {
    const id = await reserve(U.ana, C(1), 3);
    await db.query(`update public.files set status = 'ready' where id = $1`, [id]);
    await q(U.ana, `select public.publish_file_pages($1, $2::jsonb, $3::jsonb)`, [
      id,
      JSON.stringify([{ page: 1, text: 'Dijkstra shortest path greedy' }, { page: 2, text: 'knapsack table' }, { page: 9, text: 'beyond the page count' }]),
      JSON.stringify([
        { page: 1, topic: TOPIC, confidence: 0.82, source: 'bm25' },
        { page: 2, topic: '70000000-0000-4000-8000-000000000002', confidence: 0.3, source: 'human' },
        { page: 9, topic: TOPIC, confidence: 1, source: 'bm25' },
        { page: 3, topic: '70000000-0000-4000-8000-0000000000ff', confidence: 1, source: 'bm25' },
      ]),
    ]);
    const pages = (await db.query(`select page_no from public.file_pages where file_id = $1 order by 1`, [id])).rows.map((r) => r.page_no);
    expect(pages).toEqual([1, 2]);
    const pl = (await db.query(`select page_no, confidence, source from public.page_placements where file_id = $1 order by page_no`, [id])).rows;
    expect(pl).toEqual([{ page_no: 1, confidence: 0.82, source: 'bm25' }, { page_no: 2, confidence: 1, source: 'human' }]);
    const hit = await q(U.ben, `select kind, ref_id, page_no from public.search_all('dijkstra')`);
    expect(hit.rows.some((r) => r.ref_id === id && r.page_no === 1)).toBe(true);
    // The other class cannot see the page.
    expect((await q(U.cai, `select 1 from public.search_all('dijkstra') where ref_id = $1`, [id])).rows).toHaveLength(0);
  });

  it('publishing again replaces the earlier set', async () => {
    const id = await reserve(U.ana, C(1), 3);
    const args = (pl) => [id, JSON.stringify([{ page: 1, text: 'a' }]), JSON.stringify(pl)];
    await q(U.ana, `select public.publish_file_pages($1, $2::jsonb, $3::jsonb)`, args([{ page: 1, topic: TOPIC, confidence: 0.5, source: 'bm25' }]));
    await q(U.ana, `select public.publish_file_pages($1, $2::jsonb, $3::jsonb)`, args([{ page: 1, topic: TOPIC, confidence: 1, source: 'human' }]));
    const pl = (await db.query(`select confidence, source from public.page_placements where file_id = $1`, [id])).rows;
    expect(pl).toEqual([{ confidence: 1, source: 'human' }]);
  });

  it('only the uploader can publish pages for a file', async () => {
    const id = await reserve(U.ana, C(1));
    await expect(q(U.ben, `select public.publish_file_pages($1, '[]'::jsonb, '[]'::jsonb)`, [id])).rejects.toThrow(/not yours/);
    await expect(q(null, `select public.publish_file_pages($1, '[]'::jsonb, '[]'::jsonb)`, [id])).rejects.toThrow(/permission denied/i);
  });

  it('refuses more than 1500 pages', async () => {
    const id = await reserve(U.ana, C(1), 1500);
    const pages = Array.from({ length: 1501 }, (_, i) => ({ page: i + 1, text: 'x' }));
    await expect(q(U.ana, `select public.publish_file_pages($1, $2::jsonb, '[]'::jsonb)`, [id, JSON.stringify(pages)])).rejects.toThrow(/too many pages/);
  });
});

describe('module_progress', () => {
  let db;
  const q = (user, sql, params = []) => as(db, user, (d) => d.query(sql, params));
  beforeAll(async () => { db = await makeDb(); });

  it('is private to its person', async () => {
    const node = (await db.query(`select id from public.syllabus_nodes where kind = 'module' limit 1`)).rows[0]?.id
      ?? (await db.query(`select id from public.syllabus_nodes limit 1`)).rows[0].id;
    await q(U.ana, `insert into public.module_progress (user_id, node_id, state, right_count) values ($1, $2, 'shaky', 2)`, [U.ana, node]);
    expect((await q(U.ana, `select 1 from public.module_progress`)).rows).toHaveLength(1);
    expect((await q(U.ben, `select 1 from public.module_progress`)).rows).toHaveLength(0);
    await expect(q(U.ben, `insert into public.module_progress (user_id, node_id) values ($1, $2)`, [U.ana, node])).rejects.toThrow(/row-level security/i);
    await expect(q(U.ana, `insert into public.module_progress (user_id, node_id, state) values ($1, $2, 'mastered')`, [U.ana, node])).rejects.toThrow();
  });
});
