// Prompt version 8: worked cells. On the knapsack sample (public/samples/r-daa-dp-photos.pdf page 2) the v7 tutor
// copied two rows of the DP table and drew one loop round the whole page. v8 adds: the cleaner drops a ring round most
// of the page; a plan for a page with a worked numeric example that works no numbers out gets the needs_working retry;
// a table can fill in step by step with arrows from source cells to the result; and Example C in the prompt shows a
// knapsack cell worked with real numbers. Real page geometry comes from explain-sample-pages.json (pdf.js pageItems).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JOBS } from '../functions/_shared/ai/jobs.ts';
import { validate } from '../functions/_shared/ai/schema.ts';
import { toGeminiSchema } from '../functions/_shared/ai/providers.ts';
import {
  AREA_MAX_SHARE, EXPLAIN_ASK_SCHEMA, EXPLAIN_SCHEMA, LIMITS, NO_SHEET_RETRY, RETRY_ON, RING_MAX_ITEMS, SKETCH_RETRY, WORKING_RETRY,
  cleanExplanation, hugeRing, pageHasWorking, pageShape, planHasArithmetic, planProblems, retryNote, retryProblems,
} from '../functions/_shared/ai/explain-core.ts';
import { handle } from '../functions/explain-page/logic.ts';

const SAMPLES = JSON.parse(readFileSync(fileURLToPath(new URL('./explain-sample-pages.json', import.meta.url)), 'utf8'));
const KNAPSACK = SAMPLES['r-daa-dp-photos#2'];
const IDS = new Set(KNAPSACK.map((i) => i.id));
const FILE = 'f0000000-0000-4000-8000-000000000001';
const CLASS = 'c0000000-0000-4000-8000-000000000001';
const USER = 'a0000000-0000-4000-8000-0000000000a1';
const fileRow = { id: FILE, class_id: CLASS, status: 'ready', taken_down_at: null };
const plan = (draw, say = 'Every cell asks one thing.') => ({ explanation: 'x', steps: [{ say, draw }] });
const clean = (raw, page = KNAPSACK) => cleanExplanation(raw, new Set(page.map((i) => i.id)), page);
const byStr = (s) => KNAPSACK.filter((i) => i.str === s).map((i) => i.id);

// The failure as seen: two rows of the table copied, one loop round everything.
const COPIED = {
  explanation: 'The table.',
  steps: [
    { say: 'This table fills row by row.', draw: [{ kind: 'circle', items: KNAPSACK.slice(4, 44).map((i) => i.id) }, { kind: 'table', at: { x: 1.1, y: 0.4 }, rows: [['0', '0', '3', '3'], ['0', '0', '3', '4']] }] },
  ],
};
// A worked cell: the table fills in step by step with arrows from the two source cells.
const WORKED = {
  explanation: 'Worked.',
  steps: [
    { say: 'Now K[2][5].', draw: [{ kind: 'circle', items: ['t36'] }, { kind: 'table', at: { x: 1.1, y: 0.55 }, fill: 'step', rows: [['', 'w=2', 'w=5'], ['K[1]', '3', '3'], ['K[2]', '', 'max(3, 4 + 3) = 7']], arrows: [[1, 2, 2, 2], [1, 1, 2, 2]] }] },
  ],
};

