// Migration 20261214001200: who made this (files.origin), upload attestation, the 36-hour copyright lane, removals
// (hash block, strikes, objection, restore) and the purge of derived data.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, C } from './setup.js';

const DENIED = /permission denied/i;
const sha = (n) => String(n).padStart(2, '0').repeat(32);
const TOPIC = '70000000-0000-4000-8000-000000000001';
let n = 0;

async function setup() {
  const db = await makeDb();
  const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
  const adm = (sql, params = []) => q(U.eli, sql, params, { admin: true });
  const one = async (sql, params = []) => (await db.query(sql, params)).rows;
  /** Ana uploads a file into LIT class A. */
  const upload = async (uid = U.ana, { origin = 'own', level = 'ktu', hash = sha(++n), cc = false, cls = C(1) } = {}) =>
    (await q(uid, `insert into public.files (uploader_id, class_id, title, origin, share_level, sha256, cc_by)
                   values ($1, $2, 't', $3, $4, $5, $6) returning id`, [uid, cls, origin, level, hash, cc])).rows[0].id;
  /** Dev (NCE, same university) complains about a file. */
  const complain = async (file, reason = 'copyright', by = U.dev) =>
    (await q(by, `insert into public.takedown_requests (requester_id, requester_name, file_id, reason)
                  values ($1, 'Dev', $2, $3) returning id`, [by, file, `${reason}\nthese are my slides`])).rows[0].id;
  const visibleTo = async (uid, file) => (await q(uid, 'select 1 from public.files where id = $1', [file])).rows.length === 1;
  return { db, q, adm, one, upload, complain, visibleTo };
}

describe('who made this: files.origin', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('accepts the four answers and nothing else', async () => {
    for (const origin of ['own', 'teacher', 'past_paper']) expect(await t.upload(U.ana, { origin })).toBeTruthy();
    expect(await t.upload(U.ana, { origin: 'book', level: 'class' })).toBeTruthy();
    await expect(t.upload(U.ana, { origin: 'friend' })).rejects.toThrow(/files_origin_check/);
  });

  it('a book or website stays in the class, on insert and on a later update', async () => {
    await expect(t.upload(U.ana, { origin: 'book', level: 'ktu' })).rejects.toThrow(/files_book_stays_in_class/);
    await expect(t.upload(U.ana, { origin: 'book', level: 'college' })).rejects.toThrow(/files_book_stays_in_class/);
    const id = await t.upload(U.ana, { origin: 'book', level: 'class' });
    await expect(t.q(U.ana, `update public.files set share_level = 'ktu' where id = $1`, [id])).rejects.toThrow(/files_book_stays_in_class/);
  });

  it('own notes, teacher slides and past papers can switch down to class and back', async () => {
    const id = await t.upload(U.ana, { origin: 'teacher' });
    expect((await t.q(U.ana, `update public.files set share_level = 'class' where id = $1`, [id])).affectedRows).toBe(1);
    expect((await t.q(U.ana, `update public.files set share_level = 'ktu' where id = $1`, [id])).affectedRows).toBe(1);
  });

  it('only own notes may carry CC BY', async () => {
    expect(await t.upload(U.ana, { origin: 'own', cc: true })).toBeTruthy();
    await expect(t.upload(U.ana, { origin: 'teacher', cc: true })).rejects.toThrow(/files_cc_by_own_only/);
    await expect(t.upload(U.ana, { origin: 'past_paper', cc: true })).rejects.toThrow(/files_cc_by_own_only/);
  });

  it('the answer cannot be changed after upload', async () => {
    const id = await t.upload(U.ana, { origin: 'own' });
    await expect(t.q(U.ana, `update public.files set origin = 'book' where id = $1`, [id])).rejects.toThrow(DENIED);
  });
});

describe('upload attestation', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('an upload with an answer stores the tick as a consent linked to the file, with the terms version', async () => {
    const id = await t.upload(U.ana, { origin: 'teacher' });
    const rows = (await t.q(U.ana, `select kind, file_id, granted, terms_version from public.consents where kind = 'upload_attest'`)).rows;
    expect(rows).toEqual([{ kind: 'upload_attest', file_id: id, granted: true, terms_version: '2026-12-draft-1' }]);
  });

  it('a row without an answer (old rows, the worker) writes none', async () => {
    const before = (await t.one(`select count(*)::int n from public.consents where kind = 'upload_attest'`))[0].n;
    await t.q(U.ana, `insert into public.files (uploader_id, class_id, title) values ($1, $2, 'old')`, [U.ana, C(1)]);
    expect((await t.one(`select count(*)::int n from public.consents where kind = 'upload_attest'`))[0].n).toBe(before);
  });

  it('nobody can write an attestation for someone else\'s file, or one with no file', async () => {
    const id = await t.upload(U.ana);
    await expect(t.q(U.ben, `insert into public.consents (user_id, kind, file_id) values ($1, 'upload_attest', $2)`, [U.ben, id]))
      .rejects.toThrow(/row-level security/);
    await expect(t.q(U.ana, `insert into public.consents (user_id, kind) values ($1, 'upload_attest')`, [U.ana]))
      .rejects.toThrow(/consents_upload_attest_file|row-level security/);
  });
});

