import { describe, expect, it } from 'vitest';
import fontJson from '../ink/hershey-simplex.json';
import { streams } from '../ink/rand';
import { arrow, circle, highlight, length, underline, type P } from '../ink/strokes';
import { gestureMs, sampleTimes, speeds, travelMs, CM, GESTURE_MAX, GESTURE_MIN } from '../ink/timing';
import { write, writable, type Font } from '../ink/hand';
import { plan, pathCount, type PlanIn } from '../ink/plan';
import { buildTimeline, penAt, PEN_FADE, PEN_HOLD, type Offsets } from '../ink/timeline';
import { Clock, readPrefs, writePrefs } from '../ink/clock';
import { langOf, webVoice } from '../ink/voice';
import { INK } from '../ink/render';
import { paceSteps, sayFor, MARKS_PER_STEP } from '../player';
import { cleanExplanation, type Explanation } from '../explain-core';
import { DEMO_EXPLANATION } from '../demo-script';
import type { PageItem } from '../page-items';

const font = fontJson as unknown as Font;
const word = { x: 100, y: 100, w: 120, h: 14 };

describe('pen gestures', () => {
  it('the same mark id draws the same ink; another id draws other ink', () => {
    const a = circle(word, streams('2.0').geo);
    const b = circle(word, streams('2.0').geo);
    const c = circle(word, streams('2.1').geo);
    expect(a).toEqual(b);
    expect(a[0].pts).not.toEqual(c[0].pts);
    expect(underline(word, streams('u').geo)).toEqual(underline(word, streams('u').geo));
    expect(arrow([0, 0], [300, 40], streams('a').geo)).toEqual(arrow([0, 0], [300, 40], streams('a').geo));
  });

  it('a ring goes round a little more than once, growing, and stays open', () => {
    for (let i = 0; i < 40; i++) {
      const pts = circle(word, streams(`ring${i}`).geo)[0].pts;
      const cx = word.x + word.w / 2;
      const cy = word.y + word.h / 2;
      let swept = 0;
      for (let k = 1; k < pts.length; k++) {
        let d = Math.atan2(pts[k][1] - cy, pts[k][0] - cx) - Math.atan2(pts[k - 1][1] - cy, pts[k - 1][0] - cx);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        swept += d;
      }
      // Anticlockwise on screen and past the start: 1.08 to 1.15 turns of the ellipse's own angle, which seen from
      // the centre of a long word's ellipse is a little more than one turn.
      expect(-swept / (Math.PI * 2)).toBeGreaterThan(1.01);
      expect(-swept / (Math.PI * 2)).toBeLessThan(1.2);
      const s = pts[0];
      const e = pts[pts.length - 1];
      expect(Math.hypot(e[0] - s[0], e[1] - s[1])).toBeGreaterThan(3);
      // The end runs past the start on the outside: the radius grew.
      expect(Math.hypot(e[0] - cx, e[1] - cy)).toBeGreaterThan(Math.hypot(s[0] - cx, s[1] - cy));
      // It starts at the upper left.
      expect(s[0]).toBeLessThan(cx);
      expect(s[1]).toBeLessThan(cy);
      // It holds the whole word.
      expect(Math.min(...pts.map((p) => p[0]))).toBeLessThan(word.x);
      expect(Math.max(...pts.map((p) => p[0]))).toBeGreaterThan(word.x + word.w);
    }
  });

  it('an underline runs a little past the word, close to level, under it', () => {
    for (let i = 0; i < 30; i++) {
      const g = underline(word, streams(`u${i}`).geo);
      const pts = g[0].pts;
      const end = pts[pts.length - 1][0];
      expect(end).toBeGreaterThan(word.x + word.w * 1.025);
      expect(end).toBeLessThan(word.x + word.w * 1.07);
      const slope = Math.abs(pts[pts.length - 1][1] - pts[0][1]) / (end - pts[0][0]);
      expect(slope).toBeLessThan(Math.tan((1 * Math.PI) / 180) + 0.025);
      expect(g.length).toBeLessThanOrEqual(2);
    }
  });

  it('an underline sits 2 to 3 px under the baseline, or under the descenders, and never rises into the words', () => {
    const base = word.y + word.h * 0.78;
    for (let i = 0; i < 40; i++) {
      for (const g of [underline(word, streams(`ub${i}`).geo, 'Relaxation'), underline({ ...word, w: 420 }, streams(`ul${i}`).geo, 'one vertex at the start')]) {
        expect(g[0].pts[0][1] - base).toBeGreaterThanOrEqual(2);
        expect(g[0].pts[0][1] - base).toBeLessThanOrEqual(3);
        for (const s of g) for (const p of s.pts) expect(p[1]).toBeGreaterThanOrEqual(base + 1.5);
        // A long line does not sag down onto the next line either.
        expect(Math.max(...g[0].pts.map((p) => p[1])) - base).toBeLessThan(6);
      }
      // "Graph" and "(u, v)" hang below the baseline: the line goes under them.
      for (const s of underline(word, streams(`ud${i}`).geo, 'Graph G(V, E)')) for (const p of s.pts) expect(p[1]).toBeGreaterThan(word.y + word.h);
    }
  });

  it('an arrow is a bowed shaft, then two head strokes after a 60 ms lift, about 30 degrees off', () => {
    const g = arrow([0, 0], [300, 0], streams('arrow').geo);
    expect(g.map((s) => s.lift ?? 0)).toEqual([0, 60, 60]);
    const shaft = g[0].pts;
    // Bows upward, over the page.
    expect(Math.min(...shaft.map((p) => p[1]))).toBeLessThan(-4);
    expect(Math.min(...shaft.map((p) => p[1]))).toBeGreaterThan(-9.5);
    const tip = shaft[shaft.length - 1];
    expect(tip[0]).toBeCloseTo(300, 0);
    const back = g[1].pts[0];
    const ang = Math.abs(Math.atan2(back[1] - tip[1], tip[0] - back[0])) * (180 / Math.PI);
    expect(ang).toBeGreaterThan(15);
    expect(ang).toBeLessThan(50);
  });

  it('marker passes stay on the line of text and reach just past it', () => {
    const h = highlight(word, streams('hl').geo);
    expect(h.strokes[0].tool).toBe('marker');
    const ys = h.strokes[0].pts.map((p) => p[1]);
    expect(Math.min(...ys)).toBeGreaterThan(word.y);
    expect(Math.max(...ys)).toBeLessThan(word.y + word.h);
    expect(h.width).toBeLessThanOrEqual(word.h * 1.05);
  });
});

