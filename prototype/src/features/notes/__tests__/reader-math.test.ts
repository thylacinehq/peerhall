import { describe, expect, it } from 'vitest';
import {
  GAP,
  MAX_TOTAL_PX,
  MAX_ZOOM,
  MIN_ZOOM,
  PAD,
  buildLayout,
  clampZoom,
  fitScale,
  frameHeight,
  needsRedraw,
  pageAt,
  pagePixelBudget,
  parsePageInput,
  renderPlan,
  resolveFit,
  stepZoom,
  turned,
  visibleRange,
  zoomAround,
} from '../reader-math';

describe('fit and clamp', () => {
  it('fit page makes a 16:9 slide fit a wide box by height', () => {
    const s = fitScale('page', 1400, 700, 960, 540);
    expect(s).toBeCloseTo((700 - PAD * 2) / 540, 5);
    expect(960 * s + PAD * 2).toBeLessThanOrEqual(1400);
  });
  it('fit page fits a portrait page in a short box', () => {
    const s = fitScale('page', 1000, 600, 595, 842);
    expect(842 * s).toBeLessThanOrEqual(600 - PAD * 2 + 1e-6);
  });
  it('fit width fills the width and ignores height', () => {
    expect(fitScale('width', 1000, 200, 500, 800)).toBeCloseTo((1000 - PAD * 2) / 500, 5);
  });
  it('clamps to the limits', () => {
    expect(fitScale('width', 100000, 100, 100, 100)).toBe(MAX_ZOOM);
    expect(fitScale('page', 40, 40, 5000, 5000)).toBe(MIN_ZOOM);
    expect(clampZoom(NaN)).toBe(1);
    expect(clampZoom(99)).toBe(MAX_ZOOM);
    expect(clampZoom(0)).toBe(MIN_ZOOM);
  });
  it('survives a box with no size yet', () => {
    expect(fitScale('page', 0, 0, 960, 540)).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(fitScale('page', 500, 500, 0, 0)).toBe(1);
  });
  it('auto is fit page for slides and fit width for documents', () => {
    expect(resolveFit('auto', 16 / 9)).toBe('page');
    expect(resolveFit('auto', 0.707)).toBe('width');
    expect(resolveFit('page', 0.5)).toBe('page');
    expect(resolveFit(1.5, 2)).toBeNull();
  });
});

describe('zoom steps', () => {
  it('walks the presets both ways', () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(0.87, 1)).toBe(1);
    expect(stepZoom(0.87, -1)).toBe(0.75);
  });
  it('stops at the ends', () => {
    expect(stepZoom(4, 1)).toBe(MAX_ZOOM);
    expect(stepZoom(0.5, -1)).toBe(MIN_ZOOM);
    expect(stepZoom(MIN_ZOOM, -1)).toBe(MIN_ZOOM);
  });
});

describe('zoom around a point', () => {
  it('keeps the content under the cursor in place', () => {
    const scroll = { x: 100, y: 400 };
    const anchor = { x: 300, y: 200 };
    const next = zoomAround(scroll, anchor, 1, 2);
    // The content point under the anchor, in document pixels, scales with the zoom.
    expect(next.x + anchor.x).toBeCloseTo((scroll.x + anchor.x) * 2, 6);
    expect(next.y + anchor.y).toBeCloseTo((scroll.y + anchor.y) * 2, 6);
  });
  it('is a no-op at the same scale and reversible', () => {
    const s = { x: 12, y: 340 };
    const a = { x: 50, y: 60 };
    expect(zoomAround(s, a, 1.5, 1.5)).toEqual(s);
    const there = zoomAround(s, a, 1, 2.5);
    const back = zoomAround(there, a, 2.5, 1);
    expect(back.x).toBeCloseTo(s.x, 6);
    expect(back.y).toBeCloseTo(s.y, 6);
  });
  it('zooming about the top-left corner of an unscrolled page keeps it at the origin', () => {
    expect(zoomAround({ x: 0, y: 0 }, { x: 0, y: 0 }, 1, 3)).toEqual({ x: 0, y: 0 });
  });
});

describe('page box input', () => {
  it('reads plain numbers and clamps to the file', () => {
    expect(parsePageInput('3', 124)).toBe(3);
    expect(parsePageInput('  42 ', 124)).toBe(42);
    expect(parsePageInput('007', 124)).toBe(7);
    expect(parsePageInput('500', 124)).toBe(124);
  });
  it('accepts "3 / 124" pasted back in', () => {
    expect(parsePageInput('3 / 124', 124)).toBe(3);
    expect(parsePageInput('3/', 124)).toBe(3);
  });
  it('rejects anything else', () => {
    for (const bad of ['', ' ', 'abc', '0', '-2', '1.5', '3a', '1e3', '/5']) expect(parsePageInput(bad, 10)).toBeNull();
    expect(parsePageInput('3', 0)).toBeNull();
  });
});

