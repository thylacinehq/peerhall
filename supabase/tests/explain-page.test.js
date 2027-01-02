// "Explain this page": the edge function's request handling, the output cleaner (only ids that are on the page),
// the schema, and the whole path through callAI with the fake provider. The two copies of explain-core.ts (server
// and reader) must stay identical.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createGateway } from '../functions/_shared/ai/gateway.ts';
import { fakeProvider } from '../functions/_shared/ai/providers.ts';
import { JOBS } from '../functions/_shared/ai/jobs.ts';
import { validate } from '../functions/_shared/ai/schema.ts';
import { EXPLAIN_ASK_SCHEMA, EXPLAIN_SCHEMA, AREA_MAX_SHARE, areaBox, cleanExplanation, capWords, focusScope, itemLines } from '../functions/_shared/ai/explain-core.ts';
import { toGeminiSchema } from '../functions/_shared/ai/providers.ts';
import { handle, MAX_ITEMS } from '../functions/explain-page/logic.ts';

const FILE = 'f0000000-0000-4000-8000-000000000001';
const CLASS = 'c0000000-0000-4000-8000-000000000001';
const USER = 'a0000000-0000-4000-8000-0000000000a1';
const ITEMS = [
  { id: 't0', str: 'Dijkstra', box: [0.094, 0.068, 0.102, 0.02] },
  { id: 't1', str: 'Relaxation', box: [0.094, 0.401, 0.117, 0.016] },
  { id: 't2', str: '-2', box: [0.272, 0.687, 0.02, 0.012] },
];
const IDS = new Set(ITEMS.map((i) => i.id));
const GOOD = {
  explanation: 'Dijkstra finds shortest paths from one source.',
  steps: [
    { say: 'Start here.', draw: [{ kind: 'highlight', items: ['t1', 't9'] }, { kind: 'arrow', fromItem: 't1', to: { x: 1.3, y: 0.4 }, label: 'relax every edge' }] },
    { say: 'A negative edge breaks it.', draw: [{ kind: 'circle', items: ['t2'] }, { kind: 'table', rows: [['v', 'dist'], ['a', '2']] }] },
  ],
};