describe('pen timing', () => {
  it('travel is 25 cm/s and never under 180 ms; a gesture is 75 ms per cm within 250..900 ms', () => {
    expect(travelMs(10)).toBe(180);
    expect(travelMs(25 * CM)).toBeCloseTo(1000, 6);
    expect(gestureMs(1)).toBe(GESTURE_MIN);
    expect(gestureMs(10_000)).toBe(GESTURE_MAX);
    expect(gestureMs(4 * CM)).toBeCloseTo(300, 6);
  });

  it('per sample: slower in curves, within 0.4..1.6 of the usual speed, ends at exactly the duration', () => {
    const pts = circle(word, streams('t').geo)[0].pts;
    const v = speeds(pts);
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0.4);
    expect(Math.max(...v)).toBeLessThanOrEqual(1.6);
    const ts = sampleTimes(pts, 600);
    expect(ts[0]).toBe(0);
    expect(ts[ts.length - 1]).toBe(600);
    for (let i = 1; i < ts.length; i++) expect(ts[i]).toBeGreaterThan(ts[i - 1]);
    // Eased: the first and last tenth of the ink take longer than a tenth of the time.
    const line: P[] = Array.from({ length: 101 }, (_, i) => [i * 3, 0]);
    const lt = sampleTimes(line, 1000);
    expect(lt[10]).toBeGreaterThan(110);
    expect(1000 - lt[90]).toBeGreaterThan(110);
  });

  it('a planned mark takes 250..900 ms of ink (+-10%), writing about 200 ms per cm', () => {
    const p = demoPlan(0);
    for (const m of p.marks.filter((x) => x.kind === 'circle' || x.kind === 'highlight')) {
      const total = m.strokes.reduce((a, s) => a + s.dur, 0);
      expect(total).toBeGreaterThanOrEqual(GESTURE_MIN * 0.9);
      expect(total).toBeLessThanOrEqual(GESTURE_MAX * 1.1);
    }
    const words = p.marks.flatMap((m) => m.strokes).filter((s) => /\.w\d+$/.test(s.key));
    expect(words.length).toBeGreaterThan(5);
    const ms = words.reduce((a, s) => a + s.dur, 0);
    const cm = words.reduce((a, s) => a + length(s.pts), 0) / CM;
    expect(ms / cm).toBeGreaterThan(170);
    expect(ms / cm).toBeLessThan(260);
  });
});