describe('the cleaner drops a ring round most of the page', () => {
  it('is set at 35% of the page or 60% of its items', () => {
    expect(AREA_MAX_SHARE).toBe(0.35);
    expect(RING_MAX_ITEMS).toBe(0.6);
  });
  it('the loop round the whole knapsack page goes, the copied table stays (a copy is a needs_working problem, not a cleaner one)', () => {
    const ex = clean(COPIED);
    expect(ex.steps[0].draw.map((p) => p.kind)).toEqual(['table']);
  });
  it('a ring round one cell, or one row of the table, stays', () => {
    expect(clean(plan([{ kind: 'circle', items: ['t36'] }])).steps[0].draw).toEqual([{ kind: 'circle', items: ['t36'] }]);
    const row = KNAPSACK.filter((i) => i.box[1] === 0.547).map((i) => i.id);
    expect(row).toHaveLength(7);
    // Far-apart cells on one line are split into separate rings (splitRing), none of them huge.
    expect(clean(plan([{ kind: 'circle', items: row }])).steps[0].draw.length).toBeGreaterThan(0);
  });
  it('a ring over a big part of the page goes even with few items in it, and so does the red pen', () => {
    // The title (top left) and the last cell (bottom right): a box over about 0.77 x 0.55 of the page.
    for (const style of [undefined, 'box', 'warn']) {
      const p = { kind: 'circle', items: ['t4', 't43'], ...(style ? { style } : {}) };
      const shape = pageShape(KNAPSACK);
      expect(hugeRing(p, shape)).toBe(true);
    }
  });
  it('ticks and crosses are not rings: never dropped for size', () => {
    const shape = pageShape(KNAPSACK);
    const all = KNAPSACK.map((i) => i.id);
    expect(hugeRing({ kind: 'circle', items: all, style: 'check' }, shape)).toBe(false);
    expect(hugeRing({ kind: 'circle', items: all, style: 'cross' }, shape)).toBe(false);
  });
  it('an area round most of the items goes, even when its box is under 35%', () => {
    // The table's cells sit in about [0.07, 0.39, 0.84, 0.63]: 0.77 x 0.24 = 18% of the page, but 35 of 45 items.
    const ex = clean(plan([{ kind: 'area', box: [0.06, 0.38, 0.85, 0.63] }]));
    expect(ex.steps).toHaveLength(1);
    expect(ex.steps[0].draw).toEqual([]);
    expect(clean(plan([{ kind: 'area', box: [0.8, 0.53, 0.85, 0.58] }])).steps[0].draw).toHaveLength(1);
  });
  it('on a tiny page a ring round two of three items is a normal ring', () => {
    const page = KNAPSACK.slice(4, 7);
    const ex = clean(plan([{ kind: 'circle', items: ['t5', 't6'], style: 'box' }]), page);
    expect(ex.steps[0].draw).toHaveLength(1);
  });
  it('without the page (a saved plan) nothing is measured', () => {
    expect(cleanExplanation(COPIED, IDS).steps[0].draw.map((p) => p.kind)).toEqual(['circle', 'table']);
  });
});

describe('needs_working', () => {
  it('finds the worked example: a grid of numbers, or a line that works numbers out', () => {
    expect(pageHasWorking(KNAPSACK)).toBe(true);
    expect(pageHasWorking(SAMPLES['r-daa-dp-photos#5'])).toBe(true);
  });
  it('a prose page, a formula page and a figure without numbers have none', () => {
    for (const k of ['r-daa-dp-photos#1', 'r-daa-m1-ppt#17', 'r-ai-m3#13', 'r-ai-m3#2', 'r-ml-svm#2']) expect(pageHasWorking(SAMPLES[k]), k).toBe(false);
    const line = (str) => [{ id: 't0', str, box: [0.1, 0.3, 0.6, 0.03] }];
    for (const s of ['Utilisation = 1 / (1 + 2a), a = prop / trans.', 'T(n) = 2T(n/2) + n', 'K[i][w] = K[i-1][w] if w_i > w', 'BRR = 0x683.', 'A1 (10x30)'])
      expect(pageHasWorking(line(s)), s).toBe(false);
    for (const s of ['3 - 2 = 1', 'cost = 1500 + 3000 = 4500', '(3 - 2) x 4 = 4']) expect(pageHasWorking(line(s)), s).toBe(true);
    // Page numbers in the header band are not a grid.
    expect(pageHasWorking([0.1, 0.4, 0.7].flatMap((x, i) => [0.02, 0.03, 0.04].map((y, j) => ({ id: `t${i}${j}`, str: '12', box: [x, y, 0.02, 0.008] }))))).toBe(false);
  });
  it('a grid made of whole rows in one item each counts too', () => {
    const rows = ['0 0 0 0', '0 0 3 3', '0 0 3 4'].map((str, i) => ({ id: `t${i}`, str, box: [0.2, 0.4 + i * 0.05, 0.4, 0.026] }));
    expect(pageHasWorking(rows)).toBe(true);
    expect(pageHasWorking(rows.slice(0, 2))).toBe(false);
  });
  it('arithmetic in a plan: what it says, a note, a table row, an arrow label', () => {
    const say = (s) => planHasArithmetic(plan([], s));
    expect(say('K[2][5] = max(K[1][5]=3, 4 + K[1][2]=3) = 7')).toBe(true);
    expect(say('Take it: 4 + 3 is 7.')).toBe(true);
    expect(say('max(3, 7) wins.')).toBe(true);
    expect(say('The 0/1 knapsack fills row by row.')).toBe(false);
    expect(say('Row 2 copies row 1 until item 2 fits.')).toBe(false);
    expect(planHasArithmetic(plan([{ kind: 'note', at: { x: 1.2, y: 0.3 }, text: 'take it: 4 + 3' }], 'Look.'))).toBe(true);
    expect(planHasArithmetic(plan([{ kind: 'table', rows: [['cell', 'from'], ['K[2][5]', '4 + 3 = 7']] }], 'Look.'))).toBe(true);
    expect(planHasArithmetic(plan([{ kind: 'table', rows: [['0', '0', '3'], ['0', '3', '4']] }], 'Look.'))).toBe(false);
    expect(planHasArithmetic(plan([{ kind: 'arrow', fromItem: 't36', to: { x: 1.2, y: 0.5 }, label: '= 7' }], 'Look.'))).toBe(true);
  });
  it('a plan that copied the knapsack table is flagged and retried; a worked cell is not', () => {
    expect(planProblems(clean(COPIED), KNAPSACK)).toEqual(['needs_working']);
    expect(retryProblems(['needs_working'])).toEqual(['needs_working']);
    expect(planProblems(clean(WORKED), KNAPSACK)).toEqual([]);
    // A prose page or no page: no working check.
    expect(planProblems(cleanExplanation(COPIED, IDS))).toEqual([]);
    expect(planProblems(clean(COPIED, SAMPLES['r-daa-dp-photos#1']), SAMPLES['r-daa-dp-photos#1'])).toEqual([]);
  });
  it('joins the one retry, with its correction last', () => {
    expect(RETRY_ON).toEqual(['no_sheet', 'needs_sketch', 'needs_working']);
    expect(WORKING_RETRY).toContain('work one non-trivial cell or result with real numbers: show where it comes from (for a table, the source cells and the rule), in a table or note on the sheet.');
    expect(retryNote(['needs_working'])).toBe(WORKING_RETRY);
    expect(retryNote(['needs_working', 'few_sheet', 'no_sheet', 'needs_sketch'])).toBe(`${NO_SHEET_RETRY} ${SKETCH_RETRY} ${WORKING_RETRY}`);
  });
});

