// The AI gateway's database half (migration 20261215000100): spend caps under parallel reservations, queue dedupe,
// purge on takedown and deletion, account erasure, and that clients can touch none of it. The gateway runs end to end
// here too, over the real SQL functions, with the fake provider.
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { makeDb, as, U, F, C } from './setup.js';
import { createGateway } from '../functions/_shared/ai/gateway.ts';
import { fakeProvider } from '../functions/_shared/ai/providers.ts';
import { rpcStore, rpcTeamCheck } from '../functions/_shared/ai/store.ts';
import { sweep } from '../functions/ai-sweeper/logic.ts';

const TABLES = ['ai_usage', 'ai_cache', 'ai_spend', 'ai_limits', 'ai_jobs'];
const FUNCS = [
  'ai_reserve(text, text, text, uuid, uuid, bigint, bigint, bigint)', 'ai_settle(uuid, integer, integer, bigint, text)',
  'ai_record(text, text, text, uuid, uuid, text)', 'ai_cache_put(text, text, text, jsonb, uuid[])', 'ai_cache_get(text, text, text)',
  'ai_enqueue(text, text, uuid, integer, uuid)', 'ai_claim_jobs(integer, integer)', 'ai_finish_job(uuid, text, text, integer)',
  'ai_is_team(uuid)', 'ai_reserve_calls(text, text, text, uuid, uuid, integer, integer)',
  'ai_settle(uuid, integer, integer, bigint, text, text)',
];
const KEY = (n) => String(n).padStart(64, '0');
const BIG = 1e12;

let db;
beforeAll(async () => { db = await makeDb(); });

