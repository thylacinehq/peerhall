// "Explain this page" on two sites with two keys (founder, 2027-01-02): the main site only ever uses GEMINI_PAID_KEY;
// staging is team only, free key first, then the live one. The site comes from the Origin header, which can be forged,
// so a non-team user must never reach the free key whatever it says. Drives handle() and the real gateway with an
// environment that records every name read. The last part runs over the real SQL: money caps and row-level security.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { JOBS, EXPLAIN_LIVE_CLASS_DAILY_MICROS, EXPLAIN_LIVE_USER_DAILY_MICROS } from '../functions/_shared/ai/jobs.ts';
import { aiSwitch, createGateway } from '../functions/_shared/ai/gateway.ts';
import { fakeProvider } from '../functions/_shared/ai/providers.ts';
import { ProviderError } from '../functions/_shared/ai/types.ts';
import { rpcStore } from '../functions/_shared/ai/store.ts';
import { DEMO_FOOTER, DEMO_SAMPLE_SHA256 } from '../functions/explain-page/samples.ts';
import { handle, siteOf, MAX_ITEMS, MAX_PAGE_CHARS, MAX_QUESTION, MAX_TOPIC } from '../functions/explain-page/logic.ts';
import { makeDb, as, U, F, C } from './setup.js';

const FILE = 'f0000000-0000-4000-8000-000000000001';
const CLASS = 'c0000000-0000-4000-8000-000000000001';
const STUDENT = 'a0000000-0000-4000-8000-0000000000a1';
const TEAM = 'a0000000-0000-4000-8000-0000000000b2';
const MAIN = 'https://peerhall.pages.dev';
const STAGING = 'https://staging.peerhall.pages.dev';
const LOCAL = 'http://localhost:5190';
/** Everything that is not exactly staging or localhost. */
const NOT_STAGING = [MAIN, undefined, null, '', 'null', 'https://evil.example', 'https://abc123.peerhall.pages.dev', 'http://staging.peerhall.pages.dev',
  `${STAGING}.evil.example`, `${STAGING}/`, `${STAGING}:8443`, 'https://staging-peerhall.pages.dev', 'http://localhost.evil.example', 'http://localhost:5190@evil.example',
  'https://localhost:5190', 'http://tauri.localhost', 'tauri://localhost', `${LOCAL}\nx`];
const KEYS = { AI_ENABLED: '1', GEMINI_FREE_DEV_KEY: 'free', GEMINI_PAID_KEY: 'live' };
const ITEMS = [{ id: 't0', str: 'Greedy method', box: [0.1, 0.05, 0.4, 0.03] }, { id: 't1', str: 'Pick the best ratio first.', box: [0.1, 0.2, 0.5, 0.02] }];
const PLAN = { explanation: 'Take the best ratio first.', steps: [{ say: 'This is the trick.', draw: [{ kind: 'note', at: { x: 1.2, y: 0.2 }, text: 'best value per kg first' }] }] };
const ROW = { id: FILE, class_id: CLASS, status: 'ready', taken_down_at: null, sha256: 'a'.repeat(64), share_level: 'class' };

/** One function deployment: real gateway, recorded environment, a provider that can fail for one key. */
function world({ vars = KEYS, file = ROW, realContent = true, freeCalls = Infinity, moneyLeft = Infinity, fail = {} } = {}) {
  const reads = [];
  const env = { get: (n) => { reads.push(n); return vars[n]; } };
  const w = { reads, keys: [], reserved: [], cache: new Map(), n: 0, free: freeCalls };
  const store = {
    async cacheGet(j, k, s) { return w.cache.get(`${j}|${k}|${s}`) ?? null; },
    async cachePut(j, k, s, r) { w.cache.set(`${j}|${k}|${s}`, r); return true; },
    async reserve(a) { w.reserved.push(a); return moneyLeft-- > 0 ? `m${++w.n}` : null; },
    async reserveCalls() { return w.free-- > 0 ? `c${++w.n}` : null; },
    async settle() {}, async record() {},
  };
  const gemini = { name: 'gemini', async call(req) {
    w.keys.push(req.key);
    if (fail[req.key]) throw new ProviderError('x', fail[req.key] === 'http_429', fail[req.key]);
    return { text: JSON.stringify(PLAN), tokensIn: 7000, tokensOut: 700 };
  } };
  const isTeam = async (u) => u === TEAM;
  const callAI = createGateway({ env, store, providers: { gemini }, jobs: JOBS, isTeam, sleep: async () => {}, random: () => 0, log: () => {} });
  w.ask = (origin, user, body = { fileId: FILE, page: 1, items: ITEMS }) => handle(body, user, {
    site: siteOf(origin), liveOn: aiSwitch(env, JOBS.explain_page_live.provider).on, isTeam, freeKeyRealContent: realContent, callAI,
    getFile: async () => (typeof file === 'function' ? file(user) : file),
  });
  return w;
}

