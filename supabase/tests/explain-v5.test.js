// What prompt version 5 added and v6 keeps. v5 had the model work the page out first, in a `work` field; that measured
// no better and slower, so v6 is the v4 text again and the request no longer asks for `work`. Kept: `work` as an
// optional, unused schema field the reader never sees, and the needs_sketch problem (a page with a figure must be
// redrawn on the sheet), which joins no_sheet in one corrective retry in total.
// The figure check runs on real geometry: explain-sample-pages.json is the pageItems() output of nine bundled demo
// sample pages (public/samples), extracted with pdf.js. The r-daa-dp-photos pages (a 0/1 knapsack table, its prose
// title page and a matrix-chain sum) were added for the needs_working check (prompt v8).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JOBS } from '../functions/_shared/ai/jobs.ts';
import { validate } from '../functions/_shared/ai/schema.ts';
import { toGeminiSchema } from '../functions/_shared/ai/providers.ts';
import {
  EXPLAIN_ASK_SCHEMA, EXPLAIN_SCHEMA, NO_SHEET_RETRY, SKETCH_RETRY, cleanExplanation, pageHasFigure, planProblems, planWork,
  retryNote, retryProblems,
} from '../functions/_shared/ai/explain-core.ts';
import { handle } from '../functions/explain-page/logic.ts';

const SAMPLES = JSON.parse(readFileSync(fileURLToPath(new URL('./explain-sample-pages.json', import.meta.url)), 'utf8'));
const FILE = 'f0000000-0000-4000-8000-000000000001';
const CLASS = 'c0000000-0000-4000-8000-000000000001';
const USER = 'a0000000-0000-4000-8000-0000000000a1';
const fileRow = { id: FILE, class_id: CLASS, status: 'ready', taken_down_at: null };

const OLD_PLAN = { explanation: 'x', steps: [{ say: 'This is the trick.', draw: [{ kind: 'note', at: { x: 1.2, y: 0.2 }, text: 'pit next door' }] }] };
const WORK = 'Q: where is the wumpus? Stench in [1,2], none in [2,1], so [1,3]. Redraw the grid.';

describe('the work field', () => {
  it('is additive: a plan made before v5 still passes the schema, and one with work passes too', () => {
    expect(validate(OLD_PLAN, EXPLAIN_SCHEMA)).toBeNull();
    expect(validate({ work: WORK, ...OLD_PLAN }, EXPLAIN_SCHEMA)).toBeNull();
    expect(validate({ work: 3, ...OLD_PLAN }, EXPLAIN_SCHEMA)).toMatch(/string/);
  });
  it('the request does not ask for it (v6): the model spends no time on scratch work', () => {
    expect(EXPLAIN_ASK_SCHEMA.required).toEqual(['explanation', 'steps']);
    expect(Object.keys(EXPLAIN_ASK_SCHEMA.properties)).not.toContain('work');
    expect(validate(OLD_PLAN, EXPLAIN_ASK_SCHEMA)).toBeNull();
    expect(toGeminiSchema(EXPLAIN_ASK_SCHEMA).propertyOrdering).not.toContain('work');
    // The stored schema still takes it.
    expect(Object.keys(EXPLAIN_SCHEMA.properties)).toContain('work');
  });
  it('is stripped from what the reader gets, and kept readable for the logs', () => {
    const ex = cleanExplanation({ work: WORK, ...OLD_PLAN }, new Set(['t0']));
    expect(Object.keys(ex)).toEqual(['explanation', 'steps']);
    expect(JSON.stringify(ex)).not.toContain('wumpus');
    expect(planWork({ work: `  ${WORK}\n` })).toBe(WORK);
    expect(planWork(null)).toBe('');
  });
});

describe('a figure on the page (real sample geometry)', () => {
  it('finds the grid, the table, the row of boxes and the flow', () => {
    for (const k of ['r-ai-m3#2', 'r-cn-lab#21', 'r-ml-svm#2', 'r-daa-greedy#13']) expect(pageHasFigure(SAMPLES[k]), k).toBe(true);
  });
  it('a prose page is not a figure, even with its page number split into short items in the header', () => {
    for (const k of ['r-daa-m1-ppt#17', 'r-ai-m3#13']) expect(pageHasFigure(SAMPLES[k]), k).toBe(false);
    expect(SAMPLES['r-daa-m1-ppt#17'].filter((i) => i.str.length <= 5).length).toBeGreaterThanOrEqual(4);
  });
  it('the sample page agrees with its own grid: W at [1,3], so [1,2] has a stench', () => {
    const text = SAMPLES['r-ai-m3#2'].map((i) => i.str).join(' ');
    expect(text).toContain('Stench in [1,2], none in [2,1]: the wumpus is in [1,3].');
    expect(text).not.toMatch(/No stench in \[1,2\]/);
  });
  it('needs_sketch: a figure page whose plan redrew nothing as a graph or table', () => {
    const page = SAMPLES['r-ai-m3#2'];
    const ids = new Set(page.map((i) => i.id));
    const note = { kind: 'note', at: { x: 1.2, y: 0.2 }, text: 'stench next to W' };
    const grid = { kind: 'table', at: { x: 1.1, y: 0.3 }, rows: [['', '1', '2'], ['3', 'W', ''], ['2', 'S', '']] };
    const plan = (draw) => cleanExplanation({ explanation: 'x', steps: [{ say: 'This is the trick.', draw }] }, ids, page);
    expect(planProblems(plan([note]), page)).toEqual(['needs_sketch']);
    expect(planProblems(plan([note, grid]), page)).toEqual([]);
    // No page given (a saved plan) or a prose page: no sketch check.
    expect(planProblems(plan([note]))).toEqual([]);
    expect(planProblems(plan([note]), SAMPLES['r-ai-m3#13'])).toEqual([]);
  });
  it('the retry problems and their one correction', () => {
    expect(retryProblems(['few_sheet', 'needs_sketch', 'no_sheet'])).toEqual(['no_sheet', 'needs_sketch']);
    expect(retryProblems(['few_sheet', 'reads_back'])).toEqual([]);
    expect(retryNote(['needs_sketch'])).toBe(SKETCH_RETRY);
    expect(retryNote(['no_sheet', 'needs_sketch'])).toBe(`${NO_SHEET_RETRY} ${SKETCH_RETRY}`);
  });
});

