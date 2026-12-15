import { describe, expect, it } from 'vitest';
import fontJson from '../ink/hershey-simplex.json';
import handJson from '../ink/hand-glyphs.json';
import emsJson from '../ink/ems-tech.json';
import oflText from '../ink/OFL-EMS-Tech.txt?raw';
import handSrc from '../ink/hand.ts?raw';
import { streams } from '../ink/rand';
import { arrow, box, check, circle, cross, highlight, length, line, resample, underline, type P } from '../ink/strokes';
import { corners, gestureMs, penStroke, pressures, sampleTimes, speeds, travelMs, writeMs, CM, GESTURE_MAX, GESTURE_MIN, WRITE_MS_CM } from '../ink/timing';
import { rng } from '../ink/rand';
import { loadFont, measure, write, writable, USE_FOUNDER_HAND, type Font, type HandFont } from '../ink/hand';
import { plan, pathCount, writeWidth, CARD_WRITING, SHEET_MARGIN, type PlanIn } from '../ink/plan';
import { bracket } from '../ink/strokes';
import { buildTimeline, penAt, PEN_FADE, PEN_HOLD, type Offsets } from '../ink/timeline';
import { Clock, readPrefs, writePrefs } from '../ink/clock';
import { langOf, webVoice } from '../ink/voice';
import { INK, INK_MORE } from '../ink/render';
import { paceSteps, sayFor, MARKS_PER_STEP } from '../player';
import { cleanExplanation, type Explanation } from '../explain-core';
import { DEMO_EXPLANATION } from '../demo-script';
import type { PageItem } from '../page-items';

