/**
 * How fast the pen moves. Gesture numbers are measured from 18,000 human drawings (Google Quick, Draw!, CC BY 4.0,
 * https://github.com/googlecreativelab/quickdraw-dataset), handwriting numbers from handwriting research, all scaled
 * to a screen at 1 cm = 38 px:
 * - travel between marks: about 25 cm/s along a curved, minimum-jerk path, never under 180 ms;
 * - a mark's time grows far slower than its length (isochrony): lines 367*L^0.11 ms, rings 331*L^0.41, boxes and
 *   other cornered strokes 159*L^0.74 (L in cm), times 1.2 for a calm teacher rather than a rushed game;
 * - along a straight stroke the speed is one bell (minimum jerk over the whole stroke): it starts at about 5% of the
 *   peak, peaks near 0.48 of the time and lands at about 2%. A curved stroke rises quickly and falls slowly (peak
 *   near 0.37). Corners sharper than 60 degrees split a stroke into sub-movements that meet at about 12% of the peak
 *   speed, and a mark's pen spends 160..280 ms below half speed there;
 * - the pen slows in curves, speed ~ curvature^(-beta): 0.25 for marks, 1/3 for handwriting;
 * - every stroke starts with the pen resting on the paper for a moment (40..60 ms for a mark);
 * - writing: the founder's own rhythm, recorded point by point (hand-glyphs.json), played back at a pen's pace. His
 *   finger on the phone wrote at 3.1 cm/s pen-down with a 4.7 mm x-height; a pen on paper writes far smaller, and by
 *   isochrony smaller writing is not faster in proportion. So his recorded times are scaled (handPace) to put the
 *   pen-down speed at WRITE_CM_S at the reference size, and at (size / WRITE_REF)^0.7 of that elsewhere: his rhythm
 *   inside each letter (where he slows, where he lifts) is kept, only the clock is changed.
 * Pure, for tests.
 */
import type { Rng } from './rand';
import { rng, hash } from './rand';
import type { P } from './strokes';
import { dist } from './strokes';

export const CM = 38;
export const TRAVEL_CM_S = 25;
export const TRAVEL_MIN = 180;
/** A teacher at the board is calmer than a player racing a 20-second game. */
export const CALM = 1.2;

export type Shape = 'line' | 'ring' | 'box';
/** Duration fits T = a * L_cm^b, ms, from Quick, Draw! (CC BY 4.0): lines, circles, squares. */
export const GESTURE_LAW: Record<Shape, readonly [number, number]> = { line: [367, 0.11], ring: [331, 0.41], box: [159, 0.74] };
export const GESTURE_MIN = 220;
export const GESTURE_MAX = 1800;
/**
 * Writing pace at WRITE_REF px cap height, pen-down: 3 cm/s, the middle of an adult's 2..5 cm/s with a pen (his
 * finger on glass ran 3.1 cm/s at more than twice the size, which isochrony says is slower at pen size). At the
 * reference size his x-height is 2.1 mm, his recorded rhythm plays at 0.35x its time, and his median letter takes
 * about 270 ms plus an 80 ms lift: about 2.8 letters a second, a teacher writing neatly.
 */
export const WRITE_CM_S = 3;
/** The same pace as ms per cm of ink (Hershey letters and wiped lines, which have no recorded rhythm). */
export const WRITE_MS_CM = 1000 / WRITE_CM_S;
export const WRITE_REF = 12;
/** How much of a size change shows in the time: 0.3 means writing twice as big takes 2^0.3 = 1.23x as long. */
export const WRITE_SIZE_EXP = 0.3;

/** Pen rest at a stroke's start before it moves, ms (Quick, Draw! first-sample dwell 39..65 ms). */
export const REST_MARK: readonly [number, number] = [40, 60];
export const REST_WRITE: readonly [number, number] = [12, 25];
/** Below-half-speed time at a mark's corner, ms (Quick, Draw! squares 250, zigzags 160). */
export const CORNER_SLOW: readonly [number, number] = [160, 280];
/** Speed at a corner, a fraction of the peak (Quick, Draw! median 0.13). */
export const CORNER_FLOOR = 0.12;
export const BETA_MARK = 0.25;
export const BETA_WRITE = 1 / 3;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Minimum-jerk position, 0..1 -> 0..1. */
export const minJerk = (t: number) => {
  const u = clamp(t, 0, 1);
  return u * u * u * (10 - 15 * u + 6 * u * u);
};

