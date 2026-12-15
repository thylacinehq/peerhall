import { describe, expect, it } from 'vitest';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pageItems, textLength } from '../page-items';
import { arrowPath, edgePoint, itemRect, placePt, ringPath, turnPt, union, type Rect } from '../geometry';
import { marginPrims, pageMarks, stackLane } from '../player';
import { cleanExplanation } from '../explain-core';
import { DEMO_EXPLANATION, DEMO_FILE, DEMO_PAGE } from '../demo-script';
import { readItems, runExplain, type DocLike, type Phase } from '../explain-source';
import { checkTeam, isTeamMeta } from '../team';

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
    expect(out.ex.steps.length).toBe(4);
    expect(out.ex.explanation.split(' ').length).toBeLessThanOrEqual(120);
  });
  it('any other page in the demo says which page is ready, and draws nothing', async () => {
    const doc = await sample();
    expect(await runExplain({ doc, fileId: DEMO_FILE, page: 5, onPhase: () => {}, demoPauseMs: 0 })).toEqual({ state: 'demo_page' });
    expect(await runExplain({ doc, fileId: 'r-cn-m3', page: DEMO_PAGE, onPhase: () => {}, demoPauseMs: 0 })).toEqual({ state: 'demo_page' });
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
    expect(await checkTeam(client({}, new Error('offline')))).toBe(false);
    expect(await checkTeam(client({ role: 'admin' }, new Error('x'), false))).toBe(false);
  });
});
