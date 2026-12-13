// college_for_email_domain(): a guess from the caller's OWN sign-in email, nobody else's.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as } from './setup.js';

const DENIED = /permission denied|row-level security|violates/i;
let n = 0;
const uid = () => `a0000000-0000-4000-8000-0000000003${(0x10 + ++n).toString(16)}`;
async function person(db, email) {
  const id = uid();
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, email]);
  return id;
}

describe('college_for_email_domain', () => {
  let db, run;
  beforeAll(async () => {
    db = await makeDb({ seed: false });
    run = (user, sql, params = []) => as(db, user, (d) => d.query(sql, params));
  });

  it('the migration gives MITS its domain', async () => {
    const r = (await db.query(`select email_domains from public.colleges where short = 'MITS'`)).rows[0];
    expect(r.email_domains).toEqual(['mgits.ac.in']);
  });
  it('a college address finds the college, with its university', async () => {
    const u = await person(db, 'Someone@MGITS.ac.in');
    const rows = (await run(u, `select * from public.college_for_email_domain()`)).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe('Muthoot Institute of Technology and Science');
    expect(rows[0].university_short).toBe('KTU');
  });
  it('a subdomain of the college domain also matches', async () => {
    const u = await person(db, 'x@cs.mgits.ac.in');
    expect((await run(u, `select * from public.college_for_email_domain()`)).rows).toHaveLength(1);
  });
  it('look-alike domains and ordinary mail find nothing', async () => {
    for (const e of ['x@example.com', 'x@notmgits.ac.in', 'x@mgits.ac.in.example.com']) {
      const u = await person(db, e);
      expect((await run(u, `select * from public.college_for_email_domain()`)).rows).toHaveLength(0);
    }
  });
  it('anon cannot call it, and it takes no email argument', async () => {
    await expect(run(null, `select * from public.college_for_email_domain()`)).rejects.toThrow(DENIED);
    const u = await person(db, 'y@example.com');
    await expect(run(u, `select * from public.college_for_email_domain('x@mgits.ac.in')`)).rejects.toThrow();
  });
});
