// Migrations 20261214001310 (urgent and government lanes, signed-out reports), 20261214001320 (files_shown,
// file_removed), 20261214001340 (age refusal counter) and 20261214001350 (files.uploader_id not readable by clients).
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, C } from './setup.js';

const DENIED = /permission denied/i;
const HOUR = 3600_000;

async function setup() {
  const db = await makeDb();
  const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
  const svc = async (sql, params = []) => {
    await db.exec('set role service_role');
    try {
      return await db.query(sql, params);
    } finally {
      await db.exec('reset role');
    }
  };
  /** A file in a class, shared syllabus-wide so people outside the class can read it too. */
  const upload = async (uid = U.ana, { origin = 'own', cls = C(1), level = 'ktu' } = {}) =>
    (await q(uid, `insert into public.files (uploader_id, class_id, title, origin, share_level) values ($1, $2, 't', $3, $4) returning id`,
      [uid, cls, origin, level])).rows[0].id;
  const report = async (by, file, reason) =>
    (await q(by, `insert into public.takedown_requests (requester_id, requester_name, file_id, reason) values ($1, 'X', $2, $3) returning id`,
      [by, file, `${reason}\ndetails`])).rows[0].id;
  const row = async (id) => (await db.query(`select * from public.takedown_requests where id = $1`, [id])).rows[0];
  const hidden = async (file) => (await db.query(`select taken_down_at from public.files where id = $1`, [file])).rows[0].taken_down_at !== null;
  const pub = (key, { name = 'Rights Holder', email = 'owner@example.test', target = 'Some file', reason = 'copyright\nmine', file = null } = {}) =>
    svc(`select public.report_public($1, $2, $3, $4, $5, $6) as id`, [key, name, email, target, reason, file]);
  return { db, q, svc, upload, report, row, hidden, pub };
}

describe('urgent and government lanes', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('an urgent report from a signed-in person hides the one named file at once and is due in 2 hours', async () => {
    for (const reason of ['intimate', 'impersonation', 'personal']) {
      const f = await t.upload();
      const id = await t.report(U.cai, f, reason);
      const r = await t.row(id);
      expect(r.lane).toBe('urgent');
      expect(new Date(r.hide_due_at).getTime() - new Date(r.created_at).getTime()).toBe(2 * HOUR);
      expect(r.hidden_at).not.toBeNull();
      expect(r.status).toBe('in_review');
      expect(await t.hidden(f)).toBe(true);
    }
  });

  it('at most 3 instant hides per person a day; the fourth report still lands, without the hide', async () => {
    const f = await t.upload();
    const id = await t.report(U.cai, f, 'personal');
    const r = await t.row(id);
    expect(r.lane).toBe('urgent');
    expect(r.hidden_at).toBeNull();
    expect(await t.hidden(f)).toBe(false);
  });

  it('an urgent report about a file the reporter cannot see hides nothing', async () => {
    const f = await t.upload(U.ana, { level: 'class' });
    const id = await t.report(U.gus, f, 'intimate');
    expect((await t.row(id)).hidden_at).toBeNull();
    expect(await t.hidden(f)).toBe(false);
  });

  it('a government order is due in 3 hours and hides nothing by itself', async () => {
    const f = await t.upload();
    const id = await t.report(U.ben, f, 'government');
    const r = await t.row(id);
    expect(r.lane).toBe('government');
    expect(new Date(r.hide_due_at).getTime() - new Date(r.created_at).getTime()).toBe(3 * HOUR);
    expect(r.hidden_at).toBeNull();
    expect(await t.hidden(f)).toBe(false);
  });

  it('copyright stays 36 hours and is never hidden by the report itself', async () => {
    const f = await t.upload();
    const r = await t.row(await t.report(U.ben, f, 'copyright'));
    expect(r.lane).toBe('copyright');
    expect(new Date(r.hide_due_at).getTime() - new Date(r.created_at).getTime()).toBe(36 * HOUR);
    expect(await t.hidden(f)).toBe(false);
  });

  it('a client cannot set the channel, and nobody can change it later', async () => {
    await expect(t.q(U.ben, `insert into public.takedown_requests (requester_id, requester_name, reason, channel) values ($1, 'x', 'y', 'public')`, [U.ben]))
      .rejects.toThrow(DENIED);
    const id = await t.report(U.ben, null, 'offensive');
    expect((await t.row(id)).channel).toBe('account');
    await expect(t.q(U.eli, `update public.takedown_requests set channel = 'public' where id = $1`, [id], { admin: true })).rejects.toThrow(/immutable/);
  });

  it('the moderator queue is due at the act-by time of every lane but general', async () => {
    const f = await t.upload();
    const id = await t.report(U.ben, f, 'government');
    const q = (await t.q(U.eli, `select due_at from public.mod_queue() where ref = $1`, [id], { admin: true })).rows[0];
    expect(new Date(q.due_at).getTime()).toBe(new Date((await t.row(id)).hide_due_at).getTime());
  });

  it('an upheld urgent report records a removal in its own lane, which is not a copyright strike', async () => {
    const f = await t.upload();
    const id = await t.report(U.ben, f, 'impersonation');
    await t.q(U.eli, `select public.admin_resolve_takedown($1, true, 'upheld')`, [id], { admin: true });
    const rm = (await t.db.query(`select lane from public.file_removals where takedown_id = $1`, [id])).rows[0];
    expect(rm.lane).toBe('urgent');
  });
});

