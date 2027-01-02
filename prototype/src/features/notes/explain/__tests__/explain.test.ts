import { describe, expect, it } from 'vitest';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pageItems, textLength } from '../page-items';
import { arrowPath, edgePoint, itemRect, placePt, ringPath, tagSpot, turnPt, union, type Rect } from '../geometry';
import { blockText, marginPrims, markedLine, paceSteps, pageMarks, stackLane, stepRects } from '../player';
import { cleanExplanation, planProblems } from '../explain-core';
import { plan } from '../ink/plan';
import type { Font } from '../ink/hand';
import fontJson from '../ink/hershey-simplex.json';
import { isSaved, saveSheet, savedSheets, sheetEntry } from '../saved';
import { DEMO_EXPLANATION, DEMO_FILE, DEMO_PAGE } from '../demo-script';
import { invokeError, OFF_TEXT, readItems, runExplain, type DocLike, type Phase } from '../explain-source';
import { offText } from '../lasso/ask-region';
import { checkTeam, isTeamMeta } from '../team';

const font = fontJson as unknown as Font;
// A variable module name keeps tsc from needing Node typings (as in src/__tests__/no-bare-hover.test.ts).
const fsName = 'node:fs';
/** The real bundled sample, so the demo script is checked against the ids that page really has. */
const sample = async () => {
  const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL) => Uint8Array };
  const data = new Uint8Array(fs.readFileSync(new URL('../../../../../public/samples/r-daa-greedy.pdf', import.meta.url)));
  return (await getDocument({ data, verbosity: 0 }).promise) as unknown as DocLike;
};

describe('page items', () => {
  const vp = { width: 600, height: 800, transform: [1, 0, 0, -1, 0, 800] };
  it('numbers non-blank items in order, boxes in 0..1 from the top left', () => {
    const items = pageItems(
      [
        { str: 'Dijkstra', transform: [20, 0, 0, 20, 60, 740], width: 90, height: 20 },
        { str: '   ', transform: [10, 0, 0, 10, 0, 0], width: 5, height: 10 },
        { str: 'dist', transform: [10, 0, 0, 10, 300, 400], width: 30, height: 10 },
      ],
      vp,
    );
    expect(items.map((i) => i.id)).toEqual(['t0', 't1']);
    expect(items[0].str).toBe('Dijkstra');
    const [x, y, w, h] = items[0].box;
    expect(x).toBeCloseTo(0.1, 3);
    expect(w).toBeCloseTo(0.15, 3);
    // The glyphs sit above the baseline at y = 60 from the top: the box starts about 0.78 of the size higher.
    expect(y).toBeCloseTo((800 - 740 - 20 * 0.78) / 800, 2);
    expect(h).toBeCloseTo(20 / 800, 3);
    expect(textLength(items)).toBe(12);
  });
  it('the same ids for the same page, and a cap that keeps numbering', () => {
    const raw = Array.from({ length: 5 }, (_, i) => ({ str: `w${i}`, transform: [10, 0, 0, 10, i * 20, 100], width: 10, height: 10 }));
    expect(pageItems(raw, vp, 3).map((i) => i.id)).toEqual(['t0', 't1', 't2']);
    expect(pageItems(raw, vp)).toEqual(pageItems(raw, vp));
  });
});