export const travelMs = (px: number, min = TRAVEL_MIN) => Math.max(min, (px / (TRAVEL_CM_S * CM)) * 1000);
/** A whole mark's time from its ink length: a power law, nearly flat for lines (isochrony). */
export const gestureMs = (px: number, shape: Shape = 'line') => {
  const [a, b] = GESTURE_LAW[shape];
  return clamp(CALM * a * Math.pow(Math.max(0.05, px / CM), b), GESTURE_MIN, GESTURE_MAX);
};
/** Writing time for `px` of ink written at cap height `size`. */
export const writeMs = (px: number, size = WRITE_REF) => (px / CM) * WRITE_MS_CM * Math.pow(WRITE_REF / Math.max(1, size), 1 - WRITE_SIZE_EXP);
/**
 * Factor from his recorded ms to played ms, for writing at cap height `size`: `emPerS` is his recorded pen-down speed
 * (em/s) and `pxPerEm` the size of his em on screen. Chosen so the pen-down speed is exactly what writeMs gives.
 */
export const handPace = (size: number, emPerS: number, pxPerEm: number) => {
  const pxPerMs = CM / writeMs(CM, size);
  const recPxPerMs = (emPerS * pxPerEm) / 1000;
  return recPxPerMs / pxPerMs;
};

/** Relative speed at each sample from the path's curvature (1 = the stroke's usual speed), 0.4..1.6. */
export function speeds(pts: readonly P[], beta = BETA_MARK): number[] {
  const n = pts.length;
  if (n < 3) return pts.map(() => 1);
  const raw = new Array<number>(n);
  for (let i = 1; i < n - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const turn = turnAt(a, b, c);
    const ds = (dist(a, b) + dist(b, c)) / 2 || 1;
    raw[i] = Math.pow(turn / ds + 0.02, -beta);
  }
  raw[0] = raw[1];
  raw[n - 1] = raw[n - 2];
  const sorted = [...raw].sort((x, y) => x - y);
  const mid = sorted[Math.floor(n / 2)] || 1;
  return raw.map((v) => clamp(v / mid, 0.4, 1.6));
}

function turnAt(a: P, b: P, c: P): number {
  const a1 = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const a2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
  let t = Math.abs(a2 - a1);
  if (t > Math.PI) t = Math.PI * 2 - t;
  return t;
}

/** Indices of corners sharper than 60 degrees, judged over about 6 px each side, away from the ends. */
export function corners(pts: readonly P[]): number[] {
  const n = pts.length;
  if (n < 5) return [];
  const cum = arc(pts);
  const L = cum[n - 1];
  const step = L / (n - 1) || 1;
  const k = Math.max(1, Math.round(6 / step));
  const ang: number[] = new Array(n).fill(0);
  for (let i = k; i < n - k; i++) ang[i] = turnAt(pts[i - k], pts[i], pts[i + k]);
  const out: number[] = [];
  for (let i = k; i < n - k; i++) {
    if (ang[i] < Math.PI / 3 || cum[i] < 4 || L - cum[i] < 4) continue;
    // The sharpest sample of its run.
    let peak = true;
    for (let j = Math.max(0, i - 2 * k); j <= Math.min(n - 1, i + 2 * k); j++) if (ang[j] > ang[i] || (ang[j] === ang[i] && j < i)) peak = false;
    if (peak && (!out.length || i - out[out.length - 1] > 2 * k)) out.push(i);
  }
  return out;
}

function arc(pts: readonly P[]): number[] {
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + dist(pts[i - 1], pts[i]));
  return c;
}

/** A speed bell from vs to ve, peak near p/(p+q) of the time; tabulated as position, for inverting. */
interface Bell {
  /** Cumulative position at TAB evenly spaced times, 0..1. */
  F: Float64Array;
  /** Mean speed over peak speed. */
  mean: number;
  /** Fraction of the time spent below half speed at the start and at the end. */
  slowA: number;
  slowB: number;
}
const TAB = 256;
const bells = new Map<string, Bell>();
function bell(vs: number, ve: number, p: number, q: number): Bell {
  const key = `${vs},${ve},${p},${q}`;
  const hit = bells.get(key);
  if (hit) return hit;
  const peakAt = p / (p + q);
  const bmax = Math.pow(peakAt, p) * Math.pow(1 - peakAt, q) || 1;
  const v = (t: number) => {
    const floor = vs * (1 - t) + ve * t;
    return floor + (1 - floor) * ((Math.pow(t, p) * Math.pow(1 - t, q)) / bmax);
  };
  const F = new Float64Array(TAB + 1);
  let s = 0;
  let vmax = 0;
  let slowA = 0;
  let slowB = 0;
  for (let i = 1; i <= TAB; i++) {
    const t = (i - 0.5) / TAB;
    const vi = v(t);
    vmax = Math.max(vmax, vi);
    s += vi / TAB;
    F[i] = s;
  }
  for (let i = 1; i <= TAB; i++) F[i] /= s;
  for (let i = 0; i < TAB; i++) {
    const t = (i + 0.5) / TAB;
    if (v(t) / vmax < 0.5) {
      if (t < peakAt) slowA += 1 / TAB;
      else slowB += 1 / TAB;
    }
  }
  const b = { F, mean: s / vmax, slowA, slowB };
  bells.set(key, b);
  return b;
}
/** Time (0..1) at which the bell has covered fraction u of its path. */
function invert(b: Bell, u: number): number {
  const F = b.F;
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  let lo = 0;
  let hi = TAB;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (F[m] <= u) lo = m;
    else hi = m;
  }
  const f = (u - F[lo]) / (F[hi] - F[lo] || 1);
  return (lo + f) / TAB;
}