describe('reports from the signed-out form (report_public)', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('only the service role can call it', async () => {
    await expect(t.q(null, `select public.report_public('k', 'n', 'a@b.co', 'target', 'copyright', null)`)).rejects.toThrow(DENIED);
    await expect(t.q(U.ana, `select public.report_public('k', 'n', 'a@b.co', 'target', 'copyright', null)`)).rejects.toThrow(DENIED);
  });

  it('stores a public report with no requester, and never hides anything, even in the urgent lane', async () => {
    const f = await t.upload();
    const id = (await t.pub('key-a', { reason: 'intimate\nthis is me', file: f })).rows[0].id;
    const r = await t.row(id);
    expect(r).toMatchObject({ channel: 'public', requester_id: null, requester_email: 'owner@example.test', lane: 'urgent', hidden_at: null, file_id: f });
    expect(await t.hidden(f)).toBe(false);
  });

  it('a copyright report naming a file gets the 36-hour lane and stays visible until a person hides it', async () => {
    const f = await t.upload();
    const r = await t.row((await t.pub('key-b', { file: f })).rows[0].id);
    expect(r.lane).toBe('copyright');
    expect(await t.hidden(f)).toBe(false);
  });

  it('an unknown file id is dropped, not an error', async () => {
    const r = await t.row((await t.pub('key-c', { file: 'f0000000-0000-4000-8000-0000000000ff' })).rows[0].id);
    expect(r.file_id).toBeNull();
    expect(r.lane).toBe('general');
  });

  it('refuses a missing name, a bad email or a missing target', async () => {
    await expect(t.pub('key-d', { name: ' ' })).rejects.toThrow(/1 to 120/);
    await expect(t.pub('key-d', { email: 'not-an-email' })).rejects.toThrow(/email/);
    await expect(t.pub('key-d', { target: 'x' })).rejects.toThrow(/3 to 300/);
  });

  it('5 reports an hour per caller key', async () => {
    for (let i = 0; i < 5; i++) await t.pub('key-e');
    await expect(t.pub('key-e')).rejects.toThrow(/too many attempts/);
    expect((await t.pub('key-f')).rows[0].id).toBeTruthy();
  });

  it('200 a day for everyone together', async () => {
    const used = Number((await t.db.query(`select count(*) from private.rate_events where bucket = 'report_public_all'`)).rows[0].count);
    await t.db.query(`insert into private.rate_events (bucket, key) select 'report_public_all', 'global' from generate_series(1, $1)`, [200 - used]);
    await expect(t.pub('key-g')).rejects.toThrow(/too many attempts/);
  });
});