describe('layout and virtualisation', () => {
  const deck = Array.from({ length: 124 }, () => [960, 540] as const);
  const lay = buildLayout(deck, 1000, 700, false);
  it('stacks pages with a gap and padding', () => {
    expect(lay.tops[0]).toBe(PAD);
    expect(lay.tops[1]).toBe(PAD + 540 + GAP);
    expect(lay.contentH).toBe(PAD + 124 * 540 + 123 * GAP + PAD);
    expect(lay.contentW).toBe(1000);
  });
  it('grows the content wider than the box when the page is wider', () => {
    expect(buildLayout([[2000, 100]], 800, 400, false).contentW).toBe(2000 + PAD * 2);
  });
  it('centres one small page in single mode', () => {
    const l = buildLayout([[400, 300]], 800, 700, true);
    expect(l.tops[0]).toBe(200);
    expect(l.contentH).toBe(700);
  });
  it('finds the page under a y position', () => {
    expect(pageAt(lay, 0)).toBe(0);
    expect(pageAt(lay, lay.tops[10] + 5)).toBe(10);
    expect(pageAt(lay, 1e9)).toBe(123);
  });
  it('mounts only a few pages out of 124', () => {
    const [a, b] = visibleRange(lay, lay.tops[60] - 10, 700, 350, 350);
    expect(b - a + 1).toBeLessThanOrEqual(5);
    expect(a).toBeLessThanOrEqual(60);
    expect(b).toBeGreaterThanOrEqual(60);
  });
  it('caps the window and keeps the middle page when pages are tiny', () => {
    const tiny = buildLayout(Array.from({ length: 500 }, () => [100, 10] as const), 300, 700, false);
    const [a, b] = visibleRange(tiny, 2000, 700, 350, 350, 5);
    expect(b - a + 1).toBe(5);
    const mid = pageAt(tiny, 2350);
    expect(mid).toBeGreaterThanOrEqual(a);
    expect(mid).toBeLessThanOrEqual(b);
  });
  it('is empty with no pages', () => {
    const [a, b] = visibleRange(buildLayout([], 100, 100, false), 0, 100, 0, 0);
    expect(b).toBeLessThan(a);
  });
});

describe('render sharpness', () => {
  it('uses the full pixel ratio while it fits the budget', () => {
    const p = renderPlan(960, 540, 2, MAX_TOTAL_PX);
    expect(p).toMatchObject({ w: 1920, h: 1080, ratio: 2 });
  });
  it('lowers the ratio so 400% on a 4K screen stays under the cap', () => {
    const p = renderPlan(3840, 2160, 2, MAX_TOTAL_PX);
    expect(p.w * p.h).toBeLessThanOrEqual(MAX_TOTAL_PX * 1.001);
    expect(p.ratio).toBeLessThan(2);
    expect(p.ratio).toBeGreaterThan(1);
  });
  it('splits the budget between mounted pages with a floor', () => {
    expect(pagePixelBudget(1)).toBe(MAX_TOTAL_PX);
    expect(pagePixelBudget(2)).toBe(MAX_TOTAL_PX / 2);
    expect(pagePixelBudget(40)).toBeGreaterThanOrEqual(4_000_000);
  });
  it('redraws when blurry or far too big, not for a small drift', () => {
    expect(needsRedraw(0, 1000)).toBe(true);
    expect(needsRedraw(1000, 1500)).toBe(true);
    expect(needsRedraw(1000, 1010)).toBe(false);
    expect(needsRedraw(3000, 1000)).toBe(true);
    expect(needsRedraw(1200, 1000)).toBe(false);
  });
});

describe('rotation', () => {
  it('swaps the sides on odd quarter turns', () => {
    expect(turned(960, 540, 0)).toEqual([960, 540]);
    expect(turned(960, 540, 1)).toEqual([540, 960]);
    expect(turned(960, 540, 2)).toEqual([960, 540]);
    expect(turned(960, 540, 3)).toEqual([540, 960]);
  });
});

describe('frame height and placeholders', () => {
  it('keeps the natural height even when a lone page is centred in a taller box', () => {
    const l = buildLayout([[400, 300]], 800, 700, true);
    expect(l.contentH).toBe(700);
    expect(l.naturalH).toBe(300 + PAD * 2);
  });
  it('shrinks the frame to a short page but never past the room or the floor', () => {
    expect(frameHeight(620, 400)).toBe(402);
    expect(frameHeight(620, 5000)).toBe(620);
    expect(frameHeight(620, 50)).toBe(240);
    expect(frameHeight(620, 0)).toBe(620);
  });
  it('a page-fitted frame does not shrink again (no feedback loop)', () => {
    const room = 700;
    const s = fitScale('page', 1400, room, 960, 540);
    const l = buildLayout([[Math.floor(960 * s), Math.floor(540 * s)]], 1400, room, true);
    expect(frameHeight(room, l.naturalH)).toBeGreaterThanOrEqual(room - 2);
  });
  it('lists a page-sized slot for every page in a wide window of small pages', () => {
    const small = buildLayout(Array.from({ length: 60 }, () => [300, 170] as const), 390, 620, false);
    const [a, b] = visibleRange(small, 3000, 620, 930, 930, 40);
    expect(b - a + 1).toBeGreaterThanOrEqual(10);
    expect(small.heights[a]).toBe(170);
  });
});
