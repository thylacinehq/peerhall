// A notice's due day is the date in the class's own time zone (20261217000700), not always Asia/Kolkata.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, C } from './setup.js';

const LIT = '20000000-0000-4000-8000-000000000001';
const TERMS = '2026-12-draft-1';

let n = 0;
const uid = () => `a0000000-0000-4000-8000-0000000007${(0x10 + ++n).toString(16)}`;
async function member(db) {
  const id = uid();
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@example.test`]);
  await db.query(`insert into public.consents (user_id, kind, terms_version) values ($1, 'terms', $2), ($1, 'age_18', null)`, [id, TERMS]);
  await as(db, id, (d) => d.query(`select public.join_class('LITA0001')`));
  // An established member, so the date they post counts (see sybil.test.js).
  await db.query(`update public.class_members set joined_at = now() - interval '10 days' where user_id = $1`, [id]);
  return id;
}

describe('notice due day follows the class time zone', () => {
  let db, a, b;
  const uni = async () => (await db.query(`select university_id as u from public.colleges where id = $1`, [LIT])).rows[0].u;
  const zone = async (college, university) => {
    await db.query(`update public.colleges set timezone = $2 where id = $1`, [LIT, college]);
    await db.query(`update public.universities set timezone = $2 where id = $1`, [await uni(), university]);
  };
  // 03:00 UTC is still the evening before in Los Angeles, and already the morning in Kolkata.
  const post = (user, text, due) => as(db, user, (d) => d.query(
    `select due_day::text as day from public.post_or_merge($1, 'exam', 'Series test', $2, $3::timestamptz, false, false, null, 'paste')`, [C(1), text, due]));

  beforeAll(async () => {
    db = await makeDb();
    a = await member(db);
    b = await member(db);
  });

  it('uses the college zone when it has one', async () => {
    await zone('America/Los_Angeles', 'Asia/Kolkata');
    expect((await post(a, 'Series test one, the college zone decides the day', '2026-12-20T03:00:00Z')).rows[0].day).toBe('2026-12-19');
  });
  it('falls back to the university zone, then Asia/Kolkata only when neither is set', async () => {
    await zone(null, 'America/Los_Angeles');
    expect((await post(a, 'Series test two, the university zone decides', '2026-12-22T03:00:00Z')).rows[0].day).toBe('2026-12-21');
    await zone(null, null);
    expect((await post(a, 'Series test three, nothing set so the fallback', '2026-12-24T03:00:00Z')).rows[0].day).toBe('2026-12-24');
  });
  it('a zone name the server does not know still posts, on the fallback day', async () => {
    await zone('Not/A_Zone', null);
    expect((await post(a, 'Series test four, a broken zone name in the data', '2026-12-26T03:00:00Z')).rows[0].day).toBe('2026-12-26');
  });
  it('two posts on the same local day merge, even when the Kolkata date differs', async () => {
    await zone('America/Los_Angeles', null);
    // 17:00 UTC is the 28th in both zones. 20:00 UTC is still the 28th in LA but already the 29th in Kolkata.
    const one = (await post(a, 'Series test five, first wording of the notice', '2026-12-28T17:00:00Z')).rows[0];
    const two = (await post(b, 'Series test five, a classmate posts it in other words', '2026-12-28T20:00:00Z')).rows[0];
    expect(one.day).toBe('2026-12-28');
    expect(two.day).toBe('2026-12-28');
    const items = (await db.query(`select count(*)::int as n from public.class_items where class_id = $1 and due_day = '2026-12-28'`, [C(1)])).rows[0].n;
    expect(items).toBe(1);
  });
  it('the helper is private and the post grant is unchanged', async () => {
    const r = (await db.query(`select has_function_privilege('authenticated', 'private.class_due_day(uuid, timestamptz)', 'execute') as h,
      has_function_privilege('authenticated', 'public.post_or_merge(uuid, text, text, text, timestamptz, boolean, boolean, uuid, text)', 'execute') as p,
      has_function_privilege('anon', 'public.post_or_merge(uuid, text, text, text, timestamptz, boolean, boolean, uuid, text)', 'execute') as anon`)).rows[0];
    expect(r).toEqual({ h: false, p: true, anon: false });
    const cfg = (await db.query(`select proconfig from pg_proc where proname in ('class_due_day', 'post_or_merge', 'recompute_item')`)).rows;
    for (const c of cfg) expect(c.proconfig).toContain('search_path=""');
  });
});