describe('explain-core', () => {
  it('the reader has the very same file', () => {
    const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
    expect(read('../../prototype/src/features/notes/explain/explain-core.ts')).toBe(read('../functions/_shared/ai/explain-core.ts'));
  });

  it('the schema takes a good reply and refuses a wrong shape', () => {
    expect(validate(GOOD, EXPLAIN_SCHEMA)).toBeNull();
    expect(validate({ explanation: 'x' }, EXPLAIN_SCHEMA)).toMatch(/steps: missing/);
    expect(validate({ ...GOOD, publish: true }, EXPLAIN_SCHEMA)).toMatch(/not allowed/);
    expect(validate({ explanation: 'x', steps: [{ say: 'a', draw: [{ kind: 'erase', items: [] }] }] }, EXPLAIN_SCHEMA)).toMatch(/allowed values/);
    expect(validate({ explanation: 'x', steps: [{ say: 'a', draw: [{ kind: 'note', at: { x: 'left', y: 0 }, text: 'hi' }] }] }, EXPLAIN_SCHEMA)).toMatch(/number/);
    expect(validate({ explanation: 'x', steps: [{ say: 'a', draw: [{ kind: 'note', at: { x: 0.1, y: 0.1, z: 1 }, text: 'hi' }] }] }, EXPLAIN_SCHEMA)).toMatch(/not allowed/);
  });

  it('drops ids that are not on the page, and a mark left with none', () => {
    const out = cleanExplanation({
      explanation: 'x',
      steps: [{ say: 's', draw: [
        { kind: 'highlight', items: ['t0', 't9', 't0', 'x"><script>'] },
        { kind: 'circle', items: ['t42'] },
        { kind: 'arrow', fromItem: 't7', to: { x: 1.2, y: 0.5 } },
        { kind: 'arrow', fromItem: 't1', to: { x: 9, y: -3 }, label: '' },
      ] }],
    }, IDS);
    expect(out.steps[0].draw).toEqual([
      { kind: 'highlight', items: ['t0'] },
      { kind: 'arrow', fromItem: 't1', to: { x: 2, y: 0 } },
    ]);
  });

  it('keeps only the fields of each kind; cuts text; caps steps, marks and words', () => {
    const out = cleanExplanation({
      explanation: Array.from({ length: 200 }, (_, i) => `w${i}`).join(' '),
      steps: Array.from({ length: 9 }, () => ({ say: '  spaced   out  ', draw: [
        { kind: 'note', at: { x: 0.5, y: 0.5 }, text: 'n'.repeat(500), items: ['t0'], rows: [['x']] },
        { kind: 'table', rows: [['a', 'b', 'c', 'd', 'e'], [], ['', ''], ['1', 2]], at: { x: 1.5, y: 0.2 } },
        { kind: 'graph', nodes: [{ id: 's', label: 'S' }, { id: 'a', label: '' }, { id: 's', label: 'dup' }], edges: [['s', 'a', 2], ['s', 'zz'], ['a', 'a']] },
        { kind: 'graph', nodes: [{ id: 'only' }], edges: [] },
      ] })),
    }, IDS);
    expect(out.explanation.split(' ').length).toBe(120);
    expect(out.explanation.endsWith('…')).toBe(true);
    expect(out.steps.length).toBe(6);
    expect(out.steps[0].say).toBe('spaced out');
    expect(out.steps[0].draw).toEqual([
      { kind: 'note', at: { x: 0.5, y: 0.5 }, text: 'n'.repeat(80) },
      { kind: 'table', at: { x: 1.5, y: 0.2 }, rows: [['a', 'b', 'c', 'd'], ['1', '2']] },
      { kind: 'graph', nodes: [{ id: 's', label: 'S' }, { id: 'a', label: 'a' }], edges: [['s', 'a', '2']] },
    ]);
    expect(capWords('a b', 5)).toBe('a b');
    expect(cleanExplanation(null, IDS)).toEqual({ explanation: '', steps: [] });
  });

  it('keeps a pen style that belongs to the kind and drops one that does not (an optional field)', () => {
    const out = cleanExplanation({
      explanation: 'x',
      steps: [{ say: 's', draw: [
        { kind: 'highlight', items: ['t0'], style: 'underline' },
        { kind: 'highlight', items: ['t0'], style: 'box' },
        { kind: 'circle', items: ['t1'], style: 'check' },
        { kind: 'circle', items: ['t1'], style: 'scribble' },
      ] }],
    }, IDS);
    expect(out.steps[0].draw).toEqual([
      { kind: 'highlight', items: ['t0'], style: 'underline' },
      { kind: 'highlight', items: ['t0'] },
      { kind: 'circle', items: ['t1'], style: 'check' },
      { kind: 'circle', items: ['t1'] },
    ]);
    expect(validate({ explanation: 'x', steps: [{ say: 'a', draw: [{ kind: 'circle', items: ['t1'], style: 'ring' }] }] }, EXPLAIN_SCHEMA)).toBeNull();
    expect(validate({ explanation: 'x', steps: [{ say: 'a', draw: [{ kind: 'circle', items: ['t1'], style: 'zigzag' }] }] }, EXPLAIN_SCHEMA)).toMatch(/allowed values/);
  });

  it('an area rings part of the picture: clamped, corners in order, dropped when degenerate or over 35% of the page', () => {
    const area = (box, style) => cleanExplanation({ explanation: 'x', steps: [{ say: 's', draw: [{ kind: 'area', box, ...(style ? { style } : {}) }] }] }, IDS).steps[0]?.draw ?? [];
    expect(area([0.2, 0.3, 0.5, 0.45])).toEqual([{ kind: 'area', box: [0.2, 0.3, 0.5, 0.45] }]);
    // Corners swapped, off the page, too many decimals: put right.
    expect(area([0.51234, 0.45, -0.3, 0.3])).toEqual([{ kind: 'area', box: [0, 0.3, 0.512, 0.45] }]);
    expect(area([0.7, 0.8, 1.4, 1.2])).toEqual([{ kind: 'area', box: [0.7, 0.8, 1, 1] }]);
    expect(area([0.2, 0.3, 0.5, 0.45], 'box')).toEqual([{ kind: 'area', box: [0.2, 0.3, 0.5, 0.45], style: 'box' }]);
    expect(area([0.2, 0.3, 0.5, 0.45], 'warn')).toEqual([{ kind: 'area', box: [0.2, 0.3, 0.5, 0.45] }]);
    // Degenerate: a line, a dot, too thin to see.
    for (const box of [[0.2, 0.3, 0.2, 0.6], [0.4, 0.4, 0.4, 0.4], [0.1, 0.5, 0.9, 0.505]]) expect(area(box)).toEqual([]);
    // Too much of the page: over 35% (v8; it was 40%), and the whole page.
    expect(AREA_MAX_SHARE).toBe(0.35);
    expect(area([0, 0, 0.7, 0.6])).toEqual([]);
    expect(area([-1, -1, 2, 2])).toEqual([]);
    expect(area([0, 0, 0.6, 0.6])).toEqual([]);
    expect(area([0, 0, 0.5, 0.7])).toHaveLength(1);
    // Not a box at all.
    for (const box of [undefined, [0.1, 0.2, 0.3], [0.1, 0.2, 0.3, '0.4'], [0.1, 0.2, 0.3, NaN], 'big']) expect(areaBox(box)).toBeNull();
    // Only its own fields are kept.
    expect(cleanExplanation({ explanation: 'x', steps: [{ say: 's', draw: [{ kind: 'area', box: [0.2, 0.3, 0.5, 0.45], items: ['t0'], text: 'hi' }] }] }, IDS).steps[0].draw)
      .toEqual([{ kind: 'area', box: [0.2, 0.3, 0.5, 0.45] }]);
  });

  it('on a looped part an area must sit on that part', () => {
    const scope = focusScope([{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.1 }, { x: 0.3, y: 0.3 }], ITEMS);
    const keep = (box) => cleanExplanation({ explanation: 'x', steps: [{ say: 's', draw: [{ kind: 'area', box }] }] }, IDS, undefined, scope).steps[0]?.draw ?? [];
    expect(keep([0.12, 0.12, 0.25, 0.25])).toHaveLength(1);
    expect(keep([0.6, 0.7, 0.8, 0.9])).toEqual([]);
  });

  it('the schema takes an area, and Gemini gets it as an array of numbers', () => {
    const plan = { explanation: 'x', steps: [{ say: 'a', draw: [{ kind: 'area', box: [0.1, 0.2, 0.3, 0.4], style: 'ring' }] }] };
    expect(validate(plan, EXPLAIN_SCHEMA)).toBeNull();
    expect(validate(plan, EXPLAIN_ASK_SCHEMA)).toBeNull();
    expect(validate({ explanation: 'x', steps: [{ say: 'a', draw: [{ kind: 'area', box: ['a', 0, 1, 1] }] }] }, EXPLAIN_SCHEMA)).toMatch(/number/);
    expect(validate({ explanation: 'x', steps: [{ say: 'a', draw: [{ kind: 'area', box: [0, 0, 1, 1, 1] }] }] }, EXPLAIN_SCHEMA)).toBeTruthy();
    const g = toGeminiSchema(EXPLAIN_ASK_SCHEMA).properties.steps.items.properties.draw.items;
    expect(g.properties.kind.enum).toContain('area');
    expect(g.properties.box).toEqual({ type: 'ARRAY', items: { type: 'NUMBER' } });
  });

  it('prompt v7 says the picture is the real page, to read it when the text is garbled, and how to ring an area', () => {
    const ins = JOBS.explain_page.instruction;
    expect(ins).toMatch(/A picture of the page comes too: it shows the real page, with its figures, formulas and scans\./);
    expect(ins).toMatch(/The text items give the ids for marks\./);
    expect(ins).toMatch(/When the text is thin or garbled \(LaTeX math often is\), read the content from the picture\./);
    expect(ins).toMatch(/area \{box: \[x0, y0, x1, y1\], style\}/);
    expect(ins).not.toMatch(/may come too/);
  });

  it('writes the page one item per line', () => {
    expect(itemLines(ITEMS.slice(0, 1))).toBe('t0 [0.094, 0.068, 0.102, 0.02] Dijkstra');
  });
});

