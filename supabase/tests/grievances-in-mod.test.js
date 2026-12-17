// Migration 20261217100000: grievances reach the moderator console with their due times, a moderator can open,
// acknowledge, reply and resolve, every step is audited, the sender reads the reply, and nobody else gets in.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { makeDb, as, U, migrationFiles } from './setup.js';

async function setup() {
  const db = await makeDb();
  const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
  const adm = (sql, params = []) => q(U.eli, sql, params, { admin: true });
  const one = async (sql, params = []) => (await db.query(sql, params)).rows;
  const file = async (uid, body = 'My notes page shows someone else\'s name.') =>
    (await q(uid, `insert into public.grievances (user_id, category, body) values ($1, 'content', $2) returning id`, [uid, body])).rows[0].id;
  const audit = (ref) => one(`select action, note from public.mod_audit where case_kind = 'grievance' and case_ref = $1 order by created_at`, [ref]);
  return { db, q, adm, one, file, audit };
}

describe('the queue', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('lists open grievances without their text, due at the acknowledge-by time first', async () => {
    const id = await t.file(U.cai);
    const rows = (await t.adm('select * from public.mod_grievance_queue()')).rows;
    const r = rows.find((x) => x.ref === id);
    expect(r).toMatchObject({ category: 'content', status: 'open', has_reply: false, acknowledged_at: null });
    expect(r.due_at.getTime()).toBe(r.ack_due_at.getTime());
    expect(r.due_at.getTime() - r.created_at.getTime()).toBe(24 * 3600_000);
    expect(JSON.stringify(rows)).not.toMatch(/someone else/);
  });

  it('a student, a developer and anon cannot read it', async () => {
    await expect(t.q(U.ben, 'select * from public.mod_grievance_queue()')).rejects.toThrow(/admin only/);
    await t.db.query(`insert into public.staff_roles (user_id, role) values ($1, 'developer') on conflict (user_id) do update set role = 'developer'`, [U.dev]);
    await expect(t.q(U.dev, 'select * from public.mod_grievance_queue()')).rejects.toThrow(/admin only/);
    await expect(t.q(null, 'select * from public.mod_grievance_queue()')).rejects.toThrow();
    await expect(t.q(U.ben, `select public.mod_open_grievance(gen_random_uuid())`)).rejects.toThrow(/admin only/);
    await expect(t.q(U.ben, `select public.mod_grievance_act(gen_random_uuid(), 'resolve', 'x')`)).rejects.toThrow(/admin only/);
  });

  it('an admin row in staff_roles (no JWT claim) gets in, the same as every other moderator call', async () => {
    await t.db.query(`insert into public.staff_roles (user_id, role) values ($1, 'admin') on conflict (user_id) do update set role = 'admin'`, [U.gus]);
    expect((await t.q(U.gus, 'select * from public.mod_grievance_queue()')).rows.length).toBeGreaterThan(0);
  });
});

describe('open, acknowledge, reply, resolve', () => {
  it('opening shows the text and logs the view', async () => {
    const t = await setup();
    const id = await t.file(U.cai);
    const out = (await t.adm('select public.mod_open_grievance($1) as g', [id])).rows[0].g;
    expect(out).toMatchObject({ kind: 'grievance', ref: id, category: 'content', status: 'open', signed_in: true, response: null });
    expect(out.body).toMatch(/someone else/);
    expect(await t.audit(id)).toEqual([{ action: 'view', note: null }]);
  });

  it('acknowledge moves the due time to resolve-by; reply needs text; resolve is final and the sender reads it', async () => {
    const t = await setup();
    const id = await t.file(U.cai);
    await t.adm(`select public.mod_grievance_act($1, 'acknowledge')`, [id]);
    const [r] = (await t.adm('select * from public.mod_grievance_queue() where ref = $1', [id])).rows;
    expect(r.status).toBe('acknowledged');
    expect(r.acknowledged_at).not.toBeNull();
    expect(r.due_at.getTime()).toBe(r.resolve_due_at.getTime());

    await expect(t.adm(`select public.mod_grievance_act($1, 'reply', '  ')`, [id])).rejects.toThrow(/reply is required/);
    await expect(t.adm(`select public.mod_grievance_act($1, 'resolve')`, [id])).rejects.toThrow(/reply is required/);
    await expect(t.adm(`select public.mod_grievance_act($1, 'remove', 'x')`, [id])).rejects.toThrow(/unknown action/);
    await t.adm(`select public.mod_grievance_act($1, 'reply', 'We are looking at the page now.')`, [id]);
    expect((await t.adm('select has_reply from public.mod_grievance_queue() where ref = $1', [id])).rows).toEqual([{ has_reply: true }]);
    await t.adm(`select public.mod_grievance_act($1, 'resolve', 'Fixed: the name is corrected.')`, [id]);

    expect((await t.adm('select 1 from public.mod_grievance_queue() where ref = $1', [id])).rows).toEqual([]);
    await expect(t.adm('select public.mod_open_grievance($1)', [id])).rejects.toThrow(/no open case/);
    await expect(t.adm(`select public.mod_grievance_act($1, 'reply', 'again')`, [id])).rejects.toThrow(/no open case/);

    // The sender reads status and reply through the existing grievances_read policy; another student sees nothing.
    expect((await t.q(U.cai, 'select status, response, resolved_at is not null as done from public.grievances where id = $1', [id])).rows)
      .toEqual([{ status: 'resolved', response: 'Fixed: the name is corrected.', done: true }]);
    expect((await t.q(U.ana, 'select 1 from public.grievances where id = $1', [id])).rows).toEqual([]);

    expect(await t.audit(id)).toEqual([
      { action: 'acknowledge', note: null },
      { action: 'reply', note: 'We are looking at the page now.' },
      { action: 'resolve', note: 'Fixed: the name is corrected.' },
    ]);
  });

  it('resolve with no new note keeps the earlier reply', async () => {
    const t = await setup();
    const id = await t.file(U.cai);
    await t.adm(`select public.mod_grievance_act($1, 'reply', 'Done, see the page.')`, [id]);
    await t.adm(`select public.mod_grievance_act($1, 'resolve')`, [id]);
    expect(await t.one('select status, response from public.grievances where id = $1', [id])).toEqual([{ status: 'resolved', response: 'Done, see the page.' }]);
  });
});

describe('idempotent', () => {
  it('running the migration a second time changes nothing and keeps the grants', async () => {
    const t = await setup();
    const file = migrationFiles().find((f) => f.name.startsWith('20261217100000'));
    await t.db.exec(readFileSync(file.path, 'utf-8'));
    await expect(t.q(U.ben, 'select * from public.mod_grievance_queue()')).rejects.toThrow(/admin only/);
    expect((await t.adm('select * from public.mod_grievance_queue()')).rows.length).toBeGreaterThan(0);
  });
});
