// First-run round 2: syllabus requests (D3) and college search with aliases and typo tolerance (D9).
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as } from './setup.js';

const DENIED = /permission denied|row-level security|violates/i;
const LIT = '20000000-0000-4000-8000-000000000001';
const CSE = '30000000-0000-4000-8000-000000000001';
const KTU = '10000000-0000-4000-8000-000000000001';
const TERMS = '2026-12-draft-1';

let n = 0;
const uid = () => `a0000000-0000-4000-8000-0000000002${(0x10 + ++n).toString(16)}`;
async function fresh(db) {
  const id = uid();
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@example.test`]);
  await db.query(`insert into public.consents (user_id, kind, terms_version) values ($1, 'terms', $2), ($1, 'age_18', null)`, [id, TERMS]);
  return id;
}
const q = (db) => (user, sql, params = []) => as(db, user, (d) => d.query(sql, params));

describe('syllabus_requests', () => {
  let db, run;
  beforeAll(async () => { db = await makeDb(); run = q(db); });

  it('a person can ask for a syllabus, and asking twice is one ask', async () => {
    const u = await fresh(db);
    const ins = `insert into public.syllabus_requests (user_id, college_id, program_id, stage) values ($1, $2, $3, 3) on conflict do nothing`;
    await run(u, ins, [u, LIT, CSE]);
    await run(u, ins, [u, LIT, CSE]);
    expect((await run(u, `select count(*)::int as n from public.syllabus_requests`)).rows[0].n).toBe(1);
  });
  it('a person sees only their own requests, and cannot ask in someone else\'s name', async () => {
    const a = await fresh(db), b = await fresh(db);
    await run(a, `insert into public.syllabus_requests (user_id, program_id, stage) values ($1, $2, 4)`, [a, CSE]);
    expect((await run(b, `select count(*)::int as n from public.syllabus_requests where user_id = $1`, [a])).rows[0].n).toBe(0);
    await expect(run(b, `insert into public.syllabus_requests (user_id, program_id, stage) values ($1, $2, 4)`, [a, CSE])).rejects.toThrow(DENIED);
  });
  it('a class id only counts for a member of that class', async () => {
    const a = await fresh(db), b = await fresh(db);
    const cls = (await run(a, `select public.create_class($1, $2, 3, 'Q') as c`, [LIT, CSE])).rows[0].c;
    await run(a, `insert into public.syllabus_requests (user_id, program_id, stage, class_id) values ($1, $2, 3, $3)`, [a, CSE, cls]);
    await expect(run(b, `insert into public.syllabus_requests (user_id, program_id, stage, class_id) values ($1, $2, 3, $3)`, [b, CSE, cls])).rejects.toThrow(DENIED);
  });
  it('signed out gets nothing, and nobody can edit or delete a request through the API', async () => {
    const a = await fresh(db);
    await run(a, `insert into public.syllabus_requests (user_id, program_id, stage) values ($1, $2, 6)`, [a, CSE]);
    await expect(run(null, `select * from public.syllabus_requests`)).rejects.toThrow(DENIED);
    await expect(run(a, `update public.syllabus_requests set stage = 7`)).rejects.toThrow(DENIED);
    await expect(run(a, `delete from public.syllabus_requests`)).rejects.toThrow(DENIED);
  });
  it('deleting the account removes the requests', async () => {
    const a = await fresh(db);
    await run(a, `insert into public.syllabus_requests (user_id, program_id, stage) values ($1, $2, 8)`, [a, CSE]);
    await db.query(`delete from auth.users where id = $1`, [a]);
    expect((await db.query(`select count(*)::int as n from public.syllabus_requests where user_id = $1`, [a])).rows[0].n).toBe(0);
  });
});

describe('search_colleges (substring fallback, no pg_trgm)', () => {
  let db, run;
  beforeAll(async () => {
    db = await makeDb({ seed: false });
    run = q(db);
  });

  it('the migration gives the real college its aliases', async () => {
    const r = (await db.query(`select aliases from public.colleges where short = 'MITS'`)).rows[0];
    expect(r.aliases).toEqual(expect.arrayContaining(['MITS', 'Muthoot', 'Muthoot Institute of Technology and Science']));
  });
  it.each(['MITS', 'mits', 'muthoot', 'Muthoot Institute', 'institute muthoot', 'puthencruz'])('%j finds it', async (text) => {
    const u = await fresh(db);
    const rows = (await run(u, `select name from public.search_colleges($1, 10)`, [text])).rows;
    expect(rows.map((r) => r.name)).toContain('Muthoot Institute of Technology and Science');
  });
  it('an exact short name ranks first with score 1, and the university filter holds', async () => {
    const u = await fresh(db);
    const ktu = (await db.query(`select id from public.universities where short = 'KTU'`)).rows[0].id;
    const top = (await run(u, `select score from public.search_colleges('MITS', 10, $1)`, [ktu])).rows[0];
    expect(top.score).toBe(1);
    expect((await run(u, `select * from public.search_colleges('MITS', 10, $1)`, ['10000000-0000-4000-8000-0000000000ff'])).rows).toHaveLength(0);
  });
  it('one letter, nothing typed, and wildcard characters return no rows or only literal matches', async () => {
    const u = await fresh(db);
    for (const t of ['', 'm', '%%', '__']) expect((await run(u, `select * from public.search_colleges($1, 10)`, [t])).rows).toHaveLength(0);
  });
  it('anon cannot call it', async () => {
    await expect(run(null, `select * from public.search_colleges('mits', 5)`)).rejects.toThrow(DENIED);
  });
});

describe('search_colleges (with pg_trgm: typos)', () => {
  let db, run, skip = false;
  beforeAll(async () => {
    try {
      const { pg_trgm } = await import('@electric-sql/pglite/contrib/pg_trgm');
      db = await makeDb({ seed: false, extensions: { pg_trgm } });
      // PGlite loads the extension into its own schema list; the migration only creates it when the control file is visible.
      const have = (await db.query(`select to_regprocedure('extensions.similarity(text,text)') is not null as ok`)).rows[0].ok;
      if (!have) skip = true;
    } catch {
      skip = true;
    }
    if (!skip) run = q(db);
  });
  it.each(['muthot', 'muthoott', 'Muthut', 'muthoot institue', 'MITS'])('%j finds it despite the typo', async (text) => {
    if (skip) return; // documented: PGlite may lack pg_trgm here; the fallback tests above cover the substring path.
    const u = await fresh(db);
    const rows = (await run(u, `select name from public.search_colleges($1, 10)`, [text])).rows;
    expect(rows.map((r) => r.name)).toContain('Muthoot Institute of Technology and Science');
  });
  it('unrelated text finds nothing', async () => {
    if (skip) return;
    const u = await fresh(db);
    expect((await run(u, `select * from public.search_colleges('zzzzqqq', 10)`)).rows).toHaveLength(0);
  });
});