const font = fontJson as unknown as Font;
const hand = handJson as unknown as HandFont;
/** Hershey with the founder's hand on top, as loadFont gives it. */
const handFont: Font = { ...font, hand };
/** EMS Tech with Hershey under it, as loadFont gives it. */
const ems = emsJson as unknown as Font;
const emsFont: Font = { ...ems, fallback: font };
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

  it('a ring starts near twelve o\'clock, goes round 1.05..1.11 times (85% anticlockwise), drifts out, never in', () => {
    let cw = 0;
    const N = 400;
    const cx = word.x + word.w / 2;
    const cy = word.y + word.h / 2;
    for (let i = 0; i < N; i++) {
      const pts = circle(word, streams(`ring${i}`).geo)[0].pts;
      let swept = 0;
      for (let k = 1; k < pts.length; k++) {
        let d = Math.atan2(pts[k][1] - cy, pts[k][0] - cx) - Math.atan2(pts[k - 1][1] - cy, pts[k - 1][0] - cx);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        swept += d;
      }
      if (swept > 0) cw++;
      // 1.05 to 1.11 turns of the ellipse's own angle; seen from the centre of a long flat ellipse the extra part
      // looks larger (up to about 130 degrees: 0.11 of a turn is a long run along its flat top), never a second lap.
      // The square below checks the turns themselves.
      expect(Math.abs(swept) / (Math.PI * 2)).toBeGreaterThan(1.02);
      expect(Math.abs(swept) / (Math.PI * 2)).toBeLessThan(1.4);
      const s = pts[0];
      const e = pts[pts.length - 1];
      // About twelve o'clock (where the founder starts his): above the centre, a little either side of the top.
      expect(s[1]).toBeLessThan(cy - word.h / 2);
      expect(s[0]).toBeGreaterThan(cx - word.w * 0.2);
      expect(s[0]).toBeLessThan(cx + word.w * 0.25);
      expect(Math.hypot(e[0] - s[0], e[1] - s[1])).toBeLessThan(word.w * 0.5);
      // It holds the whole word and never crosses it: no point inside the word's box.
      expect(Math.min(...pts.map((p) => p[0]))).toBeLessThan(word.x);
      expect(Math.max(...pts.map((p) => p[0]))).toBeGreaterThan(word.x + word.w);
      for (const p of pts) expect(p[0] > word.x && p[0] < word.x + word.w && p[1] > word.y && p[1] < word.y + word.h).toBe(false);
    }
    // About 15% go round clockwise, like the people who drew the Quick, Draw! circles.
    expect(cw / N).toBeGreaterThan(0.09);
    expect(cw / N).toBeLessThan(0.21);
  });

  it('a ring drifts outward (0..5%) and wobbles a little: more than a plotter, less than a drunk', () => {
    // On a square the ring is near round, so radius from the centre is a fair measure.
    const sq = { x: 100, y: 100, w: 60, h: 60 };
    for (let i = 0; i < 40; i++) {
      const pts = circle(sq, streams(`wob${i}`).geo)[0].pts;
      const c: P = [130, 130];
      // Fit an axis-aligned ellipse x^2/a^2 + y^2/b^2 = 1 by least squares, then look at how far each point is off it.
      let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0;
      for (const p of pts) {
        const X = (p[0] - c[0]) ** 2;
        const Y = (p[1] - c[1]) ** 2;
        sxx += X * X; sxy += X * Y; syy += Y * Y; sx += X; sy += Y;
      }
      const det = sxx * syy - sxy * sxy;
      const A = (sx * syy - sy * sxy) / det;
      const B = (sy * sxx - sx * sxy) / det;
      const rho = pts.map((p) => Math.sqrt(A * (p[0] - c[0]) ** 2 + B * (p[1] - c[1]) ** 2));
      const mean = rho.reduce((a, b) => a + b, 0) / rho.length;
      const sd = Math.sqrt(rho.reduce((a, b) => a + (b - mean) ** 2, 0) / rho.length);
      expect(sd / mean).toBeGreaterThan(0.005);
      expect(sd / mean).toBeLessThan(0.04);
      expect((Math.max(...rho) - Math.min(...rho)) / mean).toBeLessThan(0.16);
      // Outward: where the ring passes its start again, it is no nearer the centre.
      expect(rho[rho.length - 1]).toBeGreaterThan(rho[0] * 0.97);
      // On a near-round ring the sweep is the turns: 1.05..1.11, give or take the wobble.
      let swept = 0;
      for (let k = 1; k < pts.length; k++) {
        let d = Math.atan2(pts[k][1] - c[1], pts[k][0] - c[0]) - Math.atan2(pts[k - 1][1] - c[1], pts[k - 1][0] - c[0]);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        swept += d;
      }
      expect(Math.abs(swept) / (Math.PI * 2)).toBeGreaterThan(1.035);
      expect(Math.abs(swept) / (Math.PI * 2)).toBeLessThan(1.13);
      // Starts about twelve: screen angle -105..-75 degrees (his five: -122..-79), give or take the tilt.
      const a0 = (Math.atan2(pts[0][1] - c[1], pts[0][0] - c[0]) * 180) / Math.PI;
      expect(a0).toBeGreaterThan(-112);
      expect(a0).toBeLessThan(-68);
    }
  });

  it('an underline runs a little past the word, rising at most 2 px; a second pass is rare (about 12%)', () => {
    let two = 0;
    let flicks = 0;
    const N = 600;
    for (let i = 0; i < N; i++) {
      const g = underline(word, streams(`u${i}`).geo);
      const pts = g[0].pts;
      const xs = pts.map((p) => p[0]);
      const end = Math.max(...xs);
      expect(end).toBeGreaterThan(word.x + word.w * 1.025);
      expect(end).toBeLessThan(word.x + word.w * 1.07 + 6);
      // Slope over the main run (a flick, when there is one, is the last few px).
      const run = pts.filter((p) => p[0] <= word.x + word.w);
      const slope = Math.abs(run[run.length - 1][1] - run[0][1]) / (run[run.length - 1][0] - run[0][0]);
      expect(slope).toBeLessThan(Math.tan((0.6 * Math.PI) / 180) + 0.025);
      expect(g.length).toBeLessThanOrEqual(2);
      if (g.length === 2) {
        two++;
        expect(g[1].lift).toBeGreaterThanOrEqual(150);
        expect(g[1].lift).toBeLessThanOrEqual(300);
      }
      const last = pts[pts.length - 1];
      const before = pts[Math.max(0, pts.length - 4)];
      if (Math.atan2(last[1] - before[1], last[0] - before[0]) > (12 * Math.PI) / 180) flicks++;
    }
    expect(two / N).toBeGreaterThan(0.08);
    expect(two / N).toBeLessThan(0.16);
    // One in ten ends in a small flick (down, away from the words).
    expect(flicks / N).toBeGreaterThan(0.06);
    expect(flicks / N).toBeLessThan(0.15);
  });

  it('a table rule bows 1..3% of its length (at most 4 px) and stays within 0.6 degrees', () => {
    for (let i = 0; i < 60; i++) {
      const pts = line([0, 0], [150, 0], streams(`l${i}`).geo, 0)[0].pts;
      const run = pts.filter((p) => p[0] <= 150);
      const dev = Math.max(...run.map((p) => Math.abs(p[1])));
      expect(dev).toBeGreaterThan(150 * 0.009);
      expect(dev).toBeLessThan(4 + 150 * Math.tan((0.6 * Math.PI) / 180) + 0.1);
    }
  });

  it('an underline sits 2 to 3 px under the baseline, or under the descenders, and never rises into the words', () => {
    const base = word.y + word.h * 0.78;
    for (let i = 0; i < 40; i++) {
      for (const g of [underline(word, streams(`ub${i}`).geo, 'Relaxation'), underline({ ...word, w: 420 }, streams(`ul${i}`).geo, 'one vertex at the start')]) {
        // Its highest point is 2 to 3 px under the baseline; a rising line starts lower by its rise (2 px at most).
        const top = Math.min(...g[0].pts.map((p) => p[1]));
        expect(top - base).toBeGreaterThanOrEqual(2);
        expect(top - base).toBeLessThanOrEqual(3.05);
        expect(g[0].pts[0][1] - base).toBeLessThanOrEqual(5.1);
        for (const s of g) for (const p of s.pts) expect(p[1]).toBeGreaterThanOrEqual(base + 1.5);
        // A long line does not sag down onto the next line either: slope (2 px at most) plus sag (2 px) plus a flick.
        expect(Math.max(...g[0].pts.map((p) => p[1])) - base).toBeLessThan(11);
      }
      // "Graph" and "(u, v)" hang below the baseline: the line goes under them.
      for (const s of underline(word, streams(`ud${i}`).geo, 'Graph G(V, E)')) for (const p of s.pts) expect(p[1]).toBeGreaterThan(word.y + word.h);
    }
  });

  it('an arrow is a bowed shaft, then the head as one V after a 450..700 ms pause, 30..40 degrees off', () => {
    const g = arrow([0, 0], [300, 0], streams('arrow').geo);
    expect(g[0].lift ?? 0).toBe(0);
    // One head stroke, as the founder draws every head: barb, tip, barb.
    expect(g.length).toBe(2);
    expect(g[1].lift).toBeGreaterThanOrEqual(450);
    expect(g[1].lift).toBeLessThanOrEqual(700);
    const head = g[1].pts;
    const tipAt = head.reduce((bi, p, i) => (p[0] > head[bi][0] ? i : bi), 0);
    expect(tipAt).toBeGreaterThan(0);
    expect(tipAt).toBeLessThan(head.length - 1);
    for (let i = 0; i < 20; i++) for (const c of cross(word, streams(`x${i}`).geo).slice(1)) expect(c.lift).toBeGreaterThanOrEqual(150);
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
  /** Speed at each sample, px/ms, from the times. */
  const vel = (pts: readonly P[], ts: readonly number[]) =>
    pts.map((_, i) => {
      const a = Math.max(0, i - 1);
      const b = Math.min(pts.length - 1, i + 1);
      return Math.hypot(pts[b][0] - pts[a][0], pts[b][1] - pts[a][1]) / (ts[b] - ts[a] || 1);
    });
  const straight = (len: number): P[] => resample([[0, 0], [len, 0]]);

  it('travel is 25 cm/s and never under 180 ms', () => {
    expect(travelMs(10)).toBe(180);
    expect(travelMs(25 * CM)).toBeCloseTo(1000, 6);
  });

  it('isochrony: a mark 4x as long takes far less than 4x as long (power laws from Quick, Draw!, x1.2)', () => {
    expect(gestureMs(4 * CM, 'line') / gestureMs(CM, 'line')).toBeLessThan(1.5);
    expect(gestureMs(16 * CM, 'line') / gestureMs(4 * CM, 'line')).toBeLessThan(1.5);
    expect(gestureMs(10 * CM, 'line')).toBeCloseTo(1.2 * 367 * 10 ** 0.11, 6);
    expect(gestureMs(10 * CM, 'ring')).toBeCloseTo(1.2 * 331 * 10 ** 0.41, 6);
    expect(gestureMs(5 * CM, 'box')).toBeCloseTo(1.2 * 159 * 5 ** 0.74, 6);
    // Rings scale more with size than lines, boxes most.
    expect(gestureMs(16 * CM, 'ring') / gestureMs(4 * CM, 'ring')).toBeGreaterThan(gestureMs(16 * CM, 'line') / gestureMs(4 * CM, 'line'));
    expect(gestureMs(16 * CM, 'box') / gestureMs(4 * CM, 'box')).toBeGreaterThan(gestureMs(16 * CM, 'ring') / gestureMs(4 * CM, 'ring'));
    expect(gestureMs(0.1, 'ring')).toBe(GESTURE_MIN);
    expect(gestureMs(10_000, 'box')).toBe(GESTURE_MAX);
  });

  it('a straight stroke is one minimum-jerk bell: slow at both ends, peak near the middle, ends at exactly dur', () => {
    const pts = straight(300);
    const ts = sampleTimes(pts, 600);
    expect(ts[0]).toBe(0);
    expect(ts[ts.length - 1]).toBe(600);
    for (let i = 1; i < ts.length; i++) expect(ts[i]).toBeGreaterThan(ts[i - 1]);
    const v = vel(pts, ts);
    const peak = Math.max(...v);
    const at = ts[v.indexOf(peak)] / 600;
    expect(at).toBeGreaterThan(0.4);
    expect(at).toBeLessThan(0.56);
    // Starts at about 5% of the peak and lands at about 2%: not a plateau that lands at speed.
    expect(v[1] / peak).toBeLessThan(0.15);
    expect(v[v.length - 2] / peak).toBeLessThan(0.12);
    // The first and last tenth of the ink take far longer than a tenth of the time.
    const ti = (u: number) => ts[Math.round(u * (pts.length - 1))];
    expect(ti(0.1)).toBeGreaterThan(110);
    expect(600 - ti(0.9)).toBeGreaterThan(110);
  });

  it('a ring rises quickly and falls slowly (peak about a third of the way in), slower where it curves', () => {
    const pts = circle({ x: 0, y: 0, w: 80, h: 80 }, streams('rr').geo)[0].pts;
    const ts = sampleTimes(pts, 900);
    const v = vel(pts, ts);
    // Smooth the per-sample speeds over 5 samples, then find the peak.
    const sm = v.map((_, i) => v.slice(Math.max(0, i - 2), i + 3).reduce((a, b) => a + b, 0) / Math.min(5, v.length));
    const at = ts[sm.indexOf(Math.max(...sm))] / 900;
    expect(at).toBeGreaterThan(0.22);
    expect(at).toBeLessThan(0.5);
    const sp = speeds(pts);
    expect(Math.min(...sp)).toBeGreaterThanOrEqual(0.4);
    expect(Math.max(...sp)).toBeLessThanOrEqual(1.6);
  });

  it('corners over 60 degrees are near-stops: about 12% of peak speed, 160..280 ms below half speed', () => {
    for (let i = 0; i < 20; i++) {
      const pts = box({ x: 0, y: 0, w: 100, h: 60 }, streams(`box${i}`).geo)[0].pts;
      const cs = corners(pts);
      expect(cs.length).toBe(4);
      const dur = 1400;
      const ts = sampleTimes(pts, dur, { cornerSlow: [160, 280], rnd: rng(i) });
      const v = vel(pts, ts);
      const peak = Math.max(...v);
      for (const c of cs) {
        const lo = Math.min(...v.slice(c - 2, c + 3));
        // (Relative to the whole stroke's peak; the join is 12% of its own two sub-movements' peaks.)
        expect(lo / peak).toBeGreaterThan(0.01);
        expect(lo / peak).toBeLessThan(0.2);
        // The slow window round the corner: contiguous samples below half speed.
        let a = c;
        let b = c;
        while (a > 0 && v[a - 1] < peak / 2) a--;
        while (b < v.length - 1 && v[b + 1] < peak / 2) b++;
        expect(ts[b] - ts[a]).toBeGreaterThan(130);
        expect(ts[b] - ts[a]).toBeLessThan(340);
      }
    }
    // A tick has one corner, a straight line none.
    expect(corners(check(word, streams('ck').geo)[0].pts).length).toBe(1);
    expect(corners(straight(200)).length).toBe(0);
  });

  it('every stroke starts with the pen resting 40..60 ms; pressure follows speed, wanders, ramps in, never repeats', () => {
    const pts = straight(200);
    const a = penStroke(pts, 500, { kind: 'mark', rnd: rng(1) });
    const b = penStroke(pts, 500, { kind: 'mark', rnd: rng(2) });
    expect(a.pts[0]).toEqual(a.pts[1]);
    expect(a.pts.slice(1)).toEqual(pts);
    expect(a.ts[1]).toBeGreaterThanOrEqual(40);
    expect(a.ts[1]).toBeLessThanOrEqual(60);
    expect(a.ts[a.ts.length - 1]).toBe(500);
    // Same seed, same stroke; another seed, other pressure.
    expect(penStroke(pts, 500, { kind: 'mark', rnd: rng(1) })).toEqual(a);
    expect(a.pr).not.toEqual(b.pr);
    // Ramps in over about 30 ms as the nib settles.
    expect(a.pr[0]).toBeLessThan(a.pr[1]);
    // Heavier where slow (the ends) than at full speed (the middle).
    const mid = Math.floor(a.pr.length / 2);
    expect(a.pr[2]).toBeGreaterThan(a.pr[mid]);
    // A slow wander even at a steady pace: a constant-speed stroke's pressure is not flat.
    const even = pts.map((_, i) => i * 10);
    const pr = pressures(even, pts, rng(5));
    expect(Math.max(...pr.slice(5)) - Math.min(...pr.slice(5))).toBeGreaterThan(0.03);
    for (const p of pr) {
      expect(p).toBeGreaterThanOrEqual(0.15);
      expect(p).toBeLessThanOrEqual(0.85);
    }
  });

  it('a planned mark keeps its power-law time (+-10%); writing about WRITE_MS_CM per cm', () => {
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
    expect(ms / cm).toBeGreaterThan(WRITE_MS_CM * 0.85);
    expect(ms / cm).toBeLessThan(WRITE_MS_CM * 1.3);
  });

  it('bigger writing is not slower in proportion (isochrony)', () => {
    // The same word at twice the size has twice the ink but takes only 2^0.3 = 1.23x as long.
    expect(writeMs(200, 24) / writeMs(100, 12)).toBeCloseTo(2 ** 0.3, 6);
    expect(writeMs(CM, 12)).toBeCloseTo(WRITE_MS_CM, 6);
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

  it('no two instances of a letter are the same ink, and the pen is a little heavier than a plotter line', () => {
    const r = write('eee eee', font, { x: 0, y: 40, size: 12, maxW: 400, g: streams('jit').geo });
    if (r.kind !== 'ink') throw new Error('ink');
    // Each e, moved to its own first point, still differs from every other e.
    const es = [...r.words[0].strokes, ...r.words[1].strokes].map((st) => st.map(([x, y]) => [x - st[0][0], y - st[0][1]]));
    for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) expect(es[i]).not.toEqual(es[j]);
    expect(writeWidth(12)).toBeGreaterThanOrEqual(12 * 0.125 * 1.15);
    expect(writeWidth(12)).toBeLessThanOrEqual(12 * 0.125 * 1.2);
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

describe("the founder's handwriting", () => {
  const ALNUM = [...'abcdefghijklmnopqrstuvwxyz', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ...'0123456789'];
  /** Recorded glyphs dropped as finger slips (scripts/build-hand-glyphs.mjs DROP): Hershey writes them. */
  const DROPPED = ['q'];

  it('the glyphs load, and every letter and digit is his except the dropped ones, which Hershey writes', () => {
    expect(hand.notice).toMatch(/founder's own/);
    for (const c of ALNUM) {
      if (DROPPED.includes(c)) expect(hand.glyphs[c]).toBeUndefined();
      else expect(hand.glyphs[c], c).toBeDefined();
      expect(writable(c, handFont)).toBe(true);
    }
    for (const c of ['=', '+', '-', '<', '(', ')', '[', ']', '/', '*']) expect(hand.glyphs[c], c).toBeDefined();
    // Dropped as misleading next to letters: Hershey writes them.
    for (const c of ['>', '^']) {
      expect(hand.glyphs[c], c).toBeUndefined();
      expect(writable(c, handFont)).toBe(true);
    }
  });

  it('each glyph has strokes inside its box, in time order', () => {
    for (const [c, g] of Object.entries(hand.glyphs)) {
      const adv = g[0] as number;
      expect(adv, c).toBeGreaterThan(0.3);
      expect(adv, c).toBeLessThan(3);
      expect(g.length, c).toBeGreaterThanOrEqual(2);
      let last = -1;
      for (const st of g.slice(1) as number[][]) {
        expect(st.length % 3, c).toBe(0);
        expect(st.length, c).toBeGreaterThanOrEqual(6);
        for (let i = 0; i < st.length; i += 3) {
          // x inside the advance; y from a tall ascender (about 3 em up) to a descender (about 1.5 em down).
          expect(st[i] / 100, c).toBeGreaterThanOrEqual(0);
          expect(st[i] / 100, c).toBeLessThanOrEqual(adv);
          expect(st[i + 1] / 100, c).toBeGreaterThan(-3.2);
          expect(st[i + 1] / 100, c).toBeLessThan(1.6);
          expect(st[i + 2], c).toBeGreaterThanOrEqual(last);
          last = st[i + 2];
        }
      }
    }
  });

  it('writes his letters with his rhythm, and a letter he did not record in Hershey', () => {
    const r = write('a q', handFont, { x: 0, y: 40, size: 12, maxW: 400, g: streams('fb').geo });
    if (r.kind !== 'ink') throw new Error('ink');
    // a: his, one stroke with its recorded times. q: Hershey, no recorded rhythm.
    expect(r.words[0].rec.every((x) => x && x.ts.length === r.words[0].strokes[0].length)).toBe(true);
    expect(r.words[1].rec.every((x) => x === null)).toBe(true);
    // Typographic stand-ins still go through (an en dash is a hyphen, which he wrote).
    expect(writable('a\u2013b', handFont)).toBe(true);
    // A script neither writes is wiped.
    expect(write('\u0d26\u0d42\u0d30\u0d02', handFont, { x: 0, y: 0, size: 12, maxW: 300, g: streams('ml2').geo }).kind).toBe('wipe');
  });

  it('the same seed writes the same ink; no two instances of a letter are the same', () => {
    const a = write('dist relax', handFont, { x: 0, y: 40, size: 12, maxW: 400, g: streams('det').geo });
    const b = write('dist relax', handFont, { x: 0, y: 40, size: 12, maxW: 400, g: streams('det').geo });
    expect(a).toEqual(b);
    const r = write('eee eee', handFont, { x: 0, y: 40, size: 12, maxW: 400, g: streams('jit2').geo });
    if (r.kind !== 'ink') throw new Error('ink');
    const es = [...r.words[0].strokes, ...r.words[1].strokes].map((st) => st.map(([x, y]) => [x - st[0][0], y - st[0][1]]));
    expect(es.length).toBe(6);
    for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) expect(es[i]).not.toEqual(es[j]);
  });

  it('his jitter is his measured spread, at half strength; measure() is the jitter-free width', () => {
    expect(hand.stats.sizeCV).toBeGreaterThan(0.05);
    expect(hand.stats.slantSD).toBeGreaterThan(1);
    // Many instances of one letter: heights spread by about sizeCV / 2.
    const hs: number[] = [];
    for (let i = 0; i < 300; i++) {
      const r = write('o', handFont, { x: 0, y: 40, size: 12, maxW: 400, g: streams(`o${i}`).geo });
      if (r.kind !== 'ink') throw new Error('ink');
      const ys = r.words[0].strokes.flat().map((p) => p[1]);
      hs.push(Math.max(...ys) - Math.min(...ys));
    }
    const m = hs.reduce((x, y) => x + y, 0) / hs.length;
    const cv = Math.sqrt(hs.reduce((x, y) => x + (y - m) ** 2, 0) / hs.length) / m;
    expect(cv).toBeGreaterThan(hand.stats.sizeCV * 0.5 * 0.7);
    expect(cv).toBeLessThan(hand.stats.sizeCV * 0.5 * 1.3);
    // Width is the nominal advances: jitter changes the ink, never the layout.
    const text = 'shortest path to a';
    const w0 = measure(text, handFont, 12, 400).w;
    for (let i = 0; i < 10; i++) {
      const r = write(text, handFont, { x: 0, y: 40, size: 12, maxW: 400, g: streams(`mw${i}`).geo });
      expect(r.w).toBeGreaterThan(w0 * 0.97);
      expect(r.w).toBeLessThan(w0 * 1.03);
    }
  });

  it('a note plays at his recorded rhythm (uneven, not a constant speed), at a pen pace of WRITE_CM_S', () => {
    const p = plan({ ...base(), font: handFont, summary: true });
    // Notes on the sheet are written at CARD_WRITING (12 px, the reference size).
    const words = p.marks.filter((m) => m.kind === 'note' && m.card).flatMap((m) => m.strokes).filter((s) => /\.w\d+$/.test(s.key));
    expect(words.length).toBeGreaterThan(40);
    expect(CARD_WRITING).toBe(12);
    // Pen-down pace: WRITE_MS_CM per cm at the reference size, +-15% (each stroke +-10%, and the mix of letters).
    const ms = words.reduce((a, s) => a + s.dur, 0);
    const cm = words.reduce((a, s) => a + length(s.pts), 0) / CM;
    expect(ms / cm).toBeGreaterThan(WRITE_MS_CM * 0.85);
    expect(ms / cm).toBeLessThan(WRITE_MS_CM * 1.15);
    expect(1000 / WRITE_MS_CM).toBeGreaterThanOrEqual(2);
    expect(1000 / WRITE_MS_CM).toBeLessThanOrEqual(5);
    // Within strokes the speed rises and falls as his did: the fastest stretches run at least twice the slowest (a
    // constant-speed pen gives 1).
    let uneven = 0;
    let long = 0;
    for (const s of words) {
      if (s.pts.length < 12) continue;
      long++;
      const v: number[] = [];
      for (let i = 3; i < s.pts.length; i += 3) v.push(length(s.pts.slice(i - 3, i + 1)) / Math.max(1e-6, s.ts[i] - s.ts[i - 3]));
      const sorted = [...v].sort((a, b) => a - b);
      if (sorted[Math.floor(v.length * 0.9)] > 2 * sorted[Math.floor(v.length * 0.1)]) uneven++;
    }
    expect(long).toBeGreaterThan(5);
    expect(uneven / long).toBeGreaterThan(0.7);
    // His lifts: inside a letter as he paused, between letters his median gap, at his pace (none instant, none long).
    const lifts = words.map((s) => s.lift).filter((l) => l > 0 && l !== 400);
    expect(Math.min(...lifts)).toBeGreaterThan(15);
    expect(Math.max(...lifts)).toBeLessThan(400);
  });

  it('his writing never crosses the sheet\'s margin rule nor leaves its note\'s box, at every sheet width', () => {
    for (const sheetW of [220, 280, 360]) {
      const p = plan({ ...base(), font: handFont, summary: true, step: 0, sheetW, sheet: null });
      let n = 0;
      for (const m of p.marks) {
        if (!m.card || m.kind === 'tag') continue;
        for (const s of m.strokes) {
          if (!/\.w\d+$/.test(s.key)) continue;
          for (const [x, y] of s.pts) {
            n++;
            const half = s.w / 2;
            expect(x - half).toBeGreaterThan(SHEET_MARGIN);
            expect(x + half).toBeLessThanOrEqual(m.card.x + m.card.w + 1);
            expect(y - half).toBeGreaterThanOrEqual(m.card.y - 1);
            expect(y + half).toBeLessThanOrEqual(m.card.y + m.card.h + 1);
          }
        }
      }
      expect(n).toBeGreaterThan(100);
    }
  });

  it('letters sit close (about 0.12 x-heights of white), never touch, and words stand about one x-height apart', () => {
    const em = (12 * 14) / 21;
    const pen = writeWidth(12);
    const whites: number[] = [];
    for (let i = 0; i < 60; i++) {
      // One stroke each, so stroke k is letter k.
      const r = write('acemno acemno', handFont, { x: 0, y: 40, size: 12, maxW: 900, g: streams(`gap${i}`).geo });
      if (r.kind !== 'ink') throw new Error('ink');
      for (const w of r.words) {
        expect(w.strokes.length).toBe(6);
        for (let k = 1; k < 6; k++) {
          const white = Math.min(...w.strokes[k].map((p) => p[0])) - Math.max(...w.strokes[k - 1].map((p) => p[0])) - pen;
          expect(white).toBeGreaterThanOrEqual(0.06 * em - 1e-6);
          whites.push(white / em);
        }
      }
      const a = r.words[0].strokes[5];
      const b = r.words[1].strokes[0];
      const wordWhite = (Math.min(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])) - pen) / em;
      expect(wordWhite).toBeGreaterThan(0.75);
      expect(wordWhite).toBeLessThan(1.3);
    }
    const sorted = [...whites].sort((x, y) => x - y);
    const med = sorted[sorted.length >> 1];
    expect(med).toBeGreaterThan(0.06);
    expect(med).toBeLessThan(0.2);
  });

  it('brackets stay between his cap height and descender depth; s and e stand near his other lowercase', () => {
    const ext = (c: string) => {
      const ys = (hand.glyphs[c].slice(1) as number[][]).flatMap((f) => f.filter((_, i) => i % 3 === 1).map((v) => -v / 100));
      return { top: Math.max(...ys), bot: Math.min(...ys) };
    };
    for (const c of ['(', ')', '[', ']', 'g', 'j', 'p', 'y']) {
      expect(ext(c).top, c).toBeLessThanOrEqual(hand.cap + 0.02);
      // His descender depth, 1 x-height, at most.
      expect(ext(c).bot, c).toBeGreaterThanOrEqual(-1.02);
    }
    for (const c of ['s', 'e']) expect(ext(c).top - ext(c).bot, c).toBeGreaterThan(0.41);
  });

  it('one line\'s descenders never meet the next line\'s ascenders', () => {
    const pen = writeWidth(12);
    for (let i = 0; i < 30; i++) {
      const r = write('gypsy jog quietly by gravel; hold the black kite, bold lad', handFont, { x: 0, y: 20, size: 12, maxW: 120, g: streams(`lg${i}`).geo, maxLines: 6 });
      if (r.kind !== 'ink') throw new Error('ink');
      // Points by line: a word's line from the middle of its ink (its x-height band).
      const rows = new Map<number, P[]>();
      for (const w of r.words) {
        const ys = w.strokes.flat().map((p) => p[1]).sort((x, y) => x - y);
        const li = Math.round((ys[ys.length >> 1] + 3 - 20) / (12 * 2.15));
        rows.set(li, [...(rows.get(li) ?? []), ...w.strokes.flat()]);
      }
      expect(rows.size).toBeGreaterThan(2);
      for (const [li, up] of rows) {
        const down = rows.get(li + 1);
        if (!down) continue;
        for (const a of up) for (const b of down) if (Math.abs(a[0] - b[0]) < pen) expect(b[1] - a[1]).toBeGreaterThan(pen);
      }
    }
  });

  it('budgets: the glyph file is small and loaded only when the tutor opens', () => {
    expect(JSON.stringify(handJson).length).toBeLessThan(25 * 1024);
    // Only a dynamic import, as for the Hershey font: never in the first-load bundle.
    expect(handSrc).toMatch(/import\('\.\/hand-glyphs\.json'\)/);
    expect(handSrc).not.toMatch(/^import .*hand-glyphs/m);
  });
});

describe('EMS Tech, the default pen font', () => {
  const SYMBOLS = ['[', ']', '(', ')', '=', '+', '-', '<', '>', '/', '^', '|'];
  const ALNUM = [...'abcdefghijklmnopqrstuvwxyz', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ...'0123456789'];
  const pts = (flat: number[]): P[] => {
    const out: P[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);
    return out;
  };
  const strokesOf = (c: string) => (ems.glyphs[c].slice(1) as number[][]).map(pts);
  const dense = (s: P[]) => resample(s, 0.25);
  const pathLen = (s: P[]) => s.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0), 0);

  it('loads as the primary font with Hershey under it, and the founder\'s hand stays off', async () => {
    const f = await loadFont();
    expect(f.notice).toMatch(/EMS Tech/);
    expect(f.notice).toMatch(/Licence text: \S*OFL-EMS-Tech[^ ]*\.txt/);
    expect(f.glyphs).toEqual(ems.glyphs);
    expect(f.fallback?.notice).toMatch(/Hershey/);
    expect(USE_FOUNDER_HAND).toBe(false);
    expect(f.hand ?? null).toBeNull();
  });

  it('covers a-z, A-Z, 0-9 and the maths symbols itself; Hershey only fills what it lacks', () => {
    for (const c of [...ALNUM, ...SYMBOLS]) expect(ems.glyphs[c], c).toBeDefined();
    expect(writable('dist[s] = 0, K[1][2] = 7, 2^n | a < b > c / d', emsFont)).toBe(true);
    // A character only Hershey has is still written, in Hershey.
    const only = Object.keys(font.glyphs).find((c) => !ems.glyphs[c]);
    if (only) expect(writable(only, emsFont)).toBe(true);
  });

  it('carries the OFL credit, and the licence text ships beside it', () => {
    expect(ems.notice).toMatch(/Architects Daughter/);
    expect(ems.notice).toMatch(/Kimberly Geswein/);
    expect(ems.notice).toMatch(/Evil Mad Scientist/);
    expect(ems.notice).toMatch(/SIL Open Font License, Version 1\.1/);
    expect(oflText).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/);
    expect(oflText).toMatch(/Copyright \(c\) 2010, Kimberly Geswein/);
  });

  it('pen order: dots and tiny strokes last, straight verticals downward, straight horizontals left to right', () => {
    for (const c of Object.keys(ems.glyphs)) {
      const ss = strokesOf(c);
      const tiny = ss.map((s) => {
        const xs = s.map((p) => p[0]);
        const ys = s.map((p) => p[1]);
        return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) <= 2.6;
      });
      // Once a tiny stroke is written, only tiny ones follow.
      const first = tiny.indexOf(true);
      if (first >= 0) expect(tiny.slice(first).every(Boolean), c).toBe(true);
      for (const s of ss) {
        const a = s[0];
        const b = s[s.length - 1];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const chord = Math.hypot(dx, dy);
        // Curves and loops keep the font's way; a straight stroke obeys the hand's.
        if (chord < 1.2 || pathLen(s) > 1.05 * chord) continue;
        if (Math.abs(dy) >= 1.6 * Math.abs(dx)) expect(dy, `${c} vertical`).toBeGreaterThan(0);
        if (Math.abs(dx) >= 1.6 * Math.abs(dy)) expect(dx, `${c} horizontal`).toBeGreaterThan(0);
      }
    }
    // The dot of i and j comes after the stem.
    for (const c of ['i', 'j']) {
      const ss = strokesOf(c);
      expect(Math.min(...ss[ss.length - 1].map((p) => p[1])), c).toBeLessThan(Math.min(...ss[0].map((p) => p[1])));
    }
  });

  it('no retracing: no stroke runs back over its own ink or a stroke before it (the converter\'s E, H, t, n did)', () => {
    const NEAR = 0.6;
    for (const c of Object.keys(ems.glyphs)) {
      const laid: P[] = [];
      for (const s of strokesOf(c)) {
        const d = dense(s);
        const arc = [0];
        for (let i = 1; i < d.length; i++) arc.push(arc[i - 1] + Math.hypot(d[i][0] - d[i - 1][0], d[i][1] - d[i - 1][1]));
        let onOld = 0;
        let onSelf = 0;
        for (let i = 0; i < d.length; i++) {
          const step = i ? arc[i] - arc[i - 1] : 0;
          onOld = laid.some((q) => Math.hypot(d[i][0] - q[0], d[i][1] - q[1]) < NEAR) ? onOld + step : 0;
          let self = false;
          for (let j = 0; j < i && arc[i] - arc[j] > 2.4 && !self; j++) self = Math.hypot(d[i][0] - d[j][0], d[i][1] - d[j][1]) < NEAR;
          onSelf = self ? onSelf + step : 0;
          // Under the pen's own width (about 3 units here): a touch or a crossing, never a visible retrace.
          expect(onOld, `${c} over an earlier stroke`).toBeLessThan(2.5);
          expect(onSelf, `${c} over itself`).toBeLessThan(2.5);
        }
        laid.push(...d);
      }
    }
  });

  it('is the size Hershey was: x-height 14 units, so a note keeps its size', () => {
    const top = (c: string) => -Math.min(...strokesOf(c).flat().map((p) => p[1]));
    expect(top('x')).toBeCloseTo(14, 0);
    for (const c of ['H', 'l', 'd']) {
      expect(top(c), c).toBeGreaterThan(19);
      expect(top(c), c).toBeLessThan(23);
    }
  });

  it('writing never crosses the sheet\'s margin rule nor leaves its note\'s box, at every sheet width', () => {
    for (const sheetW of [220, 280, 360]) {
      const p = plan({ ...base(), font: emsFont, summary: true, step: 0, sheetW, sheet: null });
      let n = 0;
      for (const m of p.marks) {
        if (!m.card || m.kind === 'tag') continue;
        for (const s of m.strokes) {
          if (!/\.w\d+$/.test(s.key)) continue;
          for (const [x, y] of s.pts) {
            n++;
            const half = s.w / 2;
            expect(x - half).toBeGreaterThan(SHEET_MARGIN);
            expect(x + half).toBeLessThanOrEqual(m.card.x + m.card.w + 1);
            expect(y - half).toBeGreaterThanOrEqual(m.card.y - 1);
            expect(y + half).toBeLessThanOrEqual(m.card.y + m.card.h + 1);
          }
        }
      }
      expect(n).toBeGreaterThan(100);
    }
  });

  it('one line\'s descenders never meet the next line\'s ascenders', () => {
    const pen = writeWidth(12);
    for (let i = 0; i < 30; i++) {
      const r = write('gypsy jog quietly by gravel; hold the black kite, bold lad', emsFont, { x: 0, y: 20, size: 12, maxW: 120, g: streams(`elg${i}`).geo, maxLines: 6 });
      if (r.kind !== 'ink') throw new Error('ink');
      const rows = new Map<number, P[]>();
      for (const w of r.words) {
        const ys = w.strokes.flat().map((p) => p[1]).sort((x, y) => x - y);
        const li = Math.round((ys[ys.length >> 1] + 3 - 20) / (12 * 1.9));
        rows.set(li, [...(rows.get(li) ?? []), ...w.strokes.flat()]);
      }
      expect(rows.size).toBeGreaterThan(2);
      for (const [li, up] of rows) {
        const down = rows.get(li + 1);
        if (!down) continue;
        for (const a of up) for (const b of down) if (Math.abs(a[0] - b[0]) < pen) expect(b[1] - a[1]).toBeGreaterThan(pen * 0.5);
      }
    }
  });

  it('budgets: small, and loaded only when the tutor opens; the founder\'s hand only behind its switch', () => {
    expect(JSON.stringify(emsJson).length).toBeLessThan(16 * 1024);
    expect(handSrc).toMatch(/import\('\.\/ems-tech\.json'\)/);
    expect(handSrc).not.toMatch(/^import .*(ems-tech|hand-glyphs)/m);
    expect(handSrc).toMatch(/USE_FOUNDER_HAND \? import\('\.\/hand-glyphs\.json'\)/);
    expect(handSrc).toMatch(/export const USE_FOUNDER_HAND = false;/);
  });
});

