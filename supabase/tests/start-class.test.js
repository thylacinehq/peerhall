// Start your class: normalised division, region defaults, duplicate check, unconfirmed colleges, join requests.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as } from './setup.js';

const DENIED = /permission denied/i;
const LIT = '20000000-0000-4000-8000-000000000001';
const NCE = '20000000-0000-4000-8000-000000000002';
const CSE = '30000000-0000-4000-8000-000000000001';
const KTU = '10000000-0000-4000-8000-000000000001';
const ESU = '10000000-0000-4000-8000-000000000002';
const TERMS = '2026-12-draft-1';

let n = 0;
const uid = () => `a0000000-0000-4000-8000-0000000001${(0x10 + ++n).toString(16)}`;
async function fresh(db, { consent = true, name = '' } = {}) {
  const id = uid();
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@example.test`]);
  if (consent) await db.query(`insert into public.consents (user_id, kind, terms_version) values ($1, 'terms', $2), ($1, 'age_18', null)`, [id, TERMS]);
  if (name) await db.query(`update public.profiles set display_name = $2 where id = $1`, [id, name]);
  return id;
}
const mk = (db) => (user, sql, params = [], opts) => as(db, user, (d) => d.query(sql, params), opts);

describe('division wording', () => {
  let db;
  beforeAll(async () => { db = await makeDb(); });
  it.each([['b', 'B'], [' Division b ', 'B'], ['DIV. c', 'C'], ['sec   a1', 'A1'], ['', ''], ['b!!', 'B']])('%j -> %j', async (raw, want) => {
    expect((await db.query(`select private.norm_division($1) as d`, [raw])).rows[0].d).toBe(want);
  });
});

describe('create_class: region defaults and duplicates', () => {
  let db, q;
  beforeAll(async () => { db = await makeDb(); q = mk(db); });

  it('copies time zone and date order from the college (KTU: Asia/Kolkata, day first), normalising the division', async () => {
    const u = await fresh(db);
    const c = (await q(u, `select public.create_class($1, $2, 2, 'div b') as c`, [NCE, CSE])).rows[0].c;
    const r = (await q(u, `select division, timezone, date_order from public.classes where id = $1`, [c])).rows[0];
    expect(r).toEqual({ division: 'B', timezone: 'Asia/Kolkata', date_order: 'dmy' });
  });
  it('a college can override its university; a country with no data leaves the class NULL (the device decides)', async () => {
    const u = await fresh(db);
    const HPT = '20000000-0000-4000-8000-000000000003';
    const ESU_CS = '30000000-0000-4000-8000-000000000002';
    await db.exec(`update public.universities set country = 'ZZ', timezone = null, date_order = null where id = '${ESU}'`);
    const c = (await q(u, `select public.create_class($1, $2, 1, '') as c`, [HPT, ESU_CS])).rows[0].c;
    expect((await q(u, `select timezone, date_order from public.classes where id = $1`, [c])).rows[0]).toEqual({ timezone: null, date_order: null });
    await db.exec(`update public.colleges set timezone = 'Pacific/Auckland', date_order = 'dmy' where id = '${HPT}'`);
    const u2 = await fresh(db);
    const c2 = (await q(u2, `select public.create_class($1, $2, 2, '') as c`, [HPT, ESU_CS])).rows[0].c;
    expect((await q(u2, `select timezone, date_order from public.classes where id = $1`, [c2])).rows[0]).toEqual({ timezone: 'Pacific/Auckland', date_order: 'dmy' });
  });
  it('class_exists answers yes or no only, matching the normalised division', async () => {
    const u = await fresh(db);
    expect((await q(u, `select public.class_exists($1, $2, 5, ' a ') as e`, [LIT, CSE])).rows[0].e).toBe(true);
    expect((await q(u, `select public.class_exists($1, $2, 5, 'Z') as e`, [LIT, CSE])).rows[0].e).toBe(false);
    expect((await q(u, `select public.class_exists($1, $2, 6, 'A') as e`, [LIT, CSE])).rows[0].e).toBe(false);
    await expect(q(null, `select public.class_exists($1, $2, 5, 'A')`, [LIT, CSE])).rejects.toThrow(DENIED);
  });
  it('a duplicate in different spelling is still a duplicate and reveals no code', async () => {
    const u = await fresh(db);
    await expect(q(u, `select public.create_class($1, $2, 5, 'division a')`, [LIT, CSE])).rejects.toThrow(/already exists/);
    expect((await q(u, `select code from public.class_join_codes`)).rows).toEqual([]);
  });
});

describe('propose_college', () => {
  let db, q;
  beforeAll(async () => { db = await makeDb(); q = mk(db); });

  it('adds an unconfirmed college that can start a class at once, plus a proposal row for staff', async () => {
    const u = await fresh(db);
    const id = (await q(u, `select public.propose_college($1, '  New   Hills College ', 'Hilltown') as id`, [KTU])).rows[0].id;
    const col = (await db.query(`select name, confirmed, proposed_by, city from public.colleges where id = $1`, [id])).rows[0];
    expect(col).toEqual({ name: 'New Hills College', confirmed: false, proposed_by: u, city: 'Hilltown' });
    const prop = (await q(u, `select kind, target_id, status, payload from public.proposals where proposer_id = $1`, [u])).rows;
    expect(prop.length).toBe(1);
    expect(prop[0]).toMatchObject({ kind: 'institution', target_id: KTU, status: 'pending' });
    expect(prop[0].payload).toMatchObject({ level: 'college', name: 'New Hills College' });
    const c = (await q(u, `select public.create_class($1, $2, 1, 'A') as c`, [id, CSE])).rows[0].c;
    expect(c).toBeTruthy();
    // the same name returns the same college, not a second one
    const again = (await q(await fresh(db), `select public.propose_college($1, 'new hills college') as id`, [KTU])).rows[0].id;
    expect(again).toBe(id);
  });
  it('refuses no consent, anon, a bad name, an unknown university; is limited to 5 new colleges a day', async () => {
    const no = await fresh(db, { consent: false });
    await expect(q(no, `select public.propose_college($1, 'Some College')`, [KTU])).rejects.toThrow(/accept the terms/);
    await expect(q(null, `select public.propose_college($1, 'Some College')`, [KTU])).rejects.toThrow(DENIED);
    const u = await fresh(db);
    await expect(q(u, `select public.propose_college($1, 'ab')`, [KTU])).rejects.toThrow(/3 to 120/);
    await expect(q(u, `select public.propose_college('99999999-0000-4000-8000-000000000000', 'Some College')`)).rejects.toThrow(/no such university/);
    for (let i = 0; i < 5; i++) await q(u, `select public.propose_college($1, $2)`, [KTU, `Limit College ${i}`]);
    await expect(q(u, `select public.propose_college($1, 'Limit College 6')`, [KTU])).rejects.toThrow(/too many/);
  });
  it('a student cannot write colleges or the confirmed flag directly', async () => {
    const u = await fresh(db);
    await expect(q(u, `insert into public.colleges (university_id, name, short) values ($1, 'x', 'x')`, [KTU])).rejects.toThrow(DENIED);
    await expect(q(u, `update public.colleges set confirmed = true`)).rejects.toThrow(DENIED);
  });
});

describe('join_requests', () => {
  let db, q, host, other, asker;
  beforeAll(async () => {
    db = await makeDb(); q = mk(db);
    // host creates a class; other creates a different one
    host = await fresh(db, { name: 'Host' });
    await q(host, `select public.create_class($1, $2, 7, 'Q')`, [LIT, CSE]);
    other = await fresh(db, { name: 'Other' });
    await q(other, `select public.create_class($1, $2, 7, 'R')`, [LIT, CSE]);
    asker = await fresh(db, { name: 'Asker' });
  });
  const classOf = async (u) => (await q(u, `select class_id from public.class_members where user_id = $1`, [u])).rows[0].class_id;

  it('request_to_join returns null (and nothing visible) when no class matches', async () => {
    expect((await q(asker, `select public.request_to_join($1, $2, 8, 'Z') as r`, [LIT, CSE])).rows[0].r).toBeNull();
    expect((await q(asker, `select count(*)::int as n from public.join_requests`)).rows[0].n).toBe(0);
  });
  it('the requester sees only their own request; members see the requests for their own class only', async () => {
    const id = (await q(asker, `select public.request_to_join($1, $2, 7, ' q ') as r`, [LIT, CSE])).rows[0].r;
    expect(id).toBeTruthy();
    expect((await q(asker, `select id from public.join_requests`)).rows).toEqual([{ id }]);
    expect((await q(host, `select id from public.join_requests`)).rows).toEqual([{ id }]);
    expect((await q(other, `select id from public.join_requests`)).rows).toEqual([]);
    const stranger = await fresh(db);
    expect((await q(stranger, `select id from public.join_requests`)).rows).toEqual([]);
    expect((await q(host, `select requester_name from public.my_class_join_requests()`)).rows).toEqual([{ requester_name: 'Asker' }]);
    expect((await q(other, `select * from public.my_class_join_requests()`)).rows).toEqual([]);
    // asking again returns the same open request and costs nothing
    expect((await q(asker, `select public.request_to_join($1, $2, 7, 'Q') as r`, [LIT, CSE])).rows[0].r).toBe(id);
    // asking did not make the asker a member
    expect((await q(asker, `select count(*)::int as n from public.class_members where user_id = $1`, [asker])).rows[0].n).toBe(0);
  });
  it('nobody writes join_requests directly', async () => {
    const cls = await classOf(host);
    await expect(q(asker, `insert into public.join_requests (class_id, requester_id) values ($1, $2)`, [cls, asker])).rejects.toThrow(DENIED);
    await expect(q(asker, `update public.join_requests set status = 'approved'`)).rejects.toThrow(DENIED);
    await expect(q(host, `delete from public.join_requests`)).rejects.toThrow(DENIED);
  });
  it('a non-member, a member of another class and the requester cannot approve or deny', async () => {
    const { id } = (await q(host, `select id from public.join_requests`)).rows[0];
    const stranger = await fresh(db);
    for (const who of [stranger, other, asker]) {
      await expect(q(who, `select public.approve_join_request($1)`, [id])).rejects.toThrow(/only someone already in this class/);
      await expect(q(who, `select public.deny_join_request($1)`, [id])).rejects.toThrow(/only someone already in this class/);
    }
    await expect(q(null, `select public.approve_join_request($1)`, [id])).rejects.toThrow(DENIED);
  });
  it('one approval from any member admits the requester, and sets their college if they had none', async () => {
    const { id } = (await q(host, `select id from public.join_requests`)).rows[0];
    const classmate = await fresh(db);
    await q(classmate, `select public.request_to_join($1, $2, 7, 'Q')`, [LIT, CSE]);
    await q(host, `select public.approve_join_request($1)`, [id]);
    expect((await q(asker, `select count(*)::int as n from public.class_members where user_id = $1`, [asker])).rows[0].n).toBe(1);
    expect((await q(asker, `select college_id from public.profiles where id = $1`, [asker])).rows[0].college_id).toBe(LIT);
    expect((await q(asker, `select status from public.join_requests where requester_id = $1`, [asker])).rows).toEqual([{ status: 'approved' }]);
    // the new member can now decide the next one: anyone in the class, no gatekeeper
    const { id: id2 } = (await q(asker, `select id from public.join_requests where requester_id = $1`, [classmate])).rows[0];
    await q(asker, `select public.deny_join_request($1)`, [id2]);
    expect((await q(classmate, `select status from public.join_requests`)).rows).toEqual([{ status: 'denied' }]);
    expect((await q(classmate, `select count(*)::int as n from public.class_members where user_id = $1`, [classmate])).rows[0].n).toBe(0);
  });
  it('limits a person to 3 requests a day, and refuses a college that is not theirs', async () => {
    const u = await fresh(db);
    for (let i = 0; i < 3; i++) {
      const id = (await q(u, `select public.request_to_join($1, $2, 7, 'Q') as r`, [LIT, CSE])).rows[0].r;
      await q(host, `select public.deny_join_request($1)`, [id]);
    }
    await expect(q(u, `select public.request_to_join($1, $2, 7, 'Q')`, [LIT, CSE])).rejects.toThrow(/too many/);
    const home = await fresh(db);
    await db.query(`update public.profiles set college_id = $2 where id = $1`, [home, NCE]);
    await expect(q(home, `select public.request_to_join($1, $2, 7, 'Q')`, [LIT, CSE])).rejects.toThrow(/not the one on your account/);
  });
  it('requires consent and a sign-in', async () => {
    const no = await fresh(db, { consent: false });
    await expect(q(no, `select public.request_to_join($1, $2, 7, 'Q')`, [LIT, CSE])).rejects.toThrow(/accept the terms/);
    await expect(q(null, `select public.request_to_join($1, $2, 7, 'Q')`, [LIT, CSE])).rejects.toThrow(DENIED);
  });
});
