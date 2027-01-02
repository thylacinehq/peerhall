// explain-page on the FREE Gemini key: the founder has not approved sending real student content there. While the
// job is devOnly (the gateway reads GEMINI_FREE_DEV_KEY), only bundled demo sample files go to the model, unless the
// secret FREE_KEY_REAL_CONTENT=1 is set. A sample is known on the server by its stored sha256 AND the sample footer on
// the page sent (functions/explain-page/samples.ts). Also here: a public file's answer is cached globally by sha256.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JOBS } from '../functions/_shared/ai/jobs.ts';
import { createGateway } from '../functions/_shared/ai/gateway.ts';
import { fakeProvider } from '../functions/_shared/ai/providers.ts';
import { DEMO_FOOTER, DEMO_SAMPLE_SHA256 } from '../functions/explain-page/samples.ts';
import { DEMO_ONLY_MESSAGE, handle, isDemoSample } from '../functions/explain-page/logic.ts';

const SAMPLES_DIR = new URL('../../prototype/public/samples/', import.meta.url);
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const SAMPLE_SHA = sha(readFileSync(new URL('r-daa-greedy.pdf', SAMPLES_DIR)));
const FILE = 'f0000000-0000-4000-8000-000000000001';
const CLASS = 'c0000000-0000-4000-8000-000000000001';
const USER = 'a0000000-0000-4000-8000-0000000000a1';
const REAL_SHA = 'a'.repeat(64);
const ITEMS = [
  { id: 't0', str: 'Greedy method', box: [0.1, 0.05, 0.4, 0.03] },
  { id: 't1', str: 'Pick the best ratio first.', box: [0.1, 0.2, 0.5, 0.02] },
];
const SAMPLE_ITEMS = [...ITEMS, { id: 't2', str: DEMO_FOOTER, box: [0.1, 0.97, 0.33, 0.01] }];
const PLAN = { explanation: 'Take the best ratio first.', steps: [{ say: 'This is the trick.', draw: [{ kind: 'note', at: { x: 1.2, y: 0.2 }, text: 'best value per kg first' }] }] };
const row = (over = {}) => ({ id: FILE, class_id: CLASS, status: 'ready', taken_down_at: null, sha256: SAMPLE_SHA, share_level: 'class', ...over });
function deps(file, extra = {}) {
  const calls = [];
  return { calls, site: 'staging', getFile: async () => file, isTeam: async () => true, callAI: async (a) => { calls.push(a); return { outcome: 'ok', data: PLAN, cached: false }; }, ...extra };
}
/** The live key is not connected: the gateway answers ai_off for its job. */
const noLive = (file) => {
  const d = deps(file);
  const inner = d.callAI;
  d.callAI = async (a) => { const r = await inner(a); return a.job === 'explain_page_live' ? { outcome: 'ai_off', reason: 'GEMINI_PAID_KEY is not set' } : r; };
  return d;
};
const ask = (items = SAMPLE_ITEMS) => ({ fileId: FILE, page: 1, items });

describe('the sample list', () => {
  it('is exactly the bundled sample PDFs, byte for byte (rebuild a sample: update samples.ts)', () => {
    const files = readdirSync(fileURLToPath(SAMPLES_DIR)).filter((f) => f.endsWith('.pdf'));
    expect(files.length).toBeGreaterThan(5);
    const hashes = new Set(files.map((f) => sha(readFileSync(new URL(f, SAMPLES_DIR)))));
    expect([...DEMO_SAMPLE_SHA256].sort()).toEqual([...hashes].sort());
  });
  it('the footer is the one make-sample-pdfs.mjs prints', () => {
    const src = readFileSync(new URL('../../prototype/scripts/make-sample-pdfs.mjs', import.meta.url), 'utf8');
    expect(src).toContain(`'${DEMO_FOOTER}'`);
  });
});

