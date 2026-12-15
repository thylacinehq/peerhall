/**
 * The step as one timeline: the pen flies to each mark on a curved minimum-jerk path, holds over the spot for a
 * moment, draws its strokes (lifting between them), and moves on. Earlier steps' marks are not on it: they are drawn
 * complete. Positions stay in each layer's own pixels; the frame loop adds the layer's current offset, so scrolling
 * during a stroke moves the pen with the page. Pure, for tests.
 */
import type { InkMark, InkStroke, Layer } from './plan';
import type { P } from './strokes';
import { dist } from './strokes';
import { at as sampleAt, minJerk, travelMs } from './timing';
import { streams } from './rand';

export interface LP {
  layer: Layer;
  x: number;
  y: number;
}
/** Where each layer's origin is: stage pixels for page, cross and lane; sheet pixels for the sheet. */
export type Offsets = Record<Layer, P>;
export const rootOf = (l: Layer): 'stage' | 'sheet' => (l === 'sheet' ? 'sheet' : 'stage');

export type Seg =
  | { kind: 'travel'; t0: number; t1: number; a: LP; b: LP; bow: number; raise: number }
  | { kind: 'dwell'; t0: number; t1: number; at: LP }
  | { kind: 'draw'; t0: number; t1: number; stroke: number };

export interface Timed {
  s: InkStroke;
  mark: number;
  t0: number;
  t1: number;
}

export interface Timeline {
  segs: Seg[];
  strokes: Timed[];
  /** When each mark starts (its card appears then). */
  markStart: number[];
  /** Last ink lands. */
  end: number;
}

/** How long the pen stays after the last stroke, then how long it takes to fade. */
export const PEN_HOLD = 300;
export const PEN_FADE = 300;

const lp = (s: InkStroke, i: number): LP => ({ layer: s.layer, x: s.pts[i][0], y: s.pts[i][1] });
const abs = (p: LP, off: Offsets): P => [p.x + off[p.layer][0], p.y + off[p.layer][1]];

export function buildTimeline(marks: readonly InkMark[], off: Offsets): Timeline {
  const segs: Seg[] = [];
  const strokes: Timed[] = [];
  const markStart: number[] = [];
  let t = 0;
  let pen: LP | null = null;
  marks.forEach((m, mi) => {
    if (m.quiet || !m.strokes.length) {
      markStart.push(m.quiet ? -Infinity : t);
      return;
    }
    const { time } = streams(`${m.id}:pen`);
    markStart.push(t);
    m.strokes.forEach((s, si) => {
      if (!s.pts.length) return;
      const start = lp(s, 0);
      if (si === 0) {
        // Fly in: from where the pen is, or from just below and to the right of the first mark.
        const from: LP = pen ?? { layer: start.layer, x: start.x + 70, y: start.y + 56 };
        const sameRoot = rootOf(from.layer) === rootOf(start.layer);
        const d = sameRoot ? dist(abs(from, off), abs(start, off)) : 400;
        const dur = travelMs(d);
        segs.push({ kind: 'travel', t0: t, t1: t + dur, a: from, b: start, bow: time.range(0.14, 0.24), raise: 1 });
        t += dur;
        segs.push({ kind: 'dwell', t0: t, t1: t + m.dwell, at: start });
        t += m.dwell;
      } else if (pen) {
        const d = rootOf(pen.layer) === rootOf(start.layer) ? dist(abs(pen, off), abs(start, off)) : 300;
        const dur = Math.max(s.lift, travelMs(d, 40));
        segs.push({ kind: 'travel', t0: t, t1: t + dur, a: pen, b: start, bow: time.range(0.08, 0.16), raise: Math.min(1, 0.35 + d / 200) });
        t += dur;
      }
      segs.push({ kind: 'draw', t0: t, t1: t + s.dur, stroke: strokes.length });
      strokes.push({ s, mark: mi, t0: t, t1: t + s.dur });
      t += s.dur;
      pen = lp(s, s.pts.length - 1);
    });
  });
  return { segs, strokes, markStart, end: t };
}

