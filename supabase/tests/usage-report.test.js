// Migration 20261214000900: usage_report() is service-role only and returns the watchdog's numbers.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U } from './setup.js';

describe('usage_report', () => {
  let db;
  beforeAll(async () => { db = await makeDb(); });

  it('anon and signed-in users cannot call it', async () => {
    for (const uid of [null, U.ana]) {
      await expect(as(db, uid, (d) => d.query('select public.usage_report()'))).rejects.toThrow(/permission denied/i);
    }
    const r = await db.query(`select has_function_privilege('service_role','public.usage_report()','execute') s,
      has_function_privilege('authenticated','public.usage_report()','execute') a,
      has_function_privilege('anon','public.usage_report()','execute') n`);
    expect(r.rows[0]).toEqual({ s: true, a: false, n: false });
  });

  it('service role gets the keys and sane counts', async () => {
    await db.exec(`update auth.users set last_sign_in_at = now() where id = '${U.ana}';
      insert into auth.audit_log_entries (payload) values ('{"action":"user_confirmation_requested"}'), ('{"action":"login"}')`);
    await db.exec('set role service_role');
    let rep;
    try { rep = (await db.query('select public.usage_report() as r')).rows[0].r; } finally { await db.exec('reset role'); }
    for (const k of ['db_bytes', 'r2_bytes', 'files', 'profiles', 'new_users_30d', 'mau_30d', 'emails_today', 'emails_month', 'client_errors_24h', 'rate_events']) {
      expect(rep).toHaveProperty(k);
    }
    expect(rep.db_bytes).toBeGreaterThan(0);
    expect(rep.mau_30d).toBe(1);
    expect(rep.emails_today).toBe(1);
    expect(rep.emails_month).toBe(1);
  });

  it('email counts are null, not an error, when the audit table is missing', async () => {
    await db.exec('drop table auth.audit_log_entries');
    await db.exec('set role service_role');
    let rep;
    try { rep = (await db.query('select public.usage_report() as r')).rows[0].r; } finally { await db.exec('reset role'); }
    expect(rep.emails_today).toBeNull();
    expect(rep.emails_month).toBeNull();
  });
});