describe('the main site: the live key only', () => {
  it('anything but the exact staging origin or localhost is the main site', () => {
    for (const o of NOT_STAGING) expect([o, siteOf(o)]).toEqual([o, 'main']);
    for (const o of [STAGING, LOCAL, 'http://127.0.0.1:5190', 'http://localhost']) expect([o, siteOf(o)]).toEqual([o, 'staging']);
  });

  it('a student and a team member are both answered on the live key', async () => {
    for (const origin of NOT_STAGING)
      for (const user of [STUDENT, TEAM]) {
        const w = world();
        expect((await w.ask(origin, user)).body).toMatchObject({ state: 'ok', explanation: PLAN.explanation });
        expect(new Set(w.keys)).toEqual(new Set(['live']));
      }
  });

  it('no main-site path reads the free key: not when the live key is missing, capped, rate limited or failing, not for a sample', async () => {
    const sample = { ...ROW, sha256: [...DEMO_SAMPLE_SHA256][0] };
    const sampleItems = [...ITEMS, { id: 't2', str: DEMO_FOOTER, box: [0.1, 0.97, 0.3, 0.01] }];
    const polygon = [{ x: 0.05, y: 0.15 }, { x: 0.7, y: 0.15 }, { x: 0.7, y: 0.25 }, { x: 0.05, y: 0.25 }];
    const cases = [
      [{}, 'ok'], [{ vars: { AI_ENABLED: '1', GEMINI_FREE_DEV_KEY: 'free' } }, 'ai_off'], [{ vars: { ...KEYS, AI_ENABLED: '0' } }, 'ai_off'],
      [{ moneyLeft: 0 }, 'over_cap'], [{ fail: { live: 'http_429' } }, 'busy'], [{ fail: { live: 'http_400' } }, 'error'], [{ file: sample }, 'ok'],
    ];
    const bodies = [{ check: true }, { fileId: FILE, page: 1, items: ITEMS }, { fileId: FILE, page: 1, items: sampleItems },
      { fileId: FILE, page: 1, items: ITEMS, focus: { polygon, items: ['t1'], text: 'x', question: 'Why?' } }];
    for (const [opts, state] of cases)
      for (const realContent of [true, false])
        for (const user of [STUDENT, TEAM])
          for (const origin of NOT_STAGING)
            for (const body of bodies) {
              const w = world({ ...opts, realContent });
              const r = await w.ask(origin, user, body);
              if (!body.check) expect(r).toMatchObject({ status: 200, body: { state } });
              expect(w.reads).not.toContain('GEMINI_FREE_DEV_KEY');
              expect(w.keys).not.toContain('free');
            }
  });

  it('a deployment with no live key: the probe hides the button and a call is a plain off note', async () => {
    const w = world({ vars: { AI_ENABLED: '1', GEMINI_FREE_DEV_KEY: 'free' } });
    expect(await w.ask(MAIN, STUDENT, { check: true })).toEqual({ status: 200, body: { team: false, show: false } });
    expect(await w.ask(MAIN, STUDENT)).toEqual({ status: 200, body: { state: 'ai_off' } });
  });
});

describe('a forged origin', () => {
  it('a non-team user claiming staging or localhost reaches no key at all, whatever the switches', async () => {
    for (const origin of [STAGING, LOCAL, 'http://127.0.0.1:1'])
      for (const opts of [{}, { realContent: false }, { vars: { AI_ENABLED: '1', GEMINI_FREE_DEV_KEY: 'free' } }, { freeCalls: 0 }, { fail: { free: 'http_429' } }]) {
        const w = world(opts);
        expect(await w.ask(origin, STUDENT)).toEqual({ status: 200, body: { state: 'not_team' } });
        expect(w.keys).toEqual([]);
      }
  });
  it('the gateway refuses the free job to a non-team user even if the handler is skipped', async () => {
    const provider = fakeProvider({ reply: PLAN });
    const callAI = createGateway({ env: { get: (n) => KEYS[n] }, store: {}, providers: { gemini: provider }, jobs: JOBS, isTeam: async () => false, log: () => {} });
    expect((await callAI({ job: 'explain_page', input: { untrusted: { a: 'x' } }, schema: {}, classId: CLASS, userId: STUDENT })).outcome).toBe('not_team');
    expect(provider.calls).toHaveLength(0);
  });
});

