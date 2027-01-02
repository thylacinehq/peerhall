// "Ask about one part of the page" (the lasso): the optional `focus` on explain-page. Additive: a request and a plan
// without it behave exactly as before. With it the server works out the looped words itself, tells the model, and
// throws away marks far from the loop.
import { describe, it, expect } from 'vitest';
import { JOBS } from '../functions/_shared/ai/jobs.ts';
import { validate } from '../functions/_shared/ai/schema.ts';
import {
  EXPLAIN_SCHEMA, FOCUS_TOLERANCE, cleanExplanation, cleanFocus, focusScope, itemsInPolygon, pointInPolygon, polygonArea,
} from '../functions/_shared/ai/explain-core.ts';
import { handle } from '../functions/explain-page/logic.ts';

const FILE = 'f0000000-0000-4000-8000-000000000001';
const CLASS = 'c0000000-0000-4000-8000-000000000001';
const USER = 'a0000000-0000-4000-8000-0000000000a1';
// Real boxes from public/samples/r-daa-greedy.pdf page 4.
const ITEMS = [
  { id: 't3', str: 'Dijkstra', box: [0.094, 0.068, 0.102, 0.02] },
  { id: 't20', str: 'For each edge (u, v) out of u:', box: [0.094, 0.431, 0.262, 0.014] },
  { id: 't21', str: 'if dist[u] + w(u, v) < dist[v] then dist[v] = dist[u] + w(u, v)', box: [0.094, 0.454, 0.496, 0.014] },
  { id: 't22', str: 'Keep prev[v] = u to rebuild the path.', box: [0.094, 0.477, 0.323, 0.014] },
  { id: 't30', str: '-2', box: [0.272, 0.687, 0.02, 0.012] },
];
const IDS = new Set(ITEMS.map((i) => i.id));
/** A loop round the relaxation line (t21) only. */
const LOOP = [{ x: 0.08, y: 0.448 }, { x: 0.6, y: 0.447 }, { x: 0.61, y: 0.472 }, { x: 0.08, y: 0.473 }];
const PLAN = {
  explanation: 'Relaxation lowers dist[v] when going through u is cheaper.',
  steps: [{ say: 'This line.', draw: [
    { kind: 'highlight', items: ['t21', 't3'] },
    { kind: 'arrow', fromItem: 't21', to: { x: 1.2, y: 0.46 }, label: 'cheaper? lower it' },
    { kind: 'note', at: { x: 0.5, y: 0.9 }, text: 'far away' },
    { kind: 'note', at: { x: 0.62, y: 0.46 }, text: 'right beside' },
    { kind: 'circle', items: ['t30'] },
  ] }],
};