describe('overlay geometry', () => {
  const box = [0.25, 0.5, 0.2, 0.05] as [number, number, number, number];
  it('boxes follow the page card: zooming in doubles them, scrolling moves them', () => {
    const at1: Rect = { x: 40, y: 10, w: 400, h: 566 };
    const at2: Rect = { x: 40, y: -300, w: 800, h: 1132 };
    const a = itemRect(box, at1);
    const b = itemRect(box, at2);
    expect(a).toMatchObject({ x: 140, y: 293, w: 80 });
    expect(a.h).toBeCloseTo(28.3, 6);
    expect(b.w).toBeCloseTo(a.w * 2, 6);
    expect(b.h).toBeCloseTo(a.h * 2, 6);
    expect(b.x - at2.x).toBeCloseTo((a.x - at1.x) * 2, 6);
    expect(b.y - at2.y).toBeCloseTo((a.y - at1.y) * 2, 6);
  });
  it('turns with the reader rotate button', () => {
    expect(turnPt({ x: 0.1, y: 0.2 }, 1)).toEqual({ x: 0.8, y: 0.1 });
    expect(turnPt({ x: 0.1, y: 0.2 }, 4)).toEqual({ x: 0.1, y: 0.2 });
    const page: Rect = { x: 0, y: 0, w: 1000, h: 1000 };
    const r = itemRect(box, page, 1);
    expect(r.x).toBeCloseTo(450, 6);
    expect(r.y).toBeCloseTo(250, 6);
    expect(r.w).toBeCloseTo(50, 6);
    expect(r.h).toBeCloseTo(200, 6);
  });
  it('a margin point lands in the margin column; without one it stays on the page edge', () => {
    const page: Rect = { x: 0, y: 0, w: 500, h: 700 };
    const lane: Rect = { x: 520, y: 40, w: 300, h: 500 };
    expect(placePt({ x: 1.5, y: 0.5 }, page, lane)).toEqual({ x: 520 + 16 + 0.5 * 268, y: 350 });
    expect(placePt({ x: 1.5, y: 0.99 }, page, lane).y).toBe(528);
    expect(placePt({ x: 1.5, y: 0.5 }, page, null)).toEqual({ x: 480, y: 350 });
    expect(placePt({ x: 0.5, y: 0.5 }, page, lane)).toEqual({ x: 250, y: 350 });
  });
  it('arrows leave the box on the side facing the target; rings enclose the box', () => {
    const r: Rect = { x: 100, y: 100, w: 40, h: 20 };
    expect(edgePoint(r, { x: 300, y: 110 })).toEqual({ x: 140, y: 110 });
    const a = arrowPath(r, { x: 300, y: 110 });
    expect(a.d.startsWith('M144 110 Q')).toBe(true);
    expect(a.end).toEqual({ x: 300, y: 110 });
    const xs = ringPath(r).match(/[\d.]+ [\d.]+/g)!.map((p) => p.split(' ').map(Number));
    expect(Math.min(...xs.map((p) => p[0]))).toBeLessThan(100);
    expect(Math.max(...xs.map((p) => p[0]))).toBeGreaterThan(140);
    expect(union([r, { x: 0, y: 0, w: 10, h: 10 }])).toEqual({ x: 0, y: 0, w: 140, h: 120 });
    expect(union([])).toBeNull();
  });
});

describe('player', () => {
  const ex = cleanExplanation(DEMO_EXPLANATION, new Set(Array.from({ length: 40 }, (_, i) => `t${i}`)));
  it('a step draws its own marks; earlier page marks stay (dimmed); margin things are the current step only', () => {
    const s0 = pageMarks(ex, 0);
    expect(s0.map((m) => [m.prim.kind, m.current])).toEqual([['circle', true], ['highlight', true], ['arrow', true]]);
    const s1 = pageMarks(ex, 1);
    // Step 1's arrow pointed into the margin; its label is gone in step 2, so the arrow goes too.
    expect(s1.map((m) => [m.prim.kind, m.step, m.current])).toEqual([['circle', 0, false], ['highlight', 0, false], ['highlight', 1, true]]);
    expect(marginPrims(ex, 1).map((p) => p.kind)).toEqual(['table']);
    expect(marginPrims(ex, 3).map((p) => p.kind)).toEqual(['graph']);
  });
  it('stacks margin blocks near where they point, without overlap, inside the lane', () => {
    expect(stackLane([{ want: 100, h: 40 }, { want: 110, h: 40 }], 0, 500)).toEqual([80, 128]);
    const tops = stackLane([{ want: 480, h: 60 }, { want: 490, h: 60 }], 0, 500);
    expect(tops[1] + 60).toBeLessThanOrEqual(500);
    expect(tops[1]).toBeGreaterThanOrEqual(tops[0] + 60);
  });
});