describe('staging: the team, free key first', () => {
  it('uses the free key while it works, and only that', async () => {
    for (const origin of [STAGING, LOCAL]) {
      const w = world();
      expect((await w.ask(origin, TEAM)).body.state).toBe('ok');
      expect(new Set(w.keys)).toEqual(new Set(['free']));
      expect(w.reserved).toEqual([]);
    }
  });
  it('falls back to the live key when the free one is missing, over its call cap or rate limited', async () => {
    for (const opts of [{ vars: { AI_ENABLED: '1', GEMINI_PAID_KEY: 'live' } }, { freeCalls: 0 }, { fail: { free: 'http_429' } }]) {
      const w = world(opts);
      expect((await w.ask(STAGING, TEAM)).body.state).toBe('ok');
      expect(w.keys.at(-1)).toBe('live');
      expect(w.reserved.length).toBeGreaterThan(0);
    }
  });
  it('any other free-key failure does not spend money', async () => {
    for (const code of ['http_400', 'http_503', 'blocked']) {
      const w = world({ fail: { free: code } });
      await w.ask(STAGING, TEAM);
      expect(w.keys).not.toContain('live');
    }
  });
  it('with no live key the free key\'s own refusal stands', async () => {
    const vars = { AI_ENABLED: '1', GEMINI_FREE_DEV_KEY: 'free' };
    expect((await world({ vars, freeCalls: 0 }).ask(STAGING, TEAM)).body).toEqual({ state: 'over_cap' });
    expect((await world({ vars, fail: { free: 'http_429' } }).ask(STAGING, TEAM)).body).toEqual({ state: 'busy' });
    expect((await world({ vars: { AI_ENABLED: '1' } }).ask(STAGING, TEAM)).body).toEqual({ state: 'ai_off' });
  });
  it('without FREE_KEY_REAL_CONTENT real notes skip the free key and use the live one', async () => {
    const w = world({ realContent: false });
    expect((await w.ask(STAGING, TEAM)).body.state).toBe('ok');
    expect(w.keys).not.toContain('free');
    expect(w.reads).not.toContain('GEMINI_FREE_DEV_KEY');
  });
});