describe('a table that works a cell out', () => {
  it('keeps fill and arrows, checked', () => {
    const t = clean(WORKED).steps[0].draw[1];
    expect(t).toEqual({ kind: 'table', at: { x: 1.1, y: 0.55 }, fill: 'step', rows: [['', 'w=2', 'w=5'], ['K[1]', '3', '3'], ['K[2]', '', 'max(3, 4 + 3) = 7']], arrows: [[1, 2, 2, 2], [1, 1, 2, 2]] });
  });
  it('is optional: an old table is what it was', () => {
    const old = { kind: 'table', rows: [['a', 'b'], ['1', '2']] };
    expect(clean(plan([old])).steps[0].draw).toEqual([old]);
    expect(validate(plan([old]), EXPLAIN_SCHEMA)).toBeNull();
  });
  it('drops a stray fill, and arrows that point off the table, to an empty cell, at themselves, twice, or not whole', () => {
    const t = (fill, arrows) => clean(plan([{ kind: 'table', rows: [['a', 'b'], ['1', ''], ['2', '3']], fill, arrows }])).steps[0].draw[0];
    expect(t('all', [])).toEqual({ kind: 'table', rows: [['a', 'b'], ['1', ''], ['2', '3']] });
    const kept = t('step', [[0, 0, 2, 1], [0, 0, 2, 1], [0, 0, 0, 0], [0, 0, 1, 1], [0, 0, 5, 0], [0, 0, 2, 3], [-1, 0, 2, 1], [0.5, 0, 2, 1], [0, 0, 2], 'x', [1, 0, 2, 1]]);
    expect(kept.arrows).toEqual([[0, 0, 2, 1], [1, 0, 2, 1]]);
    expect(kept.fill).toBe('step');
    expect(t(undefined, [[0, 0, 0, 0]])).not.toHaveProperty('arrows');
  });
  it('arrow rows follow the rows kept: an empty row dropped shifts the ones under it', () => {
    const ex = clean(plan([{ kind: 'table', rows: [['a', 'b'], ['', ''], ['1', '2']], arrows: [[0, 0, 2, 1]] }]));
    expect(ex.steps[0].draw[0]).toEqual({ kind: 'table', rows: [['a', 'b'], ['1', '2']], arrows: [[0, 0, 1, 1]] });
    // An arrow from the dropped row goes with it.
    expect(clean(plan([{ kind: 'table', rows: [['a', 'b'], ['', ''], ['1', '2']], arrows: [[1, 0, 2, 1]] }])).steps[0].draw[0]).not.toHaveProperty('arrows');
  });
  it('at most LIMITS.arrows arrows', () => {
    const rows = [['1', '2', '3', '4'], ['5', '6', '7', '8'], ['9', '10', '11', '12']];
    const arrows = rows.flatMap((r, i) => r.map((_, j) => [0, 0, i, j])).filter((a) => a[2] || a[3]);
    expect(clean(plan([{ kind: 'table', rows, arrows }])).steps[0].draw[0].arrows).toHaveLength(LIMITS.arrows);
  });
  it('the schema takes it, as a string and numbers so a stray value is dropped, not a failed plan', () => {
    expect(validate(WORKED, EXPLAIN_SCHEMA)).toBeNull();
    expect(validate(plan([{ kind: 'table', rows: [['a']], fill: 'later', arrows: [[0.5, 1, 2, 3]] }]), EXPLAIN_SCHEMA)).toBeNull();
    const g = toGeminiSchema(EXPLAIN_ASK_SCHEMA).properties.steps.items.properties.draw.items;
    expect(g.properties.fill).toEqual({ type: 'STRING' });
    expect(g.properties.arrows).toEqual({ type: 'ARRAY', items: { type: 'ARRAY', items: { type: 'NUMBER' } } });
  });
});