describe('demo playback (no backend)', () => {
  it('reads the real sample page 4 and keeps every mark of the script: its ids are that page\'s ids', async () => {
    const doc = await sample();
    const items = await readItems(doc, DEMO_PAGE);
    const byId = new Map(items.map((i) => [i.id, i.str]));
    expect(byId.get('t3')).toBe('Dijkstra');
    expect(byId.get('t30')).toBe('-2');
    expect(byId.get('t14')).toBe('s');
    const phases: Phase[] = [];
    const out = await runExplain({ doc, fileId: DEMO_FILE, page: DEMO_PAGE, onPhase: (p) => phases.push(p), demoPauseMs: 0 });
    expect(phases).toEqual(['reading', 'planning']);
    expect(out.state).toBe('ok');
    if (out.state !== 'ok') return;
    expect(out.ex).toEqual(DEMO_EXPLANATION);
    expect(out.ex.steps.length).toBe(5);
    expect(out.ex.explanation.split(' ').length).toBeLessThanOrEqual(120);
  });
  it('the hand-written Dijkstra plan (the quality bar) passes the geometry guards of a live answer unchanged', async () => {
    const items = await readItems(await sample(), DEMO_PAGE);
    expect(cleanExplanation(DEMO_EXPLANATION, new Set(items.map((i) => i.id)), items)).toEqual(DEMO_EXPLANATION);
    expect(planProblems(DEMO_EXPLANATION)).toEqual([]);
  });
  it('any other page in the demo says which page is ready, and draws nothing', async () => {
    const doc = await sample();
    expect(await runExplain({ doc, fileId: DEMO_FILE, page: 5, onPhase: () => {}, demoPauseMs: 0 })).toEqual({ state: 'demo_page' });
    expect(await runExplain({ doc, fileId: 'r-cn-m3', page: DEMO_PAGE, onPhase: () => {}, demoPauseMs: 0 })).toEqual({ state: 'demo_page' });
  });
  it('the ten saved AI plans point only at ids their real sample page has, and one plays in the demo', async () => {
    const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL) => Uint8Array };
    const { default: fx } = await import('../fixtures/examples.json');
    const plans = fx.plans as Record<string, unknown>;
    expect(Object.keys(plans)).toHaveLength(10);
    for (const [key, plan] of Object.entries(plans)) {
      const [file, page] = key.split('#');
      const data = new Uint8Array(fs.readFileSync(new URL(`../../../../../public/samples/${file}.pdf`, import.meta.url)));
      const doc = (await getDocument({ data, verbosity: 0 }).promise) as unknown as DocLike;
      const items = await readItems(doc, Number(page));
      expect(items.some((i) => i.str.startsWith('Peerhall demo sample.')), `${key} is not a demo sample page`).toBe(true);
      // Nothing is lost to the cleaner: every id is on that page.
      expect(cleanExplanation(plan, new Set(items.map((i) => i.id))), key).toEqual(plan);
    }
    const out = await runExplain({ doc: await sample(), fileId: DEMO_FILE, page: 1, onPhase: () => {}, demoPauseMs: 0 });
    expect(out.state).toBe('ok');
    if (out.state === 'ok') expect(out.ex).toEqual(plans['r-daa-greedy#1']);
  });
  it('a reply that carries the model\'s scratch work (prompt v5) plays without it', async () => {
    const doc = await sample();
    const items = await readItems(doc, DEMO_PAGE);
    const ids = new Set(items.map((i) => i.id));
    const ex = cleanExplanation({ state: 'ok', work: 'Q: why -2? s-b-a = 3 - 2 = 1 < 2.', ...DEMO_EXPLANATION }, ids, items);
    expect(Object.keys(ex)).toEqual(['explanation', 'steps']);
    expect(JSON.stringify(ex)).not.toContain('s-b-a = 3 - 2');
  });
});