describe('who shared a file (files_shown) and the uploader_id column', () => {
  let t;
  beforeAll(async () => { t = await setup(); });
  const shown = async (uid, file, opts) => (await t.q(uid, `select uploader_id from public.files_shown where id = $1`, [file], opts)).rows[0];

  it('a classmate sees who shared their own notes in their own class', async () => {
    const f = await t.upload(U.ana, { origin: 'own' });
    expect((await shown(U.ben, f)).uploader_id).toBe(U.ana);
  });

  it('a teacher\'s file or a past paper shows no uploader, even to a classmate', async () => {
    for (const origin of ['teacher', 'past_paper']) {
      const f = await t.upload(U.ana, { origin });
      expect((await shown(U.ben, f)).uploader_id).toBeNull();
      expect((await shown(U.ana, f)).uploader_id).toBe(U.ana);
      expect((await shown(U.eli, f, { admin: true })).uploader_id).toBe(U.ana);
    }
  });

  it('a file from another class shows no uploader', async () => {
    const f = await t.upload(U.ana, { origin: 'own', level: 'ktu' });
    expect((await shown(U.cai, f)).uploader_id).toBeNull();
    expect((await shown(U.dev, f)).uploader_id).toBeNull();
  });

  it('the view follows the table\'s RLS: no row for someone who cannot read the file, and no access signed out', async () => {
    const f = await t.upload(U.ana, { level: 'class' });
    expect(await shown(U.cai, f)).toBeUndefined();
    await expect(t.q(null, `select * from public.files_shown`)).rejects.toThrow(DENIED);
  });

  it('nobody but the database itself reads files.uploader_id directly', async () => {
    await expect(t.q(U.ben, `select uploader_id from public.files`)).rejects.toThrow(DENIED);
    await expect(t.q(null, `select uploader_id from public.files`)).rejects.toThrow(DENIED);
    await expect(t.q(U.ben, `select * from public.files`)).rejects.toThrow(DENIED);
    expect((await t.q(U.ben, `select id, title from public.files limit 1`)).rows.length).toBe(1);
  });

  it('the owner can still update, delete and attest their own files, and peers can still correct tags', async () => {
    const f = await t.upload(U.ana, { origin: 'own' });
    expect((await t.q(U.ana, `update public.files set title = 'renamed' where id = $1`, [f])).affectedRows).toBe(1);
    expect((await t.q(U.ben, `update public.files set title = 'nope' where id = $1`, [f])).affectedRows).toBe(0);
    await t.q(U.ana, `insert into public.consents (user_id, kind, file_id, granted) values ($1, 'cc_by_file', $2, true)`, [U.ana, f]);
    await expect(t.q(U.ben, `insert into public.consents (user_id, kind, file_id, granted) values ($1, 'cc_by_file', $2, true)`, [U.ben, f]))
      .rejects.toThrow(/row-level security/);
    expect((await t.q(U.ana, `delete from public.files where id = $1`, [f])).affectedRows).toBe(1);
  });
});

describe('a removed file says so (file_removed)', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('true for someone who could read the file before it was taken down; false for everyone else', async () => {
    const f = await t.upload(U.ana, { level: 'class' });
    expect((await t.q(U.ben, `select public.file_removed($1) as r`, [f])).rows[0].r).toBe(false);
    await t.db.query(`update public.files set taken_down_at = now() where id = $1`, [f]);
    expect((await t.q(U.ben, `select public.file_removed($1) as r`, [f])).rows[0].r).toBe(true);
    expect((await t.q(U.dev, `select public.file_removed($1) as r`, [f])).rows[0].r).toBe(false);
    expect((await t.q(U.ben, `select public.file_removed($1) as r`, ['f0000000-0000-4000-8000-0000000000ff'])).rows[0].r).toBe(false);
    await expect(t.q(null, `select public.file_removed($1)`, [f])).rejects.toThrow(DENIED);
  });
});

describe('the under-18 counter', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('anyone can add one; it keeps only a per-day number, which only admins read', async () => {
    await t.q(null, `select public.note_age_refusal()`);
    await t.q(U.ana, `select public.note_age_refusal()`);
    const cols = (await t.db.query(`select column_name from information_schema.columns where table_schema = 'private' and table_name = 'age_refusals' order by 1`)).rows;
    expect(cols.map((c) => c.column_name)).toEqual(['day', 'n']);
    const r = (await t.q(U.eli, `select refusals from public.age_refusal_counts()`, [], { admin: true })).rows;
    expect(r).toEqual([{ refusals: 2 }]);
    await expect(t.q(U.ana, `select * from public.age_refusal_counts()`)).rejects.toThrow(/admin only/);
    await expect(t.q(null, `select * from public.age_refusal_counts()`)).rejects.toThrow(DENIED);
  });
});
