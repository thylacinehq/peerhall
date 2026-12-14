// Second hardening pass (migrations 20261213000001-5): vote tenure, who confirmed, global peek ceiling and cleanup,
// group membership, function privileges. The deletion queue is tested in mutating.test.js.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, C } from './setup.js';

const DENIED = /permission denied/i;
const RLS = /row-level security|violates row-level/i;
const DAA = '40000000-0000-4000-8000-000000000001';
const TERMS = '2026-12-draft-1';
const D = (day) => `2026-12-${day}T00:00:00+05:30`;
const mk = (db) => (user, sql, params = [], opts) => as(db, user, (d) => d.query(sql, params), opts);

let n = 0;
const uid = () => `a0000000-0000-4000-8000-0000000001${(0x10 + ++n).toString(16)}`;
async function member(db, { ageHours = 24 * 10, name } = {}) {
  const id = uid();
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@example.test`]);
  await db.query(`insert into public.consents (user_id, kind, terms_version) values ($1, 'terms', $2), ($1, 'age_18', null)`, [id, TERMS]);
  await as(db, id, (d) => d.query(`select public.join_class('LITA0001')`));
  await db.query(`update public.class_members set joined_at = now() - make_interval(hours => $2) where user_id = $1`, [id, ageHours]);
  if (name) await db.query(`update public.profiles set display_name = $2 where id = $1`, [id, name]);
  return id;
}

describe('confirmations and flags: votes of members under 72 hours do not count', () => {
  let db, q, old1, old2, fresh1, fresh2, fresh3;
  const post = (user, o = {}) => q(user,
    `select * from public.post_or_merge($1, 'assignment', 'DAA assignment 2', $2, $3::timestamptz, true, false, $4, 'paste')`,
    [C(1), o.text ?? 'DAA assignment 2 is due on 20 Dec, submit in the lab', o.due === undefined ? D(20) : o.due, DAA]);
  beforeAll(async () => {
    db = await makeDb(); q = mk(db);
    old1 = await member(db, { name: 'Anu' }); old2 = await member(db, { name: 'Rahul' });
    fresh1 = await member(db, { ageHours: 2, name: 'Newbie One' });
    fresh2 = await member(db, { ageHours: 71, name: 'Newbie Two' });
    fresh3 = await member(db, { ageHours: 5 });
  });

  it('the tenure is one constant: 72 hours', async () => {
    expect((await db.query(`select (extract(epoch from private.vote_tenure()) / 3600)::int as h`)).rows[0].h).toBe(72);
  });
  it('the creating post counts even from a brand-new member', async () => {
    const it0 = (await post(fresh1, { text: 'Quiz moved to Monday, bring ID cards to the hall', due: null })).rows[0];
    expect(it0.seen_via).toBe(1);
  });
  it('newcomers confirming do not raise seen_via or check the date; they are recorded', async () => {
    const it0 = (await post(old1)).rows[0];
    expect(it0).toMatchObject({ seen_via: 1, date_state: 'inferred' });
    for (const f of [fresh1, fresh2, fresh3]) await q(f, `select public.confirm_item($1)`, [it0.id]);
    const after = (await q(old1, `select seen_via, date_state from public.class_items where id = $1`, [it0.id])).rows[0];
    expect(after).toEqual({ seen_via: 1, date_state: 'inferred' });
    expect((await db.query(`select count(*)::int c from public.item_sightings where item_id = $1 and kind = 'confirm'`, [it0.id])).rows[0].c).toBe(3);
    // an established member does count, and checks the date
    await q(old2, `select public.confirm_item($1)`, [it0.id]);
    expect((await q(old1, `select seen_via, date_state from public.class_items where id = $1`, [it0.id])).rows[0])
      .toEqual({ seen_via: 2, date_state: 'checked' });
  });
  it('a newcomer posting the same thing again (a merge) does not count either; a newcomer correction does not win', async () => {
    const it0 = (await post(old1, { text: 'Lab 4 record is due 22 Dec in the DAA lab', due: D(22) })).rows[0];
    const merged = (await post(fresh1, { text: 'Lab 4 record is due 22 Dec in the DAA lab', due: D(22) })).rows[0];
    expect(merged.id).toBe(it0.id);
    expect(merged.seen_via).toBe(1);
    await q(fresh2, `select public.correct_item($1, null, $2::timestamptz, true, null)`, [it0.id, D(25)]);
    expect((await q(old1, `select due from public.class_items where id = $1`, [it0.id])).rows[0].due.toISOString())
      .toBe(new Date(D(22)).toISOString());
  });
  it('flags from newcomers are stored but cannot hide a real notice; three established flags still can', async () => {
    const it0 = (await post(old1, { text: 'Placement talk on Thursday, all final years attend', due: D(18) })).rows[0];
    for (const f of [fresh1, fresh2, fresh3]) await q(f, `select public.flag_item($1, 'fake')`, [it0.id]);
    expect((await db.query(`select count(*)::int c from public.item_flags where item_id = $1`, [it0.id])).rows[0].c).toBe(3);
    expect((await q(old2, `select hidden_at, flag_count from public.class_items where id = $1`, [it0.id])).rows).toEqual([{ hidden_at: null, flag_count: 0 }]);
    const olds = [await member(db), await member(db), await member(db)];
    for (const o of olds) await q(o, `select public.flag_item($1)`, [it0.id]);
    expect((await q(old2, `select 1 from public.class_items where id = $1`, [it0.id])).rows).toEqual([]); // hidden
  });
  it('a vote counts once its voter passes 72 hours (on the next recompute)', async () => {
    const it0 = (await post(old1, { text: 'Viva schedule is on the board outside the lab', due: D(19) })).rows[0];
    await q(fresh2, `select public.confirm_item($1)`, [it0.id]);
    expect((await q(old1, `select seen_via from public.class_items where id = $1`, [it0.id])).rows[0].seen_via).toBe(1);
    await db.query(`update public.class_members set joined_at = now() - interval '73 hours' where user_id = $1`, [fresh2]);
    await q(fresh2, `select public.confirm_item($1)`, [it0.id]);
    expect((await q(old1, `select seen_via from public.class_items where id = $1`, [it0.id])).rows[0].seen_via).toBe(2);
  });
  it('item_confirmers names the people, flags newcomers, hides ids, and is for members only', async () => {
    const it0 = (await post(old1, { text: 'Seminar slot list goes up on Friday morning', due: D(21) })).rows[0];
    await q(old2, `select public.confirm_item($1)`, [it0.id]);
    await q(fresh1, `select public.confirm_item($1)`, [it0.id]);
    await q(fresh3, `select public.confirm_item($1)`, [it0.id]);
    const r = (await q(old1, `select * from public.item_confirmers($1)`, [it0.id])).rows;
    expect(r.map((x) => x.display_name)).toEqual(['Anu', 'Rahul', 'Newbie One', 'A classmate']);
    expect(r.map((x) => x.counts)).toEqual([true, true, false, false]);
    expect(r.map((x) => x.new_member)).toEqual([false, false, true, true]);
    expect(Object.keys(r[0]).sort()).toEqual(['at', 'counts', 'display_name', 'kind', 'new_member']);
    await expect(q(U.cai, `select * from public.item_confirmers($1)`, [it0.id])).rejects.toThrow(/not a member/);
    await expect(q(null, `select * from public.item_confirmers($1)`, [it0.id])).rejects.toThrow(DENIED);
  });
});

describe('rate limiting: global peek ceiling and cleanup', () => {
  let db, q;
  beforeAll(async () => { db = await makeDb(); q = mk(db); });
  const asIp = async (ip, code) => {
    await db.query(`select set_config('request.headers', $1, false)`, [JSON.stringify({ 'x-forwarded-for': ip })]);
    return q(null, `select * from public.peek_class($1)`, [code]);
  };

  it('misses from forged, ever-changing addresses still hit one global ceiling (300 per 10 minutes)', async () => {
    // 300 misses, each from a fresh "address": no per-address limit ever trips
    await db.exec(`insert into private.rate_events (bucket, key) select 'peek_miss_all', 'global' from generate_series(1, 299)`);
    await asIp('1.1.1.1', 'miss-a');            // the 300th miss is recorded
    await expect(asIp('2.2.2.2', 'LITA0001')).rejects.toThrow(/too many attempts/); // even a right code, from a new address
    await db.query(`select set_config('request.headers', '', false)`);
  });
  it('the ceiling drains with the window', async () => {
    await db.exec(`update private.rate_events set at = now() - interval '11 minutes' where bucket = 'peek_miss_all'`);
    expect((await asIp('3.3.3.3', 'LITA0001')).rows.length).toBe(1);
    await db.query(`select set_config('request.headers', '', false)`);
  });
  it('cleanup removes rate events older than a day (never younger) and finished queue rows older than 30 days', async () => {
    await db.exec(`
      insert into private.rate_events (bucket, key, at) values ('x', 'old', now() - interval '2 days'), ('x', 'new', now() - interval '2 hours');
      insert into public.pending_storage_deletions (bucket, path, done_at) values
        ('notes', 'done-old', now() - interval '40 days'), ('notes', 'done-new', now() - interval '1 day'), ('notes', 'open', null);`);
    const del = (await db.query(`select public.run_maintenance() as n`)).rows[0].n;
    expect(Number(del)).toBeGreaterThanOrEqual(2);
    expect((await db.query(`select key from private.rate_events where bucket = 'x'`)).rows).toEqual([{ key: 'new' }]);
    expect((await db.query(`select path from public.pending_storage_deletions order by path`)).rows.map((r) => r.path))
      .toEqual(['done-new', 'open']);
  });
  it('cleanup is not callable by clients', async () => {
    await expect(q(null, `select public.run_maintenance()`)).rejects.toThrow(DENIED);
    await expect(q(U.ana, `select public.run_maintenance()`)).rejects.toThrow(DENIED);
    await expect(q(U.ana, `select private.cleanup_rate_events()`)).rejects.toThrow(DENIED);
  });
});

describe('groups: only people who share a class, or who accept', () => {
  let db, q;
  const G = 'd0000000-0000-4000-8000-0000000000e1';
  beforeAll(async () => {
    db = await makeDb(); q = mk(db);
    await db.exec(`insert into public.conversations (id, kind, name, created_by) values ('${G}', 'group', 'new circle', '${U.ana}');
      insert into public.conversation_members (conversation_id, user_id) values ('${G}', '${U.ana}')`);
  });
  const members = async () => (await db.query(`select user_id from public.conversation_members where conversation_id = '${G}'`)).rows.map((r) => r.user_id);

  it('a creator cannot insert a stranger directly', async () => {
    await expect(q(U.ana, `insert into public.conversation_members (conversation_id, user_id) values ($1, $2)`, [G, U.dev])).rejects.toThrow(RLS);
    await expect(q(U.ana, `insert into public.conversation_members (conversation_id, user_id) values ($1, $2)`, [G, U.gus])).rejects.toThrow(RLS);
  });
  it('a classmate can be inserted', async () => {
    expect((await q(U.ana, `insert into public.conversation_members (conversation_id, user_id) values ($1, $2)`, [G, U.ben])).affectedRows).toBe(1);
  });
  it('add_to_group adds a classmate and only invites a stranger', async () => {
    expect((await q(U.ana, `select public.add_to_group($1, $2) as r`, [G, U.ben])).rows[0].r).toBe('added');
    expect((await q(U.ana, `select public.add_to_group($1, $2) as r`, [G, U.dev])).rows[0].r).toBe('invited');
    expect(await members()).not.toContain(U.dev);
  });
  it('a non-creator cannot add or invite; anon cannot call', async () => {
    await expect(q(U.ben, `select public.add_to_group($1, $2)`, [G, U.cai])).rejects.toThrow(/creator/);
    await expect(q(null, `select public.add_to_group($1, $2)`, [G, U.cai])).rejects.toThrow(DENIED);
  });
  it('the invitee sees the invite, and joins only by accepting; nobody else can accept for them', async () => {
    expect((await q(U.dev, `select conversation_id from public.conversation_invites`)).rows).toEqual([{ conversation_id: G }]);
    expect((await q(U.gus, `select * from public.conversation_invites`)).rows).toEqual([]);
    await expect(q(U.gus, `select public.accept_group_invite($1)`, [G])).rejects.toThrow(/no invite/);
    await q(U.dev, `select public.accept_group_invite($1)`, [G]);
    expect(await members()).toContain(U.dev);
    expect((await q(U.dev, `select * from public.conversation_invites`)).rows).toEqual([]);
  });
  it('a suspended person cannot be added', async () => {
    await db.exec(`update public.profiles set status = 'suspended' where id = '${U.ben}'`);
    await expect(q(U.ana, `select public.add_to_group($1, $2)`, [G, U.ben])).rejects.toThrow(/no such person/);
    await db.exec(`update public.profiles set status = 'active' where id = '${U.ben}'`);
  });
});

describe('function privileges', () => {
  let db;
  beforeAll(async () => { db = await makeDb(); });
  const ANON_ALLOWED = ['note_age_refusal', 'pages_for_topic_key', 'peek_class', 'search_all'];

  it('anon can execute exactly the allowlisted functions in public', async () => {
    const r = await db.query(`
      select p.proname, p.oid::regprocedure::text as sig
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
         and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
       order by 1`);
    expect([...new Set(r.rows.map((x) => x.proname))]).toEqual(ANON_ALLOWED);
  });
  it('PUBLIC holds no EXECUTE on any function in public', async () => {
    const r = await db.query(`
      select p.oid::regprocedure::text as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                               where a.grantee = 0 and a.privilege_type = 'EXECUTE')`);
    expect(r.rows).toEqual([]);
  });
  it('a function added later is not executable by anon or authenticated until granted', async () => {
    await db.exec(`create function public.forgotten_revoke() returns int language sql as $$ select 1 $$`);
    const r = await db.query(`select has_function_privilege('anon', 'public.forgotten_revoke()', 'execute') a,
                                     has_function_privilege('authenticated', 'public.forgotten_revoke()', 'execute') u`);
    expect(r.rows[0]).toEqual({ a: false, u: false });
    await db.exec(`drop function public.forgotten_revoke()`);
  });
  it('signed-in users keep what they had', async () => {
    const q = mk(db);
    expect((await q(U.ana, `select * from public.peek_class('LITA0001')`)).rows.length).toBe(1);
    expect((await q(U.ana, `select count(*)::int c from public.class_items`)).rows[0].c).toBe(0);
  });
  it('the account-erase entry point is service-role only', async () => {
    const r = await db.query(`select has_function_privilege('service_role', 'public.erase_account_data(uuid, boolean)', 'execute') s,
      has_function_privilege('authenticated', 'public.erase_account_data(uuid, boolean)', 'execute') a,
      has_function_privilege('anon', 'public.erase_account_data(uuid, boolean)', 'execute') n`);
    expect(r.rows[0]).toEqual({ s: true, a: false, n: false });
  });
});
