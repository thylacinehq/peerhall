// College- and syllabus-wide notices need a second person before anyone but the poster sees them (20261221000100).
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, C, U } from './setup.js';

const TERMS = '2026-12-draft-1';
let n = 0;
const uid = () => `a0000000-0000-4000-8000-0000000009${(0x10 + ++n).toString(16)}`;

/** A member of the class behind `code`, established (past vote tenure) unless `fresh`. */
async function member(db, code, { fresh = false } = {}) {
  const id = uid();
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@example.test`]);
  await db.query(`insert into public.consents (user_id, kind, terms_version) values ($1, 'terms', $2), ($1, 'age_18', null)`, [id, TERMS]);
  await as(db, id, (d) => d.query(`select public.join_class($1)`, [code]));
  if (!fresh) await db.query(`update public.class_members set joined_at = now() - interval '10 days' where user_id = $1`, [id]);
  return id;
}

const wide = (db, user, cls, layer, title, text, due = '2026-12-16T00:00:00+05:30') =>
  as(db, user, (d) => d.query(
    `select id, seen_via, layer from public.post_wide_item($1, $2, 'event', $3, $4, $5::timestamptz, true, true, 'upload')`,
    [cls, layer, title, text, due])).then((r) => r.rows[0]);

const sees = async (db, user, id) =>
  (await as(db, user, (d) => d.query(`select count(*)::int as n from public.class_items where id = $1`, [id]))).rows[0].n === 1;

describe('wider-layer items wait for a second person', () => {
  let db, a1, a2, b1, nce, fresh;

  beforeAll(async () => {
    db = await makeDb();
    a1 = await member(db, 'LITA0001');
    a2 = await member(db, 'LITA0001');
    b1 = await member(db, 'LITB0002');
    nce = await member(db, 'NCEA0003');
    fresh = await member(db, 'LITB0002', { fresh: true });
  });

  it('a college post is seen only by its poster until a second person posts it', async () => {
    const one = await wide(db, a1, C(1), 'college', 'Commencement of classes', 'Commencement of classes 16.12.2026');
    expect(one.seen_via).toBe(1);
    expect(one.layer).toBe('college');
    expect(await sees(db, a1, one.id)).toBe(true);
    expect(await sees(db, a2, one.id)).toBe(false); // a classmate, even
    expect(await sees(db, b1, one.id)).toBe(false);

    // Someone in another class of the same college posts the same row: it merges and is confirmed.
    const two = await wide(db, b1, C(2), 'college', 'Commencement of classes', 'Commencement of classes 16.12.2026');
    expect(two.id).toBe(one.id);
    expect(two.seen_via).toBe(2);
    for (const u of [a1, a2, b1, U.ana, U.cai]) expect(await sees(db, u, one.id)).toBe(true);
    // Another college, another university: never.
    expect(await sees(db, nce, one.id)).toBe(false);
    expect(await sees(db, U.gus, one.id)).toBe(false);
  });

  it('the same person posting twice is still one person', async () => {
    const one = await wide(db, a1, C(1), 'college', 'Last working day', 'Last working day 20.11.2026', '2026-11-20T00:00:00+05:30');
    const again = await wide(db, a1, C(1), 'college', 'Last working day', 'Last working day 20.11.2026', '2026-11-20T00:00:00+05:30');
    expect(again.id).toBe(one.id);
    expect(again.seen_via).toBe(1);
    expect(await sees(db, a2, one.id)).toBe(false);
  });

  it('a brand-new account does not count as the second person, but sees what it posted', async () => {
    const one = await wide(db, a1, C(1), 'college', 'Holiday Onam', 'Holiday Onam 25.08.2026', '2026-08-25T00:00:00+05:30');
    const two = await wide(db, fresh, C(2), 'college', 'Holiday Onam', 'Holiday Onam 25.08.2026', '2026-08-25T00:00:00+05:30');
    expect(two.id).toBe(one.id);
    expect(two.seen_via).toBe(1);
    expect(await sees(db, fresh, one.id)).toBe(true);
    expect(await sees(db, b1, one.id)).toBe(false);
  });

  it('merges on kind, day and title when the wording differs', async () => {
    const one = await wide(db, a1, C(1), 'college', 'Series test I', 'Series test I 24.08.2026 to 28.08.2026', '2026-08-24T00:00:00+05:30');
    const two = await wide(db, a2, C(1), 'college', 'series test i', 'SERIES TEST I starts on 24 Aug 2026', '2026-08-24T00:00:00+05:30');
    expect(two.id).toBe(one.id);
    expect(two.seen_via).toBe(2);
  });

  it('a syllabus-wide post, once confirmed, reaches every college under the university and no other', async () => {
    const one = await wide(db, a1, C(1), 'ktu', 'End semester exams', 'End semester exams 01.12.2026 to 18.12.2026', '2026-12-01T00:00:00+05:30');
    expect(await sees(db, nce, one.id)).toBe(false);
    const two = await wide(db, nce, C(3), 'ktu', 'End semester exams', 'End semester exams 01.12.2026 to 18.12.2026', '2026-12-01T00:00:00+05:30');
    expect(two.id).toBe(one.id);
    expect(two.seen_via).toBe(2);
    for (const u of [a2, b1, nce, U.dev]) expect(await sees(db, u, one.id)).toBe(true);
    expect(await sees(db, U.gus, one.id)).toBe(false);
  });

  it('a college post and a syllabus post of the same row stay apart, and class posts never merge into either', async () => {
    const col = await wide(db, a1, C(1), 'college', 'Project review', 'Project review 16-20 Dec 2026');
    const uni = await wide(db, a1, C(1), 'ktu', 'Project review', 'Project review 16-20 Dec 2026');
    expect(uni.id).not.toBe(col.id);
    const cls = (await as(db, a2, (d) => d.query(
      `select id, layer from public.post_or_merge($1, 'event', 'Project review', 'Project review 16-20 Dec 2026', '2026-12-16T00:00:00+05:30'::timestamptz, true, true, null, 'paste')`, [C(1)]))).rows[0];
    expect([col.id, uni.id]).not.toContain(cls.id);
    expect(cls.layer).toBe('class');
    // The class layer is as before: a classmate sees it at once.
    expect(await sees(db, a1, cls.id)).toBe(true);
  });

  it('refuses a bad layer, and a non-member of the class', async () => {
    await expect(wide(db, a1, C(1), 'class', 'x', 'x')).rejects.toThrow(/layer/);
    await expect(wide(db, a1, C(1), 'world', 'x', 'x')).rejects.toThrow(/layer/);
    await expect(wide(db, nce, C(1), 'college', 'Fest', 'Fest on 3.12.2026')).rejects.toThrow(/not a member/);
  });

  it('grants: authenticated may post, anon may not; helpers keep an empty search_path', async () => {
    const sig = 'public.post_wide_item(uuid, text, text, text, text, timestamptz, boolean, boolean, text)';
    const r = (await db.query(`select has_function_privilege('authenticated', '${sig}', 'execute') as auth,
      has_function_privilege('anon', '${sig}', 'execute') as anon`)).rows[0];
    expect(r).toEqual({ auth: true, anon: false });
    const cfg = (await db.query(`select proname, proconfig from pg_proc where proname in ('post_wide_item', 'has_sighting', 'wide_confirmers', 'post_or_merge')`)).rows;
    expect(cfg.length).toBe(4);
    for (const c of cfg) expect(c.proconfig).toContain('search_path=""');
  });
});