describe("marks follow the founder's recorded habits", () => {
  it('a tick starts with a short leg, about a fifth of the long one', () => {
    for (let i = 0; i < 20; i++) {
      const pts = check(word, streams(`tk${i}`).geo)[0].pts;
      let lo = 0;
      pts.forEach((p, k) => {
        if (p[1] > pts[lo][1]) lo = k;
      });
      const r = length(pts.slice(0, lo + 1)) / length(pts.slice(lo));
      expect(r).toBeGreaterThan(0.12);
      expect(r).toBeLessThan(0.3);
    }
  });

  it('an underline starts a little before the word; a bracket reaches 3..6 px past the block', () => {
    for (let i = 0; i < 40; i++) {
      const u = underline(word, streams(`ul${i}`).geo)[0].pts;
      expect(Math.min(...u.map((p) => p[0]))).toBeLessThan(word.x - word.w * 0.02);
      expect(Math.min(...u.map((p) => p[0]))).toBeGreaterThan(word.x - word.w * 0.05 - 2);
      const blk = { x: 100, y: 100, w: 200, h: 60 };
      const b = bracket(blk, streams(`br${i}`).geo)[0].pts;
      const ys = b.map((p) => p[1]);
      expect(blk.y - Math.min(...ys)).toBeGreaterThan(2.5);
      expect(blk.y - Math.min(...ys)).toBeLessThan(7);
      expect(Math.max(...ys) - (blk.y + blk.h)).toBeGreaterThan(2.5);
      expect(Math.max(...ys) - (blk.y + blk.h)).toBeLessThan(7);
    }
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
  it('an area (part of a figure with no words) is ringed by hand on the page, or boxed; it gets the step tag', () => {
    const at = (style?: 'ring' | 'box'): Explanation => ({ explanation: '', steps: [{ say: 'This part of the curve.', draw: [{ kind: 'area', box: [0.5, 0.6, 0.7, 0.7], ...(style ? { style } : {}) }, { kind: 'note', at: { x: 1.2, y: 0.65 }, text: 'the minimum' }] }] });
    const p = demoPlan(0, { ex: at() });
    const m = p.marks.find((x) => x.kind === 'area')!;
    expect(m.strokes.length).toBeGreaterThan(0);
    expect(m.strokes.every((st) => st.layer === 'page')).toBe(true);
    // Round the area: page 540 x 760, area x 270..378, y 456..532.
    const xs = m.strokes.flatMap((st) => st.pts.map((q) => q[0]));
    const ys = m.strokes.flatMap((st) => st.pts.map((q) => q[1]));
    expect(Math.min(...xs)).toBeLessThan(275);
    expect(Math.max(...xs)).toBeGreaterThan(373);
    expect(Math.min(...ys)).toBeLessThan(461);
    expect(Math.max(...ys)).toBeGreaterThan(527);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(180);
    expect(p.marks.some((x) => x.kind === 'tag')).toBe(true);
    const boxed = demoPlan(0, { ex: at('box') }).marks.find((x) => x.kind === 'area')!;
    expect(JSON.stringify(boxed.strokes)).not.toBe(JSON.stringify(m.strokes));
  });

  it('a worked table (prompt v8): fill "step" writes the result last, after short arrows from its source cells', () => {
    const rows = [['', 'w=2', 'w=5'], ['K[1]', '3', '3'], ['K[2]', '', 'max(3, 4 + 3) = 7']];
    const arrows: [number, number, number, number][] = [[1, 2, 2, 2], [1, 1, 2, 2]];
    const at = (t: Record<string, unknown>): Explanation => ({ explanation: '', steps: [{ say: 'Now K[2][5].', draw: [{ kind: 'table', at: { x: 1.1, y: 0.5 }, rows, ...t }] }] });
    const tableOf = (t: Record<string, unknown>) => demoPlan(0, { ex: at(t) }).marks.find((m) => m.kind === 'table')!;
    const keys = (t: Record<string, unknown>) => tableOf(t).strokes.map((s) => s.key);
    const first = (ks: string[], re: RegExp) => ks.findIndex((k) => re.test(k));
    const last = (ks: string[], re: RegExp) => ks.length - 1 - [...ks].reverse().findIndex((k) => re.test(k));
    const step = keys({ fill: 'step', arrows });
    // Both arrows are drawn: a shaft and a head each.
    expect(step.filter((k) => /\.a0\.pen$/.test(k))).toHaveLength(2);
    expect(step.filter((k) => /\.a1\.pen$/.test(k))).toHaveLength(2);
    // The plain cells, then the arrows, then the result.
    expect(last(step, /\.c1\.1\./)).toBeLessThan(first(step, /\.a\d\.pen$/));
    expect(last(step, /\.a\d\.pen$/)).toBeLessThan(first(step, /\.c2\.2\./));
    // Row by row without fill: the result before the arrows.
    const rowWise = keys({ arrows });
    expect(last(rowWise, /\.c2\.2\./)).toBeLessThan(first(rowWise, /\.a\d\.pen$/));
    // The arrows stay inside the table's card.
    const m = tableOf({ fill: 'step', arrows });
    for (const s of m.strokes.filter((x) => /\.a\d\.pen$/.test(x.key)))
      for (const [x, y] of s.pts) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(m.card!.w);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(m.card!.h);
      }
    // A table with neither is drawn exactly as before, and fill alone, with no arrows, changes nothing.
    expect(JSON.stringify(tableOf({ fill: 'step' }).strokes)).toBe(JSON.stringify(tableOf({}).strokes));
    // It plays.
    const tl = buildTimeline(demoPlan(0, { ex: at({ fill: 'step', arrows }) }).marks, OFF);
    expect(tl.strokes.length).toBeGreaterThan(0);
  });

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
    expect(a.strokes.map((s) => s.layer)).toEqual(['cross', 'cross']);
    expect(a.strokes.map((s) => s.lift >= 450 && s.lift <= 700)).toEqual([false, true]);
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

  const parse = (s: string) => /oklch\(([\d.]+) ([\d.]+) ([\d.]+)/.exec(s)!.slice(1).map(Number) as [number, number, number];
  it('the red pen keeps 3:1 on the paper (and under more contrast), and is not the app\'s copper', () => {
    for (const ink of [INK, INK_MORE]) {
      for (const c of [ink.warn, ink.pen]) expect(ratio(lum(lin(...parse(INK.paper))), lum(lin(...parse(c))))).toBeGreaterThanOrEqual(3);
      expect(ratio(lum([1, 1, 1]), lum(lin(...parse(ink.warn))))).toBeGreaterThanOrEqual(3);
    }
    // Copper (--copper, oklch(0.6 0.13 52)) means "not sure" in the app: the red pen sits well away from it in hue and
    // in OKLab distance, and away from the blue pen.
    const ok = ([l, c, h]: number[]) => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
    const dE = (a: number[], b: number[]) => Math.hypot(...ok(a).map((v, i) => v - ok(b)[i]));
    const red = parse(INK.warn);
    expect(Math.abs(red[2] - 52)).toBeGreaterThanOrEqual(20);
    expect(dE(red, [0.6, 0.13, 52])).toBeGreaterThan(0.1);
    expect(dE(red, parse(INK.pen))).toBeGreaterThan(0.3);
  });

  it('a warning ring and a cross are drawn in red; the demo\'s negative edge is a warning', () => {
    const ex: Explanation = { explanation: '', steps: [{ say: 'x', draw: [{ kind: 'circle', items: ['t3'], style: 'warn' }, { kind: 'circle', items: ['t5'], style: 'cross' }, { kind: 'circle', items: ['t7'] }] }] };
    const p = plan({ ...base(), ex, step: 0 });
    expect(p.marks.map((m) => m.strokes.every((s) => s.warn === true))).toEqual([true, true, false]);
    expect(DEMO_EXPLANATION.steps[3].draw.find((d) => d.kind === 'circle')).toMatchObject({ style: 'warn' });
  });
});