describe('on the free key, demo samples only', () => {
  it('the free job is team only in the gateway too', () => {
    expect(JOBS.explain_page.devOnly).toBe(true);
  });

  it('a demo sample (its sha256 and its footer) is explained', async () => {
    const d = deps(row());
    const r = await handle(ask(), USER, d);
    expect(r).toMatchObject({ status: 200, body: { state: 'ok', explanation: PLAN.explanation } });
    expect(d.calls).toHaveLength(1);
  });

  it('with no live key, real notes get a clear 403 and the free key is never asked', async () => {
    for (const file of [row({ sha256: REAL_SHA }), row({ sha256: null }), row({ sha256: undefined })]) {
      const d = noLive(file);
      const r = await handle(ask(ITEMS), USER, d);
      expect(r).toEqual({ status: 403, body: { error: 'demo_only', state: 'demo_only', message: DEMO_ONLY_MESSAGE } });
      expect(d.calls.map((c) => c.job)).toEqual(['explain_page_live']);
    }
    expect(DEMO_ONLY_MESSAGE).toBe('Explain on real notes turns on when the paid AI is connected.');
  });

  it('needs both: a sample hash without the footer, or the footer on another file, is real content', async () => {
    const noFooter = noLive(row());
    expect((await handle(ask(ITEMS), USER, noFooter)).status).toBe(403);
    const forged = noLive(row({ sha256: REAL_SHA }));
    expect((await handle(ask(SAMPLE_ITEMS), USER, forged)).status).toBe(403);
    expect([...noFooter.calls, ...forged.calls].map((c) => c.job)).toEqual(['explain_page_live', 'explain_page_live']);
    expect(isDemoSample(row({ sha256: SAMPLE_SHA.toUpperCase() }), SAMPLE_ITEMS)).toBe(true);
    expect(isDemoSample(row(), [{ str: `  ${DEMO_FOOTER.replace(' ', '  ')} ` }])).toBe(true);
    expect(isDemoSample(row(), [{ str: `${DEMO_FOOTER} and my notes` }])).toBe(false);
  });

  it('a looped question on real notes is refused the same way', async () => {
    const d = noLive(row({ sha256: REAL_SHA }));
    const polygon = [{ x: 0.05, y: 0.15 }, { x: 0.7, y: 0.15 }, { x: 0.7, y: 0.25 }, { x: 0.05, y: 0.25 }];
    const r = await handle({ ...ask(ITEMS), focus: { polygon, items: ['t1'], text: 'Pick the best ratio first.', question: 'Why?' } }, USER, d);
    expect(r.status).toBe(403);
    expect(d.calls.map((c) => c.job)).toEqual(['explain_page_live']);
  });

  it('FREE_KEY_REAL_CONTENT=1 lets real notes through', async () => {
    const d = deps(row({ sha256: REAL_SHA }), { freeKeyRealContent: true });
    const r = await handle(ask(ITEMS), USER, d);
    expect(r).toMatchObject({ status: 200, body: { state: 'ok' } });
    expect(d.calls.map((c) => c.job)).toEqual(['explain_page']);
  });

  it('the "show the button?" probe is unchanged', async () => {
    expect(await handle({ check: true }, USER, deps(row({ sha256: REAL_SHA })))).toEqual({ status: 200, body: { team: true, show: true } });
  });

  it('index.ts reads the secret, and selects the columns the check needs', () => {
    const src = readFileSync(new URL('../functions/explain-page/index.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/freeKeyRealContent: Deno\.env\.get\('FREE_KEY_REAL_CONTENT'\) === '1'/);
    expect(src).toMatch(/select\('id, class_id, status, taken_down_at, sha256, share_level'\)/);
  });
});

describe('the cache key', () => {
  it('a public file: its sha256 and page, cached globally (the prompt version is in the gateway key)', async () => {
    const d = deps(row({ share_level: 'public' }));
    await handle(ask(), USER, d);
    expect(d.calls[0].cacheKey).toBe(`sha256:${SAMPLE_SHA}#1`);
    expect(d.calls[0].globalCache).toBe(true);
  });
  it('a class, college or ktu file stays per class, keyed by the file', async () => {
    for (const share_level of ['class', 'college', 'ktu']) {
      const d = deps(row({ share_level }));
      await handle(ask(), USER, d);
      expect(d.calls[0].cacheKey).toBe(`${FILE}#1`);
      expect(d.calls[0]).not.toHaveProperty('globalCache');
    }
  });
  it('a public file with no stored hash stays per class', async () => {
    const d = deps(row({ share_level: 'public', sha256: null }), { freeKeyRealContent: true });
    await handle(ask(), USER, d);
    expect(d.calls[0].cacheKey).toBe(`${FILE}#1`);
    expect(d.calls[0]).not.toHaveProperty('globalCache');
  });
  it('through the gateway: two classes opening the same public file share one answer; a class file does not', async () => {
    const store = {
      cache: new Map(), n: 0,
      async cacheGet(j, k, s) { return this.cache.get(`${j}|${k}|${s}`) ?? null; },
      async cachePut(j, k, s, r) { this.cache.set(`${j}|${k}|${s}`, r); return true; },
      async reserve() { throw new Error('money path'); },
      async reserveCalls() { return `u${++this.n}`; },
      async settle() {}, async record() {},
    };
    const provider = fakeProvider({ reply: PLAN });
    const callAI = createGateway({ env: { get: (n) => ({ AI_ENABLED: '1', GEMINI_FREE_DEV_KEY: 'k' })[n] }, store, providers: { gemini: provider }, jobs: JOBS, isTeam: async () => true, log: () => {} });
    const OTHER = 'c0000000-0000-4000-8000-000000000002';
    const run = (file) => handle(ask(), USER, { site: 'staging', getFile: async () => file, isTeam: async () => true, callAI });
    expect((await run(row({ share_level: 'public' }))).body.cached).toBe(false);
    expect((await run(row({ share_level: 'public', class_id: OTHER }))).body.cached).toBe(true);
    expect([...store.cache.keys()].every((k) => k.endsWith('|global'))).toBe(true);
    expect((await run(row({ share_level: 'class', class_id: OTHER }))).body.cached).toBe(false);
    expect([...store.cache.keys()].some((k) => k.endsWith(`|${OTHER}`))).toBe(true);
    expect(provider.calls).toHaveLength(2);
    // Who asked is never in the prompt.
    for (const c of provider.calls) expect(`${c.system}${c.user}`).not.toContain(USER);
  });
});
