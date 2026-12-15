// The notice byline (staging gap #3): what the app reads to say "Posted by Ana" or "Posted by you", and to offer
// Remove only to the poster. No new server code: this pins the reads the app relies on, so a later policy change
// that hides them fails here instead of every notice turning into "Posted by a classmate".
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, C } from './setup.js';

describe('notice byline reads', () => {
  let db, q, item;
  beforeAll(async () => {
    db = await makeDb();
    q = (user, sql, params = []) => as(db, user, (d) => d.query(sql, params));
    item = (await q(U.ana, `select * from public.post_or_merge($1, 'other', 'Lab moved to Friday', 'The lab session is moved to Friday this week')`, [C(1)])).rows[0];
  });

  it('a classmate reads who first posted a notice, and that person\'s display name', async () => {
    const r = await q(U.ben, `select created_by from public.class_items where id = $1`, [item.id]);
    expect(r.rows).toEqual([{ created_by: U.ana }]);
    const p = await q(U.ben, `select display_name from public.profiles where id = $1`, [U.ana]);
    expect(p.rows.length).toBe(1);
    expect(p.rows[0].display_name).toBeTruthy();
  });

  it('a person reads the kind of their own sightings: post and merge mean they posted it', async () => {
    await q(U.ben, `select * from public.post_or_merge($1, 'other', 'Lab moved to Friday', 'The lab session is moved to Friday this week')`, [C(1)]);
    const mine = await q(U.ben, `select item_id, kind from public.item_sightings where class_id = $1 and user_id = $2`, [C(1), U.ben]);
    expect(mine.rows).toEqual([{ item_id: item.id, kind: 'merge' }]);
  });

  it('someone who never posted it cannot take it back, so the app must not offer Remove', async () => {
    const other = (await q(U.ana, `select * from public.post_or_merge($1, 'other', 'Seminar hall booked', 'The seminar hall is booked for the guest talk')`, [C(1)])).rows[0];
    await expect(q(U.ben, `select public.retract_item($1)`, [other.id])).rejects.toThrow(/did not post/);
    await q(U.ana, `select public.retract_item($1)`, [other.id]);
    expect((await q(U.ben, `select id from public.class_items where id = $1`, [other.id])).rows).toEqual([]);
  });

  it('nobody outside the class reads the poster', async () => {
    expect((await q(U.cai, `select created_by from public.class_items where id = $1`, [item.id])).rows).toEqual([]);
  });
});