describe('step tags and short arrows keep off the text', () => {
  const inside = (p: number[], b: Rect, pad: number) => p[0] > b.x - pad && p[0] < b.x + b.w + pad && p[1] > b.y - pad && p[1] < b.y + b.h + pad;
  /** The longest run of a path that stays level or upright (within 0.5 px), px: a right-angled route has long ones. */
  const longestAxisRun = (pts: number[][]) => {
    let best = 0;
    for (const k of [0, 1]) {
      let from = 0;
      for (let i = 1; i < pts.length; i++) {
        if (Math.abs(pts[i][k] - pts[from][k]) > 0.5) from = i;
        else best = Math.max(best, Math.hypot(pts[i][0] - pts[from][0], pts[i][1] - pts[from][1]));
      }
    }
    return best;
  };

  it('a tag goes right of the line end, else in the left margin, else a line up or down; never on text', () => {
    const page: Rect = { x: 0, y: 0, w: 500, h: 400 };
    const word: Rect = { x: 100, y: 100, w: 60, h: 12 };
    const texts: Rect[] = [word, { x: 170, y: 101, w: 80, h: 12 }, { x: 100, y: 130, w: 300, h: 12 }];
    const r = tagSpot(word, texts, page, 20)!;
    expect(r.x).toBeGreaterThanOrEqual(250);
    expect(Math.abs(r.y + 10 - 106)).toBeLessThan(1);
    // The line runs to the page edge: the left margin.
    const full = [word, { x: 170, y: 101, w: 325, h: 12 }];
    const l = tagSpot(word, full, page, 20)!;
    expect(l.x + l.w).toBeLessThanOrEqual(100);
    // No margin either: a line up or down, still off every text box.
    const wall = [{ x: 4, y: 100, w: 492, h: 12 }];
    const u = tagSpot(wall[0], wall, page, 20)!;
    expect(u.y + u.h <= 100 || u.y >= 112).toBe(true);
  });

  it('on the real sample page, at two sizes: no tag on text, its number matches the sheet, no right-angled leader', async () => {
    const doc = await sample();
    const its = await readItems(doc, DEMO_PAGE);
    const map = new Map(its.map((i) => [i.id, i]));
    const ex = paceSteps(cleanExplanation(DEMO_EXPLANATION, new Set(its.map((i) => i.id))));
    let tags = 0;
    let arrows = 0;
    for (const page of [{ x: 20, y: -60, w: 720, h: 1018 }, { x: 16, y: 40, w: 470, h: 665 }]) {
      const local = { x: 0, y: 0, w: page.w, h: page.h };
      const boxes = its.map((i) => itemRect(i.box, local, 0));
      const stageBoxes = its.map((i) => itemRect(i.box, page, 0));
      // Far (the usual laptop), close (the sheet just past the line ends), and a phone.
      for (const sheetX of [page.x + page.w + 28, page.x + page.w * 0.72, null]) {
        for (const s of [0, 1, 2, 3, 4]) {
          const sheet = sheetX === null ? null : { x: sheetX, y: 12, w: 420, h: 640, scroll: 0 };
          const p = plan({ ex, step: s, summary: false, items: map, page, quarter: 0, sheetW: 420, sheet, font, durs: new Map() });
          for (const m of p.marks.filter((x) => x.kind === 'tag')) {
            tags++;
            const pad = m.strokes[m.strokes.length - 1].w / 2;
            for (const st of m.strokes) for (const pt of st.pts) for (const b of boxes) expect(inside(pt, b, pad)).toBe(false);
            // Its numeral is the step number written beside the step's first note on the sheet.
            expect(p.blocks.some((b) => b.first && b.step === m.step)).toBe(true);
          }
          // Every step that has a note on the sheet has a tag on the page.
          expect(new Set(p.marks.filter((x) => x.kind === 'tag').map((x) => x.step))).toEqual(new Set(p.blocks.map((b) => b.step)));
          for (const m of p.marks.filter((x) => x.strokes.some((st) => st.layer === 'cross'))) {
            arrows++;
            expect(sheet).not.toBeNull();
            expect(m.step).toBe(s);
            const pad = m.strokes[0].w / 2;
            for (const st of m.strokes) for (const pt of st.pts) for (const b of stageBoxes) expect(inside(pt, b, pad)).toBe(false);
            // Short and curved: within reach of the sheet, no level or upright run longer than 30 px.
            const shaft = m.strokes[0].pts;
            expect(sheet!.x - shaft[0][0]).toBeLessThanOrEqual(120);
            expect(longestAxisRun(shaft)).toBeLessThan(30);
            // One smooth bend, not a corner: the heading turns less than 60 degrees from end to end.
            // (Its first point is repeated: the pen rests there before it moves.)
            const head = (i: number) => Math.atan2(shaft[i + 1][1] - shaft[i][1], shaft[i + 1][0] - shaft[i][0]);
            expect(shaft[1]).toEqual(shaft[0]);
            expect(Math.abs(head(shaft.length - 2) - head(1))).toBeLessThan(Math.PI / 3);
          }
        }
      }
    }
    expect(tags).toBeGreaterThan(20);
    expect(arrows).toBeGreaterThan(0);
  });
});

