// Migration 20261214000300: client_errors is insert-only, size-checked, rate-limited and swept after 30 days.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U } from './setup.js';

const row = (over = {}) => ({
  occurred_at: new Date().toISOString(), source: 'error', message: 'x is not a function', frames: ['/assets/a.js:1:2'],
  route: '/notes/:fileId', app_version: '0.13.0', browser: 'chrome', seen: 1, ...over,
});
const ins = (d, r) =>
  d.query(
    `insert into public.client_errors (occurred_at, source, message, frames, route, app_version, browser, seen) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [r.occurred_at, r.source, r.message, r.frames, r.route, r.app_version, r.browser, r.seen],
  );

describe('client_errors', () => {
  let db;
  beforeAll(async () => { db = await makeDb(); });

  it('anon and signed-in users can insert', async () => {
    expect((await as(db, null, (d) => ins(d, row()))).affectedRows).toBe(1);
    expect((await as(db, U.ana, (d) => ins(d, row()))).affectedRows).toBe(1);
  });

  it('nobody can read, change or delete through the API roles', async () => {
    for (const uid of [null, U.ana]) {
      await expect(as(db, uid, (d) => d.query('select * from public.client_errors'))).rejects.toThrow(/permission denied/i);
      await expect(as(db, uid, (d) => d.query(`update public.client_errors set message = 'x'`))).rejects.toThrow(/permission denied/i);
      await expect(as(db, uid, (d) => d.query('delete from public.client_errors'))).rejects.toThrow(/permission denied/i);
    }
    expect((await db.query('select count(*)::int as n from public.client_errors')).rows[0].n).toBe(2);
  });

  it('size checks refuse oversize or malformed reports', async () => {
    const bad = [
      row({ message: 'm'.repeat(301) }), row({ message: '' }), row({ route: 'r'.repeat(81) }),
      row({ frames: Array(9).fill('a:1:1') }), row({ frames: ['f'.repeat(900)] }), row({ source: 'other' }),
      row({ seen: 5000 }), row({ app_version: 'v'.repeat(25) }),
      row({ occurred_at: new Date(Date.now() - 10 * 86400e3).toISOString() }),
    ];
    for (const r of bad) await expect(as(db, null, (d) => ins(d, r))).rejects.toThrow(/check constraint|violates/i);
  });

  it('a key that floods is stopped after 200 a day', async () => {
    const d2 = await makeDb({ seed: false });
    await d2.exec(`insert into private.rate_events (bucket, key, at) select 'client_error', 'unknown', now() from generate_series(1, 200)`);
    await expect(as(d2, null, (d) => ins(d, row()))).rejects.toThrow(/too many/i);
    // another key is not affected
    expect((await as(d2, U.ana, (d) => ins(d, row()))).affectedRows).toBe(1);
  });

  it('the maintenance sweep drops reports older than 30 days and keeps the rest', async () => {
    await db.query(`insert into public.client_errors (received_at, occurred_at, source, message, route, app_version, browser)
                    values (now() - interval '31 days', now(), 'error', 'old', '/x', '1', 'chrome')`);
    const before = (await db.query('select count(*)::int as n from public.client_errors')).rows[0].n;
    await db.query('select public.run_maintenance()');
    const after = (await db.query('select count(*)::int as n from public.client_errors')).rows[0].n;
    expect(after).toBe(before - 1);
    expect((await db.query(`select count(*)::int as n from public.client_errors where message = 'old'`)).rows[0].n).toBe(0);
  });
});
