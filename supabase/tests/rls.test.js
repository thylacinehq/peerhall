import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, ids, U, F, C, migrationFiles, SKIPPED } from './setup.js';

const RLS = /row-level security|violates row-level/i;
const DENIED = /permission denied/i;
let db;
beforeAll(async () => { db = await makeDb(); });

const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
const fileIds = async (uid) => ids(await q(uid, 'select id from public.files'));

describe('structure', () => {
  it('RLS is enabled on every public table', async () => {
    const r = await db.query(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`);
    expect(r.rows).toEqual([]);
  });

  it('every foreign key column has an index that starts with it', async () => {
    const r = await db.query(`
      select c.conrelid::regclass::text as tbl, a.attname as col
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace
        and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])`);
    expect(r.rows).toEqual([]);
  });

  it('private conversations have no tsvector column, so they cannot be indexed for search', async () => {
    const r = await db.query(`select table_name from information_schema.columns
      where table_schema = 'public' and table_name like 'conversation%' and data_type = 'tsvector'`);
    expect(r.rows).toEqual([]);
  });

  it('page text has a GIN index on its tsvector', async () => {
    const r = await db.query(`select indexdef from pg_indexes where tablename = 'file_pages' and indexdef ilike '%using gin (tsv)%'`);
    expect(r.rows.length).toBe(1);
  });

  it('applies every migration except pgmq, which is skipped', () => {
    const names = migrationFiles().map((m) => m.name);
    expect(names.filter(SKIPPED).length).toBe(1);
    expect(names.length).toBeGreaterThanOrEqual(23);
  });
});

describe('files: share levels', () => {
  it('a classmate sees the class-level file', async () => {
    expect(await fileIds(U.ana)).toContain(F(1));
    expect(await fileIds(U.ben)).toContain(F(1));
  });
  it('another class in the same college cannot see it but sees the college-level and ktu-level files', async () => {
    const s = await fileIds(U.cai);
    expect(s).not.toContain(F(1));
    expect(s).toContain(F(2));
    expect(s).toContain(F(3));
  });
  it('another college cannot see class-level or college-level files, but sees ktu-level', async () => {
    const s = await fileIds(U.dev);
    expect(s).not.toContain(F(1));
    expect(s).not.toContain(F(2));
    expect(s).toContain(F(3));
    expect(s).toContain(F(4));
    const lit = await fileIds(U.ana);
    expect(lit).toContain(F(3));
    expect(lit).not.toContain(F(4));
  });
  it('another university and signed-out visitors see only public files', async () => {
    expect(await fileIds(U.gus)).toEqual([F(5)]);
    expect(await fileIds(null)).toEqual([F(5)]);
  });
  it('page text follows the file', async () => {
    const dev = await q(U.dev, 'select distinct file_id from public.file_pages');
    expect(ids(dev, 'file_id')).toEqual([F(3), F(4), F(5)]);
    const anon = await q(null, 'select distinct file_id from public.file_pages');
    expect(ids(anon, 'file_id')).toEqual([F(5)]);
  });
  it('a member cannot upload into a class they are not in', async () => {
    await expect(q(U.ana, `insert into public.files (uploader_id, class_id, title) values ($1, $2, 'x')`, [U.ana, C(2)]))
      .rejects.toThrow(RLS);
  });
  it('college and university are derived from the uploader, not the client', async () => {
    await expect(q(U.ana, `insert into public.files (uploader_id, college_id, title) values ($1, '20000000-0000-4000-8000-000000000002', 'x')`, [U.ana]))
      .rejects.toThrow(DENIED);
    const r = await q(U.ana, `insert into public.files (uploader_id, class_id, title) values ($1, $2, 'mine') returning college_id`, [U.ana, C(1)]);
    expect(r.rows[0].college_id).toBe('20000000-0000-4000-8000-000000000001');
  });
  it('users cannot set status or taken_down_at, and cannot edit other users files', async () => {
    await expect(q(U.ana, `update public.files set status = 'ready' where id = $1`, [F(1)])).rejects.toThrow(DENIED);
    await expect(q(U.ana, `update public.files set taken_down_at = now() where id = $1`, [F(1)])).rejects.toThrow(DENIED);
    const other = await q(U.cai, `update public.files set title = 'hijack' where id = $1`, [F(1)]);
    expect(other.affectedRows).toBe(0);
    const own = await q(U.ana, `update public.files set title = 'LIT A greedy notes' where id = $1`, [F(1)]);
    expect(own.affectedRows).toBe(1);
  });
});

describe('placements and topic keys', () => {
  it('a person can add a human placement on a visible file, not on an invisible one, not as llm', async () => {
    const ok = await q(U.ana, `insert into public.page_placements (file_id, page_no, topic_id, confidence, source, placed_by)
      values ($1, 2, '70000000-0000-4000-8000-000000000001', 1, 'human', $2)`, [F(1), U.ana]);
    expect(ok.affectedRows).toBe(1);
    await expect(q(U.ana, `insert into public.page_placements (file_id, page_no, topic_id, confidence, source, placed_by)
      values ($1, 1, '70000000-0000-4000-8000-000000000001', 1, 'human', $2)`, [F(4), U.ana])).rejects.toThrow(RLS);
    await expect(q(U.ana, `insert into public.page_placements (file_id, page_no, topic_id, confidence, source, placed_by)
      values ($1, 2, '70000000-0000-4000-8000-000000000002', 1, 'llm', $2)`, [F(1), U.ana])).rejects.toThrow(RLS);
  });
  it('matches across universities by topic_key, nearest ring first, and still respects RLS', async () => {
    const ana = await q(U.ana, `select file_id, ring from public.pages_for_topic_key('single-source-shortest-path')`);
    const pairs = ana.rows.map((r) => [r.file_id, r.ring]);
    expect(pairs).toEqual(expect.arrayContaining([[F(1), 0], [F(3), 2], [F(5), 3]]));
    expect(pairs.map((p) => p[1])).toEqual([...pairs.map((p) => p[1])].sort());
    const dev = await q(U.dev, `select file_id from public.pages_for_topic_key('single-source-shortest-path')`);
    expect(new Set(dev.rows.map((r) => r.file_id))).toEqual(new Set([F(3), F(5)]));
  });
});

describe('search', () => {
  it('returns only visible rows, nearest circle first', async () => {
    const r = await q(U.ana, `select kind, ref_id, ring from public.search_all('dijkstra')`);
    const pages = r.rows.filter((x) => x.kind === 'page');
    expect(pages.map((p) => p.ref_id)).toEqual([F(1), F(2), F(3)]);
    expect(pages.map((p) => p.ring)).toEqual([0, 1, 2]);
    expect(r.rows.map((x) => x.ring)).toEqual([...r.rows.map((x) => x.ring)].sort());
    expect(r.rows.some((x) => x.ref_id === F(4))).toBe(false);
  });
  it('another college never gets the class or college files', async () => {
    const r = await q(U.dev, `select kind, ref_id from public.search_all('dijkstra')`);
    const pages = r.rows.filter((x) => x.kind === 'page').map((x) => x.ref_id);
    expect(pages).toEqual(expect.arrayContaining([F(3), F(4)]));
    expect(pages).not.toContain(F(1));
    expect(pages).not.toContain(F(2));
  });
  it('class messages are searchable by the class only', async () => {
    const ana = await q(U.ana, `select kind from public.search_all('assignment')`);
    expect(ana.rows.map((x) => x.kind)).toEqual(['message']);
    expect((await q(U.cai, `select 1 from public.search_all('assignment')`)).rows).toEqual([]);
  });
  it('a college-level past question is hidden from other colleges and universities', async () => {
    const lit = await q(U.ana, `select kind from public.search_all('counterexample')`);
    expect(lit.rows.map((x) => x.kind)).not.toContain('pyq'); // source college is NCE; share level is college
    const dev = await q(U.dev, `select kind from public.search_all('counterexample')`);
    expect(dev.rows.filter((x) => x.kind === 'pyq').length).toBe(1);
    const gus = await q(U.gus, `select kind from public.search_all('counterexample')`);
    expect(gus.rows).toEqual([]);
  });
  it('never returns private DM or group text, even to the members', async () => {
    for (const uid of [U.ana, U.ben, U.cai, U.dev, U.gus, null]) {
      for (const word of ['quokka', 'zebrafish', 'secret']) {
        expect((await q(uid, `select 1 from public.search_all($1)`, [word])).rows).toEqual([]);
      }
    }
    expect((await q(U.eli, `select 1 from public.search_all('quokka')`, [], { admin: true })).rows).toEqual([]);
  });
});

describe('private groups and DMs', () => {
  it('only members see messages and conversations', async () => {
    const msgs = async (uid, opts) => (await q(uid, 'select conversation_id from public.conversation_messages', [], opts)).rows.length;
    expect(await msgs(U.ana)).toBe(2);
    expect(await msgs(U.ben)).toBe(2);
    expect(await msgs(U.cai)).toBe(1);
    expect(await msgs(U.dev)).toBe(0);
    expect(await msgs(U.eli, { admin: true })).toBe(0);
    expect(ids(await q(U.cai, 'select id from public.conversations'))).toEqual(['d0000000-0000-4000-8000-000000000002']);
    expect((await q(U.dev, 'select id from public.conversations')).rows).toEqual([]);
    expect((await q(U.dev, 'select user_id from public.conversation_members')).rows).toEqual([]);
  });
  it('signed-out visitors have no access at all', async () => {
    await expect(q(null, 'select * from public.conversation_messages')).rejects.toThrow(DENIED);
  });
  it('a non-member cannot post or add themselves', async () => {
    await expect(q(U.dev, `insert into public.conversation_messages (conversation_id, author_id, body)
      values ('d0000000-0000-4000-8000-000000000001', $1, 'hi')`, [U.dev])).rejects.toThrow(RLS);
    await expect(q(U.dev, `insert into public.conversation_members (conversation_id, user_id)
      values ('d0000000-0000-4000-8000-000000000001', $1)`, [U.dev])).rejects.toThrow(RLS);
  });
  it('a member cannot post as someone else', async () => {
    await expect(q(U.cai, `insert into public.conversation_messages (conversation_id, author_id, body)
      values ('d0000000-0000-4000-8000-000000000002', $1, 'spoof')`, [U.ana])).rejects.toThrow(RLS);
  });
  it('a DM holds two people at most', async () => {
    // Since 20261214000400 a DM can only be opened between classmates, so RLS stops a stranger first (chat-moderation.test.js).
    // The two-member trigger still backs it up for any trusted insert.
    await expect(db.query(`insert into public.conversation_members (conversation_id, user_id)
      values ('d0000000-0000-4000-8000-000000000001', $1)`, [U.cai])).rejects.toThrow(/two members/);
  });
  it('class chat is visible to the class only', async () => {
    expect((await q(U.ana, 'select 1 from public.class_messages')).rows.length).toBe(2);
    expect((await q(U.cai, 'select 1 from public.class_messages')).rows).toEqual([]);
    await expect(q(U.cai, `insert into public.class_messages (class_id, author_id, body) values ($1, $2, 'hi')`, [C(1), U.cai]))
      .rejects.toThrow(RLS);
  });
});

describe('kept answers', () => {
  it('follow the same circles', async () => {
    const k = async (uid) => (await q(uid, 'select title from public.kept_answers')).rows.map((r) => r.title).sort();
    expect(await k(U.ana)).toEqual(['Knapsack table tip', 'Why Dijkstra needs non-negative weights']);
    expect(await k(U.cai)).toEqual(['Why Dijkstra needs non-negative weights']);
    expect(await k(U.dev)).toEqual(['Why Dijkstra needs non-negative weights']);
    expect(await k(U.gus)).toEqual([]);
  });
  it('ktu-level needs an open licence', async () => {
    await expect(q(U.ana, `insert into public.kept_answers (author_id, class_id, title, body, share_level)
      values ($1, $2, 't', 'b', 'ktu')`, [U.ana, C(1)])).rejects.toThrow(/check constraint/);
  });
});

describe('study sessions and personal blocks are private', () => {
  it('only the owner sees them, not classmates and not admins', async () => {
    expect((await q(U.ana, 'select 1 from public.study_sessions')).rows.length).toBe(3);
    expect((await q(U.cai, 'select 1 from public.study_sessions')).rows.length).toBe(1);
    expect((await q(U.ben, 'select 1 from public.study_sessions')).rows).toEqual([]);
    expect((await q(U.eli, 'select 1 from public.study_sessions', [], { admin: true })).rows).toEqual([]);
    await expect(q(null, 'select 1 from public.study_sessions')).rejects.toThrow(DENIED);
  });
  it('cannot log a session for someone else', async () => {
    await expect(q(U.ana, `insert into public.study_sessions (user_id, kind, minutes) values ($1, 'read', 10)`, [U.cai]))
      .rejects.toThrow(RLS);
  });
  it('the heatmap query aggregates per day for the caller only', async () => {
    const r = await q(U.ana, `select day::text, read_minutes::int as r, practise_minutes::int as p from public.my_activity('2026-12-01', '2026-12-31')`);
    expect(r.rows).toEqual([{ day: '2026-12-01', r: 40, p: 20 }, { day: '2026-12-02', r: 30, p: 0 }]);
  });
  it('personal study blocks are owner-only', async () => {
    await q(U.ana, `insert into public.study_blocks (user_id, weekday, starts_at, ends_at) values ($1, 2, '18:00', '19:00')`, [U.ana]);
    expect((await q(U.ana, 'select 1 from public.study_blocks')).rows.length).toBe(1);
    expect((await q(U.ben, 'select 1 from public.study_blocks')).rows).toEqual([]);
  });
});

describe('class timetable', () => {
  it('any member can edit, other classes and colleges cannot read or write', async () => {
    const ins = `insert into public.timetable_entries (class_id, weekday, starts_at, ends_at, set_by) values ($1, 2, '10:00', '11:00', $2)`;
    expect((await q(U.ben, ins, [C(1), U.ben])).affectedRows).toBe(1);
    expect((await q(U.ana, ins, [C(1), U.ana])).affectedRows).toBe(1);
    expect((await q(U.cai, `update public.timetable_entries set room = 'X'`)).affectedRows).toBe(0);
    expect((await q(U.cai, `delete from public.timetable_entries`)).affectedRows).toBe(0);
    expect((await q(U.ben, `update public.timetable_entries set room = 'R202' where weekday = 2`)).affectedRows).toBe(2);
    expect((await q(U.ana, 'select 1 from public.timetable_entries')).rows.length).toBe(3);
    expect((await q(U.cai, 'select 1 from public.timetable_entries')).rows).toEqual([]);
    await expect(q(U.dev, ins, [C(1), U.dev])).rejects.toThrow(RLS);
  });
});

describe('takedown requests and grievances', () => {
  it('visible to the submitter and admins only', async () => {
    expect((await q(U.dev, 'select 1 from public.takedown_requests')).rows.length).toBe(1);
    expect((await q(U.ana, 'select 1 from public.takedown_requests')).rows).toEqual([]);
    expect((await q(U.eli, 'select 1 from public.takedown_requests', [], { admin: true })).rows.length).toBe(1);
    expect((await q(U.ana, 'select 1 from public.grievances')).rows.length).toBe(1);
    expect((await q(U.dev, 'select 1 from public.grievances')).rows).toEqual([]);
    expect((await q(U.eli, 'select 1 from public.grievances', [], { admin: true })).rows.length).toBe(1);
  });
  it('a user cannot file one in another name, set status, or change a request', async () => {
    await expect(q(U.ana, `insert into public.takedown_requests (requester_id, requester_name, reason) values ($1, 'x', 'y')`, [U.cai]))
      .rejects.toThrow(RLS);
    await expect(q(U.ana, `insert into public.takedown_requests (requester_id, requester_name, reason, status) values ($1, 'x', 'y', 'removed')`, [U.ana]))
      .rejects.toThrow(DENIED);
    expect((await q(U.dev, `update public.takedown_requests set reason = 'edited'`)).affectedRows).toBe(0);
  });
  it('due dates default to 24 hours (acknowledge) and 7 days (resolve), as the app and IT Rules say', async () => {
    await q(U.ana, `insert into public.takedown_requests (requester_id, requester_name, reason) values ($1, 'Ana', 'test')`, [U.ana]);
    await q(U.ana, `insert into public.grievances (user_id, body) values ($1, 'x')`, [U.ana]);
    const r = await q(U.ana, `select (ack_due_at - created_at) = interval '24 hours' as ack,
      (resolve_due_at - created_at) = interval '7 days' as res from public.takedown_requests`);
    expect(r.rows).toEqual([{ ack: true, res: true }]);
    const g = await q(U.ana, `select (ack_due_at - created_at) = interval '24 hours' as ack,
      (resolve_due_at - created_at) = interval '7 days' as res from public.grievances`);
    expect(g.rows.length).toBeGreaterThan(0);
    expect(g.rows.every((x) => x.ack && x.res)).toBe(true);
  });
  it('a grievance is written by its author only', async () => {
    await expect(q(U.ana, `insert into public.grievances (user_id, body) values ($1, 'x')`, [U.cai])).rejects.toThrow(RLS);
    expect((await q(U.cai, `update public.grievances set status = 'closed'`)).affectedRows).toBe(0);
  });
});

describe('consent records', () => {
  it('are visible to their owner and admins, append-only', async () => {
    expect((await q(U.ana, 'select 1 from public.consents')).rows.length).toBe(2);
    expect((await q(U.cai, 'select 1 from public.consents')).rows).toEqual([]);
    expect((await q(U.eli, 'select 1 from public.consents', [], { admin: true })).rows.length).toBe(2);
    await expect(q(U.ana, `update public.consents set granted = false`)).rejects.toThrow(DENIED);
    await expect(q(U.ana, `delete from public.consents`)).rejects.toThrow(DENIED);
  });
  it('CC BY opt-in is per file and only for your own file', async () => {
    const ins = `insert into public.consents (user_id, kind, file_id) values ($1, 'cc_by_file', $2)`;
    expect((await q(U.ana, ins, [U.ana, F(1)])).affectedRows).toBe(1);
    await expect(q(U.ana, ins, [U.ana, F(2)])).rejects.toThrow(RLS);
  });
});

describe('profiles, classes, joining', () => {
  it('profiles are limited to your own college, and only yours is writable', async () => {
    expect(ids(await q(U.ana, 'select id from public.profiles'))).toEqual([U.ana, U.ben, U.cai].sort());
    expect((await q(U.ana, `update public.profiles set display_name = 'x' where id = $1`, [U.ben])).affectedRows).toBe(0);
    expect((await q(U.ana, `update public.profiles set display_name = 'Ana E.' where id = $1`, [U.ana])).affectedRows).toBe(1);
  });
  it('join codes are readable by members of that class only', async () => {
    expect((await q(U.ben, 'select code from public.class_join_codes')).rows).toEqual([{ code: 'LITA0001' }]);
    expect((await q(U.ana, 'select code from public.class_join_codes')).rows).toEqual([{ code: 'LITA0001' }]);
    expect((await q(U.dev, 'select code from public.class_join_codes')).rows).toEqual([{ code: 'NCEA0003' }]);
  });
  it('join_class sets the college, refuses another college and a bad code, and is closed to anon', async () => {
    const fresh = 'a0000000-0000-4000-8000-0000000000b1';
    await db.query(`insert into auth.users (id, email) values ($1, 'new@example.test')`, [fresh]);
    await db.query(`insert into public.consents (user_id, kind, terms_version) values ($1, 'terms', '2026-12-draft-1'), ($1, 'age_18', null)`, [fresh]);
    expect((await q(fresh, `select public.join_class('LITB0002') as c`)).rows[0].c).toBe(C(2));
    expect((await q(fresh, 'select college_id from public.profiles where id = $1', [fresh])).rows[0].college_id)
      .toBe('20000000-0000-4000-8000-000000000001');
    await expect(q(fresh, `select public.join_class('NCEA0003')`)).rejects.toThrow(/different college/);
    expect((await q(fresh, `select public.join_class('nope') as c`)).rows[0].c).toBeNull();
    await expect(q(null, `select public.join_class('LITA0001')`)).rejects.toThrow(DENIED);
    await expect(q(U.ana, `insert into public.class_members (class_id, user_id, role) values ($1, $2, 'rep')`, [C(2), U.ana]))
      .rejects.toThrow(DENIED);
  });
});

describe('storage policies', () => {
  beforeAll(async () => {
    await db.exec(`
      update public.files set storage_path = 'a0000000-0000-4000-8000-0000000000a1/f1.pdf' where id = '${F(1)}';
      update public.files set storage_path = 'a0000000-0000-4000-8000-0000000000a4/f3.pdf' where id = '${F(3)}';
      insert into storage.objects (bucket_id, name) values
        ('notes', 'a0000000-0000-4000-8000-0000000000a1/f1.pdf'),
        ('notes', 'a0000000-0000-4000-8000-0000000000a4/f3.pdf'),
        ('previews', '${F(1)}/1.webp');`);
  });
  const objs = async (uid) => (await q(uid, "select bucket_id || ':' || name as n from storage.objects")).rows.map((r) => r.n.split('/').pop());
  it('a reader can fetch an object only if they can see its file row', async () => {
    expect(await objs(U.ana)).toEqual(expect.arrayContaining(['f1.pdf', 'f3.pdf', '1.webp']));
    expect(await objs(U.dev)).toEqual(['f3.pdf']);
    expect(await objs(null)).toEqual([]);
  });
  it('uploads go into your own folder only, previews are worker-only', async () => {
    const ins = (uid, bucket, name) => q(uid, `insert into storage.objects (bucket_id, name) values ($1, $2)`, [bucket, name]);
    expect((await ins(U.ana, 'notes', `${U.ana}/new.pdf`)).affectedRows).toBe(1);
    await expect(ins(U.ana, 'notes', `${U.cai}/new.pdf`)).rejects.toThrow(RLS);
    await expect(ins(U.ana, 'previews', `${F(1)}/9.webp`)).rejects.toThrow(RLS);
  });
  it('buckets are private and limited by type and size', async () => {
    const r = await db.query(`select id, public, file_size_limit::int as lim, allowed_mime_types from storage.buckets order by id`);
    expect(r.rows[0]).toMatchObject({ id: 'notes', public: false, lim: 157286400, allowed_mime_types: ['application/pdf'] });
    expect(r.rows[1]).toMatchObject({ id: 'previews', public: false });
  });
});

describe('API role privileges', () => {
  it('anon cannot call account or admin functions', async () => {
    await expect(q(null, 'select public.erase_account_data($1)', [U.ana])).rejects.toThrow(DENIED);
    await expect(q(U.ana, 'select public.erase_account_data($1)', [U.ana])).rejects.toThrow(DENIED);
    await expect(q(null, `select public.admin_resolve_takedown('b0000000-0000-4000-8000-000000000001', true)`)).rejects.toThrow(DENIED);
  });
  it('reference data is read-only for everyone', async () => {
    await expect(q(U.ana, `insert into public.topic_keys (key, name) values ('x', 'x')`)).rejects.toThrow(DENIED);
    expect((await q(null, 'select 1 from public.universities')).rows.length).toBe(2);
  });
  it('the table of pending storage deletions is closed to users', async () => {
    await expect(q(U.ana, 'select * from public.pending_storage_deletions')).rejects.toThrow(DENIED);
  });
  it.skip('pgmq: queue exists and a file insert enqueues a job (PGlite has no pgmq; run against a real Supabase database)', () => {});
});