describe('handwriting', () => {
  it('writes Latin stroke by stroke, one group per word, with a forward slant', () => {
    const r = write('true distance to a is 1', font, { x: 0, y: 40, size: 12, maxW: 400, g: streams('w').geo });
    expect(r.kind).toBe('ink');
    if (r.kind !== 'ink') return;
    expect(r.words.length).toBe(6);
    expect(r.words.every((w) => w.strokes.length > 0)).toBe(true);
    // The t has its bar: two strokes.
    expect(r.words[0].strokes.length).toBeGreaterThanOrEqual(5);
    expect(writable('dist[s] = 0, inf', font)).toBe(true);
  });

  it('wraps to the width and cuts at the line limit', () => {
    const r = write('one two three four five six seven eight nine ten eleven twelve', font, { x: 0, y: 20, size: 12, maxW: 90, g: streams('w2').geo, maxLines: 2 });
    expect(r.h).toBeLessThanOrEqual(2 * 12 * 1.9 + 0.01);
    expect(r.w).toBeLessThanOrEqual(110);
  });

  it('Malayalam (and anything the pen font lacks) is wiped in as text, not faked', () => {
    const r = write('ദൂരം 1 ആണ്', font, { x: 10, y: 30, size: 12, maxW: 300, g: streams('ml').geo });
    expect(r.kind).toBe('wipe');
    if (r.kind !== 'wipe') return;
    expect(r.lines[0].text).toBe('ദൂരം 1 ആണ്');
    expect(r.lines[0].w).toBeGreaterThan(0);
    expect(write('दूरी', font, { x: 0, y: 0, size: 12, maxW: 300, g: streams('hi').geo }).kind).toBe('wipe');
    // No font loaded: every note is wiped, nothing breaks.
    expect(write('hello', null, { x: 0, y: 0, size: 12, maxW: 300, g: streams('n').geo }).kind).toBe('wipe');
  });

  it('a Malayalam note in a plan becomes wipe strokes the pen follows', () => {
    const ex: Explanation = { explanation: '', steps: [{ say: 'x', draw: [{ kind: 'note', at: { x: 0.3, y: 0.5 }, text: 'ദൂരം 1 ആണ്' }] }] };
    const p = plan({ ...base(), ex, step: 0 });
    const s = p.marks[0].strokes;
    expect(s.length).toBeGreaterThan(0);
    expect(s.every((x) => !!x.wipe)).toBe(true);
  });
});

// The demo page's item boxes, roughly (only ids matter for the plan; boxes set where marks go).
const ITEMS: PageItem[] = Array.from({ length: 35 }, (_, i) => ({ id: `t${i}`, str: `item ${i}`, box: [0.1, 0.05 + i * 0.026, 0.4, 0.016] }));
const base = (): PlanIn => ({
  ex: paceSteps(cleanExplanation(DEMO_EXPLANATION, new Set(ITEMS.map((i) => i.id)))),
  step: 0,
  summary: false,
  items: new Map(ITEMS.map((i) => [i.id, i])),
  page: { x: 20, y: 30, w: 540, h: 760 },
  quarter: 0,
  sheetW: 280,
  sheet: { x: 600, y: 60, w: 280, h: 640, scroll: 0 },
  font,
  durs: new Map(),
});
const demoPlan = (step: number, over: Partial<PlanIn> = {}) => plan({ ...base(), step, ...over });
const OFF: Offsets = { page: [20, 30], cross: [0, 0], sheet: [0, 0] };

