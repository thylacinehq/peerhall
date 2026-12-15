import { describe, expect, it } from 'vitest';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { cleanExplanation, focusScope, itemsInPolygon, type Focus, type Pt } from '../explain-core';
import { readItems, type DocLike } from '../explain-source';
import type { PageItem } from '../page-items';
import { DEMO_EXPLANATION, DEMO_FILE, DEMO_PAGE } from '../demo-script';
import { askSpot, catchLoop, caughtText, simplify, toPage, toScreen, units, unitsPolygon } from '../lasso/lasso-geom';
import { CHIPS, demoFocusAnswer, demoRegion } from '../lasso/demo-focus';
import { FOCUS_TEXT, offText, runFocused } from '../lasso/ask-region';

// A variable module name keeps tsc from needing Node typings (as in explain.test.ts).
const fsName = 'node:fs';
const sample = async () => {
  const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL) => Uint8Array };
  const data = new Uint8Array(fs.readFileSync(new URL('../../../../../public/samples/r-daa-greedy.pdf', import.meta.url)));
  return (await getDocument({ data, verbosity: 0 }).promise) as unknown as DocLike;
};

/** A hand-drawn-ish loop on screen round a page box: an ellipse with a little wobble, ending past where it began. */
function screenLoop(box: readonly number[], page: { x: number; y: number; w: number; h: number }, pad = 10, quarter = 0): Pt[] {
  const a = toScreen({ x: box[0], y: box[1] }, page, quarter);
  const b = toScreen({ x: box[0] + box[2], y: box[1] + box[3] }, page, quarter);
  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2;
  const rx = Math.abs(a.x - b.x) / 2 * 1.2 + pad;
  const ry = Math.abs(a.y - b.y) / 2 * 1.5 + pad;
  return Array.from({ length: 90 }, (_, i) => {
    const t = -1.2 + (i / 89) * (Math.PI * 2 + 0.3);
    const w = 1 + 0.03 * Math.sin(i * 0.7);
    return { x: cx + Math.cos(t) * rx * w, y: cy + Math.sin(t) * ry * w };
  });
}
const PAGE = { x: 40, y: 20, w: 600, h: 849 };
const boxOf = (items: PageItem[], ids: string[]) => {
  const bs = items.filter((i) => ids.includes(i.id)).map((i) => i.box);
  const x0 = Math.min(...bs.map((b) => b[0]));
  const y0 = Math.min(...bs.map((b) => b[1]));
  return [x0, y0, Math.max(...bs.map((b) => b[0] + b[2])) - x0, Math.max(...bs.map((b) => b[1] + b[3])) - y0];
};

describe('lasso: a loop on the real sample page catches the words inside it', () => {
  it('a loop round the relaxation line catches that line only; one round the first graph catches its labels', async () => {
    const items = await readItems(await sample(), DEMO_PAGE);
    const loopLine = screenLoop(items.find((i) => i.id === 't21')!.box, PAGE, 4).map((p) => toPage(p, PAGE));
    expect(catchLoop(loopLine, items).items.map((i) => i.id)).toEqual(['t21']);
    const graph = ['t8', 't9', 't10', 't11', 't12', 't13', 't14', 't15', 't16', 't17', 't18'];
    const loopGraph = screenLoop(boxOf(items, graph), PAGE, 6).map((p) => toPage(p, PAGE));
    expect(catchLoop(loopGraph, items).items.map((i) => i.id).sort()).toEqual([...graph].sort());
    expect(caughtText(catchLoop(loopLine, items).items)).toBe('if dist[u] + w(u, v) < dist[v] then dist[v] = dist[u] + w(u, v)');
  });

  it('the same loop on a page the reader turned a quarter catches the same words', async () => {
    const items = await readItems(await sample(), DEMO_PAGE);
    const turned = { x: 40, y: 20, w: 849, h: 600 };
    const loop = screenLoop(items.find((i) => i.id === 't21')!.box, turned, 4, 1).map((p) => toPage(p, turned, 1));
    expect(catchLoop(loop, items).items.map((i) => i.id)).toEqual(['t21']);
    // toPage undoes toScreen at every quarter.
    for (const q of [0, 1, 2, 3]) {
      const back = toPage(toScreen({ x: 0.3, y: 0.7 }, turned, q), turned, q);
      expect(back.x).toBeCloseTo(0.3, 6);
      expect(back.y).toBeCloseTo(0.7, 6);
    }
  });

  it('a loop round empty paper catches nothing; a scribble is too small to count', async () => {
    const items = await readItems(await sample(), DEMO_PAGE);
    const blank = screenLoop([0.62, 0.7, 0.25, 0.15], PAGE).map((p) => toPage(p, PAGE));
    expect(catchLoop(blank, items)).toMatchObject({ items: [], tiny: false });
    const dot = screenLoop([0.5, 0.5, 0.004, 0.003], PAGE, 1).map((p) => toPage(p, PAGE));
    expect(catchLoop(dot, items).tiny).toBe(true);
  });

  it('a long stroke is thinned to at most 64 points (what the server takes) and keeps its shape', () => {
    const many = Array.from({ length: 2000 }, (_, i) => ({ x: 0.5 + 0.3 * Math.cos(i / 300), y: 0.5 + 0.2 * Math.sin(i / 300) }));
    const s = simplify(many);
    expect(s.length).toBeLessThanOrEqual(64);
    expect(s.length).toBeGreaterThan(8);
  });
});

