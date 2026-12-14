// Migrations 20261214000500 (file tags, tag_events) and 20261214000501 (optional consents).
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, C, F } from './setup.js';

describe('file tags and tag_events', () => {
  let db;
  const q = (user, sql, params = []) => as(db, user, (d) => d.query(sql, params));
  const cur = async (user, file, axis) => (await q(user, `select value, source from public.file_tag_current($1) where axis = $2`, [file, axis])).rows[0];
  const peer = (user, file, axis, value) =>
    q(user, `insert into public.tag_events (file_id, axis, new_value, source, user_id) values ($1, $2, $3, 'peer', $4)`, [file, axis, value, user]);
  let f; // an uploader-owned file in class A, tagged by its uploader

  beforeAll(async () => {
    db = await makeDb();
    // Ana uploads typed notes; Ben (rep) and a third classmate are in the same class.
    await db.exec(`insert into public.class_members (class_id, user_id, role) values ('${C(1)}', '${U.ana}', 'student') on conflict do nothing`);
    f = (await q(U.ana, `insert into public.files (uploader_id, class_id, title, kind, form, role, language, scheme, modules, legibility, tag_confidence)
        values ($1, $2, 'DAA notes', 'notes', 'typed', 'notes', 'en', '2019', '{M3,M4}', 0.9, '{"role":0.8}') returning id`, [U.ana, C(1)])).rows[0].id;
  });

  it('the uploader\'s tags at insert are logged as uploader events', async () => {
    const r = await q(U.ana, `select axis, new_value, source from public.tag_events where file_id = $1 order by axis`, [f]);
    expect(r.rows.map((x) => `${x.axis}:${x.new_value}:${x.source}`)).toEqual(['form:typed:uploader', 'language:en:uploader', 'role:notes:uploader', 'scheme:2019:uploader']);
  });

  it('values outside the lists are refused on the file and on the log', async () => {
    await expect(q(U.ana, `update public.files set role = 'memes' where id = $1`, [f])).rejects.toThrow(/check/i);
    await expect(peer(U.ben, f, 'role', 'memes')).rejects.toThrow(/check|tag_events_value_ok/i);
  });

  it('the uploader correcting a tag writes an event with the old value, and the shown tag follows', async () => {
    await q(U.ana, `update public.files set form = 'handwritten' where id = $1`, [f]);
    const r = await q(U.ana, `select old_value, new_value from public.tag_events where file_id = $1 and axis = 'form' order by created_at, id`, [f]);
    expect(r.rows.map((x) => [x.old_value, x.new_value])).toEqual([[null, 'typed'], ['typed', 'handwritten']]);
    expect((await cur(U.ana, f, 'form')).value).toBe('handwritten');
  });

  it('a client cannot change legibility, coverage or the log', async () => {
    await expect(q(U.ana, `update public.files set legibility = 1 where id = $1`, [f])).rejects.toThrow(/permission denied/i);
    await expect(q(U.ana, `update public.files set modules = '{M1}' where id = $1`, [f])).rejects.toThrow(/permission denied/i);
    await expect(q(U.ana, `update public.tag_events set new_value = 'x' where file_id = $1`, [f])).rejects.toThrow(/permission denied/i);
    await expect(q(U.ana, `delete from public.tag_events where file_id = $1`, [f])).rejects.toThrow(/permission denied/i);
  });

  it('a peer cannot write as the uploader, as a teacher, or as someone else', async () => {
    for (const source of ['uploader', 'teacher', 'rule', 'llm']) {
      await expect(q(U.ben, `insert into public.tag_events (file_id, axis, new_value, source, user_id) values ($1, 'role', 'lab', $2, $3)`, [f, source, U.ben])).rejects.toThrow(/row-level security/i);
    }
    await expect(q(U.ben, `insert into public.tag_events (file_id, axis, new_value, source, user_id) values ($1, 'role', 'lab', 'peer', $2)`, [f, U.ana])).rejects.toThrow(/row-level security/i);
    // and the uploader goes through the file, not the peer door
    await expect(peer(U.ana, f, 'role', 'lab')).rejects.toThrow(/row-level security/i);
  });

  it('someone who cannot see the file cannot correct it or read its events', async () => {
    await expect(peer(U.gus, f, 'role', 'notes')).rejects.toThrow(/row-level security/i);
    expect((await q(U.gus, `select * from public.tag_events where file_id = $1`, [f])).rows).toHaveLength(0);
  });

  it('a peer needs the uploader to have spoken first on that axis', async () => {
    const g = (await q(U.ana, `insert into public.files (uploader_id, class_id, title) values ($1, $2, 'untagged') returning id`, [U.ana, C(1)])).rows[0].id;
    await expect(peer(U.ben, g, 'role', 'notes')).rejects.toThrow(/row-level security/i);
  });

  it('one peer can narrow a claim (paper -> notes) at once; the server fills old_value and widens', async () => {
    await q(U.ana, `update public.files set role = 'paper' where id = $1`, [f]);
    await peer(U.ben, f, 'role', 'notes');
    const e = (await q(U.ben, `select old_value, widens from public.tag_events where file_id = $1 and source = 'peer'`, [f])).rows[0];
    expect(e).toEqual({ old_value: 'paper', widens: false });
    expect((await cur(U.ben, f, 'role')).value).toBe('notes');
  });

  it('widening notes -> paper needs two different peers; one peer repeating themselves does not count', async () => {
    await peer(U.ben, f, 'role', 'paper');
    expect((await cur(U.ben, f, 'role')).value).toBe('notes'); // still the narrower word
    await peer(U.ben, f, 'role', 'paper');
    expect((await cur(U.ben, f, 'role')).value).toBe('notes');
    // a second, different classmate in the class
    await db.exec(`insert into public.class_members (class_id, user_id, role) values ('${C(1)}', '${U.dev}', 'student') on conflict do nothing`);
    await peer(U.dev, f, 'role', 'paper');
    const now = await cur(U.dev, f, 'role');
    expect(now.value).toBe('paper');
    expect(now.source).toBe('peer');
  });

  it('the uploader\'s later word beats the peers, and a teacher row outranks nobody (migration 20261214001300)', async () => {
    await q(U.ana, `update public.files set role = 'solutions' where id = $1`, [f]);
    expect((await cur(U.ana, f, 'role')).value).toBe('solutions');
    // A 'teacher' row (service_role only) is one more person's word: it shows while it is the latest...
    await db.query(`insert into public.tag_events (file_id, axis, new_value, source, user_id) values ($1, 'role', 'syllabus', 'teacher', $2)`, [f, U.eli]);
    expect((await cur(U.ana, f, 'role')).value).toBe('syllabus');
    // ...and a later peer who narrows the claim replaces it, as it would replace anyone's.
    await peer(U.ben, f, 'role', 'notes');
    expect((await cur(U.ana, f, 'role')).value).toBe('notes');
  });

  it('a machine guess never overrides a person', async () => {
    const h = (await q(U.ana, `insert into public.files (uploader_id, class_id, title, language) values ($1, $2, 'ml', 'ml') returning id`, [U.ana, C(1)])).rows[0].id;
    await db.query(`insert into public.tag_events (file_id, axis, new_value, source) values ($1, 'language', 'en', 'llm')`, [h]);
    expect((await cur(U.ana, h, 'language')).value).toBe('ml');
  });

  it('a peer is limited to 30 corrections an hour', async () => {
    const k = (await q(U.ana, `insert into public.files (uploader_id, class_id, title, form) values ($1, $2, 'rl', 'typed') returning id`, [U.ana, C(1)])).rows[0].id;
    await db.exec(`insert into public.class_members (class_id, user_id, role) values ('${C(1)}', '${U.cai}', 'student') on conflict do nothing`);
    for (let i = 0; i < 30; i++) await peer(U.cai, k, 'form', i % 2 ? 'typed' : 'slides');
    await expect(peer(U.cai, k, 'form', 'typed')).rejects.toThrow(/too many attempts/);
  });

  it('events go when the file goes, and the author id is cleared when the account goes', async () => {
    const col = (await db.query(`select confdeltype from pg_constraint where conrelid = 'public.tag_events'::regclass and contype = 'f' and conkey = (select array_agg(attnum) from pg_attribute where attrelid = 'public.tag_events'::regclass and attname = 'user_id')`)).rows[0];
    expect(col.confdeltype).toBe('n');
    await q(U.ana, `delete from public.files where id = $1`, [f]);
    expect((await db.query(`select count(*)::int as n from public.tag_events where file_id = $1`, [f])).rows[0].n).toBe(0);
  });
});