describe('the 36-hour copyright lane', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('a copyright complaint naming a file must be hidden 36 hours after it arrives', async () => {
    const td = await t.complain(await t.upload());
    const r = (await t.one(`select lane, (hide_due_at - created_at) = interval '36 hours' as h36,
                                   (ack_due_at - created_at) = interval '24 hours' as a24 from public.takedown_requests where id = $1`, [td]))[0];
    expect(r).toEqual({ lane: 'copyright', h36: true, a24: true });
  });

  it('other reasons, and copyright with no file named, keep the general 24 hour / 7 day lane', async () => {
    const a = await t.complain(await t.upload(), 'offensive');
    const b = (await t.q(U.dev, `insert into public.takedown_requests (requester_id, requester_name, reason)
                                  values ($1, 'Dev', 'copyright') returning id`, [U.dev])).rows[0].id;
    const rows = await t.one(`select lane, hide_due_at from public.takedown_requests where id = any($1) order by lane`, [[a, b]]);
    expect(rows).toEqual([{ lane: 'general', hide_due_at: null }, { lane: 'general', hide_due_at: null }]);
  });

  it('a client cannot pick the lane or the date, and nobody can move them later', async () => {
    await expect(t.q(U.dev, `insert into public.takedown_requests (requester_id, requester_name, reason, lane) values ($1, 'x', 'y', 'copyright')`, [U.dev]))
      .rejects.toThrow(DENIED);
    const td = await t.complain(await t.upload());
    await expect(t.adm(`update public.takedown_requests set hide_due_at = hide_due_at + interval '1 day' where id = $1`, [td]))
      .rejects.toThrow(/immutable/);
    await expect(t.adm(`update public.takedown_requests set lane = 'general' where id = $1`, [td])).rejects.toThrow(/immutable/);
  });

  it('the moderator queue shows the hide time until the file is hidden, then the resolve time', async () => {
    const td = await t.complain(await t.upload());
    const due = async () => (await t.adm('select due_at from public.mod_queue() where ref = $1', [td])).rows[0];
    const [row] = await t.one('select hide_due_at, resolve_due_at from public.takedown_requests where id = $1', [td]);
    expect(await due()).toEqual({ due_at: row.hide_due_at });
    await t.adm('select public.admin_hide_for_takedown($1)', [td]);
    expect((await due()).due_at).toEqual(row.resolve_due_at);
  });
});

describe('hiding while the complaint is checked', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('only an admin can hide', async () => {
    const td = await t.complain(await t.upload());
    await expect(t.q(U.ben, 'select public.admin_hide_for_takedown($1)', [td])).rejects.toThrow(/admin only/);
    await expect(t.q(null, 'select public.admin_hide_for_takedown($1)', [td])).rejects.toThrow(DENIED);
  });

  it('a hidden file is out of reads and search for others, kept for the uploader and admins, and the hide is logged', async () => {
    const f = await t.upload();
    await t.db.query(`insert into public.file_pages (file_id, page_no, body) values ($1, 1, 'zebrafinch octets')`, [f]);
    expect(await t.visibleTo(U.dev, f)).toBe(true);
    const td = await t.complain(f);
    await t.adm('select public.admin_hide_for_takedown($1)', [td]);
    expect(await t.visibleTo(U.dev, f)).toBe(false);
    expect((await t.q(U.dev, `select 1 from public.file_pages where body like '%zebrafinch%'`)).rows).toHaveLength(0);
    expect(await t.visibleTo(U.ana, f)).toBe(true);
    expect((await t.one('select 1 from public.files where id = $1', [f]))).toHaveLength(1);
    const r = (await t.one('select status, hidden_at is not null as hidden, acknowledged_at is not null as ack from public.takedown_requests where id = $1', [td]))[0];
    expect(r).toEqual({ status: 'in_review', hidden: true, ack: true });
    expect((await t.one(`select action from public.mod_audit where case_ref = $1`, [td])).map((x) => x.action)).toEqual(['hide']);
  });

  it('a rejected complaint puts back the file it hid', async () => {
    const f = await t.upload();
    const td = await t.complain(f);
    await t.adm('select public.admin_hide_for_takedown($1)', [td]);
    await t.adm('select public.admin_resolve_takedown($1, false)', [td]);
    expect(await t.visibleTo(U.dev, f)).toBe(true);
    expect(await t.one('select 1 from public.file_removals where takedown_id = $1', [td])).toHaveLength(0);
  });

  it('but not a file that was already hidden for another reason', async () => {
    const f = await t.upload();
    await t.db.query(`update public.files set taken_down_at = now() - interval '1 hour' where id = $1`, [f]);
    const td = await t.complain(f);
    await t.adm('select public.admin_hide_for_takedown($1)', [td]);
    await t.adm('select public.admin_resolve_takedown($1, false)', [td]);
    expect(await t.visibleTo(U.dev, f)).toBe(false);
  });
});

