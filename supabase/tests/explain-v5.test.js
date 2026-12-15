// "Explain this page", prompt version 5: the model works the page out first, in a `work` field the reader never sees,
// and a page with a figure must be redrawn on the sheet (the needs_sketch problem). One corrective retry in total.
// The figure check runs on real geometry: explain-sample-pages.json is the pageItems() output of six bundled demo
// sample pages (public/samples), extracted with pdf.js.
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
  it('the request asks for it, and first: Gemini writes properties in schema order', () => {
    expect(EXPLAIN_ASK_SCHEMA.required).toEqual(['work', 'explanation', 'steps']);
    expect(validate(OLD_PLAN, EXPLAIN_ASK_SCHEMA)).toMatch(/work: missing/);
    expect(Object.keys(EXPLAIN_SCHEMA.properties)[0]).toBe('work');
    expect(toGeminiSchema(EXPLAIN_ASK_SCHEMA).propertyOrdering[0]).toBe('work');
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
    const d = { getFile: async () => fileRow, isTeam: async () => true, callAI: async (a) => { calls.push(a); return { outcome: 'ok', data: replies[Math.min(calls.length, replies.length) - 1], cached: false }; } };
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

describe('prompt version 5', () => {
  const ins = JOBS.explain_page.instruction;
  it('asks for the work first, short, from the page only, and before the explanation', () => {
    expect(ins.indexOf('- work:')).toBeGreaterThan(0);
    expect(ins.indexOf('- work:')).toBeLessThan(ins.indexOf('- explanation:'));
    expect(ins).toMatch(/never shown to the student, at most 600 characters/);
    expect(ins).toMatch(/with ONLY the numbers and facts on the page/);
    expect(ins).toMatch(/Not "how does X work"/);
  });
  it('makes the steps use the work, redraw the figure, and keeps red for real traps', () => {
    expect(ins).toMatch(/Uses the work: one step writes the work's working on the sheet/);
    expect(ins).toContain('"s-b-a: 3 + (-2) = 1 < 2"');
    // No example is taken from an eval page (the 11 demo pages graded in the v5 report).
    expect(ins).not.toMatch(/K\[1\]\[2\]|cwnd|ssthresh|wumpus/i);
    expect(ins).toMatch(/Redraws the page's diagram, grid, figure or table once, small, on the sheet/);
    expect(ins).toMatch(/If the work names a trap, one "warn" ring or "cross" marks it and say names the wrong belief/);
    expect(ins).toMatch(/never for emphasis or a key formula/);
    expect(ins).toMatch(/Trap "none", no red\./);
  });
  it('each example writes its work first, under 600 characters', () => {
    const shots = ins.split('\n').filter((l) => l.startsWith('{"work"')).map((l) => JSON.parse(l));
    expect(shots).toHaveLength(2);
    for (const s of shots) {
      expect(Object.keys(s)[0]).toBe('work');
      expect(s.work.length).toBeLessThanOrEqual(600);
      expect(validate({ explanation: 'x', ...s }, EXPLAIN_ASK_SCHEMA)).toBeNull();
    }
  });
});