describe('optional consents', () => {
  let db;
  const q = (user, sql, params = []) => as(db, user, (d) => d.query(sql, params));
  beforeAll(async () => { db = await makeDb(); });

  it('personalise and class_stats are accepted kinds; unknown kinds are not', async () => {
    await q(U.ana, `insert into public.consents (user_id, kind) values ($1, 'personalise')`, [U.ana]);
    await expect(q(U.ana, `insert into public.consents (user_id, kind) values ($1, 'ads')`, [U.ana])).rejects.toThrow(/consents_kind_check|check/i);
  });

  it('absent means off, the latest row wins, and withdrawing is a new row', async () => {
    expect((await q(U.ben, `select * from public.my_optional_consents()`)).rows).toHaveLength(0);
    await q(U.ana, `insert into public.consents (user_id, kind, granted) values ($1, 'personalise', false)`, [U.ana]);
    await q(U.ana, `insert into public.consents (user_id, kind, granted) values ($1, 'class_stats', true)`, [U.ana]);
    const r = (await q(U.ana, `select kind, granted from public.my_optional_consents() order by kind`)).rows;
    expect(r).toEqual([{ kind: 'class_stats', granted: true }, { kind: 'personalise', granted: false }]);
    expect((await db.query(`select count(*)::int as n from public.consents where user_id = $1 and kind = 'personalise'`, [U.ana])).rows[0].n).toBe(2);
  });

  it('nobody can read or change another person\'s consent rows', async () => {
    expect((await q(U.ben, `select * from public.consents where kind in ('personalise','class_stats')`)).rows).toHaveLength(0);
    await expect(q(U.ben, `insert into public.consents (user_id, kind) values ($1, 'personalise')`, [U.ana])).rejects.toThrow(/row-level security/i);
    await expect(q(U.ana, `update public.consents set granted = true`)).rejects.toThrow(/permission denied/i);
  });
});