describe('one corrective retry in total', () => {
  const page = SAMPLES['r-ai-m3#2'];
  const W = page.find((i) => i.str === 'W').id;
  const body = (extra = {}) => ({ fileId: FILE, page: 2, items: page, ...extra });
  const BARE = { work: WORK, explanation: 'Wumpus.', steps: [{ say: 'A stench means the wumpus is next door.', draw: [{ kind: 'circle', items: [W] }] }] };
  const NOTED = { work: WORK, explanation: 'Noted.', steps: [{ say: 'This is the trick.', draw: [{ kind: 'note', at: { x: 1.2, y: 0.3 }, text: 'stench next to W' }] }] };
  const DRAWN = { work: WORK, explanation: 'Drawn.', steps: [{ say: 'This is the trick.', draw: [{ kind: 'table', at: { x: 1.1, y: 0.3 }, rows: [['', '1'], ['3', 'W'], ['2', 'S']] }] }] };
  const run = async (replies, extra) => {
    const calls = [];
    const d = { site: 'staging', getFile: async () => fileRow, freeKeyRealContent: true, isTeam: async () => true, callAI: async (a) => { calls.push(a); return { outcome: 'ok', data: replies[Math.min(calls.length, replies.length) - 1], cached: false }; } };
    return { r: await handle(body(extra), USER, d), calls };
  };

  it('nothing on the sheet and no redraw: one retry with both corrections, cached apart', async () => {
    const { r, calls } = await run([BARE, DRAWN]);
    expect(calls).toHaveLength(2);
    expect(calls[1].input.trusted).toBe(`Page 2 of the file.\n\n${NO_SHEET_RETRY} ${SKETCH_RETRY}`);
    expect(calls[1].cacheKey).toBe(`${FILE}#2#no_sheet+needs_sketch`);
    expect(r.body.explanation).toBe('Drawn.');
    expect(r.body).not.toHaveProperty('work');
  });
  it('a note but no redraw: one retry for the sketch only', async () => {
    const { r, calls } = await run([NOTED, DRAWN]);
    expect(calls).toHaveLength(2);
    expect(calls[1].input.trusted).toBe(`Page 2 of the file.\n\n${SKETCH_RETRY}`);
    expect(r.body.explanation).toBe('Drawn.');
  });
  it('a retry that is still bad is never asked again, and the first plan stays when it fixes nothing', async () => {
    const { r, calls } = await run([NOTED, NOTED, NOTED]);
    expect(calls).toHaveLength(2);
    expect(r.body.explanation).toBe('Noted.');
    const two = await run([BARE, BARE, BARE]);
    expect(two.calls).toHaveLength(2);
    expect(two.r.body.explanation).toBe('Wumpus.');
  });
  it('a retry that fixes one of two problems is kept', async () => {
    const { r, calls } = await run([BARE, NOTED]);
    expect(calls).toHaveLength(2);
    expect(r.body.explanation).toBe('Noted.');
  });
  it('a plan that redrew the figure is not retried', async () => {
    const { calls } = await run([DRAWN]);
    expect(calls).toHaveLength(1);
  });
  it('a loop round a prose line of a figure page is judged on that part: no sketch retry', async () => {
    const line = page.find((i) => i.str.startsWith('Breeze in [2,1]'));
    const [x, y, w, h] = line.box;
    const polygon = [{ x: x - 0.01, y: y - 0.005 }, { x: x + w + 0.01, y: y - 0.005 }, { x: x + w + 0.01, y: y + h + 0.005 }, { x: x - 0.01, y: y + h + 0.005 }];
    const { calls } = await run([NOTED], { focus: { polygon, items: [line.id], text: line.str, question: 'Why there?' } });
    expect(calls).toHaveLength(1);
  });
});

describe('prompt version 6', () => {
  const ins = JOBS.explain_page.instruction;
  it('is the v4 text again: no work field, no work rules', () => {
    expect(JOBS.explain_page.promptVersion).toBe(8);
    expect(ins).not.toMatch(/- work:/);
    expect(ins).not.toMatch(/Uses the work/);
    expect(ins).not.toMatch(/"work"/);
    expect(ins).toMatch(/Traces a worked example if the page has one/);
    expect(ins).toMatch(/Sketches the page's diagram or table smaller/);
  });
  it('keeps v5\'s tighter red pen: never for a key formula, no trap no red', () => {
    expect(ins).toMatch(/never for emphasis or a key formula: ring or box those/);
    expect(ins).toMatch(/No trap, no red\./);
  });
  it('the sketch correction does not mention work the model was not asked for', () => {
    expect(SKETCH_RETRY).not.toMatch(/work/);
  });
  it('each example passes the request schema', () => {
    const shots = ins.split('\n').filter((l) => l.startsWith('{"steps"')).map((l) => JSON.parse(l));
    expect(shots).toHaveLength(3); // v8 added Example C, a knapsack cell.
    for (const s of shots) expect(validate({ explanation: 'x', ...s }, EXPLAIN_ASK_SCHEMA)).toBeNull();
  });
});
