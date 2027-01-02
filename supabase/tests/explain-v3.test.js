// "Explain this page", prompt version 3 and the cleaner's geometry guards: rings split instead of blobbing over
// text, no highlights on titles, at most two highlights a step, one retry for a plan that wrote nothing on the
// sheet, and how a stream that died after some steps were drawn is resumed.
import { describe, it, expect } from 'vitest';
import { createGateway } from '../functions/_shared/ai/gateway.ts';
import { fakeProvider } from '../functions/_shared/ai/providers.ts';
import { JOBS } from '../functions/_shared/ai/jobs.ts';
import { validate } from '../functions/_shared/ai/schema.ts';
import {
  BANNED_OPENERS, EXPLAIN_SCHEMA, NO_SHEET_RETRY, REDO_SAY, cleanExplanation, lineClusters, pageShape, planProblems, resumePlan,
} from '../functions/_shared/ai/explain-core.ts';
import { handle, RETRY_WITHIN_MS } from '../functions/explain-page/logic.ts';

const FILE = 'f0000000-0000-4000-8000-000000000001';
const CLASS = 'c0000000-0000-4000-8000-000000000001';
const USER = 'a0000000-0000-4000-8000-0000000000a1';

// A page shaped like the real samples: a 0.020 title, 0.016 subheadings, 0.014 body lines, 0.012 figure labels.
const it_ = (id, str, x, y, w, h) => ({ id, str, box: [x, y, w, h] });
const PAGE = [
  it_('t0', 'Wumpus world', 0.1, 0.07, 0.2, 0.02),
  it_('t1', 'Percepts', 0.1, 0.11, 0.1, 0.016),
  it_('t2', 'A breeze in a square means a pit is next to it.', 0.1, 0.14, 0.45, 0.014),
  it_('t3', 'No stench in [1,2] means no wumpus next to it.', 0.1, 0.163, 0.45, 0.014),
  it_('t4', 'So the wumpus must be in [1,3].', 0.1, 0.186, 0.3, 0.014),
  // The grid: W and G on one row far apart, A under W, a label between.
  it_('t5', 'W', 0.25, 0.385, 0.01, 0.012),
  it_('t6', 'P', 0.32, 0.385, 0.01, 0.012),
  it_('t7', 'G', 0.389, 0.385, 0.01, 0.012),
  it_('t8', 'A', 0.25, 0.434, 0.01, 0.012),
  // Words side by side on one line.
  it_('t9', 'Margin', 0.1, 0.5, 0.07, 0.014),
  it_('t10', '= 2 / ||w||', 0.175, 0.5, 0.1, 0.014),
  // A two-line block with nothing else inside its box.
  it_('t11', 'Minimise ||w||^2 / 2', 0.1, 0.55, 0.2, 0.014),
  it_('t12', 'subject to y_i (w x_i + b) >= 1', 0.1, 0.573, 0.3, 0.014),
  // Slide-style frame fields: one line, a box border's width apart.
  it_('t13', 'SOF', 0.1, 0.7, 0.036, 0.014),
  it_('t14', 'ID', 0.214, 0.7, 0.021, 0.014),
  it_('t15', 'Peerhall demo sample. Generated text, not real course material.', 0.1, 0.96, 0.33, 0.008),
];
const IDS = new Set(PAGE.map((i) => i.id));
const one = (draw) => cleanExplanation({ explanation: 'x', steps: [{ say: 's', draw }] }, IDS, PAGE).steps[0]?.draw ?? [];

