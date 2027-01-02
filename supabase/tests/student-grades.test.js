import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { as, makeDb, migrationFiles, U } from './setup.js';

describe('typed grades and marks', () => {
  let db, course;
  const q = (user, sql, params = [], opts) => as(db, user, (d) => d.query(sql, params), opts);
  const mark = (user, owner, exam = 'Test 1', got = 20, max = 40, target = null) =>
    q(user, `insert into public.student_marks (user_id, course_id, exam, got, max, target) values ($1, $2, $3, $4, $5, $6)`, [owner, course, exam, got, max, target]);
  beforeAll(async () => {
    db = await makeDb();
    course = (await db.query(`select id from public.courses limit 1`)).rows[0].id;
    await q(U.ana, `insert into public.student_grades (user_id, scale, last, overall_target) values ($1, 10, 7.9, 8.25)`, [U.ana]);
    await mark(U.ana, U.ana);
  });

  it('the owner reads them; classmates, the rep, an admin and a signed-out visitor do not', async () => {
    for (const t of ['student_grades', 'student_marks']) {
      expect((await q(U.ana, `select 1 from public.${t}`)).rows, t).toHaveLength(1);
      expect((await q(U.ben, `select 1 from public.${t}`)).rows, t).toHaveLength(0);
      expect((await q(U.eli, `select 1 from public.${t}`, [], { admin: true })).rows, t).toHaveLength(0);
      await expect(q(null, `select 1 from public.${t}`), t).rejects.toThrow(/permission denied/i);
    }
  });

  it('nobody writes, changes or deletes another person\'s', async () => {
    await expect(mark(U.ben, U.ana, 'Test 2')).rejects.toThrow(/row-level security/i);
    await expect(q(U.ben, `insert into public.student_grades (user_id, scale) values ($1, 10)`, [U.cai])).rejects.toThrow(/row-level security/i);
    await q(U.ben, `update public.student_marks set got = 0`);
    await q(U.ben, `delete from public.student_grades`);
    expect(Number((await q(U.ana, `select got from public.student_marks`)).rows[0].got)).toBe(20);
    expect((await q(U.ana, `select 1 from public.student_grades`)).rows).toHaveLength(1);
    await expect(q(U.ana, `update public.student_marks set user_id = $1`, [U.ben])).rejects.toThrow(/row-level security/i);
  });

  it('grades may be left empty, but never sit outside their scale', async () => {
    await q(U.ben, `insert into public.student_grades (user_id, scale) values ($1, 4)`, [U.ben]);
    await expect(q(U.ben, `update public.student_grades set last = 4.1`)).rejects.toThrow(/check constraint/i);
    await expect(q(U.ben, `update public.student_grades set scale = 0`)).rejects.toThrow(/check constraint/i);
  });

  it('a mark fits its test, the test has a name, and the same test is one row', async () => {
    await expect(mark(U.cai, U.cai, 'T', 41, 40)).rejects.toThrow(/check constraint/i);
    await expect(mark(U.cai, U.cai, 'T', -1, 40)).rejects.toThrow(/check constraint/i);
    await expect(mark(U.cai, U.cai, 'T', 1, 40, 41)).rejects.toThrow(/check constraint/i);
    await expect(mark(U.cai, U.cai, ' T ')).rejects.toThrow(/check constraint/i);
    await expect(mark(U.cai, U.cai, 'x'.repeat(41))).rejects.toThrow(/check constraint/i);
    await mark(U.cai, U.cai, 'T');
    await expect(mark(U.cai, U.cai, 'T')).rejects.toThrow(/duplicate key/i);
    await mark(U.cai, U.cai, 'T2');
  });

  it('both go when the account goes, and the migration can run twice', async () => {
    await db.exec(readFileSync(migrationFiles().find((m) => /student_grades/.test(m.name)).path, 'utf8'));
    expect((await q(U.ana, `select 1 from public.student_marks`)).rows).toHaveLength(1);
    await db.query(`delete from auth.users where id = $1`, [U.cai]);
    expect((await db.query(`select 1 from public.student_marks where user_id = $1`, [U.cai])).rows).toHaveLength(0);
  });
});