describe('lasso: asking', () => {
  const loopAround = (items: PageItem[], ids: string[]): Focus => {
    const polygon = simplify(screenLoop(boxOf(items, ids), PAGE, 6).map((p) => toPage(p, PAGE)));
    const caught = itemsInPolygon(polygon, items);
    return { polygon, items: caught.map((i) => i.id), text: caughtText(caught), question: 'Explain this' };
  };

  it('an empty loop never calls anything: no proxy request, no function call', async () => {
    const doc = await sample();
    const calls: unknown[] = [];
    const fetcher = (async (...a: unknown[]) => {
      calls.push(a);
      return new Response('{}');
    }) as typeof fetch;
    const polygon = [{ x: 0.62, y: 0.7 }, { x: 0.9, y: 0.7 }, { x: 0.9, y: 0.85 }, { x: 0.62, y: 0.85 }];
    const out = await runFocused({ doc, fileId: DEMO_FILE, page: DEMO_PAGE, focus: { polygon, items: [], text: '', question: 'Why?' }, onPhase: () => {}, fetcher, proxy: 'http://127.0.0.1:5765', invoke: async (b) => (calls.push(b), { data: null, error: null }) });
    expect(out.state).toBe('empty_region');
    expect(calls).toEqual([]);
    expect(offText('empty_region')).toBe(FOCUS_TEXT.empty_region);
  });

  it('demo: the relaxation line and the first graph have written answers, one per suggested question, drawn whole', async () => {
    const doc = await sample();
    const items = await readItems(doc, DEMO_PAGE);
    const ids = new Set(items.map((i) => i.id));
    for (const [part, want] of [[['t21'], 'relax'], [['t8', 't9', 't10', 't11', 't12', 't13', 't14', 't15', 't16', 't17', 't18'], 'graph']] as const) {
      const focus = loopAround(items, [...part]);
      expect(demoRegion(DEMO_FILE, DEMO_PAGE, focus.items)).toBe(want);
      const answers = new Set(CHIPS.map((c) => demoFocusAnswer(DEMO_FILE, DEMO_PAGE, focus.items, c)!.explanation));
      expect(answers.size).toBe(4);
      // Every written mark survives the cleaner scoped to the loop: nothing in the script is "far away".
      const written = demoFocusAnswer(DEMO_FILE, DEMO_PAGE, focus.items, 'Explain this')!;
      const clean = cleanExplanation(written, ids, items, focusScope(focus.polygon, items));
      expect(clean.steps.map((s) => s.draw.length)).toEqual(written.steps.map((s) => s.draw.length));
      const phases: string[] = [];
      const out = await runFocused({ doc, fileId: DEMO_FILE, page: DEMO_PAGE, focus, onPhase: (p) => phases.push(p), demoPauseMs: 0, proxy: null });
      expect(out.state).toBe('ok');
      expect(phases).toEqual(['reading', 'planning']);
    }
  });

  it('demo: any other part says live answers need the AI connection', async () => {
    const doc = await sample();
    const items = await readItems(doc, DEMO_PAGE);
    const focus = loopAround(items, ['t3']);
    expect(focus.items).toEqual(['t3']);
    const out = await runFocused({ doc, fileId: DEMO_FILE, page: DEMO_PAGE, focus, onPhase: () => {}, demoPauseMs: 0, proxy: null });
    expect(out.state).toBe('demo_region');
    expect(offText(out.state)).toMatch(/^Live answers need the AI connection/);
    expect(await runFocused({ doc, fileId: 'r-cn-m3', page: DEMO_PAGE, focus, onPhase: () => {}, demoPauseMs: 0, proxy: null })).toEqual({ state: 'demo_region' });
  });

  it('with the local proxy: sends the focus fields; its answer is cleaned to the loop (far marks dropped)', async () => {
    const doc = await sample();
    const items = await readItems(doc, DEMO_PAGE);
    const focus = loopAround(items, ['t3']);
    let sent: Record<string, unknown> | null = null;
    let url = '';
    const reply = { state: 'ok', explanation: 'Dijkstra is the name.', steps: [{ say: 'Here.', draw: [{ kind: 'circle', items: ['t3'] }, { kind: 'circle', items: ['t30'] }] }] };
    const fetcher = (async (u: string, init: { body: string }) => {
      url = u;
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify(reply), { status: 200 });
    }) as unknown as typeof fetch;
    const out = await runFocused({ doc, fileId: DEMO_FILE, page: DEMO_PAGE, focus: { ...focus, question: 'Who was he?' }, onPhase: () => {}, fetcher, proxy: 'http://127.0.0.1:5765' });
    expect(url).toBe('http://127.0.0.1:5765/explain-page');
    expect(sent).toMatchObject({ fileId: DEMO_FILE, page: DEMO_PAGE, question: 'Who was he?', focus: { items: ['t3'], text: 'Dijkstra', question: 'Who was he?' } });
    expect((sent!.focus as Focus).polygon.length).toBeGreaterThanOrEqual(3);
    expect(out.state === 'ok' && out.ex.steps[0].draw).toEqual([{ kind: 'circle', items: ['t3'] }]);
  });

  it('the whole-page demo plan is untouched: no scope, same as before', async () => {
    const items = await readItems(await sample(), DEMO_PAGE);
    const ids = new Set(items.map((i) => i.id));
    expect(cleanExplanation(DEMO_EXPLANATION, ids, undefined)).toEqual(cleanExplanation(DEMO_EXPLANATION, ids));
  });
});

