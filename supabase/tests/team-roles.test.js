// Team roles (20261215000100): admin > developer, read your own row only, developer granted by an admin only,
// admin never from the app, and the old JWT moderator claim folded into private.is_admin().
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as } from './setup.js';

const DENIED = /permission denied|row-level security|admin only|your own role|SQL only/i;
let n = 0;
const uid = () => `b0000000-0000-4000-8000-0000000004${(0x10 + ++n).toString(16)}`;

describe('team roles', () => {
  let db, run, admin, dev, student, other;
  const person = async () => {
    const id = uid();
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `p${n}@example.com`]);
    return id;
  };
  const roleOf = async (id) => (await db.query(`select role from public.staff_roles where user_id = $1`, [id])).rows[0]?.role ?? null;

  beforeAll(async () => {
    db = await makeDb({ seed: false });
    run = (user, sql, params = [], opts) => as(db, user, (d) => d.query(sql, params), opts);
    admin = await person();
    dev = await person();
    student = await person();
    other = await person();
    // Admin exists only by SQL (as supabase/ops/grant-team-roles.sql does), never through the app.
    await db.query(`insert into public.staff_roles (user_id, role) values ($1, 'admin')`, [admin]);
    await db.query(`insert into public.staff_roles (user_id, role, granted_by) values ($1, 'developer', $2)`, [dev, admin]);
  });

  it('the helpers answer by the ladder: an admin is on the team, a developer is not an admin', async () => {
    const r = (await db.query(
      `select private.is_admin($1::uuid) a1, private.is_team($1::uuid) t1, private.is_admin($2::uuid) a2, private.is_team($2::uuid) t2,
              private.is_admin($3::uuid) a3, private.is_team($3::uuid) t3`, [admin, dev, student])).rows[0];
    expect(r).toEqual({ a1: true, t1: true, a2: false, t2: true, a3: false, t3: false });
  });

  it('my_staff_role tells each person their own role, and nothing to anon', async () => {
    expect((await run(admin, `select public.my_staff_role() r`)).rows[0].r).toBe('admin');
    expect((await run(dev, `select public.my_staff_role() r`)).rows[0].r).toBe('developer');
    expect((await run(student, `select public.my_staff_role() r`)).rows[0].r).toBeNull();
    await expect(run(null, `select public.my_staff_role()`)).rejects.toThrow(/permission denied/);
  });

  it('the old JWT moderator claim still counts as admin (folded in, not parallel)', async () => {
    expect((await run(other, `select public.my_staff_role() r, private.is_admin() a`, [], { admin: true })).rows[0]).toEqual({ r: 'admin', a: true });
    expect((await run(other, `select private.is_admin() a`)).rows[0].a).toBe(false);
  });

  it('an admin row opens the moderator console without the JWT claim', async () => {
    await expect(run(admin, `select * from public.mod_queue()`)).resolves.toBeTruthy();
    await expect(run(dev, `select * from public.mod_queue()`)).rejects.toThrow(/admin only/);
  });

  it('RLS: each person reads only their own row; anon reads nothing', async () => {
    expect((await run(admin, `select user_id from public.staff_roles`)).rows.map((x) => x.user_id)).toEqual([admin]);
    expect((await run(dev, `select user_id from public.staff_roles`)).rows.map((x) => x.user_id)).toEqual([dev]);
    expect((await run(student, `select user_id from public.staff_roles`)).rows).toEqual([]);
    await expect(run(null, `select * from public.staff_roles`)).rejects.toThrow(/permission denied/);
  });

  it('nobody writes the table directly, an admin included', async () => {
    for (const u of [admin, dev, student]) {
      await expect(run(u, `insert into public.staff_roles (user_id, role) values ($1, 'admin')`, [u])).rejects.toThrow(DENIED);
      await expect(run(u, `update public.staff_roles set role = 'admin' where user_id = $1`, [u])).rejects.toThrow(DENIED);
      await expect(run(u, `delete from public.staff_roles where user_id = $1`, [u])).rejects.toThrow(DENIED);
    }
    expect(await roleOf(dev)).toBe('developer');
  });

  it('a non-team user cannot grant or revoke', async () => {
    await expect(run(student, `select public.grant_developer($1)`, [other])).rejects.toThrow(/admin only/);
    await expect(run(student, `select public.revoke_developer($1)`, [dev])).rejects.toThrow(/admin only/);
    expect(await roleOf(other)).toBeNull();
    expect(await roleOf(dev)).toBe('developer');
  });

  it('a developer cannot grant or revoke', async () => {
    await expect(run(dev, `select public.grant_developer($1)`, [other])).rejects.toThrow(/admin only/);
    await expect(run(dev, `select public.revoke_developer($1)`, [dev])).rejects.toThrow(/admin only/);
  });

  it('nobody can promote themselves', async () => {
    await expect(run(student, `select public.grant_developer($1)`, [student])).rejects.toThrow(DENIED);
    await expect(run(dev, `select public.grant_developer($1)`, [dev])).rejects.toThrow(DENIED);
    await expect(run(admin, `select public.grant_developer($1)`, [admin])).rejects.toThrow(/your own role/);
    expect(await roleOf(student)).toBeNull();
    expect(await roleOf(admin)).toBe('admin');
  });

  it('an admin grants and revokes developer, and the row says who granted it', async () => {
    await run(admin, `select public.grant_developer($1)`, [other]);
    const row = (await db.query(`select role, granted_by from public.staff_roles where user_id = $1`, [other])).rows[0];
    expect(row).toEqual({ role: 'developer', granted_by: admin });
    await run(admin, `select public.grant_developer($1)`, [other]); // twice is fine
    await run(admin, `select public.revoke_developer($1)`, [other]);
    expect(await roleOf(other)).toBeNull();
  });

  it('there is no way to grant admin from the app, and an admin cannot be demoted from it', async () => {
    const fns = (await db.query(`select proname from pg_proc where pronamespace = 'public'::regnamespace and proname ~ '(grant|revoke|role)'`)).rows.map((r) => r.proname).sort();
    expect(fns).toEqual(['grant_developer', 'my_staff_role', 'revoke_developer']);
    const second = await person();
    await db.query(`insert into public.staff_roles (user_id, role) values ($1, 'admin')`, [second]);
    await expect(run(admin, `select public.grant_developer($1)`, [second])).rejects.toThrow(/SQL only/);
    await expect(run(admin, `select public.revoke_developer($1)`, [second])).rejects.toThrow(/SQL only/);
    expect(await roleOf(second)).toBe('admin');
  });

  it('granting to an account that does not exist fails cleanly', async () => {
    await expect(run(admin, `select public.grant_developer($1)`, ['b0000000-0000-4000-8000-00000000ffff'])).rejects.toThrow(/no such account/);
  });

  it('the private helpers are not callable by clients', async () => {
    await expect(run(student, `select private.is_team($1::uuid)`, [admin])).rejects.toThrow(/permission denied/);
    await expect(run(student, `select private.is_admin($1::uuid)`, [admin])).rejects.toThrow(/permission denied/);
  });

  it('deleting the account drops the role', async () => {
    const gone = await person();
    await run(admin, `select public.grant_developer($1)`, [gone]);
    await db.query(`delete from auth.users where id = $1`, [gone]);
    expect(await roleOf(gone)).toBeNull();
  });
});