describe('the "show the button?" probe', () => {
  it('a student: yes on the main site once the live key is on, no on staging; the team: yes on both', async () => {
    const show = async (origin, user) => (await world().ask(origin, user, { check: true })).body;
    expect(await show(MAIN, STUDENT)).toEqual({ team: false, show: true });
    expect(await show(STAGING, STUDENT)).toEqual({ team: false, show: false });
    expect(await show(STAGING, TEAM)).toEqual({ team: true, show: true });
    expect(await show(MAIN, TEAM)).toEqual({ team: true, show: true });
  });
  it('index.ts takes the site from the Origin header and the switch from the live job', () => {
    const src = readFileSync(new URL('../functions/explain-page/index.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/site: siteOf\(req\.headers\.get\('origin'\)\)/);
    expect(src).toMatch(/liveOn: aiSwitch\(\{ get: \(name\) => Deno\.env\.get\(name\) \}, JOBS\.explain_page_live\.provider\)\.on/);
    expect(src).not.toMatch(/FREE_DEV_KEY/);
  });
});

describe('the live job', () => {
  it('is not devOnly, is priced, pinned and capped by money, and runs the same prompt as the free one', () => {
    const live = JOBS.explain_page_live;
    expect(live).toMatchObject({ provider: 'gemini', model: 'gemini-3.5-flash-lite', priceInPerM: 0.3, priceOutPerM: 2.5, cacheScope: 'class',
      perUserDaily: EXPLAIN_LIVE_USER_DAILY_MICROS, perClassDaily: EXPLAIN_LIVE_CLASS_DAILY_MICROS });
    expect(live).not.toHaveProperty('devOnly');
    expect(live).not.toHaveProperty('callCaps');
    for (const k of ['instruction', 'promptVersion', 'model', 'maxTokens']) expect(live[k]).toBe(JOBS.explain_page[k]);
  });
  it('the largest page a reader can send still fits under one person\'s daily cap', async () => {
    const len = MAX_PAGE_CHARS / MAX_ITEMS;
    const items = Array.from({ length: MAX_ITEMS }, (_, i) => ({ id: `t${1000 + i}`, str: '\u0d05'.repeat(len), box: [0.123, 0.123, 0.123, 0.123] }));
    const focus = { polygon: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], items: ['t1000'], text: 'x', question: '\u0d05'.repeat(MAX_QUESTION) };
    const w = world();
    const r = await w.ask(MAIN, STUDENT, { fileId: FILE, page: 1, items, focus, topic: '\u0d05'.repeat(MAX_TOPIC), image: { mime: 'image/jpeg', data: 'QUJD' } });
    expect(r.body.state).toBe('ok');
    const most = Math.max(...w.reserved.map((a) => a.reserveMicros));
    expect(most).toBeGreaterThan(50_000);
    expect(most).toBeLessThan(EXPLAIN_LIVE_USER_DAILY_MICROS);
  });
});

describe('who can see a cached answer', () => {
  it('an answer cached from a file is never given to someone who cannot open that file', async () => {
    const w = world({ file: (user) => (user === TEAM ? ROW : null) });
    expect((await w.ask(MAIN, TEAM)).body.cached).toBe(false);
    expect((await w.ask(MAIN, TEAM)).body.cached).toBe(true);
    const calls = w.keys.length;
    expect(await w.ask(MAIN, STUDENT)).toEqual({ status: 404, body: { error: 'file' } });
    expect(w.keys.length).toBe(calls);
  });
  it('the same page in another file with the same hash does not hit it (not shared publicly)', async () => {
    const other = 'f0000000-0000-4000-8000-000000000002';
    const w = world({ file: (user) => (user === TEAM ? ROW : { ...ROW, id: other }) });
    await w.ask(MAIN, TEAM);
    expect((await w.ask(MAIN, STUDENT, { fileId: other, page: 1, items: ITEMS })).body.cached).toBe(false);
    expect([...w.cache.keys()].every((k) => k.endsWith(`|${CLASS}`))).toBe(true);
  });
});

describe('over the real database', () => {
  let db;
  beforeAll(async () => { db = await makeDb(); });
  const rpc = async (fn, args) => {
    const names = Object.keys(args);
    await db.exec('set role service_role');
    try {
      const r = await db.query(`select * from public.${fn}(${names.map((k, i) => `${k} => $${i + 1}`).join(', ')})`, names.map((k) => args[k]));
      const one = r.fields.length === 1 && r.fields[0].name === fn;
      return { data: one ? r.rows[0][fn] : r.rows, error: null };
    } catch (e) {
      return { data: null, error: { message: e.message } };
    } finally { await db.exec('reset role'); }
  };
  const ROWS = 'select id, class_id, status, taken_down_at, sha256, share_level from public.files where id = $1';
  const getFile = (uid) => async (id) => (await as(db, uid, (q) => q.query(ROWS, [id]))).rows[0] ?? null;

  it('a classmate is answered and charged to the ledger; an outsider gets 404 for the same cached page and spends nothing', async () => {
    const files = (await db.query(`select id, class_id, share_level, uploader_id from public.files where class_id is not null and share_level = 'class' and taken_down_at is null and status in ('ready', 'uploaded')`)).rows;
    let pick;
    for (const f of files) {
      const can = [], cannot = [];
      for (const u of Object.values(U)) ((await getFile(u)(f.id)) ? can : cannot).push(u);
      if (can.length && cannot.length) { pick = { f, member: can.find((u) => u !== f.uploader_id) ?? can[0], outsider: cannot[0] }; break; }
    }
    expect(pick).toBeTruthy();
    const provider = { name: 'gemini', keys: [], async call(r) { this.keys.push(r.key); return { text: JSON.stringify(PLAN), tokensIn: 7000, tokensOut: 700 }; } };
    const callAI = createGateway({ env: { get: (n) => KEYS[n] }, store: rpcStore(rpc), providers: { gemini: provider }, jobs: JOBS, isTeam: async () => false, log: () => {} });
    const ask = (uid) => handle({ fileId: pick.f.id, page: 1, items: ITEMS }, uid, { site: 'main', liveOn: true, isTeam: async () => false, callAI, getFile: getFile(uid) });
    expect((await ask(pick.member)).body).toMatchObject({ state: 'ok', cached: false });
    const calls = provider.keys.length;
    expect(provider.keys.every((k) => k === 'live')).toBe(true);
    const ledger = (await db.query(`select job, cost_micros::int c, outcome, user_id from public.ai_usage where outcome = 'ok'`)).rows;
    expect(ledger.length).toBe(calls);
    for (const l of ledger) expect(l).toEqual({ job: 'explain_page_live', c: 7000 * 0.3 + 700 * 2.5, outcome: 'ok', user_id: pick.member });
    expect((await ask(pick.member)).body.cached).toBe(true);
    expect(await ask(pick.outsider)).toEqual({ status: 404, body: { error: 'file' } });
    expect(provider.keys.length).toBe(calls);

    // The per-person cap, then the class cap, then the monthly cap refuse before the provider is called.
    const fresh = (uid, n) => handle({ fileId: pick.f.id, page: 1 + n, items: ITEMS }, uid, { site: 'main', liveOn: true, isTeam: async () => false, callAI, getFile: getFile(uid) });
    for (const [kind, cap] of [['user', EXPLAIN_LIVE_USER_DAILY_MICROS], ['class', EXPLAIN_LIVE_CLASS_DAILY_MICROS], ['global', 5_000_000]]) {
      await db.query(`update public.ai_spend set spent_micros = case when kind = $1 then $2::bigint - 1 else 0 end`, [kind, cap]);
      expect([kind, (await fresh(pick.member, 1)).body]).toEqual([kind, { state: 'over_cap' }]);
    }
    expect(provider.keys.length).toBe(calls);
  });
});