describe('the plan', () => {
  it('Replay plans the very same ink', () => {
    expect(JSON.stringify(demoPlan(3))).toBe(JSON.stringify(demoPlan(3)));
  });

  it('one idea a step: at most three new marks, earlier ones quiet, under 150 paths, every step of the demo', () => {
    const ex = base().ex;
    for (let s = 0; s < ex.steps.length; s++) {
      for (const over of [{}, { sheet: null, sheetW: 340 }] as Partial<PlanIn>[]) {
        const p = demoPlan(s, over);
        // An arrow's label and a numbered tag belong to the arrow and the mark they sit by: not ideas of their own.
        const fresh = p.marks.filter((m) => !m.quiet && !m.id.endsWith('.label') && m.kind !== 'tag');
        expect(fresh.length).toBeLessThanOrEqual(MARKS_PER_STEP);
        expect(fresh.every((m) => m.step === s)).toBe(true);
        expect(p.marks.filter((m) => m.quiet).every((m) => m.step < s && m.dim)).toBe(true);
        expect(pathCount(p)).toBeLessThan(150);
      }
    }
    const sum = demoPlan(ex.steps.length - 1, { summary: true });
    expect(sum.marks.every((m) => m.quiet && !m.dim)).toBe(true);
  });

  it('a step with more than three marks is split; the later part keeps the line but does not say it again', () => {
    const ex: Explanation = { explanation: 'e', steps: [{ say: 'one', draw: [1, 2, 3, 4].map(() => ({ kind: 'circle', items: ['t3'] })) }, { say: 'two', draw: [] }] };
    const p = paceSteps(ex);
    expect(p.steps.map((s) => [s.say, s.draw.length])).toEqual([['one', 3], ['', 1], ['two', 0]]);
    expect(sayFor(p, 1)).toEqual({ text: 'one', fresh: false });
    expect(sayFor(p, 2)).toEqual({ text: 'two', fresh: true });
  });

  it('one notebook sheet: every step so far stacked in order, earlier steps dim, the current one drawing', () => {
    const ex = base().ex;
    for (const over of [{}, { sheet: null, sheetW: 340 }] as Partial<PlanIn>[]) {
      const p = demoPlan(3, over);
      // Step 1's label, step 2's table, step 3's label, step 4's graph: all still there, top to bottom.
      expect(p.blocks.map((b) => [b.step, b.prim.kind])).toEqual([[0, 'arrow'], [1, 'table'], [2, 'arrow'], [3, 'graph']]);
      for (let i = 1; i < p.blocks.length; i++) expect(p.blocks[i].y).toBeGreaterThanOrEqual(p.blocks[i - 1].y + p.blocks[i - 1].h);
      expect(p.sheetH).toBeGreaterThanOrEqual(p.blocks[3].y + p.blocks[3].h);
      const sheetMarks = p.marks.filter((m) => m.card);
      expect(sheetMarks.map((m) => m.id)).toEqual(p.blocks.map((b) => b.id));
      expect(sheetMarks.every((m) => m.strokes.every((s) => s.layer === 'sheet'))).toBe(true);
      expect(sheetMarks.filter((m) => m.step < 3).every((m) => m.quiet && m.dim)).toBe(true);
      expect(sheetMarks.filter((m) => m.step === 3).every((m) => !m.quiet && !m.dim)).toBe(true);
      // No tilted slips: a block is flush with the others, at the same x and width.
      expect(new Set(sheetMarks.map((m) => `${m.card!.x},${m.card!.w}`)).size).toBe(1);
    }
    // At the end the sheet is the summary: everything, nothing dim.
    const sum = demoPlan(ex.steps.length - 1, { summary: true });
    expect(sum.blocks.length).toBe(4);
    expect(sum.marks.filter((m) => m.card).every((m) => m.quiet && !m.dim)).toBe(true);
    // Each step's first block carries the step number.
    expect(sum.blocks.filter((b) => b.first).map((b) => b.step)).toEqual([0, 1, 2, 3]);
    // Bounded: the sheet is as tall as its notes, not an endless canvas.
    expect(sum.sheetH).toBeLessThan(sum.blocks.reduce((a, b) => a + b.h, 0) + 80);
  });

  it('every width: no leader across the page; a circled step number beside the mark, matching its note', () => {
    for (const over of [{}, { sheet: null, sheetW: 340 }] as Partial<PlanIn>[]) {
      // The demo's sheet sits far from the line ends: no arrow at all, only the tag.
      const p = demoPlan(0, over);
      expect(p.marks.some((m) => m.strokes.some((s) => s.layer === 'cross'))).toBe(false);
      expect(p.marks.find((m) => m.kind === 'arrow')).toBeUndefined();
      const tag = p.marks.find((m) => m.kind === 'tag')!;
      expect(tag.step).toBe(0);
      expect(tag.strokes.every((s) => s.layer === 'page')).toBe(true);
      // It sits just after the words the arrow left from (t14), on their line, about 16..22 px across.
      const from = ITEMS[14].box;
      const xs = tag.strokes.flatMap((s) => s.pts.map((q) => q[0]));
      const ys = tag.strokes.flatMap((s) => s.pts.map((q) => q[1]));
      expect(Math.min(...xs)).toBeGreaterThan((from[0] + from[2]) * 540);
      expect(Math.min(...xs)).toBeLessThan((from[0] + from[2]) * 540 + 30);
      expect(Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - (from[1] + from[3] / 2) * 760)).toBeLessThan(8);
      expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(14);
      expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(22);
      // The numeral is written first, then ringed.
      expect(tag.strokes[tag.strokes.length - 1].key).toBe('0.tag.ring.pen');
      // Earlier steps keep theirs (dim), like their notes on the sheet; the tag's number is its note's step number.
      const p2 = demoPlan(1, over);
      expect(p2.marks.filter((m) => m.kind === 'tag').map((m) => [m.step, m.dim])).toEqual([[0, true], [1, false]]);
      for (const m of p2.marks.filter((x) => x.kind === 'tag')) expect(p2.blocks.find((b) => b.first && b.step === m.step)).toBeTruthy();
    }
    // A step with nothing on the sheet (step 5's note is on the page) gets no tag.
    expect(demoPlan(4).marks.filter((m) => m.kind === 'tag' && m.step === 4)).toEqual([]);
  });

  it('a short curved arrow only when the note sits close and the way is clear; never a right angle', () => {
    // The sheet just right of the page and the line's end within reach: one short arrow from the tag to the note.
    const near = (x: number, scroll = 0) => demoPlan(0, { sheet: { x, y: 300, w: 280, h: 640, scroll } });
    const lineEnd = 20 + (ITEMS[14].box[0] + ITEMS[14].box[2]) * 540;
    const a = near(lineEnd + 90).marks.find((m) => m.kind === 'arrow')!;
    expect(a.strokes.map((s) => s.layer)).toEqual(['cross', 'cross', 'cross']);
    expect(a.strokes.map((s) => s.lift)).toEqual([0, 60, 60]);
    const shaft = a.strokes[0].pts;
    const tag = near(lineEnd + 90).marks.find((m) => m.kind === 'tag')!;
    const tagRight = 20 + Math.max(...tag.strokes.flatMap((s) => s.pts.map((q) => q[0])));
    expect(shaft[0][0]).toBeGreaterThanOrEqual(tagRight - 2);
    expect(length(shaft)).toBeLessThan(200);
    // Drawn after the tag, in the timeline's order.
    const ids = near(lineEnd + 90).marks.map((m) => m.id);
    expect(ids.indexOf('0.2')).toBeGreaterThan(ids.indexOf('0.tag'));
    // Too far, or its note scrolled out of the sheet's view: no arrow.
    expect(near(lineEnd + 200).marks.find((m) => m.kind === 'arrow')).toBeUndefined();
    expect(near(lineEnd + 90, 400).marks.find((m) => m.kind === 'arrow')).toBeUndefined();
    // Never on an earlier step.
    expect(demoPlan(1, { sheet: { x: lineEnd + 90, y: 60, w: 280, h: 640, scroll: 0 } }).marks.find((m) => m.kind === 'arrow')).toBeUndefined();
  });

  it('a zoom re-plans the shapes but keeps every duration of the step', () => {
    const durs = new Map<string, number>();
    const a = demoPlan(0, { durs });
    const b = demoPlan(0, { durs, page: { x: 20, y: 30, w: 810, h: 1140 } });
    expect(b.marks.flatMap((m) => m.strokes.map((s) => s.dur))).toEqual(a.marks.flatMap((m) => m.strokes.map((s) => s.dur)));
    expect(b.marks[0].strokes[0].pts).not.toEqual(a.marks[0].strokes[0].pts);
  });
});

