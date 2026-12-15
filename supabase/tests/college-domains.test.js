// confirm_college_email() and college_domains (20261215000020): custom domains become known as people confirm them.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as } from './setup.js';

let n = 0;
const uid = () => `b0000000-0000-4000-8000-0000000005${(0x10 + ++n).toString(16)}`;

describe('college domains', () => {
  let db, run, mits, other;
  const person = async (email, confirmed = true) => {
    const id = uid();
    await db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, $3)`, [id, email, confirmed ? new Date() : null]);
    return id;
  };
  const confirm = async (u, college) => (await run(u, `select public.confirm_college_email($1) r`, [college])).rows[0].r;
  const guess = async (u) => (await run(u, `select id from public.college_for_email_domain()`)).rows.map((r) => r.id);
  const count = async (domain, college) =>
    (await db.query(`select confirmed_count c from public.college_domains where domain = $1 and college_id = $2`, [domain, college])).rows[0]?.c ?? null;

  beforeAll(async () => {
    db = await makeDb({ seed: false });
    run = (user, sql, params = []) => as(db, user, (d) => d.query(sql, params));
    mits = (await db.query(`select id from public.colleges where short = 'MITS'`)).rows[0].id;
    other = (await db.query(
      `insert into public.colleges (university_id, name, short, city)
       select university_id, 'Another College of Engineering', 'ACE', 'Somewhere' from public.colleges where id = $1 returning id`, [mits])).rows[0].id;
  });

  it('personal providers are never stored and never verified', async () => {
    for (const e of ['a@gmail.com', 'b@Outlook.com', 'c@proton.me']) {
      const u = await person(e);
      expect(await confirm(u, mits)).toEqual({ recorded: false, reason: 'personal' });
    }
    expect((await db.query(`select count(*)::int c from public.college_domains`)).rows[0].c).toBe(0);
  });

  it('an address whose mailbox was never proven is not recorded', async () => {
    const u = await person('x@newcollege.edu', false);
    expect(await confirm(u, other)).toEqual({ recorded: false, reason: 'unconfirmed' });
  });

  it('a curated college domain (and its subdomains) is verified for that college', async () => {
    const u = await person('Someone@Student.MGITS.ac.in');
    expect(await confirm(u, mits)).toEqual({ recorded: true, verified: true, domain: 'student.mgits.ac.in' });
    const row = (await run(u, `select domain, college_id, verified_at is not null v from public.college_emails`)).rows;
    expect(row).toEqual([{ domain: 'student.mgits.ac.in', college_id: mits, v: true }]);
  });

  it('a college domain claimed for ANOTHER college is recorded but not verified', async () => {
    const u = await person('y@mgits.ac.in');
    expect(await confirm(u, other)).toEqual({ recorded: true, verified: false, domain: 'mgits.ac.in' });
  });

  it('a new academic domain is verified at once and guessed for the next person', async () => {
    const a = await person('a@newcollege.edu.au');
    expect(await confirm(a, other)).toMatchObject({ recorded: true, verified: true });
    const b = await person('b@newcollege.edu.au');
    expect(await guess(b)).toEqual([other]);
  });

  it('a custom domain stays hidden until a second person confirms it, then becomes known', async () => {
    const a = await person('a@custom-college.org');
    expect(await confirm(a, other)).toEqual({ recorded: true, verified: false, domain: 'custom-college.org' });
    const b = await person('b@custom-college.org');
    expect(await guess(b)).toEqual([]);
    expect((await run(b, `select * from public.college_domains where domain = 'custom-college.org'`)).rows).toEqual([]);
    // The second vote is judged on what was known before it: still unverified.
    expect(await confirm(b, other)).toMatchObject({ recorded: true, verified: false });
    expect(await count('custom-college.org', other)).toBe(2);
    const c = await person('c@custom-college.org');
    expect(await guess(c)).toEqual([other]);
    expect((await run(c, `select confirmed_count from public.college_domains where domain = 'custom-college.org'`)).rows).toEqual([{ confirmed_count: 2 }]);
    expect(await confirm(c, other)).toMatchObject({ recorded: true, verified: true });
  });

  it('one person is one vote: confirming again or changing college moves the vote', async () => {
    const a = await person('a@onevote.org');
    await confirm(a, other);
    await confirm(a, other);
    expect(await count('onevote.org', other)).toBe(1);
    await confirm(a, mits);
    expect(await count('onevote.org', other)).toBe(0);
    expect(await count('onevote.org', mits)).toBe(1);
  });

  it('nobody writes the tables directly, and each person reads only their own college_emails row', async () => {
    const a = await person('a@direct.ac.in');
    await confirm(a, other);
    await expect(run(a, `insert into public.college_domains (domain, college_id, confirmed_count) values ('evil.org', $1, 99)`, [other])).rejects.toThrow(/permission denied/);
    await expect(run(a, `update public.college_domains set confirmed_count = 99`)).rejects.toThrow(/permission denied/);
    await expect(run(a, `update public.college_emails set verified_at = now()`)).rejects.toThrow(/permission denied/);
    await expect(run(a, `insert into public.college_emails (user_id, domain, college_id) values ($1, 'x.org', $2)`, [a, other])).rejects.toThrow(/permission denied/);
    const b = await person('b@direct.ac.in');
    expect((await run(b, `select * from public.college_emails`)).rows).toEqual([]);
    expect((await run(a, `select user_id from public.college_emails`)).rows).toEqual([{ user_id: a }]);
  });

  it('anon can neither read nor confirm', async () => {
    await expect(run(null, `select * from public.college_domains`)).rejects.toThrow(/permission denied/);
    await expect(run(null, `select public.confirm_college_email($1)`, [other])).rejects.toThrow(/permission denied/);
  });

  it('an unknown college is refused, and the calls are rate limited', async () => {
    const a = await person('a@ratelimit.org');
    await expect(confirm(a, 'c0000000-0000-4000-8000-00000000ffff')).rejects.toThrow(/no such college/);
    for (let i = 0; i < 10; i++) await confirm(a, other);
    await expect(confirm(a, other)).rejects.toThrow();
  });
});