describe('the sheet and the page are linked', () => {
  const ex = cleanExplanation(DEMO_EXPLANATION, new Set(Array.from({ length: 40 }, (_, i) => `t${i}`)));
  const items = new Map(Array.from({ length: 40 }, (_, i) => [`t${i}`, { id: `t${i}`, str: `item ${i}`, box: [0.1, 0.02 * i, 0.3, 0.015] as [number, number, number, number] }]));
  it('hovering a note lights up the words its step marked', () => {
    const page = { x: 0, y: 0, w: 1000, h: 1000 };
    // Step 2 bracketed t6 and t7.
    expect(stepRects(ex, 1, items, page, 0).map((r) => Math.round(r.y))).toEqual([120, 140]);
    // Step 1: the ring on t3, the underline on t4, and the words the arrow left from (t14).
    expect(stepRects(ex, 0, items, page, 0)).toHaveLength(3);
  });

  it('every block has a real text equivalent; the caption names the marked line', () => {
    const [table] = marginPrims(ex, 1);
    expect(blockText(table)).toBe('vertex, dist; s, 0; a, b, c, t, inf');
    const [graph] = marginPrims(ex, 3);
    expect(blockText(graph)).toBe('A graph with s, a, b. Edges: s to a, weight 2; s to b, weight 3; b to a, weight -2.');
    expect(blockText(marginPrims(ex, 0)[0])).toBe('start here: dist[s] = 0');
    // A worked table says where its result comes from.
    const worked = { kind: 'table' as const, rows: [['', 'w=2', 'w=5'], ['K[1]', '3', '3'], ['K[2]', '', '7']], fill: 'step' as const, arrows: [[1, 2, 2, 2], [1, 1, 2, 2]] as [number, number, number, number][] };
    expect(blockText(worked)).toBe(', w=2, w=5; K[1], 3, 3; K[2], , 7. 7 comes from 3 and 3.');
    expect(markedLine(ex, 0, (id) => items.get(id)?.str)).toBe('Marked: "item 3".');
    expect(markedLine(ex, 2, () => 'if dist[u] + w(u, v) < dist[v] then dist[v] = dist[u] + w(u, v)')).toMatch(/^Marked: ".{50,57}\.\.\."\.$/);
    expect(markedLine(ex, 0, () => undefined)).toBe('');
  });

  it('"Save to my notes" keeps the sheet as an entry on this device, one per page, newest first', () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const blocks = [0, 1, 3].map((s) => ({ step: s, prim: marginPrims(ex, s)[0] }));
    const e = sheetEntry(ex, blocks, DEMO_FILE, DEMO_PAGE, new Date('2026-12-15T10:00:00Z'));
    expect(e).toMatchObject({ id: 'r-daa-greedy#4', page: 4, savedAt: '2026-12-15T10:00:00.000Z', summary: ex.explanation });
    expect(e.items.map((i) => i.step)).toEqual([1, 2, 4]);
    expect(saveSheet(e, store)).toBe(true);
    expect(saveSheet({ ...e, id: 'x#1', fileId: 'x', page: 1 }, store)).toBe(true);
    expect(saveSheet({ ...e, savedAt: 'later' }, store)).toBe(true);
    const all = savedSheets(store);
    expect(all.map((x) => [x.id, x.savedAt])).toEqual([['r-daa-greedy#4', 'later'], ['x#1', e.savedAt]]);
    expect(isSaved(DEMO_FILE, DEMO_PAGE, store)).toBe(true);
    expect(saveSheet(e, { getItem: () => null, setItem: () => { throw new Error('full'); } })).toBe(false);
    expect(saveSheet(e, null)).toBe(false);
  });
});