describe('prompt version 8', () => {
  const ins = JOBS.explain_page.instruction;
  it('asks for one worked cell with real numbers, inputs read off the table', () => {
    expect(JOBS.explain_page.promptVersion).toBe(8);
    expect(ins).toMatch(/table \{at, rows, fill, arrows\}/);
    expect(ins).toMatch(/fill "step" writes the result cells last/);
    expect(ins).toMatch(/work one non-trivial cell with its real numbers/);
    expect(ins).toMatch(/read them off the table and say so/);
  });
  it('Example C works K[2][5] = max(K[1][5]=3, 4 + K[1][2]=3) = 7 on the real page, and passes every check', () => {
    expect(ins).toContain('K[1][2]=3 at t26 and K[1][5]=3 at t29');
    expect(byStr('7')).toEqual(['t36', 't43']);
    const line = ins.split('\n').find((l, i, a) => a[i - 1]?.startsWith('Example C'));
    const shot = JSON.parse(line);
    const ex = clean({ explanation: 'x', ...shot });
    expect(ex.steps.map((s) => s.draw.length)).toEqual(shot.steps.map((s) => s.draw.length));
    expect(planProblems(ex, KNAPSACK)).toEqual([]);
    const table = ex.steps[2].draw.find((p) => p.kind === 'table');
    expect(table.fill).toBe('step');
    expect(table.rows[2][2]).toBe('max(3, 4 + 3) = 7');
    // The arrows come from the two cells that hold K[1][5] and K[1][2], both 3.
    expect(table.arrows.map((a) => table.rows[a[0]][a[1]])).toEqual(['3', '3']);
    expect(table.arrows.map((a) => table.rows[0][a[1]])).toEqual(['w=5', 'w=2']);
    // The ids it marks are the cells it names.
    const at = (id) => KNAPSACK.find((i) => i.id === id).str;
    expect([at('t26'), at('t29'), at('t34'), at('t36')]).toEqual(['3', '3', '4', '7']);
  });
});

describe('the handler retries a copied table once', () => {
  const body = { fileId: FILE, page: 2, items: KNAPSACK };
  const run = async (replies) => {
    const calls = [];
    const d = { site: 'staging', getFile: async () => fileRow, freeKeyRealContent: true, isTeam: async () => true, callAI: async (a) => { calls.push(a); return { outcome: 'ok', data: replies[Math.min(calls.length, replies.length) - 1], cached: false }; } };
    return { r: await handle(body, USER, d), calls };
  };
  it('a copy gets the working correction, and the worked plan replaces it', async () => {
    const { r, calls } = await run([COPIED, WORKED]);
    expect(calls).toHaveLength(2);
    expect(calls[1].input.trusted).toBe(`Page 2 of the file.\n\n${WORKING_RETRY}`);
    expect(calls[1].cacheKey).toBe(`${FILE}#2#needs_working`);
    expect(r.body.explanation).toBe('Worked.');
    expect(r.body.steps[0].draw[1].arrows).toEqual([[1, 2, 2, 2], [1, 1, 2, 2]]);
  });
  it('a worked plan first time is not retried; a retry that is still a copy keeps the first', async () => {
    expect((await run([WORKED])).calls).toHaveLength(1);
    const { r, calls } = await run([COPIED, COPIED]);
    expect(calls).toHaveLength(2);
    expect(r.body.explanation).toBe('The table.');
  });
});
