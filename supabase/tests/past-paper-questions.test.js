// Migration 20261217000600: a shared past paper becomes past_questions rows through publish_past_questions.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { makeDb, as, U, C } from './setup.js';

const DAA = '40000000-0000-4000-8000-000000000001';
const ALG = '40000000-0000-4000-8000-000000000002';
const M3 = '50000000-0000-4000-8000-000000000001';
const DIJKSTRA = '70000000-0000-4000-8000-000000000001';
const KNAPSACK = '70000000-0000-4000-8000-000000000002';
const OTHER_TOPIC = '70000000-0000-4000-8000-000000000003'; // ALG's module, not DAA's
const FN = 'public.publish_past_questions($1, $2, $3, $4::jsonb)';

let db;
let n = 0;
const q = (uid, sql, params = []) => as(db, uid, (d) => d.query(sql, params));
const fileId = () => `f1000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
/** A file row as r2-sign leaves it after confirm. */
async function paper({ by = U.ana, cls = C(1), origin = 'past_paper', level = 'ktu', status = 'ready', subject = DAA, pages = 3 } = {}) {
  const id = fileId();
  await db.query(
    `insert into public.files (id, uploader_id, class_id, subject_id, title, origin, share_level, status, page_count)
     values ($1, $2, $3, $4, 'Question paper', $5, $6, $7, $8)`,
    [id, by, cls, subject, origin, level, status, pages],
  );
  return id;
}
const QS = [
  { number: '1', body: 'Trace Dijkstra on the given graph from vertex A.', marks: 3, page: 1, module: 3, topic: DIJKSTRA },
  { number: '11(a)', body: 'Solve the 0/1 knapsack instance by dynamic programming.', marks: 8, page: 2, module: 3, topic: KNAPSACK },
];
const publish = (uid, file, qs = QS, year = 2024, exam = 'university') => q(uid, `select ${FN} as n`, [file, year, exam, JSON.stringify(qs)]);
const rowsOf = async (uid, file) => (await q(uid, 'select body, module_id, topic_id, marks, page_no, year, exam, class_id, share_level from public.past_questions where file_id = $1 order by page_no', [file])).rows;

beforeAll(async () => {
  db = await makeDb();
});

describe('publish_past_questions', () => {
  it('writes one row per question on the file subject, module and topic, in the file circle', async () => {
    const f = await paper();
    expect((await publish(U.ana, f)).rows[0].n).toBe(2);
    const rows = await rowsOf(U.ana, f);
    expect(rows.map((r) => [r.module_id, r.topic_id, r.marks, r.page_no])).toEqual([[M3, DIJKSTRA, 3, 1], [M3, KNAPSACK, 8, 2]]);
    expect(rows.every((r) => r.year === 2024 && r.exam === 'university' && r.class_id === C(1) && r.share_level === 'ktu')).toBe(true);
  });

  it('a syllabus-wide paper reaches the same university and nobody else', async () => {
    const f = await paper();
    await publish(U.ana, f);
    expect(await rowsOf(U.dev, f)).toHaveLength(2); // NCE, same university
    expect(await rowsOf(U.gus, f)).toHaveLength(0); // another university
    expect(await rowsOf(null, f)).toHaveLength(0); // signed out
  });

  it('a class-only paper stays in the class', async () => {
    const f = await paper({ level: 'class' });
    await publish(U.ana, f);
    expect(await rowsOf(U.ben, f)).toHaveLength(2); // same class
    expect(await rowsOf(U.cai, f)).toHaveLength(0); // same college, other class
    expect(await rowsOf(U.dev, f)).toHaveLength(0);
  });

  it('drops a topic that is not in the module, a module the subject does not have, and empty bodies', async () => {
    const f = await paper();
    const r = await publish(U.ana, f, [
      { body: 'Explain shortest paths from one source in detail.', module: 3, topic: OTHER_TOPIC, page: 1 },
      { body: 'Explain the master theorem with an example.', module: 9, topic: DIJKSTRA, page: 2 },
      { body: '  ', module: 3 },
      { body: 'A question with odd marks and page.', marks: 500, page: 99 },
    ]);
    expect(r.rows[0].n).toBe(3);
    const rows = (await rowsOf(U.ana, f)).sort((a, b) => a.body.localeCompare(b.body));
    expect(rows.map((x) => [x.module_id, x.topic_id, x.marks, x.page_no])).toEqual([
      [null, null, null, null], // "A question with odd marks..."
      [M3, null, null, 1], // "Explain shortest paths..."
      [null, null, null, 2], // "Explain the master theorem..."
    ]);
  });

  it('a second call replaces the first', async () => {
    const f = await paper();
    await publish(U.ana, f);
    await publish(U.ana, f, [QS[0]], 2023, 'series');
    const rows = await rowsOf(U.ana, f);
    expect(rows.map((r) => [r.year, r.exam])).toEqual([[2023, 'series']]);
  });

  it('refuses anyone but the uploader, a non-member, and files that are not a listed past paper', async () => {
    const f = await paper();
    await expect(publish(U.ben, f)).rejects.toThrow(/not yours/);
    await expect(publish(U.ana, await paper({ origin: 'own' }))).rejects.toThrow(/not a past paper/);
    await expect(publish(U.ana, await paper({ status: 'queued' }))).rejects.toThrow(/still uploading/);
    await expect(publish(U.ana, await paper({ subject: null }))).rejects.toThrow(/no subject/);
    // Ana's file in a class she is not in.
    await expect(publish(U.ana, await paper({ cls: C(2) }))).rejects.toThrow(/only a member/);
    const gone = await paper();
    await db.query('update public.files set taken_down_at = now() where id = $1', [gone]);
    await expect(publish(U.ana, gone)).rejects.toThrow(/not yours/);
  });

  it('checks the year, the exam and the shape of the list', async () => {
    const f = await paper();
    await expect(publish(U.ana, f, QS, 1200)).rejects.toThrow(/year/);
    await expect(publish(U.ana, f, QS, 2024, 'quiz')).rejects.toThrow(/exam/);
    await expect(q(U.ana, `select ${FN}`, [f, 2024, 'university', '{"a":1}'])).rejects.toThrow(/array/);
    await expect(publish(U.ana, f, Array.from({ length: 301 }, () => QS[0]))).rejects.toThrow(/too many/);
  });

  it('signed-out callers cannot run it and nobody can write the table directly', async () => {
    const f = await paper();
    await expect(publish(null, f)).rejects.toThrow(/permission denied/);
    await expect(q(U.ana, `insert into public.past_questions (university_id, subject_id, year, exam, body)
      values ('10000000-0000-4000-8000-000000000001', $1, 2024, 'university', 'forged')`, [DAA])).rejects.toThrow(/permission denied/);
  });

  it('the questions follow their file: a narrower circle narrows them, deleting the file deletes them', async () => {
    const f = await paper();
    await publish(U.ana, f);
    await q(U.ana, `update public.files set share_level = 'class' where id = $1`, [f]);
    expect(await rowsOf(U.dev, f)).toHaveLength(0);
    expect(await rowsOf(U.ben, f)).toHaveLength(2);
    await q(U.ana, 'delete from public.files where id = $1', [f]);
    expect((await db.query('select 1 from public.past_questions where file_id = $1', [f])).rows).toHaveLength(0);
  });

  it('a taken-down paper hides its questions from readers and search until it is put back', async () => {
    const f = await paper();
    await publish(U.ana, f);
    const hits = async (uid) => (await q(uid, `select count(*)::int as c from public.search_all('Dijkstra', 100, null, array['pyq']) s
      join public.past_questions pq on pq.id = s.ref_id where pq.file_id = $1`, [f])).rows[0].c;
    expect(await hits(U.dev)).toBe(1);
    // A moderator's Remove or a takedown hidden while it is checked: both only set taken_down_at, no purge.
    await db.query('update public.files set taken_down_at = now() where id = $1', [f]);
    expect(await rowsOf(U.dev, f)).toHaveLength(0);
    expect(await rowsOf(U.ben, f)).toHaveLength(0);
    expect(await hits(U.dev)).toBe(0);
    expect(await rowsOf(U.ana, f)).toHaveLength(2); // the uploader still sees their own
    // A rejected complaint puts the file back, and the questions come back with it.
    await db.query('update public.files set taken_down_at = null where id = $1', [f]);
    expect(await rowsOf(U.dev, f)).toHaveLength(2);
    expect(await hits(U.dev)).toBe(1);
  });

  it('leaves the service-loaded questions alone and as visible as before', async () => {
    const seeded = await db.query('select count(*)::int as c from public.past_questions where class_id is null');
    expect(seeded.rows[0].c).toBe(2);
    // The seeded 'college' row is NCE's; dev (NCE) sees both, ana (LIT) only the 'ktu' one.
    const vis = async (uid) => (await q(uid, 'select count(*)::int as c from public.past_questions where class_id is null')).rows[0].c;
    expect(await vis(U.dev)).toBe(2);
    expect(await vis(U.ana)).toBe(1);
  });

  it('running the migration a second time changes nothing', async () => {
    const f = await paper();
    await publish(U.ana, f);
    await db.exec(readFileSync(new URL('../migrations/20261217000600_past_paper_questions.sql', import.meta.url), 'utf8'));
    expect(await rowsOf(U.dev, f)).toHaveLength(2);
    expect((await publish(U.ana, f)).rows[0].n).toBe(2);
  });

  it('a question on another subject cannot ride on the file', async () => {
    const f = await paper({ subject: ALG });
    // ALG's module is position 2; asking for DAA's module 3 finds nothing on ALG.
    await publish(U.ana, f, [{ body: 'Trace Dijkstra on the given graph.', module: 3, topic: DIJKSTRA }]);
    const rows = await rowsOf(U.ana, f);
    expect(rows.map((r) => [r.module_id, r.topic_id])).toEqual([[null, null]]);
  });
});