describe('upholding a complaint', () => {
  let t, f, td, hash;
  beforeAll(async () => {
    t = await setup();
    hash = sha(77);
    f = await t.upload(U.ana, { hash });
    await t.db.query(`insert into public.file_pages (file_id, page_no, body) values ($1, 1, 'page one'), ($1, 2, 'page two')`, [f]);
    await t.db.query(`insert into public.page_placements (file_id, page_no, topic_id, confidence, source) values ($1, 1, $2, 0.9, 'bm25')`, [f, TOPIC]);
    await t.db.query(`update public.past_questions set file_id = $1 where id = (select id from public.past_questions limit 1)`, [f]);
    td = await t.complain(f);
    await t.adm(`select public.admin_resolve_takedown($1, true, 'publisher scan')`, [td]);
  });

  it('hides the file and purges the text, placements and past questions built from it', async () => {
    expect(await t.visibleTo(U.dev, f)).toBe(false);
    for (const table of ['file_pages', 'page_placements', 'past_questions']) {
      expect((await t.one(`select count(*)::int n from public.${table} where file_id = $1`, [f]))[0].n, table).toBe(0);
    }
    expect((await t.one('select hidden_at is not null as h, status from public.takedown_requests where id = $1', [td]))[0]).toEqual({ h: true, status: 'removed' });
  });

  it('records a removal with the hash; the uploader can read it, nobody else (but admins)', async () => {
    const mine = (await t.q(U.ana, 'select lane, sha256, file_id from public.file_removals')).rows;
    expect(mine).toEqual([{ lane: 'copyright', sha256: hash, file_id: f }]);
    expect((await t.q(U.dev, 'select 1 from public.file_removals')).rows).toHaveLength(0);
    expect((await t.adm('select 1 from public.file_removals')).rows).toHaveLength(1);
    await expect(t.q(U.ana, `update public.file_removals set restored_at = now()`)).rejects.toThrow(DENIED);
    await expect(t.q(U.ana, `delete from public.file_removals`)).rejects.toThrow(DENIED);
  });

  it('the same bytes cannot be uploaded again, by anyone', async () => {
    await expect(t.upload(U.ben, { hash })).rejects.toThrow(/removed after a complaint/);
    await expect(t.upload(U.ana, { hash })).rejects.toThrow(/removed after a complaint/);
    const chk = (await t.q(U.ben, 'select public.upload_check($1) c', [hash])).rows[0].c;
    expect(chk).toMatchObject({ blocked: true, can_upload: true });
    expect((await t.q(U.ben, 'select public.upload_check($1) c', [sha(78)])).rows[0].c.blocked).toBe(false);
  });

  it('the refusal carries its own SQLSTATE so the edge function can say it plainly', async () => {
    const err = await t.upload(U.ben, { hash }).catch((e) => e);
    expect(err.code).toBe('PHBLK');
  });
});

