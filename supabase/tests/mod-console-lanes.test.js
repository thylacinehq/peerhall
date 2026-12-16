// Migration 20261217000500: the moderator console shows each takedown's lane, opens with the missing fields, keeps
// copyright out of chat strikes, and a dismissed notice comes back. Also proves the migration can run twice.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { makeDb, as, U, C, migrationFiles } from './setup.js';

const sha = (n) => String(n).padStart(2, '0').repeat(32);
let n = 50;

async function setup() {
  const db = await makeDb();
  const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
  const adm = (sql, params = []) => q(U.eli, sql, params, { admin: true });
  const one = async (sql, params = []) => (await db.query(sql, params)).rows;
  const upload = async (uid = U.ana) =>
    (await q(uid, `insert into public.files (uploader_id, class_id, title, origin, share_level, sha256)
                   values ($1, $2, 'lane test file', 'own', 'ktu', $3) returning id`, [uid, C(1), sha(++n)])).rows[0].id;
  const complain = async (file, reason) =>
    (await q(U.dev, `insert into public.takedown_requests (requester_id, requester_name, file_id, reason)
                     values ($1, 'Dev', $2, $3) returning id`, [U.dev, file, `${reason}\nplease look`])).rows[0].id;
  const strikes = async (uid) => (await one('select count(*)::int n from public.chat_strikes where user_id = $1', [uid]))[0].n;
  return { db, q, adm, one, upload, complain, strikes };
}

describe('the queue carries each takedown lane', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('urgent, government, copyright and general each come back with their lane and act-by time', async () => {
    const f = await t.upload();
    const urgent = await t.complain(f, 'personal');
    const gov = await t.complain(await t.upload(), 'government');
    const copy = await t.complain(await t.upload(), 'copyright');
    const general = await t.complain(await t.upload(), 'other');
    const rows = (await t.adm('select ref, lane, due_at, hidden_at from public.mod_queue() where kind = $1', ['takedown'])).rows;
    const by = Object.fromEntries(rows.map((r) => [r.ref, r]));
    expect(by[urgent].lane).toBe('urgent');
    expect(by[gov].lane).toBe('government');
    expect(by[copy].lane).toBe('copyright');
    expect(by[general].lane).toBe('general');
    const [g] = await t.one('select created_at, hide_due_at from public.takedown_requests where id = $1', [gov]);
    expect(new Date(by[gov].due_at).getTime() - new Date(g.created_at).getTime()).toBe(3 * 3600_000);
    const [c] = await t.one('select created_at from public.takedown_requests where id = $1', [copy]);
    expect(new Date(by[copy].due_at).getTime() - new Date(c.created_at).getTime()).toBe(36 * 3600_000);
    // A signed-in urgent report hid the file at once, and the queue says when.
    expect(by[urgent].hidden_at).not.toBeNull();
    expect(by[copy].hidden_at).toBeNull();
  });

  it('a student still cannot read it', async () => {
    await expect(t.q(U.ben, 'select * from public.mod_queue()')).rejects.toThrow(/admin only/);
    await expect(t.q(null, 'select * from public.mod_queue()')).rejects.toThrow();
  });

  it('opening a takedown shows lane, act-by, hidden time, channel and the named target', async () => {
    const td = await t.complain(await t.upload(), 'copyright');
    const out = (await t.adm(`select public.mod_open_case('takedown', $1) as c`, [td])).rows[0].c;
    expect(out).toMatchObject({ lane: 'copyright', channel: 'account', has_file: true, hidden_at: null });
    expect(out.hide_due_at).toBeTruthy();
    await t.adm('select public.admin_hide_for_takedown($1)', [td]);
    const again = (await t.adm(`select public.mod_open_case('takedown', $1) as c`, [td])).rows[0].c;
    expect(again.hidden_at).toBeTruthy();
  });
});

describe('strikes stay in their lane', () => {
  it('a takedown refuses chat strikes and mutes, and suspend gives no chat strike', async () => {
    const t = await setup();
    const td = await t.complain(await t.upload(U.ana), 'copyright');
    await expect(t.adm(`select public.mod_act('takedown', $1, 'remove_strike')`, [td])).rejects.toThrow(/chat strikes/);
    await expect(t.adm(`select public.mod_act('takedown', $1, 'mute_24h')`, [td])).rejects.toThrow(/chat strikes/);
    await t.adm(`select public.mod_act('takedown', $1, 'suspend', 'repeat uploads of a textbook')`, [td]);
    expect(await t.strikes(U.ana)).toBe(0);
    expect((await t.one('select status from public.profiles where id = $1', [U.ana]))[0].status).toBe('suspended');
    // The copyright removal is recorded where copyright strikes are counted.
    expect((await t.one('select lane from public.file_removals where takedown_id = $1', [td]))[0].lane).toBe('copyright');
  });

  it('a notice removed with a strike still gives one (it is conduct in the class)', async () => {
    const t = await setup();
    const it = (await t.q(U.ana, `select * from public.post_or_merge($1, 'other', 'Buy marks here', 'spam')`, [C(1)])).rows[0];
    await t.q(U.ben, `select public.flag_item($1, 'spam')`, [it.id]);
    await t.adm(`select public.mod_act('item', $1, 'remove_strike')`, [it.id]);
    expect(await t.strikes(U.ana)).toBe(1);
  });
});

