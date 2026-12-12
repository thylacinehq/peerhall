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

describe('account deletion, deleting shared files too', () => {
  let db;
  beforeAll(async () => {
    db = await makeDb();
    await db.exec(`update public.files set storage_path = '${U.ana}/f1.pdf' where id = '${F(1)}';`);
  });
  const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
  const one = async (sql, params = []) => (await db.query(sql, params)).rows;
  const erase = async (uid, shared) => {
    await db.query('select public.erase_account_data($1, $2)', [uid, shared]);
    await db.query('delete from auth.users where id = $1', [uid]);
  };

  it('deleting a user removes the account and their private data', async () => {
    await erase(U.ana, true);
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
    await erase(U.cai, true);
    const r = await q(U.dev, `select author_id, title from public.kept_answers`);
    expect(r.rows).toEqual([{ author_id: null, title: 'Why Dijkstra needs non-negative weights' }]);
  });
  it('is not callable by a client at all', async () => {
    await expect(q(null, 'select public.erase_account_data($1)', [U.dev])).rejects.toThrow(DENIED);
    await expect(q(U.dev, 'select public.erase_account_data($1)', [U.dev])).rejects.toThrow(DENIED);
    await expect(q(U.dev, 'select public.delete_my_account()')).rejects.toThrow(/does not exist/);
  });
});

describe('account deletion, default: shared files stay, detached', () => {
  let db;
  const PRIV = 'f0000000-0000-4000-8000-0000000000a1';
  const TD = 'f0000000-0000-4000-8000-0000000000a2';
  const CLASS1 = 'c0000000-0000-4000-8000-000000000001';
  beforeAll(async () => {
    db = await makeDb();
    // ana: F(1) is shared with class 1 and has bytes; PRIV is a private upload (no class, class-level default).
    await db.exec(`
      update public.files set storage_path = '${U.ana}/f1.pdf' where id = '${F(1)}';
      insert into public.files (id, uploader_id, class_id, title, share_level, storage_path)
        values ('${PRIV}', '${U.ana}', null, 'my private scan', 'class', '${U.ana}/priv.pdf');
      insert into public.files (id, uploader_id, class_id, title, share_level, storage_path)
        values ('${TD}', '${U.ana}', '${CLASS1}', 'taken down notes', 'class', '${U.ana}/td.pdf');
      insert into public.takedown_requests (requester_id, requester_name, file_id, reason)
        values ('${U.dev}', 'dev', '${TD}', 'personal information of mine');
      insert into storage.buckets (id, name) values ('notes', 'notes') on conflict do nothing;
      insert into storage.objects (bucket_id, name, owner) values
        ('notes', '${U.ana}/f1.pdf', '${U.ana}'), ('notes', '${U.ana}/priv.pdf', '${U.ana}'), ('notes', '${U.ana}/td.pdf', '${U.ana}');`);
    await db.query('select public.erase_account_data($1)', [U.ana]);
    await db.query('delete from auth.users where id = $1', [U.ana]);
  });
  const one = async (sql, params = []) => (await db.query(sql, params)).rows;

  it('keeps the shared file, with no uploader, and its pages', async () => {
    expect(await one('select uploader_id, title from public.files where id = $1', [F(1)])).toEqual([{ uploader_id: null, title: 'LIT A greedy notes' }]);
    expect((await one('select 1 from public.file_pages where file_id = $1', [F(1)])).length).toBe(2);
  });
  it('leaves the kept bytes alone, only letting go of the owner so the user can be deleted', async () => {
    expect(await one(`select name, owner from storage.objects where name = '${U.ana}/f1.pdf'`)).toEqual([{ name: `${U.ana}/f1.pdf`, owner: null }]);
    expect(await one('select 1 from public.pending_storage_deletions where path = $1', [`${U.ana}/f1.pdf`])).toEqual([]);
  });
  it('deletes the private file and queues its object and previews', async () => {
    expect(await one('select 1 from public.files where id = $1', [PRIV])).toEqual([]);
    const q = await one('select bucket, path from public.pending_storage_deletions order by bucket, path');
    expect(q).toContainEqual({ bucket: 'notes', path: `${U.ana}/priv.pdf` });
    expect(q).toContainEqual({ bucket: 'previews', path: `${PRIV}/` });
  });
  it('always deletes a file under a takedown request', async () => {
    expect(await one('select 1 from public.files where id = $1', [TD])).toEqual([]);
    expect(await one('select path from public.pending_storage_deletions where path = $1', [`${U.ana}/td.pdf`])).toEqual([{ path: `${U.ana}/td.pdf` }]);
  });
  it('the kept file is still readable by the class and nobody can edit it', async () => {
    const asUser = (uid, sql, params = []) => as(db, uid, (d) => d.query(sql, params));
    expect((await asUser(U.ben, 'select id from public.files where id = $1', [F(1)])).rows.length).toBe(1);
    expect((await asUser(U.ben, `update public.files set title = 'x' where id = $1`, [F(1)])).affectedRows).toBe(0);
    expect((await asUser(U.ben, 'delete from public.files where id = $1', [F(1)])).affectedRows).toBe(0);
  });
  it('a plain delete of a files row queues its storage objects (any deleter)', async () => {
    await as(db, U.cai, (d) => d.query('delete from public.files where id = $1', [F(2)]));
    expect(await one(`select bucket, path from public.pending_storage_deletions where path = '${F(2)}/'`))
      .toEqual([{ bucket: 'previews', path: `${F(2)}/` }]);
  });
});