describe('objection and restore', () => {
  let t, f, removal, hash;
  beforeAll(async () => {
    t = await setup();
    hash = sha(55);
    f = await t.upload(U.ana, { hash });
    const td = await t.complain(f);
    await t.adm('select public.admin_resolve_takedown($1, true)', [td]);
    removal = (await t.one('select id from public.file_removals where takedown_id = $1', [td]))[0].id;
  });

  it('only the uploader can object, once, with a reason', async () => {
    await expect(t.q(U.ben, `select public.object_to_removal($1, 'these are my own notes, really')`, [removal])).rejects.toThrow(/no removal/);
    await expect(t.q(U.ana, `select public.object_to_removal($1, 'mine')`, [removal])).rejects.toThrow(/10 to 2000/);
    await t.q(U.ana, `select public.object_to_removal($1, 'I wrote these notes by hand in class.')`, [removal]);
    await expect(t.q(U.ana, `select public.object_to_removal($1, 'I wrote these notes by hand in class.')`, [removal])).rejects.toThrow(/no removal/);
  });

  it('restore waits 21 days for a court order, is admin only, then brings the file and the hash back', async () => {
    await expect(t.q(U.ana, 'select public.admin_restore_file($1)', [removal])).rejects.toThrow(/admin only/);
    await expect(t.adm('select public.admin_restore_file($1)', [removal])).rejects.toThrow(/21 days/);
    await t.db.query(`update public.file_removals set objected_at = now() - interval '22 days' where id = $1`, [removal]);
    await t.adm(`select public.admin_restore_file($1, 'no court order')`, [removal]);
    expect(await t.visibleTo(U.dev, f)).toBe(true);
    expect(await t.upload(U.ben, { hash })).toBeTruthy();
    expect((await t.one(`select action from public.mod_audit where target_user = $1 and action = 'restore'`, [U.ana]))).toHaveLength(1);
    await expect(t.adm('select public.admin_restore_file($1)', [removal])).rejects.toThrow(/no removal/);
  });

  it('a removal nobody objected to cannot be restored', async () => {
    const td = await t.complain(await t.upload());
    await t.adm('select public.admin_resolve_takedown($1, true)', [td]);
    const r = (await t.one('select id from public.file_removals where takedown_id = $1', [td]))[0].id;
    await expect(t.adm('select public.admin_restore_file($1)', [r])).rejects.toThrow(/not objected/);
  });
});

describe('repeat infringers', () => {
  let t;
  beforeAll(async () => { t = await setup(); });
  const uphold = async (reason = 'copyright') => {
    const td = await t.complain(await t.upload(U.cai, { cls: C(2) }), reason);
    await t.adm('select public.admin_resolve_takedown($1, true)', [td]);
    return td;
  };

  it('three upheld copyright removals turn uploads off; other removals do not count', async () => {
    await uphold('personal');
    await uphold();
    await uphold();
    expect((await t.q(U.cai, 'select public.upload_check() c')).rows[0].c).toMatchObject({ strikes: 2, limit: 3, can_upload: true });
    expect(await t.upload(U.cai, { cls: C(2) })).toBeTruthy();
    const third = await uphold();
    expect((await t.q(U.cai, 'select public.upload_check() c')).rows[0].c).toMatchObject({ strikes: 3, can_upload: false });
    const err = await t.upload(U.cai, { cls: C(2) }).catch((e) => e);
    expect(err.code).toBe('PHUPL');
    expect(err.message).toMatch(/uploads are off for this account/);

    // A restored removal gives the right back.
    const r = (await t.one('select id from public.file_removals where takedown_id = $1', [third]))[0].id;
    await t.db.query(`update public.file_removals set objected_at = now() - interval '30 days', objection = 'mine, I wrote it' where id = $1`, [r]);
    await t.adm('select public.admin_restore_file($1)', [r]);
    expect(await t.upload(U.cai, { cls: C(2) })).toBeTruthy();
  });

  it('other students are not affected', async () => {
    expect((await t.q(U.ana, 'select public.upload_check() c')).rows[0].c).toMatchObject({ strikes: 0, can_upload: true });
  });

  it('upload_check needs a signed-in user', async () => {
    await expect(t.q(null, 'select public.upload_check()')).rejects.toThrow(DENIED);
  });
});

describe('share reach', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('counts the class and everyone active on the same syllabus, and names it from the data', async () => {
    const r = (await t.q(U.ana, 'select public.share_reach($1) r', [C(1)])).rows[0].r;
    const [{ n }] = await t.one(`select count(*)::int n from public.profiles p join public.colleges c on c.id = p.college_id
                                 where c.university_id = '10000000-0000-4000-8000-000000000001' and p.status = 'active'`);
    const [{ m }] = await t.one(`select count(*)::int m from public.class_members where class_id = $1`, [C(1)]);
    expect(r).toEqual({ class_members: m, syllabus_students: n, label: 'KTU' });
  });

  it('does not count a class the caller is not in', async () => {
    expect((await t.q(U.dev, 'select public.share_reach($1) r', [C(1)])).rows[0].r.class_members).toBeNull();
  });
});
