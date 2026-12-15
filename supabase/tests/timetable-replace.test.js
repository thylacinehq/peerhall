// replace_timetable (migration 20261216000100): "Set up the week" for an empty class, and every later edit, in one
// transaction that touches only the rows that changed.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, C } from './setup.js';

const DAA = '40000000-0000-4000-8000-000000000001';
const free = (weekday, s, e) => ({ weekday, starts_at: s, ends_at: e, subject_id: null, room: null });
const week = (days, periods) => days.flatMap((d) => periods.map(([s, e]) => free(d, s, e)));

describe('replace_timetable', () => {
  let db, q;
  const rows = async (cls) =>
    (await db.query(`select weekday, to_char(starts_at, 'HH24:MI') as s, to_char(ends_at, 'HH24:MI') as e, subject_id, room
      from public.timetable_entries where class_id = $1 order by weekday, starts_at, ends_at`, [cls])).rows;
  const history = async (cls) => Number((await db.query(`select count(*)::int as n from public.timetable_history where class_id = $1`, [cls])).rows[0].n);
  const replace = (user, cls, r, ifEmpty = false) =>
    q(user, `select public.replace_timetable($1, $2::jsonb, $3) as n`, [cls, JSON.stringify(r), ifEmpty]);

  beforeAll(async () => {
    db = await makeDb();
    q = (user, sql, params = [], opts) => as(db, user, (d) => d.query(sql, params), opts);
  });

  it('sets up an empty class week: days and bell times as entered, every period free, stamped with the setter', async () => {
    const r = week([1, 2, 3], [['09:00', '09:50'], ['10:00', '10:50'], ['11:05', '11:55']]);
    expect((await replace(U.cai, C(2), r, true)).rows[0].n).toBe(9);
    const got = await rows(C(2));
    expect(got).toHaveLength(9);
    expect(got[0]).toEqual({ weekday: 1, s: '09:00', e: '09:50', subject_id: null, room: null });
    expect(got.at(-1)).toEqual({ weekday: 3, s: '11:05', e: '11:55', subject_id: null, room: null });
    const by = (await db.query(`select distinct set_by from public.timetable_entries where class_id = $1`, [C(2)])).rows;
    expect(by).toEqual([{ set_by: U.cai }]);
  });

  it('a second set-up is refused, so nobody overwrites a week someone else just set', async () => {
    await expect(replace(U.cai, C(2), week([5], [['08:00', '09:00']]), true)).rejects.toThrow(/already set/);
    expect(await rows(C(2))).toHaveLength(9);
  });

  it('an edit touches only the cells that changed, not the whole week', async () => {
    const before = await history(C(2));
    const r = week([1, 2, 3], [['09:00', '09:50'], ['10:00', '10:50'], ['11:05', '11:55']]);
    r[0] = { ...r[0], subject_id: DAA };
    expect((await replace(U.cai, C(2), r)).rows[0].n).toBe(2); // one free row out, one DAA row in
    expect(await history(C(2))).toBe(before + 2);
    expect((await rows(C(2)))[0]).toMatchObject({ weekday: 1, s: '09:00', subject_id: DAA });
    // The same week again changes nothing.
    expect((await replace(U.cai, C(2), r)).rows[0].n).toBe(0);
  });

  it('clears duplicate rows left by the old two-step write', async () => {
    await db.query(`insert into public.timetable_entries (class_id, weekday, starts_at, ends_at, subject_id) values ($1, 1, '09:00', '09:50', $2)`, [C(2), DAA]);
    expect((await rows(C(2))).filter((x) => x.subject_id === DAA)).toHaveLength(2);
    const r = week([1, 2, 3], [['09:00', '09:50'], ['10:00', '10:50'], ['11:05', '11:55']]);
    r[0] = { ...r[0], subject_id: DAA };
    await replace(U.cai, C(2), r);
    expect((await rows(C(2))).filter((x) => x.subject_id === DAA)).toHaveLength(1);
  });

  it('refuses bad periods and leaves the week as it was', async () => {
    const n = (await rows(C(2))).length;
    await expect(replace(U.cai, C(2), [free(8, '09:00', '10:00')])).rejects.toThrow(/bad day/);
    await expect(replace(U.cai, C(2), [free(1, '10:00', '09:00')])).rejects.toThrow(/bad day/);
    await expect(replace(U.cai, C(2), { not: 'a list' })).rejects.toThrow(/list/);
    expect(await rows(C(2))).toHaveLength(n);
  });

  it('only members of the class may write it; signed out may not call it at all', async () => {
    await expect(replace(U.ana, C(2), [])).rejects.toThrow(/not a member/);
    await expect(replace(null, C(2), [])).rejects.toThrow(/permission denied/);
    expect((await rows(C(2))).length).toBeGreaterThan(0);
  });

  it('an empty list clears the week; a class with a week cannot be "set up" again', async () => {
    await expect(replace(U.ana, C(1), week([1], [['09:00', '10:00']]), true)).rejects.toThrow(/already set/);
    await replace(U.cai, C(2), []);
    expect(await rows(C(2))).toEqual([]);
  });
});