describe('dismiss puts a flagged notice back', () => {
  it('a notice hidden by flags is shown again when the flags are dismissed', async () => {
    const t = await setup();
    const it = (await t.q(U.ana, `select * from public.post_or_merge($1, 'other', 'Lab moved to Friday', 'lab moved')`, [C(1)])).rows[0];
    await t.q(U.ben, `select public.flag_item($1, 'wrong')`, [it.id]);
    await t.db.query(`update public.class_items set hidden_at = now() where id = $1`, [it.id]);
    await t.adm(`select public.mod_act('item', $1, 'dismiss')`, [it.id]);
    expect((await t.one('select hidden_at is null as shown from public.class_items where id = $1', [it.id]))[0].shown).toBe(true);
    expect((await t.adm('select * from public.mod_queue()')).rows.some((r) => r.kind === 'item')).toBe(false);
  });
});

describe('objections: audited open, and closed without a restore', () => {
  async function objected(t) {
    const f = await t.upload(U.ana);
    const td = await t.complain(f, 'copyright');
    await t.adm('select public.admin_resolve_takedown($1, true)', [td]);
    const [{ id }] = await t.one('select id from public.file_removals where takedown_id = $1', [td]);
    await t.q(U.ana, `select public.object_to_removal($1, 'I wrote these notes by hand in class.')`, [id]);
    return { f, td, id };
  }
  const views = (t, ref) => t.one(`select note from public.mod_audit where action = 'view' and case_kind = 'takedown' and case_ref = $1`, [ref]);

  it('opening an objection writes a view row and returns the objection and the uploader history', async () => {
    const t = await setup();
    const o = await objected(t);
    expect(await views(t, o.td)).toHaveLength(0);
    const out = (await t.adm('select public.mod_open_objection($1) as c', [o.id])).rows[0].c;
    expect(out).toMatchObject({ kind: 'objection', ref: o.id, lane: 'copyright', objection: 'I wrote these notes by hand in class.', file_title: 'lane test file' });
    expect(out.restore_from).toBeTruthy();
    expect(out.account).toBeTruthy();
    expect(await views(t, o.td)).toEqual([{ note: 'objection' }]);
    await expect(t.q(U.ben, 'select public.mod_open_objection($1)', [o.id])).rejects.toThrow(/admin only/);
  });

  it('keep down closes the case with a note, the file stays down, and a later restore still works', async () => {
    const t = await setup();
    const o = await objected(t);
    await expect(t.q(U.ana, `select public.mod_keep_down($1, 'court order')`, [o.id])).rejects.toThrow(/admin only/);
    await expect(t.adm(`select public.mod_keep_down($1, '  ')`, [o.id])).rejects.toThrow(/note is required/);
    await t.adm(`select public.mod_keep_down($1, 'a court order came in')`, [o.id]);
    const [r] = await t.one('select kept_down_at, kept_down_note, restored_at from public.file_removals where id = $1', [o.id]);
    expect(r.kept_down_at).toBeTruthy();
    expect(r.kept_down_note).toBe('a court order came in');
    expect(r.restored_at).toBeNull();
    expect((await t.one('select taken_down_at from public.files where id = $1', [o.f]))[0].taken_down_at).not.toBeNull();
    expect(await t.one(`select note from public.mod_audit where action = 'keep_down' and case_ref = $1`, [o.td])).toEqual([{ note: 'a court order came in' }]);
    // Closed: it cannot be opened or kept down again.
    await expect(t.adm('select public.mod_open_objection($1)', [o.id])).rejects.toThrow(/no open case/);
    await expect(t.adm(`select public.mod_keep_down($1, 'again')`, [o.id])).rejects.toThrow(/no open case/);
    // A court can still side with the uploader later.
    await t.db.query(`update public.file_removals set objected_at = now() - interval '22 days' where id = $1`, [o.id]);
    await t.adm(`select public.admin_restore_file($1, 'appeal won')`, [o.id]);
    expect((await t.one('select taken_down_at from public.files where id = $1', [o.f]))[0].taken_down_at).toBeNull();
  });

  it('a removal nobody objected to cannot be kept down from the queue', async () => {
    const t = await setup();
    const td = await t.complain(await t.upload(U.ana), 'copyright');
    await t.adm('select public.admin_resolve_takedown($1, true)', [td]);
    const [{ id }] = await t.one('select id from public.file_removals where takedown_id = $1', [td]);
    await expect(t.adm(`select public.mod_keep_down($1, 'no')`, [id])).rejects.toThrow(/no open case/);
    await expect(t.adm('select public.mod_open_objection($1)', [id])).rejects.toThrow(/no open case/);
  });
});

describe('idempotent', () => {
  it('running the migration a second time changes nothing and keeps the grants', async () => {
    const t = await setup();
    const file = migrationFiles().find((f) => f.name.startsWith('20261217000500'));
    await t.db.exec(readFileSync(file.path, 'utf-8'));
    await expect(t.q(U.ben, 'select * from public.mod_queue()')).rejects.toThrow(/admin only/);
    expect((await t.adm('select * from public.mod_queue()')).rows.length).toBeGreaterThan(0);
  });
});
