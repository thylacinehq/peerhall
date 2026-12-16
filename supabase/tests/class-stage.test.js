// The class moves to the next term (gap #14): advance_stage, its log, and joins that find a class nobody moved yet.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, C } from './setup.js';

const DENIED = /permission denied/i;
const LIT = '20000000-0000-4000-8000-000000000001';
const NCE = '20000000-0000-4000-8000-000000000002';
const CSE = '30000000-0000-4000-8000-000000000001';
const ESU_CS = '30000000-0000-4000-8000-000000000002';
const TERMS = '2026-12-draft-1';

let n = 0;
const uid = () => `a0000000-0000-4000-8000-0000000002${(0x10 + ++n).toString(16)}`;
async function fresh(db) {
  const id = uid();
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@example.test`]);
  await db.query(`insert into public.consents (user_id, kind, terms_version) values ($1, 'terms', $2), ($1, 'age_18', null)`, [id, TERMS]);
  return id;
}
const mk = (db) => (user, sql, params = []) => as(db, user, (d) => d.query(sql, params));
const stageOf = async (db, id) => (await db.query(`select semester from public.classes where id = $1`, [id])).rows[0].semester;

describe('advance_stage', () => {
  let db, q;
  beforeAll(async () => { db = await makeDb(); q = mk(db); });

  it('any member moves the class one stage, and the move is logged with who made it', async () => {
    expect((await q(U.ana, `select public.advance_stage($1, 6) as s`, [C(1)])).rows[0].s).toBe(6);
    expect(await stageOf(db, C(1))).toBe(6);
    const log = (await q(U.ben, `select from_stage, to_stage, changed_by from public.class_stage_changes where class_id = $1`, [C(1)])).rows;
    expect(log).toEqual([{ from_stage: 5, to_stage: 6, changed_by: U.ana }]);
  });
  it('a second press for the same stage changes nothing (two classmates at once move it once)', async () => {
    expect((await q(U.ben, `select public.advance_stage($1, 6) as s`, [C(1)])).rows[0].s).toBe(6);
    expect((await db.query(`select count(*)::int as n from public.class_stage_changes where class_id = $1`, [C(1)])).rows[0].n).toBe(1);
  });
  it('back one stage is an undo; a jump of two is refused', async () => {
    await q(U.ana, `select public.advance_stage($1, 5)`, [C(1)]);
    expect(await stageOf(db, C(1))).toBe(5);
    await expect(q(U.ana, `select public.advance_stage($1, 7)`, [C(1)])).rejects.toThrow(/one stage at a time/);
    await expect(q(U.ana, `select public.advance_stage($1, 9)`, [C(1)])).rejects.toThrow(/bad stage/);
  });
  it('outsiders and signed-out callers cannot move it, nor read its log', async () => {
    await expect(q(U.cai, `select public.advance_stage($1, 6)`, [C(1)])).rejects.toThrow(/not a member/);
    await expect(q(null, `select public.advance_stage($1, 6)`, [C(1)])).rejects.toThrow(DENIED);
    expect((await q(U.cai, `select * from public.class_stage_changes where class_id = $1`, [C(1)])).rows).toEqual([]);
    await expect(q(U.ana, `insert into public.class_stage_changes (class_id, from_stage, to_stage) values ($1, 1, 2)`, [C(1)])).rejects.toThrow(DENIED);
  });
  it('a move onto a stage another class of the same division holds is refused in words', async () => {
    const u = await fresh(db);
    const c = (await q(u, `select public.create_class($1, $2, 6, 'A') as c`, [NCE, CSE])).rows[0].c;
    await expect(q(u, `select public.advance_stage($1, 5)`, [c])).rejects.toThrow(/already exists/);
  });
  it('is rate limited per class', async () => {
    const u = await fresh(db);
    const c = (await q(u, `select public.create_class($1, $2, 2, '') as c`, [NCE, CSE])).rows[0].c;
    for (const to of [3, 2, 3, 2]) await q(u, `select public.advance_stage($1, $2)`, [c, to]);
    await expect(q(u, `select public.advance_stage($1, 3)`, [c])).rejects.toThrow();
    expect(await stageOf(db, c)).toBe(2);
  });
});

describe('joins find a class nobody has moved yet', () => {
  let db, q;
  beforeAll(async () => { db = await makeDb(); q = mk(db); });

  it('a class made this term is not matched one stage up (a junior batch is not the seniors)', async () => {
    const u = await fresh(db);
    expect((await q(u, `select public.class_exists($1, $2, 6, 'A') as e`, [LIT, CSE])).rows[0].e).toBe(false);
  });
  it('a class that has sat on its stage for 4 months is found by a joiner who picks the next stage', async () => {
    await db.query(`update public.classes set created_at = now() - interval '5 months' where id = $1`, [C(1)]);
    const u = await fresh(db);
    await db.query(`update public.profiles set college_id = $2 where id = $1`, [u, LIT]);
    expect((await q(u, `select public.class_exists($1, $2, 6, 'a') as e`, [LIT, CSE])).rows[0].e).toBe(true);
    // Two stages up is another batch, not this class.
    expect((await q(u, `select public.class_exists($1, $2, 7, 'A') as e`, [LIT, CSE])).rows[0].e).toBe(false);
    const req = (await q(u, `select public.request_to_join($1, $2, 6, 'A') as r`, [LIT, CSE])).rows[0].r;
    expect((await db.query(`select class_id from public.join_requests where id = $1`, [req])).rows[0].class_id).toBe(C(1));
  });
  it('a recent move counts from the move, not from when the class was made', async () => {
    await q(U.ana, `select public.advance_stage($1, 6)`, [C(1)]);
    const u = await fresh(db);
    expect((await q(u, `select public.class_exists($1, $2, 7, 'A') as e`, [LIT, CSE])).rows[0].e).toBe(false);
    expect((await q(u, `select public.class_exists($1, $2, 6, 'A') as e`, [LIT, CSE])).rows[0].e).toBe(true);
  });
  it('the exact stage wins over a class one below', async () => {
    const u = await fresh(db);
    const other = (await q(u, `select public.create_class($1, $2, 7, 'A') as c`, [LIT, CSE])).rows[0].c;
    await db.query(`update public.class_stage_changes set changed_at = now() - interval '5 months' where class_id = $1`, [C(1)]);
    const v = await fresh(db);
    await db.query(`update public.profiles set college_id = $2 where id = $1`, [v, LIT]);
    const req = (await q(v, `select public.request_to_join($1, $2, 7, 'A') as r`, [LIT, CSE])).rows[0].r;
    expect((await db.query(`select class_id from public.join_requests where id = $1`, [req])).rows[0].class_id).toBe(other);
  });
  it('other programmes and divisions never match', async () => {
    const u = await fresh(db);
    expect((await q(u, `select public.class_exists($1, $2, 6, 'Z') as e`, [LIT, CSE])).rows[0].e).toBe(false);
    expect((await q(u, `select public.class_exists($1, $2, 6, 'A') as e`, [LIT, ESU_CS])).rows[0].e).toBe(false);
  });
});

describe('class_stage migration', () => {
  it('can run twice', async () => {
    const { readFileSync } = await import('node:fs');
    const { migrationFiles } = await import('./setup.js');
    const db = await makeDb();
    const m = migrationFiles().find((f) => f.name.endsWith('_class_stage.sql'));
    await db.exec(readFileSync(m.path, 'utf8'));
    expect((await db.query(`select count(*)::int as n from pg_policies where tablename = 'class_stage_changes'`)).rows[0].n).toBe(1);
  });
});
