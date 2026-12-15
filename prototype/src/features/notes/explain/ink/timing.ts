/**
 * How fast the pen moves. Numbers from handwriting and pointing research, scaled to a screen (1 cm = 38 px):
 * - travel between marks: about 25 cm/s along a curved, minimum-jerk path, never under 180 ms;
 * - gestures (rings, underlines, arrows): about 75 ms per cm of ink, 250 to 900 ms per mark;
 * - writing: about 200 ms per cm of ink;
 * - along a stroke the pen slows in curves (speed ~ curvature^(-1/3), the two-thirds power law), clamped to
 *   0.4..1.6 of its usual speed, and eases in and out at both ends.
 * Pure, for tests.
 */
import type { P } from './strokes';
import { dist } from './strokes';

export const CM = 38;
export const TRAVEL_CM_S = 25;
export const TRAVEL_MIN = 180;
export const GESTURE_MS_CM = 75;
export const GESTURE_MIN = 250;
export const GESTURE_MAX = 900;
export const WRITE_MS_CM = 200;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Minimum-jerk position, 0..1 -> 0..1. */
export const minJerk = (t: number) => {
  const u = clamp(t, 0, 1);
  return u * u * u * (10 - 15 * u + 6 * u * u);
};

export const travelMs = (px: number, min = TRAVEL_MIN) => Math.max(min, (px / (TRAVEL_CM_S * CM)) * 1000);
export const gestureMs = (px: number) => clamp((px / CM) * GESTURE_MS_CM, GESTURE_MIN, GESTURE_MAX);
export const writeMs = (px: number) => (px / CM) * WRITE_MS_CM;

const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Relative speed at each sample (1 = the stroke's usual speed), before the ramps. */
export function speeds(pts: readonly P[]): number[] {
  const n = pts.length;
  if (n < 3) return pts.map(() => 1);
  const raw = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[i];
    const c = pts[Math.min(n - 1, i + 1)];
    if (i === 0 || i === n - 1) {
      raw[i] = NaN;
      continue;
    }
    const a1 = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const a2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let turn = Math.abs(a2 - a1);
    if (turn > Math.PI) turn = Math.PI * 2 - turn;
    const ds = (dist(a, b) + dist(b, c)) / 2 || 1;
    raw[i] = Math.pow(turn / ds + 0.02, -1 / 3);
  }
  raw[0] = raw[1];
  raw[n - 1] = raw[n - 2];
  const sorted = [...raw].sort((x, y) => x - y);
  const mid = sorted[Math.floor(n / 2)] || 1;
  return raw.map((v) => clamp(v / mid, 0.4, 1.6));
}

/**
 * When the pen reaches each sample, ms from the start of the stroke: the last is exactly `dur`. Slow in curves,
 * eased at both ends (it starts from rest and lands at rest).
 */
export function sampleTimes(pts: readonly P[], dur: number): number[] {
  const n = pts.length;
  if (n < 2) return n ? [dur] : [];
  const v = speeds(pts);
  const total = (() => {
    let s = 0;
    for (let i = 1; i < n; i++) s += dist(pts[i - 1], pts[i]);
    return s || 1;
  })();
  const ts = new Array<number>(n);
  ts[0] = 0;
  let along = 0;
  let t = 0;
  for (let i = 1; i < n; i++) {
    const d = dist(pts[i - 1], pts[i]);
    along += d;
    const u = along / total;
    // Ramps: from rest and back to rest over the first and last eighth of the stroke.
    const ramp = 0.3 + 0.7 * smooth(0, 0.12, u) * smooth(0, 0.12, 1 - u + 1e-9);
    t += d / (((v[i - 1] + v[i]) / 2) * Math.max(0.3, ramp));
    ts[i] = t;
  }
  const k = dur / (t || 1);
  for (let i = 1; i < n; i++) ts[i] *= k;
  ts[n - 1] = dur;
  return ts;
}

/** How hard the pen presses at each sample: harder where it is slow. 0.3..0.75. */
export function pressures(ts: readonly number[], pts: readonly P[]): number[] {
  const n = pts.length;
  if (n < 2) return pts.map(() => 0.5);
  const sp: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    const dt = ts[b] - ts[a] || 1;
    sp.push(dist(pts[a], pts[b]) / dt);
  }
  const max = Math.max(...sp) || 1;
  return sp.map((s) => 0.3 + 0.45 * (1 - s / max));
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