describe('explain-page handler', () => {
  const fileRow = { id: FILE, class_id: CLASS, status: 'ready', taken_down_at: null };
  function deps({ file = fileRow, result = { outcome: 'ok', data: GOOD, cached: false } } = {}) {
    const calls = [];
    return { calls, site: 'staging', getFile: async (id) => (id === FILE ? file : null), freeKeyRealContent: true, callAI: async (a) => { calls.push(a); return result; }, isTeam: async () => true };
  }
  const body = (over = {}) => ({ fileId: FILE, page: 4, items: ITEMS, topic: 'Dijkstra', ...over });

  it('passes the page as untrusted data, scoped to the class, with the file as the source; cleans the answer', async () => {
    const d = deps();
    const r = await handle(body({ question: 'Why not negative weights?' }), USER, d);
    expect(r.status).toBe(200);
    expect(r.body.state).toBe('ok');
    expect(r.body.steps[0].draw[0]).toEqual({ kind: 'highlight', items: ['t1'] });
    const a = d.calls[0];
    expect(a).toMatchObject({ job: 'explain_page', classId: CLASS, userId: USER, sourceFileIds: [FILE], cacheKey: `${FILE}#4` });
    expect(a.input.untrusted).toEqual({ page_items: itemLines(ITEMS), topic: 'Dijkstra', question: 'Why not negative weights?' });
    expect(a.input.trusted).toBe('Page 4 of the file.');
    expect(a.input.images).toBeUndefined();
  });

  it('the "show the button?" probe answers from the team check alone, and fails closed', async () => {
    const d = deps();
    expect(await handle({ check: true }, USER, { ...d, isTeam: async (u) => u === USER })).toEqual({ status: 200, body: { team: true, show: true } });
    expect(await handle({ check: true }, USER, { ...d, isTeam: async () => false })).toEqual({ status: 200, body: { team: false, show: false } });
    expect(await handle({ check: true }, USER, { ...d, isTeam: async () => { throw new Error('no function'); } })).toEqual({ status: 200, body: { team: false, show: false } });
    expect(await handle({ check: true }, USER, { ...d, isTeam: async () => 'yes' })).toEqual({ status: 200, body: { team: false, show: false } });
    expect(d.calls.length).toBe(0);
  });

  it('a page picture goes as an image part, JPEG only', async () => {
    const d = deps();
    await handle(body({ image: { mime: 'image/jpeg', data: 'QUJD' } }), USER, d);
    expect(d.calls[0].input.images).toEqual([{ mime: 'image/jpeg', data: 'QUJD' }]);
    expect((await handle(body({ image: { mime: 'image/png', data: 'QUJD' } }), USER, d)).status).toBe(400);
  });

  it('refuses bad input before reading anything', async () => {
    const d = deps();
    const bad = [
      body({ fileId: 'nope' }), body({ page: 0 }), body({ page: 1.5 }), body({ items: 'x' }),
      body({ items: [{ id: 'x1', str: 'a', box: [0, 0, 1, 1] }] }), body({ items: [{ id: 't1', str: 'a', box: [0, 0, 2, 1] }] }),
      body({ items: [ITEMS[0], ITEMS[0]] }), body({ items: Array.from({ length: MAX_ITEMS + 1 }, (_, i) => ({ id: `t${i}`, str: 'a', box: [0, 0, 0, 0] })) }),
      body({ question: 'q'.repeat(301) }), body({ topic: 5 }), body({ items: [] }),
    ];
    for (const b of bad) expect((await handle(b, USER, d)).status).toBe(400);
    expect(d.calls.length).toBe(0);
  });

  it('a file the caller cannot read, or one taken down, is a 404 and never reaches the model', async () => {
    for (const file of [null, { ...fileRow, taken_down_at: '2026-12-15T00:00:00Z' }, { ...fileRow, status: 'queued' }]) {
      const d = deps({ file });
      expect(await handle(body(), USER, d)).toEqual({ status: 404, body: { error: 'file' } });
      expect(d.calls.length).toBe(0);
    }
  });

  it('every refusal from the gateway comes back as a typed off state', async () => {
    for (const outcome of ['ai_off', 'not_team', 'over_cap', 'error']) {
      expect(await handle(body(), USER, deps({ result: { outcome, reason: 'x' } }))).toEqual({ status: 200, body: { state: outcome } });
    }
  });

  it('a provider still rate limited or overloaded after the retry is "busy"; any other failure stays "error"', async () => {
    for (const [code, state] of [['http_429', 'busy'], ['http_503', 'busy'], ['timeout', 'error'], ['bad_output', 'error'], [undefined, 'error']]) {
      const r = await handle(body(), USER, deps({ result: { outcome: 'error', reason: 'x', ...(code ? { code } : {}) } }));
      expect([code, r]).toEqual([code, { status: 200, body: { state } }]);
    }
    // A cap is never "busy", whatever the code.
    expect((await handle(body(), USER, deps({ result: { outcome: 'over_cap', reason: 'x', code: 'http_429' } }))).body).toEqual({ state: 'over_cap' });
  });

  it('end to end through callAI: a student is not_team, a team member gets the cleaned answer, then a cache hit', async () => {
    const store = {
      cache: new Map(), n: 0,
      async cacheGet(j, k, s) { return this.cache.get(`${j}|${k}|${s}`) ?? null; },
      async cachePut(j, k, s, r) { this.cache.set(`${j}|${k}|${s}`, r); return true; },
      async reserve() { throw new Error('the money path must not run'); },
      async reserveCalls() { return `u${++this.n}`; },
      async settle() {}, async record() {},
    };
    // Prompt v6 does not ask for `work` (the request schema leaves it out, so Gemini cannot write it).
    const provider = fakeProvider({ reply: GOOD, tokensIn: 900, tokensOut: 200 });
    const team = new Set();
    const callAI = createGateway({ env: { get: (n) => ({ AI_ENABLED: '1', GEMINI_FREE_DEV_KEY: 'k' })[n] }, store, providers: { gemini: provider }, jobs: JOBS, isTeam: async (u) => team.has(u), log: () => {} });
    const d = { site: 'staging', getFile: async () => fileRow, freeKeyRealContent: true, callAI, isTeam: async (u) => team.has(u) };
    expect((await handle(body(), USER, d)).body).toEqual({ state: 'not_team' });
    expect(provider.calls.length).toBe(0);
    team.add(USER);
    const r = await handle(body(), USER, d);
    expect(r.body).toMatchObject({ state: 'ok', cached: false, explanation: GOOD.explanation });
    expect(r.body.steps[0].draw).toEqual([{ kind: 'highlight', items: ['t1'] }, GOOD.steps[0].draw[1]]);
    expect(r.body).not.toHaveProperty('work');
    expect(JSON.stringify(r.body)).not.toContain('s-b-a');
    expect(provider.calls[0].user).toContain('<untrusted_page_items>');
    expect(provider.calls[0].system).toMatch(/Never invent page content/);
    expect((await handle(body(), USER, d)).body.cached).toBe(true);
  });
});
