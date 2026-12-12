// Invites, class creation, posting and merging, flags, timetable history, suspension, consent evidence.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, C, F } from './setup.js';

const DENIED = /permission denied/i;
const LIT = '20000000-0000-4000-8000-000000000001';
const NCE = '20000000-0000-4000-8000-000000000002';
const CSE = '30000000-0000-4000-8000-000000000001';
const ESU_CS = '30000000-0000-4000-8000-000000000002';
const DAA = '40000000-0000-4000-8000-000000000001';
const TERMS = '2026-12-draft-1';
const D = (day) => `2026-12-${day}T00:00:00+05:30`;
const iso = (t) => new Date(t).toISOString();

let n = 0;
const uid = () => `a0000000-0000-4000-8000-0000000000${(0xc0 + ++n).toString(16)}`;

async function fresh(db, { consent = true, college = null } = {}) {
  const id = uid();
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@example.test`]);
  if (consent) await db.query(`insert into public.consents (user_id, kind, terms_version) values ($1, 'terms', $2), ($1, 'age_18', null)`, [id, TERMS]);
  if (college) await db.query(`update public.profiles set college_id = $2 where id = $1`, [id, college]);
  return id;
}
/** A signed-in, consenting person who joined class 1 (LIT A) with its code. */
async function member(db, code = 'LITA0001') {
  const id = await fresh(db);
  await as(db, id, (d) => d.query(`select public.join_class($1)`, [code]));
  // an established member: votes of anyone who joined under 72 hours ago do not count (see sybil.test.js)
  await db.query(`update public.class_members set joined_at = now() - interval '10 days' where user_id = $1`, [id]);
  return id;
}
const mk = (db) => (user, sql, params = [], opts) => as(db, user, (d) => d.query(sql, params), opts);

describe('invites: peek, join, rotate', () => {
  let db, q;
  beforeAll(async () => { db = await makeDb(); q = mk(db); });

  it('peek_class works signed out and returns only the recognisable facts', async () => {
    const r = await q(null, `select * from public.peek_class('LITA0001')`);
    expect(r.rows).toEqual([{ institution: 'Lakeview Institute of Technology (fictional)', programme: 'B.Tech Computer Science',
      term_label: 'S5', group_name: 'A', member_count: 2 }]);
    expect(Object.keys(r.rows[0]).sort()).toEqual(['group_name', 'institution', 'member_count', 'programme', 'term_label']);
    expect((await q(null, `select * from public.peek_class('  litA0001 ')`)).rows.length).toBe(1);
  });
  it('peek_class on a bad or expired code returns nothing', async () => {
    expect((await q(null, `select * from public.peek_class('nope')`)).rows).toEqual([]);
    await db.exec(`update public.class_join_codes set expires_at = now() - interval '1 hour' where code = 'LITB0002'`);
    expect((await q(null, `select * from public.peek_class('LITB0002')`)).rows).toEqual([]);
    await db.exec(`update public.class_join_codes set expires_at = now() + interval '30 days' where code = 'LITB0002'`);
  });
  it('peek_class is rate limited per caller address: 20 misses, then it raises, other addresses are unaffected', async () => {
    const asIp = async (ip, code) => {
      await db.query(`select set_config('request.headers', $1, false)`, [JSON.stringify({ 'x-forwarded-for': `${ip}, 10.0.0.1` })]);
      return q(null, `select * from public.peek_class($1)`, [code]);
    };
    for (let i = 0; i < 20; i++) await asIp('9.9.9.9', `guess${i}`);
    await expect(asIp('9.9.9.9', 'LITA0001')).rejects.toThrow(/too many attempts/);
    expect((await asIp('8.8.8.8', 'LITA0001')).rows.length).toBe(1);
    await db.query(`select set_config('request.headers', '', false)`);
  });
  it('peek_class does not leak the class id, and the codes table is closed to anon', async () => {
    await expect(q(null, `select class_id from public.peek_class('LITA0001')`)).rejects.toThrow();
    await expect(q(null, `select * from public.class_join_codes`)).rejects.toThrow(DENIED);
  });

  it('join_class refuses a user without current consents, and a stale or withdrawn one', async () => {
    const none = await fresh(db, { consent: false });
    await expect(q(none, `select public.join_class('LITA0001')`)).rejects.toThrow(/accept the terms/);
    await db.query(`insert into public.consents (user_id, kind) values ($1, 'age_18')`, [none]);
    await expect(q(none, `select public.join_class('LITA0001')`)).rejects.toThrow(/accept the terms/);
    await db.query(`insert into public.consents (user_id, kind, terms_version) values ($1, 'terms', 'old-version')`, [none]);
    await expect(q(none, `select public.join_class('LITA0001')`)).rejects.toThrow(/accept the terms/);
    await db.query(`insert into public.consents (user_id, kind, terms_version) values ($1, 'terms', $2)`, [none, TERMS]);
    expect((await q(none, `select public.join_class('LITA0001') as c`)).rows[0].c).toBe(C(1));
    // withdrawing age_18 (a newer granted=false row) blocks the next class
    await db.query(`insert into public.consents (user_id, kind, granted) values ($1, 'age_18', false)`, [none]);
    await expect(q(none, `select public.join_class('LITB0002')`)).rejects.toThrow(/accept the terms/);
  });
  it('join_class counts misses: 10 an hour per user, then even a right code is refused; an expired code is a miss', async () => {
    const u = await fresh(db);
    for (let i = 0; i < 10; i++) expect((await q(u, `select public.join_class('bad${i}') as c`)).rows[0].c).toBeNull();
    await expect(q(u, `select public.join_class('LITA0001')`)).rejects.toThrow(/too many attempts/);
    const v = await fresh(db);
    await db.exec(`update public.class_join_codes set expires_at = now() - interval '1 second' where code = 'LITA0001'`);
    expect((await q(v, `select public.join_class('LITA0001') as c`)).rows[0].c).toBeNull();
    await db.exec(`update public.class_join_codes set expires_at = now() + interval '30 days' where code = 'LITA0001'`);
    expect((await q(v, `select public.join_class('LITA0001') as c`)).rows[0].c).toBe(C(1));
  });

  it('any member can rotate the code; the old one stops working; non-members and anon cannot', async () => {
    const r = await q(U.ana, `select public.rotate_invite_code($1) as code`, [C(1)]);
    const code = r.rows[0].code;
    expect(code).toMatch(/^[0-9a-f]{10}$/);
    const w = await fresh(db);
    expect((await q(w, `select public.join_class('LITA0001') as c`)).rows[0].c).toBeNull();
    expect((await q(w, `select public.join_class($1) as c`, [code.toUpperCase()])).rows[0].c).toBe(C(1));
    const row = (await q(U.ben, `select rotated_by, expires_at > now() + interval '29 days' as fresh from public.class_join_codes`)).rows[0];
    expect(row).toEqual({ rotated_by: U.ana, fresh: true });
    await expect(q(U.cai, `select public.rotate_invite_code($1)`, [C(1)])).rejects.toThrow(/not a member/);
    await expect(q(null, `select public.rotate_invite_code($1)`, [C(1)])).rejects.toThrow(DENIED);
  });
});

describe('create_class', () => {
  let db, q;
  beforeAll(async () => { db = await makeDb(); q = mk(db); });

  it('any consenting signed-in user starts a class: creator recorded, ordinary member, college set, code exists', async () => {
    const u = await fresh(db);
    const c = (await q(u, `select public.create_class($1, $2, 3, ' B ') as c`, [NCE, CSE])).rows[0].c;
    const cls = (await q(u, `select created_by, division, semester from public.classes where id = $1`, [c])).rows[0];
    expect(cls).toEqual({ created_by: u, division: 'B', semester: 3 });
    expect((await q(u, `select role from public.class_members where class_id = $1`, [c])).rows).toEqual([{ role: 'student' }]);
    expect((await q(u, `select college_id from public.profiles where id = $1`, [u])).rows[0].college_id).toBe(NCE);
    const code = (await q(u, `select code from public.class_join_codes where class_id = $1`, [c])).rows[0].code;
    expect((await q(null, `select member_count from public.peek_class($1)`, [code])).rows[0].member_count).toBe(1);
  });
  it('a duplicate (college, programme, term, division) fails and reveals nothing', async () => {
    const u = await fresh(db);
    await expect(q(u, `select public.create_class($1, $2, 5, 'A')`, [LIT, CSE])).rejects.toThrow(/already exists/);
    expect((await q(u, `select code from public.class_join_codes`)).rows).toEqual([]);
  });
  it('refuses a foreign programme, another college than yours, no consent, anon, bad input', async () => {
    const u = await fresh(db);
    await expect(q(u, `select public.create_class($1, $2, 3, 'A')`, [LIT, ESU_CS])).rejects.toThrow(/programme/);
    await expect(q(u, `select public.create_class($1, $2, 9, 'A')`, [LIT, CSE])).rejects.toThrow(/semester/);
    await expect(q(u, `select public.create_class($1, $2, 3, 'way too long')`, [LIT, CSE])).rejects.toThrow(/too long/);
    const home = await fresh(db, { college: NCE });
    await expect(q(home, `select public.create_class($1, $2, 4, 'A')`, [LIT, CSE])).rejects.toThrow(/not the one on your account/);
    const no = await fresh(db, { consent: false });
    await expect(q(no, `select public.create_class($1, $2, 4, 'A')`, [LIT, CSE])).rejects.toThrow(/accept the terms/);
    await expect(q(null, `select public.create_class($1, $2, 4, 'A')`, [LIT, CSE])).rejects.toThrow(DENIED);
  });
  it('is limited to 5 classes a day per user', async () => {
    const u = await fresh(db);
    for (let s = 1; s <= 5; s++) await q(u, `select public.create_class($1, $2, $3, 'Z')`, [LIT, CSE, s]);
    await expect(q(u, `select public.create_class($1, $2, 6, 'Z')`, [LIT, CSE])).rejects.toThrow(/too many attempts/);
  });
  it('report_class: anyone signed in files one; the reporter and admins read it, others do not', async () => {
    const outsider = await fresh(db);
    const id = (await q(outsider, `select public.report_class($1, 'squatting', 'Not the real rep') as id`, [C(1)])).rows[0].id;
    expect((await q(outsider, `select id from public.class_reports`)).rows).toEqual([{ id }]);
    expect((await q(U.ana, `select id from public.class_reports`)).rows).toEqual([]);
    expect((await q(U.eli, `select id from public.class_reports`, [], { admin: true })).rows.length).toBe(1);
    await expect(q(outsider, `select public.report_class($1, 'nonsense', 'x')`, [C(1)])).rejects.toThrow();
    await expect(q(null, `select public.report_class($1, 'abuse', 'x')`, [C(1)])).rejects.toThrow(DENIED);
    await expect(q(outsider, `insert into public.class_reports (class_id, kind, body) values ($1, 'abuse', 'x')`, [C(1)])).rejects.toThrow(DENIED);
  });
});

describe('posting and merging', () => {
  let db, q, a, b, c, outsider;
  const post = (user, o = {}) => q(user,
    `select * from public.post_or_merge($1, $2, $3, $4, $5::timestamptz, $6, $7, $8, $9)`,
    [o.cls ?? C(1), o.kind ?? 'assignment', o.title ?? 'DAA assignment 2', o.text ?? 'DAA assignment 2 is due on 20 Dec, submit in the lab',
     o.due === undefined ? D(20) : o.due, o.allDay ?? true, o.checked ?? false, o.subject === undefined ? DAA : o.subject, o.src ?? 'paste']);

  beforeAll(async () => {
    db = await makeDb(); q = mk(db);
    a = await member(db); b = await member(db); c = await member(db);
    outsider = U.cai; // LIT class B, not in class 1
  });

  it('a non-member cannot post or read; anon cannot call it; there is no direct insert', async () => {
    await expect(post(outsider)).rejects.toThrow(/not a member/);
    await expect(post(null)).rejects.toThrow(DENIED);
    await expect(q(a, `insert into public.class_items (class_id, kind, title, source_kind) values ($1, 'other', 'x', 'paste')`, [C(1)])).rejects.toThrow(DENIED);
    const r = (await post(a, { text: 'Only for class one: lab record by Friday please', due: null, title: 'Lab record' })).rows[0];
    expect((await q(outsider, `select id from public.class_items`)).rows).toEqual([]);
    expect((await q(outsider, `select id from public.item_sightings`)).rows).toEqual([]);
    expect((await q(b, `select id from public.class_items where id = $1`, [r.id])).rows.length).toBe(1);
  });
  it('posting creates an item seen by 1 with an inferred date; the same person posting again does not inflate it', async () => {
    const t = 'Series test 1 for DAA on 21 Dec, modules 1 and 2';
    const first = (await post(a, { text: t, kind: 'series-test', due: D(21), title: 'Series test 1' })).rows[0];
    expect(first).toMatchObject({ seen_via: 1, date_state: 'inferred', created_by: a, kind: 'series-test' });
    const again = (await post(a, { text: t.toUpperCase() + '!!', kind: 'series-test', due: D(21), title: 'Series test 1' })).rows[0];
    expect(again.id).toBe(first.id);
    expect(again.seen_via).toBe(1);
    expect((await db.query(`select count(*)::int as n from public.item_sightings where item_id = $1`, [first.id])).rows[0].n).toBe(1);
  });
  it('a second person posting the same text merges and counts; a third by kind+subject+day merges too', async () => {
    const t = 'Assignment on graph algorithms, hand in before Monday 22 Dec';
    const one = (await post(a, { text: t, due: D(22), title: 'Graph assignment' })).rows[0];
    const two = (await post(b, { text: '  ' + t.toLowerCase(), due: D(22), title: 'graph assignment' })).rows[0];
    expect(two.id).toBe(one.id);
    expect(two.seen_via).toBe(2);
    const three = (await post(c, { text: 'Reminder: DAA assignment due 22 December', due: D(22), title: 'DAA reminder' })).rows[0];
    expect(three.id).toBe(one.id);
    expect(three.seen_via).toBe(3);
    const sight = (await q(a, `select kind from public.item_sightings where item_id = $1 order by created_at`, [one.id])).rows;
    expect(sight.map((s) => s.kind)).toEqual(['post', 'merge', 'merge']);
  });
  it('different day, other subject, kind other, short text or no hash do not merge', async () => {
    const base = (await post(a, { text: 'Assignment 5 is due on 23 Dec, upload the PDF', due: D(23), title: 'A5' })).rows[0];
    expect((await post(b, { text: 'Different words entirely about Assignment 6', due: D(24), title: 'A6' })).rows[0].id).not.toBe(base.id);
    expect((await post(b, { text: 'Another notice, other subject, same day', due: D(23), subject: null, title: 'No subject' })).rows[0].id).not.toBe(base.id);
    const o1 = (await post(a, { kind: 'other', text: 'general note about the class trip plan', due: D(25), title: 'o1', subject: null })).rows[0];
    const o2 = (await post(b, { kind: 'other', text: 'second general note about trip logistics', due: D(25), title: 'o2', subject: null })).rows[0];
    expect(o2.id).not.toBe(o1.id);
    const s1 = (await post(a, { kind: 'other', text: 'ok', due: null, title: 's1' })).rows[0];
    const s2 = (await post(b, { kind: 'other', text: 'ok', due: null, title: 's2' })).rows[0];
    expect(s2.id).not.toBe(s1.id);
    const m1 = (await post(a, { kind: 'other', text: 'അറിയിപ്പ് ഒന്ന്', due: null, title: 'm1' })).rows[0];
    const m2 = (await post(b, { kind: 'other', text: 'അറിയിപ്പ് രണ്ട്', due: null, title: 'm2' })).rows[0];
    expect(m2.id).not.toBe(m1.id);
  });
  it('an inferred date stays not-sure until somebody checks it', async () => {
    const it0 = (await post(a, { text: 'Viva for DAA lab on 26 Dec, bring record book', kind: 'viva', due: D(26), title: 'Viva' })).rows[0];
    expect(it0.date_state).toBe('inferred');
    // a repeat by another person who did not check it does not confirm the date
    expect((await post(b, { text: 'Viva for DAA lab on 26 Dec, bring record book', kind: 'viva', due: D(26) })).rows[0].date_state).toBe('inferred');
    const confirmed = (await q(c, `select * from public.confirm_item($1)`, [it0.id])).rows[0];
    expect(confirmed).toMatchObject({ date_state: 'checked', seen_via: 3 });
    const checked = (await post(a, { text: 'Fee payment last date 28 Dec, pay at the office', kind: 'fee', due: D(28), checked: true, subject: null, title: 'Fee' })).rows[0];
    expect(checked.date_state).toBe('checked');
    const dateless = (await post(a, { text: 'No date anywhere in this particular notice text', due: null, title: 'dateless' })).rows[0];
    expect(dateless.date_state).toBe('none');
  });
  it('corrections: newest wins a tie, more distinct people win, one person has one vote, a corrected title applies', async () => {
    const first = (await post(a, { text: 'Exam timetable notice, DAA series test on 12 Jan', kind: 'series-test', due: D(30), title: 'DAA series test' })).rows[0];
    const fixed = (await q(b, `select * from public.correct_item($1, $2, $3::timestamptz, true)`, [first.id, 'DAA series test (corrected)', D(31)])).rows[0];
    expect(fixed).toMatchObject({ title: 'DAA series test (corrected)', date_state: 'checked' });
    expect(iso(fixed.due)).toBe(iso(D(31)));
    const agreed = (await q(c, `select * from public.confirm_item($1)`, [first.id])).rows[0];
    expect(iso(agreed.due)).toBe(iso(D(31)));
    // a flips back twice: still one vote, so 2 v 1 holds
    await q(a, `select * from public.correct_item($1, null, $2::timestamptz, true)`, [first.id, D(30)]);
    const held = (await q(a, `select * from public.correct_item($1, null, $2::timestamptz, true)`, [first.id, D(30)])).rows[0];
    expect(iso(held.due)).toBe(iso(D(31)));
    expect(held.seen_via).toBe(3);
    await expect(q(a, `select * from public.correct_item($1)`, [first.id])).rejects.toThrow(/nothing to correct/);
    await expect(q(outsider, `select * from public.correct_item($1, 'x')`, [first.id])).rejects.toThrow(/not a member/);
    // the history of who said what is kept
    expect((await q(a, `select count(*)::int as n from public.item_sightings where item_id = $1 and kind = 'correct'`, [first.id])).rows[0].n).toBe(3);
  });
  it('post_or_merge limits a user to 30 posts an hour', async () => {
    const spam = await member(db);
    for (let i = 0; i < 30; i++) await post(spam, { kind: 'other', text: `unique spam notice number ${i} about nothing`, due: null, title: `s${i}` });
    await expect(post(spam, { kind: 'other', text: 'unique spam notice number 31 about nothing', due: null, title: 's31' })).rejects.toThrow(/too many attempts/);
  });
  it('input is validated', async () => {
    await expect(post(a, { title: '   ' })).rejects.toThrow(/title/);
    await expect(post(a, { kind: 'nonsense', text: 'unknown kind of notice here' })).rejects.toThrow();
    await expect(post(a, { src: 'carrier-pigeon', text: 'unknown source of notice here' })).rejects.toThrow();
  });
});

describe('removing a wrong post', () => {
  let db, q, m;
  const post = (user, text) => q(user, `select * from public.post_or_merge($1, 'other', 'T', $2)`, [C(1), text]);
  const visible = async (user, id) => (await q(user, `select id from public.class_items where id = $1`, [id])).rows.length === 1;
  beforeAll(async () => {
    db = await makeDb(); q = mk(db);
    m = [];
    for (let i = 0; i < 8; i++) m.push(await member(db));
  });

  it('three distinct flags hide an item only its poster vouches for; the class, and the poster, lose sight of it', async () => {
    const it0 = (await post(m[0], 'A rumour that tomorrow is a holiday for everyone')).rows[0];
    await expect(q(m[0], `select public.flag_item($1)`, [it0.id])).rejects.toThrow(/retract/);
    await q(m[1], `select public.flag_item($1, 'wrong')`, [it0.id]);
    await q(m[1], `select public.flag_item($1, 'wrong')`, [it0.id]); // the same person again changes nothing
    await q(m[2], `select public.flag_item($1)`, [it0.id]);
    expect(await visible(m[3], it0.id)).toBe(true);
    await q(m[3], `select public.flag_item($1)`, [it0.id]);
    expect(await visible(m[3], it0.id)).toBe(false);
    expect(await visible(m[0], it0.id)).toBe(false);
    expect((await q(U.eli, `select flag_count, hidden_at is not null as h from public.class_items where id = $1`, [it0.id], { admin: true })).rows)
      .toEqual([{ flag_count: 3, h: true }]);
    expect((await q(m[1], `select * from public.item_flags`)).rows.length).toBe(1); // flags are private to the flagger
    await expect(q(U.cai, `select public.flag_item($1)`, [it0.id])).rejects.toThrow(/not a member/);
  });
  it('an item as many people vouch for as flag stays up; a hidden one recovers when vouching catches up', async () => {
    const text = 'Real notice: bring your ID cards to the exam hall';
    const it0 = (await post(m[0], text)).rows[0];
    await post(m[1], text);
    await post(m[2], text); // 3 people vouch
    for (const f of [3, 4, 5]) await q(m[f], `select public.flag_item($1)`, [it0.id]); // 3 flags, not more than 3 vouchers
    expect(await visible(m[0], it0.id)).toBe(true);
    await q(m[6], `select public.flag_item($1)`, [it0.id]); // 4 > 3
    expect(await visible(m[0], it0.id)).toBe(false);
    await q(m[7], `select * from public.confirm_item($1)`, [it0.id]); // 4 vouch, 4 flags: back
    expect(await visible(m[0], it0.id)).toBe(true);
  });
  it('retract: a sole poster removes it for good; with other people it only withdraws their own sighting', async () => {
    const text = 'My mistake, this notice should never have been posted';
    const solo = (await post(m[0], text)).rows[0];
    await expect(q(m[1], `select public.retract_item($1)`, [solo.id])).rejects.toThrow(/did not post/);
    await q(m[0], `select public.retract_item($1)`, [solo.id]);
    expect(await visible(m[1], solo.id)).toBe(false);
    await expect(q(m[1], `select public.flag_item($1)`, [solo.id])).rejects.toThrow(/no such item/);
    expect((await post(m[1], text)).rows[0].id).not.toBe(solo.id); // reposting starts a fresh item

    const shared = 'A shared notice about the lab schedule on the main board';
    const s = (await post(m[0], shared)).rows[0];
    await post(m[1], shared);
    await q(m[0], `select public.retract_item($1)`, [s.id]);
    expect((await q(m[1], `select seen_via from public.class_items where id = $1`, [s.id])).rows).toEqual([{ seen_via: 1 }]);
  });
});

describe('suspension', () => {
  let db, q;
  beforeAll(async () => { db = await makeDb(); q = mk(db); });

  it('only an admin can change status; a user cannot touch their own', async () => {
    await expect(q(U.ana, `select public.admin_set_user_status($1, 'suspended')`, [U.ana])).rejects.toThrow(/admin only/);
    await expect(q(U.ana, `update public.profiles set status = 'active' where id = $1`, [U.ana])).rejects.toThrow(DENIED);
    await expect(q(U.eli, `select public.admin_set_user_status($1, 'banned')`, [U.ana], { admin: true })).rejects.toThrow(/bad status/);
  });
  it('a suspended user with a live session stops reading class content and cannot post, join or create', async () => {
    const a = await member(db);
    await q(a, `select public.post_or_merge($1, 'other', 'Before suspension', 'a notice written before the suspension happened')`, [C(1)]);
    expect((await q(a, `select id from public.files`)).rows.length).toBeGreaterThan(0);
    await q(U.eli, `select public.admin_set_user_status($1, 'suspended')`, [a], { admin: true });
    expect((await q(a, `select id from public.class_items`)).rows).toEqual([]);
    expect((await q(a, `select id from public.files`)).rows.map((r) => r.id)).toEqual([F(5)]); // only the public file is left
    expect((await q(a, `select user_id from public.class_members where class_id = $1`, [C(1)])).rows).toEqual([{ user_id: a }]); // only their own row, no classmates
    expect((await q(a, `select code from public.class_join_codes`)).rows).toEqual([]);
    await expect(q(a, `select * from public.post_or_merge($1, 'other', 'x', 'a notice written during the suspension')`, [C(1)])).rejects.toThrow(/suspended/);
    await expect(q(a, `select public.join_class('LITB0002')`)).rejects.toThrow(/suspended/);
    await expect(q(a, `select public.create_class($1, $2, 2, 'Q')`, [LIT, CSE])).rejects.toThrow(/suspended/);
    await expect(q(a, `insert into public.class_messages (class_id, author_id, body) values ($1, $2, 'hi')`, [C(1), a])).rejects.toThrow(/row-level/);
    // they can still read their own profile, which says why
    expect((await q(a, `select status from public.profiles where id = $1`, [a])).rows).toEqual([{ status: 'suspended' }]);
    await q(U.eli, `select public.admin_set_user_status($1, 'active')`, [a], { admin: true });
    expect((await q(a, `select id from public.class_items`)).rows.length).toBe(1);
  });
});

describe('class timetable is open to every member, with history', () => {
  let db, q, a;
  beforeAll(async () => { db = await makeDb(); q = mk(db); a = await member(db); });

  it('any member sets, changes and removes; history records who; set_by cannot be spoofed; outsiders cannot', async () => {
    const ins = `insert into public.timetable_entries (class_id, weekday, starts_at, ends_at, set_by, room) values ($1, 3, '11:00', '12:00', $2, 'R1') returning id, set_by`;
    const row = (await q(a, ins, [C(1), U.ben])).rows[0];
    expect(row.set_by).toBe(a);
    await q(U.ana, `update public.timetable_entries set room = 'R9' where id = $1`, [row.id]);
    await q(U.ben, `delete from public.timetable_entries where id = $1`, [row.id]);
    const h = (await q(a, `select action, changed_by, new_row ->> 'room' as room, old_row ->> 'room' as was from public.timetable_history
      where entry_id = $1 order by changed_at`, [row.id])).rows;
    expect(h).toEqual([
      { action: 'set', changed_by: a, room: 'R1', was: null },
      { action: 'change', changed_by: U.ana, room: 'R9', was: 'R1' },
      { action: 'remove', changed_by: U.ben, room: null, was: 'R9' },
    ]);
    await expect(q(U.dev, ins, [C(1), U.dev])).rejects.toThrow(/row-level/);
    expect((await q(U.cai, `select id from public.timetable_history`)).rows).toEqual([]);
    await expect(q(a, `update public.timetable_history set changed_by = null`)).rejects.toThrow(DENIED);
  });
});

describe('consent evidence survives account deletion', () => {
  it('deleting the account removes consents and keeps a hashed minimal record', async () => {
    const db = await makeDb(); const q = mk(db);
    const u = await member(db);
    await db.query(`select public.erase_account_data($1)`, [u]);
    await db.query(`delete from auth.users where id = $1`, [u]);
    expect((await db.query(`select 1 from public.consents where user_id = $1`, [u])).rows).toEqual([]);
    const ev = (await db.query(`select subject_hash, kind, terms_version, granted from public.consent_evidence order by kind`)).rows;
    expect(ev.map((r) => r.kind)).toEqual(['age_18', 'terms']);
    expect(ev[1].terms_version).toBe(TERMS);
    expect(JSON.stringify(ev)).not.toContain(u);
    await expect(q(U.ana, `select * from public.consent_evidence`)).rejects.toThrow(DENIED);
  });
});