/** Where the pen nib is drawn now. `raise`: 0 on the paper, 1 lifted high. `alpha`: 0 hidden. */
export interface PenAt {
  root: 'stage' | 'sheet';
  x: number;
  y: number;
  raise: number;
  alpha: number;
}

/** The point of a stroke the pen has reached at time `e` into it. */
export function strokePoint(s: InkStroke, e: number): P {
  const { i, f } = sampleAt(s.ts, e);
  const a = s.pts[i];
  const b = s.pts[Math.min(s.pts.length - 1, i + 1)];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

function segAt(segs: readonly Seg[], t: number): Seg | null {
  let lo = 0;
  let hi = segs.length - 1;
  if (hi < 0 || t < segs[0].t0) return null;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (segs[m].t0 <= t) lo = m;
    else hi = m - 1;
  }
  return segs[lo];
}

export function penAt(tl: Timeline, t: number, off: Offsets): PenAt | null {
  if (!tl.segs.length) return null;
  if (t >= tl.end) {
    const last = tl.strokes[tl.strokes.length - 1];
    const p = abs(lp(last.s, last.s.pts.length - 1), off);
    const idle = t - tl.end;
    const alpha = idle < PEN_HOLD ? 1 : Math.max(0, 1 - (idle - PEN_HOLD) / PEN_FADE);
    return alpha > 0 ? { root: rootOf(last.s.layer), x: p[0], y: p[1], raise: Math.min(1, idle / 200), alpha } : null;
  }
  const s = segAt(tl.segs, Math.max(0, t));
  if (!s) return null;
  const u = Math.min(1, Math.max(0, (t - s.t0) / (s.t1 - s.t0 || 1)));
  if (s.kind === 'dwell') {
    const p = abs(s.at, off);
    // Hovers, then comes down onto the paper.
    return { root: rootOf(s.at.layer), x: p[0], y: p[1], raise: 0.35 * (1 - minJerk(u)), alpha: 1 };
  }
  if (s.kind === 'draw') {
    const st = tl.strokes[s.stroke].s;
    const p = abs({ layer: st.layer, ...pointObj(strokePoint(st, t - s.t0)) }, off);
    return { root: rootOf(st.layer), x: p[0], y: p[1], raise: 0, alpha: 1 };
  }
  const a = abs(s.a, off);
  const b = abs(s.b, off);
  const first = tl.segs[0] === s;
  if (rootOf(s.a.layer) !== rootOf(s.b.layer)) {
    // Between the page and the phone sheet: fade out of one, into the other.
    const p = u < 0.5 ? a : b;
    return { root: rootOf(u < 0.5 ? s.a.layer : s.b.layer), x: p[0], y: p[1], raise: 1, alpha: Math.abs(1 - u * 2) };
  }
  const k = minJerk(u);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const d = Math.hypot(dx, dy) || 1;
  // Bow to the side that is up, like a hand lifting over the page.
  let nx = -dy / d;
  let ny = dx / d;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const c: P = [(a[0] + b[0]) / 2 + nx * d * s.bow, (a[1] + b[1]) / 2 + ny * d * s.bow];
  const v = 1 - k;
  const x = v * v * a[0] + 2 * v * k * c[0] + k * k * b[0];
  const y = v * v * a[1] + 2 * v * k * c[1] + k * k * b[1];
  const lift = s.raise * Math.min(1, u * 5, (1 - u) * 5 + 0.15);
  return { root: rootOf(s.a.layer), x, y, raise: Math.min(1, lift), alpha: first ? Math.min(1, u * 2.5) : 1 };
}

const pointObj = (p: P) => ({ x: p[0], y: p[1] });

/** How far into each stroke the ink is at time t: 0 not started, 1 done. */
export function strokeProgress(tl: Timeline, t: number): number[] {
  return tl.strokes.map((x) => (t <= x.t0 ? 0 : t >= x.t1 ? 1 : (t - x.t0) / (x.t1 - x.t0)));
}
