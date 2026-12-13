// Holes found in the pre-alpha audit. Each test fails against the schema before migration 11.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, F, C } from './setup.js';

const RLS = /row-level security|violates row-level/i;
const DENIED = /permission denied/i;
let db;
beforeAll(async () => { db = await makeDb(); });
const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
const NCE = '20000000-0000-4000-8000-000000000002';

describe('profiles', () => {
  it('a user cannot move themselves into another college', async () => {
    await expect(q(U.ana, `update public.profiles set college_id = $1 where id = $2`, [NCE, U.ana])).rejects.toThrow(DENIED);
  });
  it('display_name is length-bounded', async () => {
    await expect(q(U.ana, `update public.profiles set display_name = repeat('x', 500) where id = $1`, [U.ana])).rejects.toThrow(/check/i);
  });
});

describe('files.storage_path', () => {
  it('cannot point into another user folder, so notes_read cannot be borrowed', async () => {
    await expect(q(U.ana, `insert into public.files (uploader_id, class_id, title, storage_path) values ($1, $2, 't', $3)`,
      [U.ana, C(1), `${U.dev}/f3.pdf`])).rejects.toThrow(RLS);
    await expect(q(U.ana, `insert into public.files (uploader_id, class_id, title, storage_path) values ($1, $2, 't', $3)`,
      [U.ana, C(1), `${U.ana}/../${U.dev}/f3.pdf`])).rejects.toThrow(RLS);
  });
  it('own folder is fine', async () => {
    const r = await q(U.ana, `insert into public.files (uploader_id, class_id, title, storage_path, size_bytes) values ($1, $2, 't', $3, 1000)`,
      [U.ana, C(1), `${U.ana}/ok.pdf`]);
    expect(r.affectedRows).toBe(1);
  });
  it('storage_path cannot be changed after the fact', async () => {
    await expect(q(U.ana, `update public.files set storage_path = $1 where uploader_id = $2`, [`${U.dev}/x.pdf`, U.ana])).rejects.toThrow(DENIED);
  });
});

describe('takedown and grievance log', () => {
  const file = (uid) => `insert into public.takedown_requests (requester_id, requester_name, reason) values ('${uid}', 'n', 'r')`;
  it('rejects oversized text', async () => {
    await expect(q(U.cai, `insert into public.takedown_requests (requester_id, requester_name, reason) values ($1, 'n', repeat('x', 5000))`, [U.cai]))
      .rejects.toThrow(/check/i);
    await expect(q(U.cai, `insert into public.grievances (user_id, body) values ($1, repeat('x', 9000))`, [U.cai])).rejects.toThrow(/check/i);
  });
  it('caps submissions per user per day', async () => {
    for (let i = 0; i < 10; i++) await q(U.gus, file(U.gus));
    await expect(q(U.gus, file(U.gus))).rejects.toThrow(/too many/);
    // someone else is unaffected
    expect((await q(U.cai, file(U.cai))).affectedRows).toBe(1);
  });
  it('even an admin cannot rewrite the record, only move it along', async () => {
    const id = (await q(U.cai, `select id from public.takedown_requests where requester_id = $1 limit 1`, [U.cai])).rows[0].id;
    const admin = (sql) => q(U.eli, sql, [id], { admin: true });
    await expect(admin(`update public.takedown_requests set created_at = now() - interval '30 days' where id = $1`)).rejects.toThrow(/immutable/);
    await expect(admin(`update public.takedown_requests set requester_name = 'someone else' where id = $1`)).rejects.toThrow(/immutable/);
    await expect(admin(`update public.takedown_requests set reason = 'edited' where id = $1`)).rejects.toThrow(/immutable/);
    await expect(admin(`update public.takedown_requests set resolve_due_at = now() + interval '1 year' where id = $1`)).rejects.toThrow(/immutable/);
    expect((await admin(`update public.takedown_requests set status = 'acknowledged', acknowledged_at = now() where id = $1`)).affectedRows).toBe(1);
  });
  it('a closed record is final', async () => {
    const id = (await q(U.cai, `select id from public.takedown_requests where requester_id = $1 limit 1`, [U.cai])).rows[0].id;
    await q(U.eli, `select public.admin_resolve_takedown($1, false, 'no')`, [id], { admin: true });
    await expect(q(U.eli, `update public.takedown_requests set status = 'removed' where id = $1`, [id], { admin: true })).rejects.toThrow(/final/);
  });
  it('grievance body and dates are frozen', async () => {
    const id = (await q(U.ana, `select id from public.grievances where user_id = $1 limit 1`, [U.ana])).rows[0].id;
    await expect(q(U.eli, `update public.grievances set body = 'changed' where id = $1`, [id], { admin: true })).rejects.toThrow(/immutable/);
    expect((await q(U.eli, `update public.grievances set status = 'acknowledged', acknowledged_at = now() where id = $1`, [id], { admin: true })).affectedRows).toBe(1);
  });
  it('users cannot delete or forge log rows', async () => {
    await expect(q(U.cai, `delete from public.takedown_requests`)).rejects.toThrow(DENIED);
    expect((await q(U.cai, `update public.takedown_requests set status = 'removed'`)).affectedRows).toBe(0);
  });
});

describe('private functions are not callable by app roles', () => {
  it('erase_user and the scope triggers are closed', async () => {
    await expect(q(U.ana, `select private.erase_user($1)`, [U.dev])).rejects.toThrow(DENIED);
    await expect(q(U.ana, `select private.freeze_takedown()`)).rejects.toThrow(DENIED);
  });
});