describe('focus in explain-core', () => {
  it('a point in a loop, and its area', () => {
    expect(pointInPolygon({ x: 0.3, y: 0.46 }, LOOP)).toBe(true);
    expect(pointInPolygon({ x: 0.3, y: 0.5 }, LOOP)).toBe(false);
    expect(polygonArea([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }])).toBeCloseTo(1);
  });

  it('the loop catches the line inside it, not its neighbours', () => {
    expect(itemsInPolygon(LOOP, ITEMS).map((i) => i.id)).toEqual(['t21']);
  });

  it('the schema is unchanged: an old plan is still valid and cleans the same with no focus', () => {
    expect(validate(PLAN, EXPLAIN_SCHEMA)).toBeNull();
    const old = cleanExplanation(PLAN, IDS);
    expect(old.steps[0].draw.length).toBe(5);
    expect(cleanExplanation(PLAN, IDS, undefined)).toEqual(old);
  });

  it('with a focus, marks far outside the loop (beyond the tolerance) are dropped; the margin stays allowed', () => {
    const scope = focusScope(LOOP, ITEMS);
    expect([...scope.near].sort()).toEqual(['t20', 't21', 't22']);
    const out = cleanExplanation(PLAN, IDS, undefined, scope);
    expect(out.steps[0].draw).toEqual([
      { kind: 'highlight', items: ['t21'] },
      { kind: 'arrow', fromItem: 't21', to: { x: 1.2, y: 0.46 }, label: 'cheaper? lower it' },
      { kind: 'note', at: { x: 0.62, y: 0.46 }, text: 'right beside' },
    ]);
    // Just inside the tolerance is kept, just outside is not.
    const at = (y) => cleanExplanation({ explanation: 'x', steps: [{ say: 's', draw: [{ kind: 'note', at: { x: 0.3, y }, text: 'n' }] }] }, IDS, undefined, scope).steps;
    expect(at(0.473 + FOCUS_TOLERANCE - 0.005)[0].draw.length).toBe(1);
    expect(at(0.473 + FOCUS_TOLERANCE + 0.02)[0]?.draw.length ?? 0).toBe(0);
  });

  it('cleanFocus: optional, and strict when present', () => {
    expect(cleanFocus(undefined, IDS)).toBeUndefined();
    expect(cleanFocus({ polygon: LOOP, items: ['t21'], text: 'if', question: ' Why? ' }, IDS)).toEqual({ polygon: LOOP, items: ['t21'], text: 'if', question: 'Why?' });
    for (const bad of [
      'x', { polygon: LOOP.slice(0, 2), question: 'q' }, { polygon: [...LOOP, { x: 1.5, y: 0 }], question: 'q' },
      { polygon: LOOP, items: ['t99'], question: 'q' }, { polygon: LOOP, question: '' }, { polygon: LOOP, question: 'q'.repeat(301) },
      { polygon: Array.from({ length: 65 }, (_, i) => ({ x: i / 100, y: 0.5 })), question: 'q' },
    ]) expect(cleanFocus(bad, IDS)).toBeNull();
  });
});

describe('explain-page with focus', () => {
  const fileRow = { id: FILE, class_id: CLASS, status: 'ready', taken_down_at: null };
  const deps = (data = PLAN) => {
    const calls = [];
    return { calls, site: 'staging', getFile: async () => fileRow, freeKeyRealContent: true, isTeam: async () => true, callAI: async (a) => { calls.push(a); return { outcome: 'ok', data, cached: false }; } };
  };
  const body = (over = {}) => ({ fileId: FILE, page: 4, items: ITEMS, ...over });

  it('tells the model the looped part and the question, and drops marks far from it', async () => {
    const d = deps();
    const r = await handle(body({ question: 'ignored', focus: { polygon: LOOP, items: ['t21'], text: 'if dist', question: 'Why?' } }), USER, d);
    expect(r.body.state).toBe('ok');
    const u = d.calls[0].input.untrusted;
    expect(u.question).toBe('Why?');
    expect(u.focus).toBe(`box [0.08, 0.447, 0.53, 0.026]\nt21 [0.094, 0.454, 0.496, 0.014] ${ITEMS[2].str}`);
    expect(r.body.steps[0].draw.map((p) => p.kind)).toEqual(['highlight', 'arrow', 'note']);
  });

  it('the server finds the words itself: ids the reader claimed but the loop does not hold are not sent', async () => {
    const d = deps();
    await handle(body({ focus: { polygon: LOOP, items: ['t3', 't21'], text: '', question: 'Explain this' } }), USER, d);
    expect(d.calls[0].input.untrusted.focus).not.toContain('t3 ');
  });

  it('a loop round nothing, or a bad focus, is a 400 before any model call', async () => {
    const d = deps();
    const empty = [{ x: 0.7, y: 0.8 }, { x: 0.9, y: 0.8 }, { x: 0.9, y: 0.9 }];
    expect((await handle(body({ focus: { polygon: empty, items: [], question: 'Why?' } }), USER, d)).status).toBe(400);
    expect((await handle(body({ focus: { polygon: LOOP, question: 5 } }), USER, d)).status).toBe(400);
    expect(d.calls.length).toBe(0);
  });

  it('no focus: the request reaches the model exactly as before', async () => {
    const d = deps();
    await handle(body({ question: 'Why not negative weights?' }), USER, d);
    expect(Object.keys(d.calls[0].input.untrusted)).toEqual(['page_items', 'question']);
  });

  it('prompt version 7 still knows about the focus block', () => {
    expect(JOBS.explain_page.promptVersion).toBe(8);
    expect(JOBS.explain_page.instruction).toMatch(/loops one part of the page/);
  });
});