export interface TimeOpts {
  /** Speed-curvature exponent. */
  beta?: number;
  /** Below-half-speed time to spend at each corner, ms (marks). Null: corners are only sub-movement joins. */
  cornerSlow?: readonly [number, number] | null;
  /** Draws the corner times. */
  rnd?: Rng;
}

/**
 * When the pen reaches each sample, ms from the start of the stroke: the first is 0, the last exactly `dur`. One
 * bell per sub-movement (corners split the stroke), slower in curves.
 */
export function sampleTimes(pts: readonly P[], dur: number, o: TimeOpts = {}): number[] {
  const n = pts.length;
  if (n < 2) return n ? [dur] : [];
  const beta = o.beta ?? BETA_MARK;
  const cum = arc(pts);
  const C = speeds(pts, beta);
  const cs = corners(pts);
  const cuts = [0, ...cs, n - 1];
  // Sub-movements: their paths, and whether each curves (a ring) or runs straight.
  const subs = cuts.slice(1).map((b, j) => {
    const a = cuts[j];
    let turn = 0;
    for (let i = a + 1; i < b; i++) turn += turnAt(pts[i - 1], pts[i], pts[i + 1]);
    const curved = turn > (100 * Math.PI) / 180;
    const vs = j === 0 ? (curved ? 0.1 : 0.05) : CORNER_FLOOR;
    const ve = j === cuts.length - 2 ? (curved ? 0.06 : 0.02) : CORNER_FLOOR;
    // Straight: minimum jerk, peak at 0.48. Curved: quick rise, slow fall, peak at 0.37.
    const bl = curved ? bell(vs, ve, 1.6, 2.7) : bell(vs, ve, 2, 2.17);
    return { a, b, len: cum[b] - cum[a], bl };
  });
  // Corner holds: the extra time beyond what the two bells already spend slow there.
  const holds = cs.map(() => 0);
  const share = (m: number) => {
    const w = subs.map((s) => Math.pow(Math.max(1, s.len), 0.6));
    const sw = w.reduce((x, y) => x + y, 0) || 1;
    return w.map((x) => (x / sw) * m);
  };
  if (o.cornerSlow && cs.length) {
    const want = cs.map(() => (o.rnd ? o.rnd.range(o.cornerSlow![0], o.cornerSlow![1]) : (o.cornerSlow![0] + o.cornerSlow![1]) / 2));
    let T = share(dur);
    for (let it = 0; it < 3; it++) {
      for (let c = 0; c < cs.length; c++) holds[c] = Math.max(0, want[c] - subs[c].bl.slowB * T[c] - subs[c + 1].bl.slowA * T[c + 1]);
      const hsum = holds.reduce((x, y) => x + y, 0);
      // Never more than 40% of the mark in its corners.
      if (hsum > dur * 0.4) for (let c = 0; c < holds.length; c++) holds[c] *= (dur * 0.4) / hsum;
      T = share(dur - holds.reduce((x, y) => x + y, 0));
    }
  }
  const T = share(dur - holds.reduce((x, y) => x + y, 0));
  // A hold is a slow creep round the corner at the floor speed, carved from the two sub-movements beside it.
  const creep = cs.map((_, c) => {
    if (!holds[c]) return 0;
    const peak = Math.min(subs[c].len / (T[c] * subs[c].bl.mean || 1), subs[c + 1].len / (T[c + 1] * subs[c + 1].bl.mean || 1));
    return Math.min(CORNER_FLOOR * peak * holds[c], subs[c].len * 0.3, subs[c + 1].len * 0.3);
  });
  const ts = new Array<number>(n);
  let t0 = 0;
  subs.forEach((s, j) => {
    const sA = cum[s.a] + (j > 0 ? creep[j - 1] / 2 : 0);
    const sB = cum[s.b] - (j < subs.length - 1 ? creep[j] / 2 : 0);
    // Warped path: curves count for more, so the pen spends longer in them.
    let sig = 0;
    const warp: number[] = [];
    for (let i = s.a; i <= s.b; i++) {
      if (i > s.a) {
        const lo = Math.max(cum[i - 1], sA);
        const hi = Math.min(cum[i], sB);
        if (hi > lo) sig += (hi - lo) / ((C[i - 1] + C[i]) / 2);
      }
      warp.push(sig);
    }
    const hold = j > 0 ? holds[j - 1] : 0;
    const start = t0;
    for (let i = s.a; i <= s.b; i++) {
      if (j > 0 && i === s.a) continue;
      const along = cum[i];
      if (j > 0 && along < sA) {
        // In the creep after the previous corner.
        ts[i] = start - hold / 2 + (hold / 2) * clamp((along - cum[s.a]) / (sA - cum[s.a] || 1), 0, 1);
        continue;
      }
      if (j < subs.length - 1 && along > sB) {
        ts[i] = start + T[j] + (holds[j] / 2) * clamp((along - sB) / (cum[s.b] - sB || 1), 0, 1);
        continue;
      }
      ts[i] = start + T[j] * invert(s.bl, warp[i - s.a] / (sig || 1));
    }
    // The corner sits in the middle of its hold; the next bell starts after it.
    t0 = start + T[j] + (j < subs.length - 1 ? holds[j] : 0);
  });
  ts[0] = 0;
  // Monotone, and exactly `dur` at the end.
  for (let i = 1; i < n; i++) if (!(ts[i] > ts[i - 1])) ts[i] = ts[i - 1] + 1e-3;
  const k = dur / (ts[n - 1] || 1);
  for (let i = 1; i < n; i++) ts[i] *= k;
  ts[n - 1] = dur;
  return ts;
}

