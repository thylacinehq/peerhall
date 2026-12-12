// Tests that change data permanently. Each group gets its own fresh database.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, ids, U, F } from './setup.js';

const DENIED = /permission denied/i;

describe('takedown resolution', () => {
  let db;
  beforeAll(async () => { db = await makeDb(); });
  const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
  const REQ = 'b0000000-0000-4000-8000-000000000001'; // targets file F(2), uploaded by cai

  it('a non-admin cannot resolve', async () => {
    await expect(q(U.dev, `select public.admin_resolve_takedown($1, true)`, [REQ])).rejects.toThrow(/admin only/);
  });
  it('an admin removal hides the file from readers and from search, but not from its uploader', async () => {
    expect(ids(await q(U.ana, 'select id from public.files where id = $1', [F(2)]))).toEqual([F(2)]);
    await q(U.eli, `select public.admin_resolve_takedown($1, true, 'removed on request')`, [REQ], { admin: true });
    expect((await q(U.ana, 'select id from public.files where id = $1', [F(2)])).rows).toEqual([]);
    expect((await q(U.ana, `select 1 from public.search_all('knapsack') where kind = 'page'`)).rows).toEqual([]);
    expect((await q(U.cai, 'select id from public.files where id = $1', [F(2)])).rows.length).toBe(1);
    const r = await q(U.dev, 'select status, resolved_at is not null as done from public.takedown_requests');
    expect(r.rows).toEqual([{ status: 'removed', done: true }]);
  });
  it('an already closed request cannot be closed twice', async () => {
    await expect(q(U.eli, `select public.admin_resolve_takedown($1, false)`, [REQ], { admin: true })).rejects.toThrow(/no open request/);
  });
});

describe('account deletion', () => {
  let db;
  beforeAll(async () => {
    db = await makeDb();
    await db.exec(`update public.files set storage_path = '${U.ana}/f1.pdf' where id = '${F(1)}';`);
  });
  const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
  const one = async (sql, params = []) => (await db.query(sql, params)).rows;

  it('deleting a user removes the account and their private data', async () => {
    await q(U.ana, 'select public.delete_my_account()');
    expect(await one('select 1 from auth.users where id = $1', [U.ana])).toEqual([]);
    expect(await one('select 1 from public.profiles where id = $1', [U.ana])).toEqual([]);
    expect(await one('select 1 from public.study_sessions where user_id = $1', [U.ana])).toEqual([]);
    expect(await one('select 1 from public.consents where user_id = $1', [U.ana])).toEqual([]);
    expect(await one('select 1 from public.class_members where user_id = $1', [U.ana])).toEqual([]);
  });
  it('deletes the DM, keeps the group for the others without the leaver', async () => {
    expect(await one(`select 1 from public.conversations where kind = 'dm'`)).toEqual([]);
    expect(await one(`select 1 from public.conversation_messages where body like '%quokka%'`)).toEqual([]);
    expect((await one(`select 1 from public.conversation_members where conversation_id = 'd0000000-0000-4000-8000-000000000002'`)).length).toBe(2);
    expect((await one(`select 1 from public.conversation_messages where body like '%zebrafish%'`)).length).toBe(1);
  });
  it('anonymises kept answers and class chat: the text stays, the author goes', async () => {
    const k = await one(`select author_id, body from public.kept_answers where id = 'e0000000-0000-4000-8000-000000000002'`);
    expect(k.length).toBe(1);
    expect(k[0].author_id).toBeNull();
    expect(k[0].body).toMatch(/knapsack/i);
    const m = await one(`select author_id from public.class_messages where body like 'Thanks%'`);
    expect(m).toEqual([{ author_id: null }]);
  });
  it('deletes uploaded files and queues their storage objects for removal', async () => {
    expect(await one('select 1 from public.files where id = $1', [F(1)])).toEqual([]);
    expect(await one('select 1 from public.file_pages where file_id = $1', [F(1)])).toEqual([]);
    expect(await one('select bucket, path from public.pending_storage_deletions order by bucket')).toEqual([
      { bucket: 'notes', path: `${U.ana}/f1.pdf` },
      { bucket: 'previews', path: `${F(1)}/` },
    ]);
  });
  it('keeps the grievance record without the person', async () => {
    const g = await one('select user_id, contact_email, body from public.grievances');
    expect(g).toEqual([{ user_id: null, contact_email: null, body: 'Fictional test grievance.' }]);
  });
  it('a ktu-level kept answer survives its author and is still visible to other colleges', async () => {
    await q(U.cai, 'select public.delete_my_account()');
    const r = await q(U.dev, `select author_id, title from public.kept_answers`);
    expect(r.rows).toEqual([{ author_id: null, title: 'Why Dijkstra needs non-negative weights' }]);
  });
  it('requires a signed-in caller', async () => {
    await expect(q(null, 'select public.delete_my_account()')).rejects.toThrow(DENIED);
  });
});