describe('prompt version 6 (the v4 text: the v3 tutor plus focus, with a tighter red pen)', () => {
  const ins = JOBS.explain_page.instruction;
  it('is version 8 (v6 text plus picture and area in v7, worked cells in v8), so older answers stop matching the cache', () => {
    expect(JOBS.explain_page.promptVersion).toBe(8);
  });
  it('asks for teaching on the sheet, a traced example, the trap in red, and few highlights', () => {
    expect(ins).toMatch(/at least one note, table or graph for every two steps/);
    expect(ins).toMatch(/Traces a worked example/);
    expect(ins).toMatch(/"warn"/);
    expect(ins).toMatch(/at most one highlight a step, never on a heading or title/i);
    expect(ins).toMatch(/ring far-apart things separately/);
    expect(ins).toMatch(/Red is only for a real mistake students make, never for emphasis or a key formula: ring or box those\. No trap, no red\./);
    expect(ins).toMatch(/never a copy of the page's table/);
    expect(ins).toMatch(/2 to 6, fewer for a short page, more for a dense one/);
  });
  it('bans the read-back openers by name and gives spoken ones instead', () => {
    for (const b of ['"Let\'s look at"', '"Here is"', '"Finally,"']) expect(ins).toContain(b);
    expect(ins).toContain('"This is the trick:"');
    expect(BANNED_OPENERS.test("Let's look at the table")).toBe(true);
    expect(BANNED_OPENERS.test('Here is the rule.')).toBe(true);
    expect(BANNED_OPENERS.test('Finally, remember')).toBe(true);
    expect(BANNED_OPENERS.test('This is the trick: sort first.')).toBe(false);
  });
  it('carries three few-shot plans that pass the schema and meet the bar they teach', () => {
    const shots = ins.split('\n').filter((l) => l.startsWith('{"steps"')).map((l) => JSON.parse(l));
    expect(shots).toHaveLength(3);
    expect(ins).toMatch(/Example A, a shortest-paths page/);
    expect(ins).toMatch(/Example B, a formula page/);
    expect(ins).toMatch(/Example C, a 0\/1 knapsack table/);
    for (const s of shots) expect(validate({ explanation: 'x', ...s }, EXPLAIN_SCHEMA)).toBeNull();
    // A and B have a trap; C (a worked cell, checked on its real page in explain-v5.test.js) has none, so no red.
    for (const s of shots.slice(0, 2)) {
      expect(validate({ explanation: 'x', ...s }, EXPLAIN_SCHEMA)).toBeNull();
      const ex = cleanExplanation({ explanation: 'x', ...s }, new Set(Array.from({ length: 40 }, (_, i) => `t${i}`)));
      expect(planProblems(ex)).toEqual([]);
      expect(ex.steps.flatMap((st) => st.draw).some((p) => p.kind === 'circle' && p.style === 'warn')).toBe(true);
      expect(ex.steps.flatMap((st) => st.draw).some((p) => p.kind === 'table')).toBe(true);
      for (const st of ex.steps) expect(st.draw.filter((p) => p.kind === 'highlight').length).toBeLessThanOrEqual(1);
    }
  });
  it('stays a reasonable size (about 1,500 tokens at 4 characters a token)', () => {
    // v3 was held under 5,600; v4 adds the focus paragraph for a looped part (about 450 characters); v6 is v4 plus one
    // red-pen clause (v5's work field, about 915 characters more, is gone). v7 adds the picture sentences and the area
    // mark: 6,054 to 6,465 characters. v8 adds the table's fill and arrows, the worked-cell rule and Example C, a
    // knapsack cell: 7,995 characters (about 2,000 tokens).
    expect(ins.length).toBeLessThan(8100);
  });
});

describe('the page shape', () => {
  it('finds the title and the subheadings from font size', () => {
    const s = pageShape(PAGE);
    expect([...s.title]).toEqual(['t0']);
    expect([...s.sub]).toEqual(['t1']);
    expect(s.hasBody).toBe(true);
  });
  it('groups only neighbours on one line', () => {
    const by = new Map(PAGE.map((i) => [i.id, i]));
    expect(lineClusters(['t5', 't7', 't8'], by)).toEqual([['t5'], ['t7'], ['t8']]);
    expect(lineClusters(['t9', 't10'], by)).toEqual([['t9', 't10']]);
    expect(lineClusters(['t13', 't14'], by)).toEqual([['t13'], ['t14']]);
  });
});

describe('ring guard', () => {
  it('a ring around far-apart grid cells becomes one ring per cell', () => {
    expect(one([{ kind: 'circle', items: ['t5', 't7', 't8'] }])).toEqual([
      { kind: 'circle', items: ['t5'] }, { kind: 'circle', items: ['t7'] }, { kind: 'circle', items: ['t8'] },
    ]);
  });
  it('fields a border apart on one line are ringed separately, keeping the style', () => {
    expect(one([{ kind: 'circle', items: ['t13', 't14'], style: 'ring' }])).toEqual([
      { kind: 'circle', items: ['t13'], style: 'ring' }, { kind: 'circle', items: ['t14'], style: 'ring' },
    ]);
  });
  it('words side by side on one line keep their one ring', () => {
    expect(one([{ kind: 'circle', items: ['t9', 't10'] }])).toEqual([{ kind: 'circle', items: ['t9', 't10'] }]);
  });
  it('lines that stack into a clean block become a box', () => {
    expect(one([{ kind: 'circle', items: ['t11', 't12'] }])).toEqual([{ kind: 'circle', items: ['t11', 't12'], style: 'box' }]);
  });
  it('lines with other text between them are not boxed over that text', () => {
    expect(one([{ kind: 'circle', items: ['t2', 't4'], style: 'warn' }])).toEqual([{ kind: 'circle', items: ['t2'], style: 'warn' }, { kind: 'circle', items: ['t4'], style: 'warn' }]);
    // Plain rings round whole lines come out as boxes, still one per line.
    expect(one([{ kind: 'circle', items: ['t2', 't4'] }])).toEqual([{ kind: 'circle', items: ['t2'], style: 'box' }, { kind: 'circle', items: ['t4'], style: 'box' }]);
  });
  it('the red pen stays red rings, and tick and cross are left alone', () => {
    expect(one([{ kind: 'circle', items: ['t11', 't12'], style: 'warn' }])).toEqual([
      { kind: 'circle', items: ['t11'], style: 'warn' }, { kind: 'circle', items: ['t12'], style: 'warn' },
    ]);
    expect(one([{ kind: 'circle', items: ['t5', 't7'], style: 'check' }])).toEqual([{ kind: 'circle', items: ['t5', 't7'], style: 'check' }]);
  });
  it('a box across a border on one line becomes a box per field; a box of a clean block stays one box', () => {
    expect(one([{ kind: 'circle', items: ['t13', 't14'], style: 'box' }])).toEqual([
      { kind: 'circle', items: ['t13'], style: 'box' }, { kind: 'circle', items: ['t14'], style: 'box' },
    ]);
    expect(one([{ kind: 'circle', items: ['t11', 't12'], style: 'box' }])).toEqual([{ kind: 'circle', items: ['t11', 't12'], style: 'box' }]);
  });
  it('a plain ring round a whole line is drawn as a box; a short one and a red one stay rings', () => {
    expect(one([{ kind: 'circle', items: ['t2'] }])).toEqual([{ kind: 'circle', items: ['t2'], style: 'box' }]);
    expect(one([{ kind: 'circle', items: ['t9'] }])).toEqual([{ kind: 'circle', items: ['t9'] }]);
    expect(one([{ kind: 'circle', items: ['t2'], style: 'warn' }])).toEqual([{ kind: 'circle', items: ['t2'], style: 'warn' }]);
  });
  it('without the page boxes (a saved plan) nothing is changed', () => {
    const ex = cleanExplanation({ explanation: 'x', steps: [{ say: 's', draw: [{ kind: 'circle', items: ['t5', 't7'] }] }] }, IDS);
    expect(ex.steps[0].draw).toEqual([{ kind: 'circle', items: ['t5', 't7'] }]);
  });
});

describe('heading guard and highlight cap', () => {
  it('a highlight on the title goes; with the title and body, only the body stays', () => {
    expect(one([{ kind: 'highlight', items: ['t0'] }])).toEqual([]);
    expect(one([{ kind: 'highlight', items: ['t0', 't2'] }])).toEqual([{ kind: 'highlight', items: ['t2'] }]);
  });
  it('a subheading marked with its body loses the mark; a subheading alone keeps it', () => {
    expect(one([{ kind: 'highlight', items: ['t1', 't2', 't3'], style: 'bracket' }])).toEqual([{ kind: 'highlight', items: ['t2', 't3'], style: 'bracket' }]);
    expect(one([{ kind: 'highlight', items: ['t1'], style: 'underline' }])).toEqual([{ kind: 'highlight', items: ['t1'], style: 'underline' }]);
  });
  it('a page that is only a title keeps its highlight', () => {
    const page = [it_('t0', 'Module 3', 0.1, 0.4, 0.5, 0.06), it_('t1', 'Peerhall demo sample.', 0.1, 0.96, 0.3, 0.008)];
    const ex = cleanExplanation({ explanation: 'x', steps: [{ say: 's', draw: [{ kind: 'highlight', items: ['t0'] }] }] }, new Set(['t0', 't1']), page);
    expect(ex.steps[0].draw).toEqual([{ kind: 'highlight', items: ['t0'] }]);
  });
  it('at most two highlights a step; other marks are not counted', () => {
    const d = one([
      { kind: 'highlight', items: ['t2'] }, { kind: 'note', at: { x: 1.2, y: 0.1 }, text: 'pit next door' },
      { kind: 'highlight', items: ['t3'] }, { kind: 'highlight', items: ['t4'] }, { kind: 'circle', items: ['t6'] },
    ]);
    expect(d.map((p) => p.kind)).toEqual(['highlight', 'note', 'highlight', 'circle']);
  });
  it('a dropped title highlight does not use up the cap', () => {
    const d = one([{ kind: 'highlight', items: ['t0'] }, { kind: 'highlight', items: ['t2'] }, { kind: 'highlight', items: ['t3'] }]);
    expect(d).toEqual([{ kind: 'highlight', items: ['t2'] }, { kind: 'highlight', items: ['t3'] }]);
  });
});

describe('plan problems', () => {
  const plan = (draws, say = 'This is the trick.') => cleanExplanation({ explanation: 'x', steps: draws.map((draw) => ({ say, draw })) }, IDS);
  it('flags a plan with nothing on the sheet, and one that only highlights', () => {
    expect(planProblems(plan([[{ kind: 'highlight', items: ['t2'] }], [{ kind: 'circle', items: ['t5'] }]]))).toEqual(['no_sheet']);
    expect(planProblems(plan([[{ kind: 'highlight', items: ['t2'] }]]))).toEqual(['no_sheet', 'only_highlights']);
  });
  it('a note, table or graph a couple of steps is enough; read-back openers are flagged', () => {
    const note = { kind: 'note', at: { x: 1.2, y: 0.2 }, text: 'pit next door' };
    expect(planProblems(plan([[note], [{ kind: 'circle', items: ['t5'] }]]))).toEqual([]);
    expect(planProblems(plan([[note], [], [], [], []]))).toEqual(['few_sheet']);
    expect(planProblems(plan([[note]], "Let's look at the grid."))).toEqual(['reads_back']);
  });
});

describe('one retry for a plan that wrote nothing on the sheet', () => {
  // The prose lines only: no figure on this page, so only the sheet check can ask for a retry.
  const ITEMS = PAGE.slice(0, 5);
  const fileRow = { id: FILE, class_id: CLASS, status: 'ready', taken_down_at: null };
  const body = { fileId: FILE, page: 2, items: ITEMS };
  const BARE = { explanation: 'The wumpus world.', steps: [{ say: 'A breeze means a pit.', draw: [{ kind: 'highlight', items: ['t2'] }] }] };
  const TAUGHT = { explanation: 'Breeze means a pit next door.', steps: [{ say: 'This is the trick.', draw: [{ kind: 'highlight', items: ['t2'] }, { kind: 'note', at: { x: 1.2, y: 0.14 }, text: 'breeze = pit next door' }] }] };

  it('asks once more with the correction, cached apart, and takes the better plan', async () => {
    const calls = [];
    const replies = [BARE, TAUGHT];
    const d = { site: 'staging', getFile: async () => fileRow, freeKeyRealContent: true, isTeam: async () => true, callAI: async (a) => { calls.push(a); return { outcome: 'ok', data: replies[calls.length - 1], cached: false }; } };
    const r = await handle(body, USER, d);
    expect(calls).toHaveLength(2);
    expect(calls[0].input.trusted).toBe('Page 2 of the file.');
    expect(calls[1].input.trusted).toBe(`Page 2 of the file.\n\n${NO_SHEET_RETRY}`);
    expect(calls[1].cacheKey).toBe(`${FILE}#2#no_sheet`);
    expect(calls[1].input.untrusted).toEqual(calls[0].input.untrusted);
    expect(r.body.explanation).toBe(TAUGHT.explanation);
  });
  it('no retry once the first answer took 20 s or more: the reader is about to give up', async () => {
    const calls = [];
    let t = 0;
    const d = { site: 'staging', getFile: async () => fileRow, freeKeyRealContent: true, isTeam: async () => true, now: () => t,
      callAI: async (a) => { calls.push(a); t += RETRY_WITHIN_MS; return { outcome: 'ok', data: BARE, cached: false }; } };
    const r = await handle(body, USER, d);
    expect(calls).toHaveLength(1);
    expect(r.body).toMatchObject({ state: 'ok', explanation: BARE.explanation });
  });
  it('a plan with notes is not retried', async () => {
    const calls = [];
    const d = { site: 'staging', getFile: async () => fileRow, freeKeyRealContent: true, isTeam: async () => true, callAI: async (a) => { calls.push(a); return { outcome: 'ok', data: TAUGHT, cached: false }; } };
    await handle(body, USER, d);
    expect(calls).toHaveLength(1);
  });
  it('a retry that is over the cap, fails or is no better leaves the first plan', async () => {
    for (const second of [{ outcome: 'over_cap', reason: 'x' }, { outcome: 'error', reason: 'x' }, { outcome: 'ok', data: BARE, cached: false }]) {
      let n = 0;
      const d = { site: 'staging', getFile: async () => fileRow, freeKeyRealContent: true, isTeam: async () => true, callAI: async () => (n++ ? second : { outcome: 'ok', data: BARE, cached: false }) };
      const r = await handle(body, USER, d);
      expect(r.body).toMatchObject({ state: 'ok', explanation: BARE.explanation });
    }
  });
  it('through callAI the retry is a second counted call: it reserves against the call caps', async () => {
    const store = {
      n: 0, cache: new Map(),
      async cacheGet(j, k, s) { return this.cache.get(`${j}|${k}|${s}`) ?? null; },
      async cachePut(j, k, s, r) { this.cache.set(`${j}|${k}|${s}`, r); return true; },
      async reserve() { throw new Error('money path'); },
      async reserveCalls() { return `u${++this.n}`; },
      async settle() {}, async record() {},
    };
    const provider = fakeProvider({ reply: (req) => (req.user.includes(NO_SHEET_RETRY) ? TAUGHT : BARE) });
    const callAI = createGateway({ env: { get: (n) => ({ AI_ENABLED: '1', GEMINI_FREE_DEV_KEY: 'k' })[n] }, store, providers: { gemini: provider }, jobs: JOBS, isTeam: async () => true, log: () => {} });
    const r = await handle(body, USER, { site: 'staging', getFile: async () => fileRow, freeKeyRealContent: true, isTeam: async () => true, callAI });
    expect(store.n).toBe(2);
    expect(provider.calls).toHaveLength(2);
    expect(r.body.explanation).toBe(TAUGHT.explanation);
    // Asked again: both answers come from the cache, no new calls.
    await handle(body, USER, { site: 'staging', getFile: async () => fileRow, freeKeyRealContent: true, isTeam: async () => true, callAI });
    expect(provider.calls).toHaveLength(2);
  });
});

describe('a stream that died after some steps were drawn (dev proxy)', () => {
  const A = { say: 'Breeze means a pit next door.', draw: [{ kind: 'highlight', items: ['t2'] }] };
  const B = { say: 'So the wumpus is in [1,3].', draw: [{ kind: 'circle', items: ['t4'] }] };
  const C = { say: 'Watch the stench.', draw: [{ kind: 'note', at: { x: 1.2, y: 0.2 }, text: 'no stench = no wumpus' }] };
  it('a second answer that starts with the drawn steps keeps them and adds the rest', () => {
    expect(resumePlan([A], { explanation: 'e', steps: [A, B, C] })).toEqual({ explanation: 'e', steps: [A, B, C], redo: false });
    // Same words, a different mark: the step the student already saw and heard stays.
    const A2 = { ...A, draw: [{ kind: 'highlight', items: ['t3'] }] };
    expect(resumePlan([A], { explanation: 'e', steps: [A2, B] }).steps).toEqual([A, B]);
  });
  it('a second answer that starts differently starts over, said aloud', () => {
    const out = resumePlan([A], { explanation: 'e', steps: [C, B] });
    expect(out.redo).toBe(true);
    expect(out.steps[0]).toEqual({ ...C, say: `${REDO_SAY} ${C.say}` });
    expect(out.steps[1]).toEqual(B);
  });
  it('no second answer: the drawn steps are the plan; nothing drawn: the second answer as it is', () => {
    expect(resumePlan([A, B], null)).toEqual({ explanation: '', steps: [A, B], redo: false });
    expect(resumePlan([], { explanation: 'e', steps: [C] })).toEqual({ explanation: 'e', steps: [C], redo: false });
  });
});