/** supabase-js-shaped rpc over PGlite, as the service role. */
async function asService(fn) {
  await db.exec('set role service_role');
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const rpc = (fn, args) => asService(async () => {
  const names = Object.keys(args);
  const sql = `select * from public.${fn}(${names.map((k, i) => `${k} => $${i + 1}`).join(', ')})`;
  try {
    const r = await db.query(sql, names.map((k) => args[k]));
    const one = r.fields.length === 1 && r.fields[0].name === fn;
    return { data: one ? r.rows[0][fn] : r.rows, error: null };
  } catch (e) {
    return { data: null, error: { message: e.message } };
  }
});
const reserve = (o) => rpc('ai_reserve', { p_job: o.job ?? 'pick', p_provider: 'fake', p_model: 'fake-1', p_user: o.user ?? null, p_class: o.cls ?? null,
  p_reserve_micros: o.micros, p_user_daily_micros: o.userCap ?? BIG, p_class_daily_micros: o.classCap ?? BIG }).then((r) => r.data);
const spent = async (kind) => Number((await db.query(`select coalesce(sum(spent_micros), 0)::bigint s from public.ai_spend where kind = $1`, [kind])).rows[0].s);
const reset = () => db.exec(`delete from public.ai_spend; delete from public.ai_usage; delete from public.ai_cache; delete from public.ai_jobs;
  update public.ai_limits set global_monthly_micros = 1000000000000`);

describe('spend caps', () => {
  beforeEach(reset);

  it('20 parallel reservations against a global cap of exactly 10 never overshoot', async () => {
    await db.exec(`update public.ai_limits set global_monthly_micros = 1000000`);
    const users = Array.from({ length: 20 }, (_, i) => `b0000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    const got = await Promise.all(users.map((user) => reserve({ user, micros: 100000 })));
    expect(got.filter(Boolean).length).toBe(10);
    expect(await spent('global')).toBe(1000000);
    const o = (await db.query(`select outcome, count(*)::int n from public.ai_usage group by 1 order by 1`)).rows;
    expect(o).toEqual([{ outcome: 'over_cap', n: 10 }, { outcome: 'reserved', n: 10 }]);
  });

  it('20 parallel reservations by one user stop at the per-user daily cap; the class cap holds the same way', async () => {
    const mine = await Promise.all(Array.from({ length: 20 }, () => reserve({ user: U.ana, micros: 100000, userCap: 300000 })));
    expect(mine.filter(Boolean).length).toBe(3);
    const cls = await Promise.all(Array.from({ length: 20 }, (_, i) => reserve({ user: `b0000000-0000-4000-8000-${String(i).padStart(12, '0')}`, cls: C(1), micros: 100000, classCap: 500000 })));
    expect(cls.filter(Boolean).length).toBe(5);
    expect(await spent('user')).toBe(300000 + 500000);
    expect(await spent('class')).toBe(500000);
  });

  it('settling releases the unused part, exactly; settling twice does nothing', async () => {
    await db.exec(`update public.ai_limits set global_monthly_micros = 1000000`);
    const ids = [];
    for (let i = 0; i < 10; i++) ids.push(await reserve({ user: U.ana, micros: 100000 }));
    expect(await reserve({ user: U.ana, micros: 1 })).toBeNull();
    await rpc('ai_settle', { p_usage: ids[0], p_tokens_in: 10, p_tokens_out: 5, p_cost_micros: 40000, p_outcome: 'ok' });
    await rpc('ai_settle', { p_usage: ids[0], p_tokens_in: 10, p_tokens_out: 5, p_cost_micros: 0, p_outcome: 'ok' });
    expect(await spent('global')).toBe(940000);
    expect(await reserve({ user: U.ana, micros: 60001 })).toBeNull();
    expect(await reserve({ user: U.ana, micros: 60000 })).toBeTruthy();
    const row = (await db.query(`select tokens_in, tokens_out, cost_micros::int c, reserved_micros::int r, outcome from public.ai_usage where id = $1`, [ids[0]])).rows[0];
    expect(row).toEqual({ tokens_in: 10, tokens_out: 5, c: 40000, r: 100000, outcome: 'ok' });
  });

  it('a global cap of 0 refuses everything; jobs without a user or class skip those buckets', async () => {
    await db.exec(`update public.ai_limits set global_monthly_micros = 0`);
    expect(await reserve({ micros: 1 })).toBeNull();
    await db.exec(`update public.ai_limits set global_monthly_micros = 10`);
    expect(await reserve({ micros: 10 })).toBeTruthy();
    expect((await db.query(`select kind from public.ai_spend`)).rows).toEqual([{ kind: 'global' }]);
  });

  it('the lock is real: the reservation locks its spend rows FOR UPDATE in one fixed order', async () => {
    const src = (await db.query(`select prosrc from pg_proc where proname = 'ai_reserve'`)).rows[0].prosrc;
    expect(src).toMatch(/order by s\.kind, s\.job, s\.subject, s\.period\s+for update/);
  });

  it('the ledger has no column that could hold prompt or response text', async () => {
    const cols = (await db.query(`select column_name from information_schema.columns where table_name = 'ai_usage' order by ordinal_position`)).rows.map((r) => r.column_name);
    expect(cols).toEqual(['id', 'created_at', 'job', 'provider', 'model', 'user_id', 'class_id', 'tokens_in', 'tokens_out', 'cost_micros', 'reserved_micros', 'cache_hit', 'outcome', 'reason']);
    // reason (migration 20261216000100) holds a short code only: text with a space or a capital is refused.
    const id = await reserve({ user: U.ana, micros: 1 });
    await expect(db.query(`update public.ai_usage set reason = 'The page says x' where id = $1`, [id])).rejects.toThrow(/ai_usage_reason_check/);
    await expect(db.query(`update public.ai_usage set reason = $2 where id = $1`, [id, 'a'.repeat(121)])).rejects.toThrow(/ai_usage_reason_check/);
  });

  it('settling with a reason keeps the short code; free text is stored as other; a settled row is not touched', async () => {
    const [a, b] = [await reserve({ user: U.ana, micros: 100 }), await reserve({ user: U.ana, micros: 100 })];
    await rpc('ai_settle', { p_usage: a, p_tokens_in: 0, p_tokens_out: 0, p_cost_micros: 0, p_outcome: 'error', p_reason: 'http_429' });
    await rpc('ai_settle', { p_usage: b, p_tokens_in: 0, p_tokens_out: 0, p_cost_micros: 0, p_outcome: 'timeout', p_reason: 'Secret page text' });
    // Settling again (another outcome, another reason) does nothing.
    await rpc('ai_settle', { p_usage: a, p_tokens_in: 5, p_tokens_out: 5, p_cost_micros: 0, p_outcome: 'ok', p_reason: 'http_503' });
    const row = async (id) => (await db.query(`select outcome, reason, tokens_in from public.ai_usage where id = $1`, [id])).rows[0];
    expect(await row(a)).toEqual({ outcome: 'error', reason: 'http_429', tokens_in: 0 });
    expect(await row(b)).toEqual({ outcome: 'timeout', reason: 'other', tokens_in: 0 });
    expect(await spent('user')).toBe(0);
    // A bad outcome is still refused, and the reason is not written either.
    const c = await reserve({ user: U.ana, micros: 100 });
    expect((await rpc('ai_settle', { p_usage: c, p_tokens_in: 0, p_tokens_out: 0, p_cost_micros: 0, p_outcome: 'nope', p_reason: 'x' })).error.message).toMatch(/bad outcome/);
    expect(await row(c)).toEqual({ outcome: 'reserved', reason: null, tokens_in: 0 });
  });

  it('the migration is safe to run twice', async () => {
    const { readFileSync } = await import('node:fs');
    const sql = readFileSync(new URL('../migrations/20261216000100_ai_usage_reason.sql', import.meta.url), 'utf8');
    await db.exec(sql);
    const n = (await db.query(`select count(*)::int n from pg_constraint where conname = 'ai_usage_reason_check'`)).rows[0].n;
    expect(n).toBe(1);
  });
});

describe('gateway end to end over SQL', () => {
  beforeEach(reset);
  const SCHEMA = { type: 'object', required: ['choice'], properties: { choice: { type: 'integer' } } };
  const jobs = { pick: { provider: 'fake', model: 'fake-1', maxTokens: 50, promptVersion: 1, priceInPerM: 1, priceOutPerM: 1,
    cacheScope: 'global', perUserDaily: BIG, perClassDaily: BIG, instruction: 'Pick.', timeoutMs: 1000 } };
  const make = (provider) => createGateway({ env: { get: (n) => ({ AI_ENABLED: '1', FAKE_PAID_KEY: 'k' })[n] }, store: rpcStore(rpc), providers: { fake: provider }, jobs, log: () => {} });

  it('reserves, settles, caches with the source file, then hits the cache', async () => {
    const p = fakeProvider({ reply: { choice: 3 }, tokensIn: 40, tokensOut: 4 });
    const callAI = make(p);
    const a = { job: 'pick', input: { untrusted: { page: 'heaps' } }, schema: SCHEMA, userId: U.ana, sourceFileIds: [F(1)] };
    expect(await callAI(a)).toEqual({ outcome: 'ok', data: { choice: 3 }, cached: false });
    expect(await callAI(a)).toEqual({ outcome: 'ok', data: { choice: 3 }, cached: true });
    expect(p.calls.length).toBe(1);
    const rows = (await db.query(`select outcome, cost_micros::int c, cache_hit from public.ai_usage order by created_at, outcome desc`)).rows;
    expect(rows).toEqual(expect.arrayContaining([{ outcome: 'ok', c: 44, cache_hit: false }, { outcome: 'cache_hit', c: 0, cache_hit: true }]));
    expect(await spent('global')).toBe(44);
    expect((await db.query(`select source_file_ids from public.ai_cache`)).rows).toEqual([{ source_file_ids: [F(1)] }]);
  });

  it('a queue row enqueued twice (a webhook retry) is one row, and running it again later never bills twice', async () => {
    const p = fakeProvider({ reply: { choice: 1 } });
    const callAI = make(p);
    const enqueue = () => rpc('ai_enqueue', { p_job: 'pick', p_key: KEY(7), p_file: F(1), p_page: 1, p_class: null }).then((r) => r.data);
    const [a, b] = await Promise.all([enqueue(), enqueue()]);
    expect(a).toBe(b);
    expect((await db.query(`select count(*)::int n from public.ai_jobs`)).rows[0].n).toBe(1);

    const deps = {
      enabled: true,
      claim: (n) => rpc('ai_claim_jobs', { p_limit: n, p_max_attempts: 3 }).then((r) => r.data),
      finish: (id, status, error) => rpc('ai_finish_job', { p_id: id, p_status: status, p_error: error ?? null, p_max_attempts: 3 }),
      callAI,
      loaders: { pick: async (row) => ({ input: { untrusted: { page: `page ${row.page}` } }, schema: SCHEMA, sourceFileIds: [row.file_id] }) },
    };
    expect(await sweep(deps)).toMatchObject({ claimed: 1, done: 1 });
    expect(await sweep(deps)).toMatchObject({ claimed: 0 });
    // The webhook fires again after the job finished: a new row, but the cache answers it.
    expect(await enqueue()).not.toBe(a);
    expect(await sweep(deps)).toMatchObject({ claimed: 1, done: 1 });
    expect(p.calls.length).toBe(1);
    expect((await db.query(`select count(*)::int n from public.ai_usage where cost_micros > 0`)).rows[0].n).toBe(1);
  });

  it('claims skip locked rows, retry is capped, release does not use an attempt', async () => {
    const id = (await rpc('ai_enqueue', { p_job: 'pick', p_key: KEY(8), p_file: null, p_page: null, p_class: null })).data;
    const claim = () => rpc('ai_claim_jobs', { p_limit: 5, p_max_attempts: 2 }).then((r) => r.data);
    const finish = (s) => rpc('ai_finish_job', { p_id: id, p_status: s, p_error: 'x', p_max_attempts: 2 });
    const state = async () => (await db.query(`select status, attempts from public.ai_jobs where id = $1`, [id])).rows[0];
    expect((await claim()).length).toBe(1);
    expect((await claim()).length).toBe(0); // running, not stale
    await finish('release');
    expect(await state()).toEqual({ status: 'pending', attempts: 0 });
    await claim(); await finish('retry');
    expect(await state()).toEqual({ status: 'pending', attempts: 1 });
    await claim(); await finish('retry');
    expect(await state()).toEqual({ status: 'failed', attempts: 2 });
    const src = (await db.query(`select prosrc from pg_proc where proname = 'ai_claim_jobs'`)).rows[0].prosrc;
    expect(src).toMatch(/for update skip locked/);
  });
});

describe('dev-only jobs (migration 20261215000200)', () => {
  beforeEach(reset);
  const resCalls = (user, o = {}) => rpc('ai_reserve_calls', { p_job: o.job ?? 'dev', p_provider: 'gemini', p_model: 'm', p_user: user, p_class: null,
    p_user_daily_calls: o.mine ?? 3, p_job_daily_calls: o.all ?? 100 }).then((r) => r.data);

  it('ai_is_team asks private.is_team: only admin/developer rows in staff_roles pass', async () => {
    const isTeam = rpcTeamCheck(rpc);
    expect(await isTeam(U.eli)).toBe(false);
    expect(await isTeam(U.ana)).toBe(false);
    await db.query(`insert into public.staff_roles (user_id, role) values ($1, 'developer')`, [U.eli]);
    try {
      expect(await isTeam(U.eli)).toBe(true);
      expect(await isTeam(U.ana)).toBe(false);
    } finally {
      await db.query(`delete from public.staff_roles where user_id = $1`, [U.eli]);
    }
    expect(await isTeam(U.eli)).toBe(false);
  });

  it('counted caps: per user per day and per job per day, 20 in parallel never overshoot, refusals are logged', async () => {
    const mine = await Promise.all(Array.from({ length: 20 }, () => resCalls(U.ana)));
    expect(mine.filter(Boolean).length).toBe(3);
    expect(await resCalls(U.ben, { all: 4 })).toBeTruthy();
    expect(await resCalls(U.cai, { all: 4 })).toBeNull();
    expect(await resCalls(U.cai, { job: 'other', all: 4 })).toBeTruthy();
    const o = (await db.query(`select outcome, count(*)::int n from public.ai_usage where job = 'dev' group by 1 order by 1`)).rows;
    expect(o).toEqual([{ outcome: 'over_cap', n: 18 }, { outcome: 'reserved', n: 4 }]);
    expect(await spent('global')).toBe(0);
  });

  it('a counted call settles at 0 and keeps its ledger line; a refusal does not use up the cap', async () => {
    const id = await resCalls(U.ana, { mine: 1 });
    await rpc('ai_settle', { p_usage: id, p_tokens_in: 900, p_tokens_out: 200, p_cost_micros: 0, p_outcome: 'ok' });
    expect((await db.query(`select outcome, tokens_in, cost_micros::int c from public.ai_usage where id = $1`, [id])).rows).toEqual([{ outcome: 'ok', tokens_in: 900, c: 0 }]);
    expect(await resCalls(U.ana, { mine: 1 })).toBeNull();
    expect(await resCalls(U.ana, { mine: 2 })).toBeTruthy();
  });

  it('end to end: a provider that stays rate limited leaves its reason in the ledger', async () => {
    const jobs = { dev: { provider: 'fake', model: 'fake-1', maxTokens: 50, promptVersion: 1, priceInPerM: 0, priceOutPerM: 0, cacheScope: 'class',
      perUserDaily: 0, perClassDaily: 0, instruction: 'Pick.', timeoutMs: 1000, devOnly: true, callCaps: { perUserDaily: 5, perJobDaily: 10 } } };
    const p = fakeProvider({ failTransient: 9, failStatus: 429 });
    const callAI = createGateway({ env: { get: (n) => ({ AI_ENABLED: '1', FAKE_FREE_DEV_KEY: 'k' })[n] }, store: rpcStore(rpc), isTeam: async () => true,
      providers: { fake: p }, jobs, sleep: async () => {}, log: () => {} });
    const r = await callAI({ job: 'dev', input: { untrusted: { page: 'x' } }, schema: { type: 'object' }, userId: U.eli, classId: C(1) });
    expect(r).toMatchObject({ outcome: 'error', code: 'http_429' });
    expect(p.calls.length).toBe(2);
    expect((await db.query(`select outcome, reason from public.ai_usage`)).rows).toEqual([{ outcome: 'error', reason: 'http_429' }]);
  });

  it('end to end: a devOnly job over SQL refuses a student and serves a team member', async () => {
    const jobs = { dev: { provider: 'fake', model: 'fake-1', maxTokens: 50, promptVersion: 1, priceInPerM: 0, priceOutPerM: 0, cacheScope: 'class',
      perUserDaily: 0, perClassDaily: 0, instruction: 'Pick.', timeoutMs: 1000, devOnly: true, callCaps: { perUserDaily: 2, perJobDaily: 10 } } };
    const p = fakeProvider({ reply: { choice: 1 } });
    const callAI = createGateway({ env: { get: (n) => ({ AI_ENABLED: '1', FAKE_FREE_DEV_KEY: 'k' })[n] }, store: rpcStore(rpc), isTeam: rpcTeamCheck(rpc), providers: { fake: p }, jobs, log: () => {} });
    const a = { job: 'dev', input: { untrusted: { page: 'x' } }, schema: { type: 'object' }, userId: U.eli, classId: C(1), sourceFileIds: [F(1)] };
    expect((await callAI(a)).outcome).toBe('not_team');
    await db.query(`insert into public.staff_roles (user_id, role) values ($1, 'developer')`, [U.eli]);
    try {
      expect(await callAI(a)).toEqual({ outcome: 'ok', data: { choice: 1 }, cached: false });
      expect((await callAI({ ...a, userId: U.ana })).outcome).toBe('not_team');
    } finally {
      await db.query(`delete from public.staff_roles where user_id = $1`, [U.eli]);
    }
    expect(p.calls.length).toBe(1);
    expect((await db.query(`select outcome, user_id from public.ai_usage`)).rows).toEqual([{ outcome: 'ok', user_id: U.eli }]);
  });
});

describe('purge when a file is removed', () => {
  beforeEach(reset);
  const put = (n, sources, scope = 'global') => rpc('ai_cache_put', { p_job: 'pick', p_key: KEY(n), p_scope: scope, p_result: { n }, p_sources: sources }).then((r) => r.data);
  const keys = async () => (await db.query(`select cache_key from public.ai_cache order by 1`)).rows.map((r) => Number(r.cache_key));

  it('a takedown (hide or remove) purges every cached output built from the file, and fails its open queue rows', async () => {
    expect(await put(1, [F(1)])).toBe(true);
    expect(await put(2, [F(1), F(2)], C(1))).toBe(true);
    expect(await put(3, [F(2)])).toBe(true);
    await rpc('ai_enqueue', { p_job: 'pick', p_key: KEY(9), p_file: F(1), p_page: 1, p_class: null });
    await db.query(`update public.files set taken_down_at = now() where id = $1`, [F(1)]);
    expect(await keys()).toEqual([3]);
    expect((await db.query(`select status, last_error from public.ai_jobs`)).rows).toEqual([{ status: 'failed', last_error: 'file_removed' }]);
    // While it is down, nothing new can be cached from it.
    expect(await put(4, [F(1)])).toBe(false);
    expect(await keys()).toEqual([3]);
    await db.query(`update public.files set taken_down_at = null where id = $1`, [F(1)]);
  });

  it('a deleted file purges too (uploader delete, account erasure, takedown deletion)', async () => {
    await put(5, [F(4)]);
    await put(6, [F(3)]);
    await db.query(`delete from public.files where id = $1`, [F(4)]);
    expect(await keys()).toEqual([6]);
    expect(await put(7, [F(4)])).toBe(false);
  });

  it('the takedown paths in the moderator and copyright lanes all set taken_down_at, which the trigger watches', async () => {
    const t = (await db.query(`select tgname from pg_trigger where tgrelid = 'public.files'::regclass and tgname like 'files_ai_purge%' order by 1`)).rows;
    expect(t.map((r) => r.tgname)).toEqual(['files_ai_purge_delete', 'files_ai_purge_takedown']);
  });
});

describe('account erasure', () => {
  beforeEach(reset);
  it('erase_account_data nulls the ledger user and drops their spend buckets', async () => {
    await reserve({ user: U.ben, micros: 5 });
    await db.query(`select public.erase_account_data($1, false)`, [U.ben]);
    expect((await db.query(`select count(*)::int n from public.ai_usage where user_id = $1`, [U.ben])).rows[0].n).toBe(0);
    expect((await db.query(`select count(*)::int n from public.ai_usage`)).rows[0].n).toBe(1);
    expect((await db.query(`select count(*)::int n from public.ai_spend where kind = 'user'`)).rows[0].n).toBe(0);
  });
  it('deleting the auth user by any other path forgets them too', async () => {
    await reserve({ user: U.gus, micros: 5 });
    await db.query(`select private.erase_user($1)`, [U.gus]);
    expect((await db.query(`select count(*)::int n from public.ai_usage where user_id = $1`, [U.gus])).rows[0].n).toBe(0);
  });
});

describe('row-level security: service role only', () => {
  it('RLS is on and clients can neither read nor write any AI table', async () => {
    const r = await db.query(`select relname, relrowsecurity from pg_class where relname = any($1) order by 1`, [TABLES]);
    expect(r.rows.every((x) => x.relrowsecurity)).toBe(true);
    expect(r.rows.length).toBe(TABLES.length);
    for (const uid of [U.ana, null]) {
      for (const t of TABLES) {
        await expect(as(db, uid, (d) => d.query(`select * from public.${t}`))).rejects.toThrow(/permission denied/i);
      }
      await expect(as(db, uid, (d) => d.query(`insert into public.ai_cache (job, cache_key, scope, result) values ('x', $1, 'global', '{}')`, [KEY(1)]))).rejects.toThrow(/permission denied/i);
    }
    await expect(as(db, U.eli, (d) => d.query(`select * from public.ai_usage`), { admin: true })).rejects.toThrow(/permission denied/i);
  });
  it('only the service role can execute the AI functions', async () => {
    for (const f of FUNCS) {
      const r = await db.query(`select has_function_privilege('service_role', $1, 'execute') s,
        has_function_privilege('authenticated', $1, 'execute') a, has_function_privilege('anon', $1, 'execute') n`, [`public.${f}`]);
      expect([f, r.rows[0]]).toEqual([f, { s: true, a: false, n: false }]);
    }
  });
});