describe('the timeline and the pen', () => {
  const p = demoPlan(0);
  const tl = buildTimeline(p.marks, OFF);

  it('the pen flies (180 ms or more), pauses 150..300 ms over the spot, then draws', () => {
    expect(tl.segs[0].kind).toBe('travel');
    expect(tl.segs[0].t1 - tl.segs[0].t0).toBeGreaterThanOrEqual(180);
    expect(tl.segs[1].kind).toBe('dwell');
    expect(tl.segs[1].t1 - tl.segs[1].t0).toBeGreaterThanOrEqual(150);
    expect(tl.segs[1].t1 - tl.segs[1].t0).toBeLessThanOrEqual(300);
    expect(tl.segs[2].kind).toBe('draw');
    expect(tl.strokes[0].t0).toBe(tl.segs[2].t0);
    expect(tl.end).toBe(tl.strokes[tl.strokes.length - 1].t1);
  });

  it('travel is a curved arc, lifted; drawing is on the paper at the ink', () => {
    const tr = tl.segs[0];
    if (tr.kind !== 'travel') throw new Error('travel first');
    const mid = penAt(tl, (tr.t0 + tr.t1) / 2, OFF)!;
    const a = [tr.a.x + OFF.page[0], tr.a.y + OFF.page[1]];
    const b = [tr.b.x + OFF.page[0], tr.b.y + OFF.page[1]];
    // Off the straight line between the two ends.
    const off = Math.abs((b[0] - a[0]) * (a[1] - mid.y) - (a[0] - mid.x) * (b[1] - a[1])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
    expect(off).toBeGreaterThan(5);
    expect(mid.raise).toBeGreaterThan(0.5);
    const d = tl.strokes[0];
    const pen = penAt(tl, d.t1, OFF)!;
    expect(pen.raise).toBe(0);
    const last = d.s.pts[d.s.pts.length - 1];
    expect(pen.x).toBeCloseTo(last[0] + OFF.page[0], 0);
  });

  it('after the last stroke the pen stays a moment, then fades away', () => {
    expect(penAt(tl, tl.end + 10, OFF)!.alpha).toBe(1);
    expect(penAt(tl, tl.end + PEN_HOLD + PEN_FADE / 2, OFF)!.alpha).toBeCloseTo(0.5, 1);
    expect(penAt(tl, tl.end + PEN_HOLD + PEN_FADE + 1, OFF)).toBeNull();
  });

  it('earlier steps are not on the timeline: they are drawn whole', () => {
    const t2 = buildTimeline(demoPlan(2).marks, OFF);
    expect(t2.strokes.every((x) => x.s.key.startsWith('2.'))).toBe(true);
  });
});

describe('the clock: skip, speed, reduced motion, hidden tab', () => {
  it('skip jumps to the end of the drawing', () => {
    const c = new Clock();
    c.reset(5000);
    c.tick(0);
    c.tick(16);
    expect(c.drawing).toBe(true);
    c.skip();
    expect(c.t).toBe(5000);
    expect(c.drawing).toBe(false);
  });

  it('speed scales drawing time; one frame never jumps more than 64 ms of wall time', () => {
    const run = (speed: number) => {
      const c = new Clock();
      c.speed = speed;
      c.reset(10_000);
      for (let t = 0; t <= 1000; t += 16) c.tick(t);
      return c.t;
    };
    expect(run(2)).toBeCloseTo(run(1) * 2, 6);
    expect(run(0.75)).toBeCloseTo(run(1) * 0.75, 6);
    const c = new Clock();
    c.reset(10_000);
    c.tick(0);
    c.tick(5000);
    expect(c.t).toBe(64);
    c.pause();
    c.tick(9000);
    expect(c.t).toBe(64);
  });

  it('reduced motion: a step starts finished; waiting for the voice holds the clock', () => {
    const c = new Clock();
    c.start(4000, true);
    expect(c.t).toBe(4000);
    expect(c.drawing).toBe(false);
    c.start(4000, false);
    expect(c.t).toBe(0);
    c.open = false;
    c.tick(0);
    c.tick(30);
    expect(c.t).toBe(0);
  });

  it('remembers speed and read aloud; a bad value falls back', () => {
    writePrefs({ speed: 1.5, voice: true });
    expect(readPrefs()).toEqual({ speed: 1.5, voice: true });
    localStorage.setItem('peerhall.explain.v1', '{"speed":7,"voice":"yes"}');
    expect(readPrefs()).toEqual({ speed: 1, voice: false });
    localStorage.removeItem('peerhall.explain.v1');
  });
});

describe('read aloud', () => {
  it('no speechSynthesis (Android WebView, WebKitGTK): no voice, so the switch is not shown', () => {
    expect(webVoice({})).toBeNull();
    expect(webVoice(undefined)).toBeNull();
    expect(webVoice({ speechSynthesis: {} })).toBeNull();
  });

  it('the web voice speaks, reports start and end once, and cancels', () => {
    const spoken: { text: string; lang: string; rate: number; onstart?: () => void; onend?: () => void }[] = [];
    let cancelled = 0;
    class Utt {
      lang = '';
      rate = 1;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onboundary: ((e: { charIndex: number }) => void) | null = null;
      constructor(public text: string) {}
    }
    const g = globalThis as { window?: unknown };
    const had = g.window;
    g.window = { setTimeout, clearTimeout };
    try {
      const v = webVoice({ speechSynthesis: { speak: (u: Utt) => spoken.push(u as never), cancel: () => cancelled++ }, SpeechSynthesisUtterance: Utt })!;
      const h = v.speak('Hello there.', { lang: 'en-IN', rate: 3 });
      let started = 0;
      let ended = 0;
      h.onStart = () => started++;
      h.onEnd = () => ended++;
      expect(spoken[0]).toMatchObject({ text: 'Hello there.', lang: 'en-IN', rate: 2 });
      spoken[0].onstart!();
      spoken[0].onend!();
      spoken[0].onend!();
      expect([started, ended]).toEqual([1, 1]);
      const h2 = v.speak('Again', { lang: 'en-IN', rate: 1 });
      let e2 = 0;
      h2.onEnd = () => e2++;
      h2.cancel();
      h2.cancel();
      expect(e2).toBe(1);
      expect(cancelled).toBeGreaterThanOrEqual(3);
    } finally {
      g.window = had;
    }
  });

  it('reads Malayalam and Hindi lines in their own language', () => {
    expect(langOf('ദൂരം')).toBe('ml-IN');
    expect(langOf('दूरी')).toBe('hi-IN');
    expect(langOf('distance', 'en-GB')).toBe('en-GB');
  });
});

describe('marker keeps the text readable', () => {
  // OKLCH -> linear sRGB (Bjorn Ottosson's matrices), enough to check contrast.
  const lin = (l: number, c: number, h: number) => {
    const a = c * Math.cos((h * Math.PI) / 180);
    const b = c * Math.sin((h * Math.PI) / 180);
    const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_, -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_, -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_].map((v) => Math.min(1, Math.max(0, v)));
  };
  const lum = (rgb: number[]) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  const ratio = (x: number, y: number) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  it('multiplied over black text on white, the text keeps 4.5:1 against the marked paper', () => {
    const m = /oklch\(([\d.]+) ([\d.]+) ([\d.]+) \/ ([\d.]+)\)/.exec(INK.marker)!;
    const [l, c, h, alpha] = m.slice(1).map(Number);
    const mk = lin(l, c, h);
    // Multiply blends in linear light per channel; then alpha mixes with what was there.
    const over = (under: number[]) => under.map((u, i) => u * (1 - alpha) + u * mk[i] * alpha);
    const paper = over([1, 1, 1]);
    const text = over(lin(0.15, 0, 0));
    expect(ratio(lum(paper), lum(text))).toBeGreaterThanOrEqual(4.5);
    // And the mark is visible: the marked paper is darker than the page.
    expect(lum(paper)).toBeLessThan(0.92);
  });
});