describe('lasso: the keyboard path', () => {
  it('lines are stops; a figure\'s scattered labels are one stop; a chosen stop asks about exactly its words', async () => {
    const items = await readItems(await sample(), DEMO_PAGE);
    const us = units(items);
    const fig = us.filter((u) => u.figure);
    expect(fig.map((u) => u.ids.length)).toEqual([11, 6]);
    const relax = us.findIndex((u) => u.ids.includes('t21'));
    expect(us[relax].ids).toEqual(['t21']);
    // One line, then Shift+Down adds the next: exactly those words, nothing more.
    expect(itemsInPolygon(unitsPolygon([us[relax]]), items).map((i) => i.id)).toEqual(['t21']);
    expect(itemsInPolygon(unitsPolygon(us.slice(relax, relax + 2)), items).map((i) => i.id)).toEqual(['t21', 't22']);
    const graph = us.find((u) => u.ids.includes('t14'))!;
    expect(demoRegion(DEMO_FILE, DEMO_PAGE, itemsInPolygon(unitsPolygon([graph]), items).map((i) => i.id))).toBe('graph');
  });
});

describe('lasso: where the ask box goes', () => {
  const room = { x: 0, y: 0, w: 1000, h: 700 };
  const box = { w: 320, h: 230 };
  it('right of the loop when there is room, else left, else under, else over; always inside the room', () => {
    expect(askSpot({ x: 100, y: 200, w: 200, h: 40 }, box, room).side).toBe('right');
    expect(askSpot({ x: 600, y: 200, w: 300, h: 40 }, box, room).side).toBe('left');
    const phone = { x: 0, y: 0, w: 360, h: 640 };
    expect(askSpot({ x: 20, y: 100, w: 320, h: 60 }, box, phone)).toMatchObject({ side: 'below', x: 20, y: 174 });
    expect(askSpot({ x: 20, y: 500, w: 320, h: 60 }, box, phone).side).toBe('above');
    const s = askSpot({ x: 20, y: 300, w: 320, h: 330 }, box, phone);
    expect(s.y + box.h).toBeLessThanOrEqual(phone.h - 8);
  });
});