describe('who sees the button', () => {
  it('admins and developers only', () => {
    expect(isTeamMeta({ role: 'admin' })).toBe(true);
    expect(isTeamMeta({ roles: ['student', 'developer'] })).toBe(true);
    expect(isTeamMeta({ role: 'student' })).toBe(false);
    expect(isTeamMeta(null)).toBe(false);
  });
  it('without a role in the session, asks the server probe; any failure is no', async () => {
    const client = (meta: unknown, reply: { data: unknown; error: unknown } | Error, session = true) => ({
      auth: { getSession: async () => ({ data: { session: session ? { user: { app_metadata: meta } } : null } }) },
      functions: { invoke: async (name: string, o: { body: Record<string, unknown> }) => { if (reply instanceof Error) throw reply; expect([name, o.body]).toEqual(['explain-page', { check: true }]); return reply; } },
    });
    expect(await checkTeam(client({ role: 'admin' }, new Error('not called')))).toBe(true);
    expect(await checkTeam(client({}, { data: { team: true }, error: null }))).toBe(true);
    expect(await checkTeam(client({}, { data: { team: false }, error: null }))).toBe(false);
    expect(await checkTeam(client({}, { data: { team: true }, error: 'x' }))).toBe(false);
    // A function that sends `show`: that decides. A student on the main site, then the main site with no live key.
    expect(await checkTeam(client({}, { data: { team: false, show: true }, error: null }))).toBe(true);
    expect(await checkTeam(client({}, { data: { team: true, show: false }, error: null }))).toBe(false);
    expect(await checkTeam(client({}, new Error('offline')))).toBe(false);
    expect(await checkTeam(client({ role: 'admin' }, new Error('x'), false))).toBe(false);
  });
});

describe('free key, demo samples only (the explain-page 403)', () => {
  // supabase-js returns a non-2xx reply as an error whose context is the Response.
  const httpError = (status: number, body: unknown) => ({ context: new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }) });
  it('the 403 demo_only reply becomes a plain note, whole page or looped', async () => {
    expect(await invokeError(httpError(403, { error: 'demo_only', state: 'demo_only', message: 'x' }))).toBe('demo_only');
    expect(OFF_TEXT.demo_only).toBe('Explain on real notes turns on when the paid AI is connected.');
    expect(offText('demo_only')).toBe(OFF_TEXT.demo_only);
  });
  it('any other failure stays an ordinary error', async () => {
    expect(await invokeError(httpError(403, { error: 'forbidden' }))).toBe('error');
    expect(await invokeError(httpError(403, 'not json'))).toBe('error');
    expect(await invokeError(httpError(500, { error: 'demo_only' }))).toBe('error');
    expect(await invokeError(true)).toBe('error');
    expect(await invokeError(new Error('offline'))).toBe('error');
  });
});