const TAU = Math.PI * 2;

/**
 * How hard the pen presses at each sample: about 40% from speed (harder where it is slow), a slow 2..5 Hz wander
 * that no two strokes share, and a 30 ms ramp as the nib settles at the start. 0.15..0.85.
 */
export function pressures(ts: readonly number[], pts: readonly P[], rnd?: Rng): number[] {
  const n = pts.length;
  if (n < 2) return pts.map(() => 0.5);
  const g = rnd ?? rng(hash(`${n}:${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`));
  const sp: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    const dt = ts[b] - ts[a] || 1;
    sp.push(dist(pts[a], pts[b]) / dt);
  }
  const max = Math.max(...sp) || 1;
  const f1 = g.range(2, 5);
  const f2 = g.range(2, 5);
  const p1 = g.range(0, TAU);
  const p2 = g.range(0, TAU);
  const a1 = g.range(0.04, 0.07);
  const a2 = g.range(0.02, 0.04);
  const base = g.range(0.3, 0.36);
  return sp.map((s, i) => {
    const t = ts[i] / 1000;
    const noise = a1 * Math.sin(TAU * f1 * t + p1) + a2 * Math.sin(TAU * f2 * t + p2);
    const ramp = 0.45 + 0.55 * clamp(ts[i] / 30, 0, 1);
    return clamp((base + 0.4 * (1 - s / max) + noise) * ramp, 0.15, 0.85);
  });
}

export interface PenOpts {
  /** A mark (ring, underline...) or handwriting. */
  kind: 'mark' | 'write';
  rnd: Rng;
}

/**
 * A pen stroke ready to draw: the pen rests on its first point for a moment, then moves along the bells. The rest is
 * a repeated first point, so the stroke's own points are unchanged after it. `dur` includes the rest.
 */
export function penStroke(pts: readonly P[], dur: number, o: PenOpts): { pts: P[]; ts: number[]; pr: number[] } {
  if (pts.length < 2) {
    const ts = sampleTimes(pts, dur);
    return { pts: pts.map((p) => [p[0], p[1]] as P), ts, pr: pressures(ts, pts, o.rnd) };
  }
  const [lo, hi] = o.kind === 'mark' ? REST_MARK : REST_WRITE;
  const rest = Math.min(o.rnd.range(lo, hi), dur * 0.3);
  const move = sampleTimes(pts, dur - rest, o.kind === 'mark' ? { beta: BETA_MARK, cornerSlow: CORNER_SLOW, rnd: o.rnd } : { beta: BETA_WRITE });
  const all: P[] = [[pts[0][0], pts[0][1]], ...pts.map((p) => [p[0], p[1]] as P)];
  const ts = [0, ...move.map((t) => t + rest)];
  return { pts: all, ts, pr: pressures(ts, all, o.rnd) };
}

/** Index of the last sample the pen has passed at time t (binary search), and how far it is to the next. */
export function at(ts: readonly number[], t: number): { i: number; f: number } {
  const n = ts.length;
  if (!n || t <= 0) return { i: 0, f: 0 };
  if (t >= ts[n - 1]) return { i: n - 1, f: 0 };
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (ts[m] <= t) lo = m;
    else hi = m;
  }
  const span = ts[hi] - ts[lo] || 1;
  return { i: lo, f: (t - ts[lo]) / span };
}
