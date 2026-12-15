/**
 * The pen's gestures, as point lists in pixels. Each generator takes the box it marks and the mark's geometry stream,
 * so the same mark on the same page is always the same ink. The randomness is small on purpose: a steady teacher's
 * hand, not a wobbly one. Ring, line and lift numbers are measured from 18,000 human drawings: Google Quick, Draw!
 * (CC BY 4.0, https://github.com/googlecreativelab/quickdraw-dataset), then checked against the founder's own 30
 * recorded marks (five of each, finger on a phone). Where his habit clearly differed it wins: a ring starts at twelve
 * o'clock and runs a little further round, an arrowhead is one V after a longer pause, a tick's first leg is short,
 * an underline starts a little before the word and rises a little, a bracket reaches past the block. Where his marks
 * only showed the finger (rings twice as big, wobblier, drifting in, arrows hooked high, upward bows), the old safe
 * numbers stay: a mark must never cut into the words it marks. Pure, for tests.
 *
 * Coordinates: x right, y down. Angles in radians, 0 = right, positive = clockwise on screen.
 */
import type { Rng } from './rand';

export type P = [number, number];
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Tool = 'pen' | 'marker';

/** One continuous stroke: pen down, move, pen up. */
export interface Gesture {
  pts: P[];
  tool: Tool;
  /** Pen-up time before this stroke, ms (the lift before an arrowhead). Travel can make it longer. */
  lift?: number;
}

const DEG = Math.PI / 180;
/** Pen-up before a second stroke (a cross's other bar, an underline's second pass), ms: Quick, Draw! p10..p25; his
 * crosses 139..172. */
export const LIFT: readonly [number, number] = [150, 300];
/** Pen-up before an arrowhead, ms: he stops to aim it (571..709 in his three clean arrows). */
export const HEAD_LIFT: readonly [number, number] = [450, 700];
/** Share of underlines that get a second pass (Quick, Draw! lines: 89% one stroke). */
export const SECOND_PASS = 0.12;
/** Share of lines that end in a small flick (11% hook past 20 degrees). */
export const FLICK = 0.1;
/** Spacing of the samples along a stroke, px. Timing works per sample, so it wants them about even. */
export const STEP = 2.5;

export const dist = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function length(pts: readonly P[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += dist(pts[i - 1], pts[i]);
  return n;
}

/** The same line with points about `step` apart (corners kept close enough to matter). */
export function resample(pts: readonly P[], step = STEP): P[] {
  if (pts.length < 2) return pts.map((p) => [p[0], p[1]]);
  const out: P[] = [[pts[0][0], pts[0][1]]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = dist(a, b);
    let t = step - carry;
    while (t <= d) {
      const u = t / d;
      out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
      t += step;
    }
    carry = d - (t - step);
  }
  const last = pts[pts.length - 1];
  if (dist(out[out.length - 1], last) > 0.4) out.push([last[0], last[1]]);
  return out;
}

/** A straight-ish line from a to b that bows sideways by `bow` (a fraction of its length; + bends to the left of
 * the direction of travel, which is down for a line drawn left to right). */
export function bowed(a: P, b: P, bow: number, n = 24): P[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const pts: P[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const s = Math.sin(Math.PI * u) * bow * len;
    pts.push([a[0] + dx * u + nx * s, a[1] + dy * u + ny * s]);
  }
  return pts;
}

/** Quadratic Bezier, sampled. */
export function quad(a: P, c: P, b: P, n = 24): P[] {
  const pts: P[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const v = 1 - u;
    pts.push([v * v * a[0] + 2 * v * u * c[0] + u * u * b[0], v * v * a[1] + 2 * v * u * c[1] + u * u * b[1]]);
  }
  return pts;
}

/**
 * A small flick at a stroke's end: 3..6 px turned 20..40 degrees off the way it was going, to side `side` (+1: to the
 * right of travel, which is down for a line drawn left to right).
 */
export function flick(pts: readonly P[], g: Rng, side: number): P[] {
  const n = pts.length;
  if (n < 2) return [...pts];
  const a = pts[Math.max(0, n - 4)];
  const b = pts[n - 1];
  const dir = Math.atan2(b[1] - a[1], b[0] - a[0]) + side * g.range(20, 40) * DEG;
  const len = g.range(3, 6);
  const end: P = [b[0] + Math.cos(dir) * len, b[1] + Math.sin(dir) * len];
  const fwd = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const c: P = [b[0] + Math.cos(fwd) * len * 0.45, b[1] + Math.sin(fwd) * len * 0.45];
  return [...pts, ...quad(b, c, end, 4).slice(1)];
}

/** Letters that hang below the baseline. */
export const DESCENDS = /[gjpqyQ,;()[\]{}|_]/;

/** The baseline of a text item's box: glyphs sit 0.78 of the box above it (page-items.ts). */
export const baselineOf = (r: Box) => r.y + r.h * 0.78;

/**
 * An underline: 2 to 3 px under the baseline, or just under the descenders when the words have any, so it never
 * runs through letters and never reads as a strikethrough. Up to 1.5 degrees of slope, mostly rising, capped at 2 px
 * over the whole line; a rising line starts lower, so its right end still clears the words. A bow of 1..3% that only
 * ever sags down (2 px at most), starting a little before the word and running a little past it. One in ten ends in a small downward flick; about
 * one in eight gets a second, shorter pass below.
 */
export function underline(r: Box, g: Rng, text = ''): Gesture[] {
  const over = r.w * g.range(0.03, 0.06);
  // He starts a little before the word, about as far as he runs past it.
  const x0 = r.x - r.w * g.range(0.02, 0.05) - 1;
  const x1 = r.x + r.w + over;
  const len = Math.max(1, x1 - x0);
  // Rising to the right: Quick, Draw! median -0.6 degrees, his own -0.6..-7 (a phone held in one hand). Never more
  // than 2 px over the whole line, so it cannot climb into the words.
  const rise = Math.max(-2, Math.min(2, len * Math.tan(g.range(-1.5, 0.3) * DEG)));
  const base = baselineOf(r);
  const top = DESCENDS.test(text) ? r.y + r.h + 1.5 : base + g.range(2.4, 3);
  // A rising line (rise < 0) starts lower by its rise, so no point is above `top`.
  const y = top - Math.min(0, rise);
  // Sags at most 2 px: an upward bow on a long line would cut through the words above it.
  const bow = Math.min(g.range(0.01, 0.03), 2 / len);
  let first = bowed([x0, y], [x1, y + rise], bow);
  if (g.chance(FLICK)) first = flick(first, g, 1);
  const out: Gesture[] = [{ pts: resample(first), tool: 'pen' }];
  if (g.chance(SECOND_PASS)) {
    const y2 = Math.max(y, y + rise) + g.range(2.5, 3.5);
    const a: P = [x0 + r.w * g.range(0.04, 0.12), y2 + g.range(-0.5, 0.5)];
    const b: P = [x1 - r.w * g.range(0.02, 0.1), y2 + g.range(-0.6, 0.6)];
    out.push({ pts: resample(bowed(a, b, Math.min(g.range(0.006, 0.014), 1.5 / len))), tool: 'pen', lift: g.range(LIFT[0], LIFT[1]) });
  }
  return out;
}

/**
 * A ring around a word, as people draw circles: it starts near twelve o'clock (screen angle -105..-75 degrees; his
 * five: -122..-79, median -88), goes round anticlockwise (85%; clockwise otherwise; his five all anticlockwise) 1.05
 * to 1.11 turns (his: 1.07..1.11), and drifts outward by 0..5% as it goes, so the end
 * sits just outside the start and the ring stays open. A wobble of 2.5..5% (a two-lobe term and a one- or three-lobe
 * term) that only ever pushes out, so the ring never cuts into the words it holds.
 */
export function circle(r: Box, g: Rng, pad = g.range(4, 6)): Gesture[] {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  // An ellipse that holds the box: a rectangle's corners sit on an ellipse sqrt(2) times its half sides.
  // Tilted up to 5 degrees, less on a long word: tilting a long flat ring swings its ends into the letters. What tilt
  // there is, the ring makes up for by standing a little taller.
  const tilt = g.range(-1, 1) * Math.min(5 * DEG, Math.atan2(pad * 0.5, r.w / 2 + 1));
  const rx = Math.max(r.w / 2 + pad, (r.w / 2) * 1.12 + pad * 0.6);
  // Tall enough that the box's corners (plus a pixel) sit inside the ellipse, even on a long flat word.
  const corner = (r.h / 2 + 1) / Math.sqrt(Math.max(0.05, 1 - (r.w / 2 / rx) ** 2));
  const ry = Math.max(r.h / 2 + pad, (r.h / 2) * 1.32 + pad * 0.5, corner) + Math.abs(Math.sin(tilt)) * r.w * 0.5;
  const dir = g.chance(0.15) ? 1 : -1;
  const turns = g.range(1.05, 1.11);
  const start = g.range(-105, -75) * DEG;
  const drift = g.range(0, 0.05);
  const wob = g.range(0.025, 0.05);
  const lobes = g.chance(0.5) ? 1 : 3;
  const ph2 = g.range(0, Math.PI * 2);
  const phL = g.range(0, Math.PI * 2);
  const per = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const n = Math.max(24, Math.ceil((per * turns) / 3));
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const pts: P[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const a = start + dir * u * turns * Math.PI * 2;
    // -1..1, then lifted to 0..1: outward only.
    const m = 0.6 * Math.sin(2 * a + ph2) + 0.4 * Math.sin(lobes * a + phL);
    const k = 1 + drift * u + wob * (1 + m) * 0.5;
    const ex = Math.cos(a) * rx * k;
    const ey = Math.sin(a) * ry * k;
    pts.push([cx + ex * cos - ey * sin, cy + ex * sin + ey * cos]);
  }
  return [{ pts: resample(pts), tool: 'pen' }];
}

/** A square bracket down the left of a block: one stroke, rounded corners, reaching 3..6 px past the block's top and
 * bottom (he runs well past both ends). */
export function bracket(r: Box, g: Rng): Gesture[] {
  const x = r.x - g.range(7, 10);
  const top = r.y - g.range(3, 6);
  const bot = r.y + r.h + g.range(3, 6);
  const arm = Math.min(10, Math.max(5, r.h * 0.18)) + g.range(-1, 1);
  const rad = Math.min(5, (bot - top) / 4);
  const drift = g.range(-1.2, 1.2);
  const pts: P[] = [
    [x + arm, top + g.range(-0.8, 0.8)],
    ...quad([x + rad, top], [x, top], [x, top + rad], 6),
    ...bowed([x, top + rad], [x + drift, bot - rad], g.range(-0.012, 0.012), 16),
    ...quad([x + drift, bot - rad], [x + drift, bot], [x + drift + rad, bot], 6),
    [x + drift + arm * g.range(0.9, 1.1), bot + g.range(-0.8, 0.8)],
  ];
  return [{ pts: resample(pts), tool: 'pen' }];
}

/**
 * An arrow: a bowed shaft, then the head as one V (barb, tip, barb: how he draws every head) after a 450..700 ms
 * pause to aim it, each side 30..40 degrees off the shaft (his clean heads: 34..39).
 */
export function arrow(from: P, to: P, g: Rng, bow = 1): Gesture[] {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  // Bows upward, over the page rather than down into the lines below; a nearly vertical arrow bows either way.
  const free = g.sign();
  const ny = dx / len;
  // A flat arc: at most about 9 px off the straight line, so a long arrow does not sweep through the line above.
  const bend = (Math.abs(ny) > 0.2 ? (ny > 0 ? -1 : 1) : free) * Math.min(18, g.range(0.08, 0.14) * len) * bow;
  const c: P = [(from[0] + to[0]) / 2 - (dy / len) * bend, (from[1] + to[1]) / 2 + (dx / len) * bend];
  const shaft = quad(from, c, to, Math.max(16, Math.ceil(len / 8)));
  const ang = Math.atan2(to[1] - c[1], to[0] - c[0]);
  const hl = Math.min(13, Math.max(8, len * 0.08)) * g.range(0.9, 1.1);
  const barb = (side: number): P => {
    const a = ang + Math.PI - side * g.range(30, 40) * DEG;
    return [to[0] + Math.cos(a) * hl, to[1] + Math.sin(a) * hl];
  };
  const b1 = barb(1);
  const b2 = barb(-1);
  const head = [...bowed(b1, to, g.range(-0.04, 0.04), 6), ...bowed(to, b2, g.range(-0.04, 0.04), 6).slice(1)];
  return [
    { pts: resample(shaft), tool: 'pen' },
    { pts: resample(head), tool: 'pen', lift: g.range(HEAD_LIFT[0], HEAD_LIFT[1]) },
  ];
}

/** A tick just after a word: a short first leg (about a fifth of the long one: his 0.15..0.20), then the long one. */
export function check(r: Box, g: Rng): Gesture[] {
  const h = Math.min(22, Math.max(10, r.h * 1.1)) * g.range(0.92, 1.08);
  const x = r.x + r.w + g.range(5, 8);
  const y = r.y + r.h * 0.95;
  const low: P = [x + h * 0.17, y];
  const pts = [...bowed([x, y - h * 0.2], low, g.range(-0.05, 0.05), 6), ...bowed(low, [x + h * 0.87, y - h * 1.15], g.range(-0.06, 0.02), 14).slice(1)];
  return [{ pts: resample(pts), tool: 'pen' }];
}

/** A small cross just after a word (the word itself stays readable). */
export function cross(r: Box, g: Rng): Gesture[] {
  const h = Math.min(18, Math.max(9, r.h * 0.95)) * g.range(0.92, 1.08);
  const x = r.x + r.w + g.range(5, 8);
  const y = r.y + (r.h - h) / 2;
  return [
    { pts: resample(bowed([x, y], [x + h, y + h], g.range(-0.05, 0.05), 8)), tool: 'pen' },
    { pts: resample(bowed([x + h * g.range(0.95, 1.05), y + g.range(-1, 1)], [x, y + h], g.range(-0.05, 0.05), 8)), tool: 'pen', lift: g.range(LIFT[0], LIFT[1]) },
  ];
}

/** Marker over a line of text: one pass, or two that zigzag back, a touch past both ends. Drawn translucent. */
export function highlight(r: Box, g: Rng): { strokes: Gesture[]; width: number } {
  const two = r.h > 20 || g.chance(0.3);
  const slope = Math.tan(g.range(-0.4, 0.4) * DEG);
  const x0 = r.x - g.range(1, 3.5);
  const x1 = r.x + r.w + g.range(1, 3.5);
  const cy = r.y + r.h / 2 + r.h * 0.06;
  if (!two) {
    const pts = bowed([x0, cy], [x1, cy + slope * (x1 - x0)], g.range(-0.006, 0.006));
    return { strokes: [{ pts: resample(pts, 3), tool: 'marker' }], width: r.h * 1.02 };
  }
  const off = r.h * 0.2;
  const ya = cy - off;
  const yb = cy + off;
  const turnX = x1 + g.range(1, 3);
  const pts: P[] = [
    ...bowed([x0, ya], [x1, ya + slope * (x1 - x0)], g.range(-0.005, 0.005)),
    ...quad([x1, ya + slope * (x1 - x0)], [turnX, cy], [x1 - g.range(0, 2), yb + slope * (x1 - x0)], 6).slice(1),
    ...bowed([x1 - 2, yb + slope * (x1 - x0)], [x0 + g.range(0, 3), yb + g.range(-0.5, 0.5)], g.range(-0.005, 0.005)).slice(1),
  ];
  return { strokes: [{ pts: resample(pts, 3), tool: 'marker' }], width: r.h * 0.66 };
}

/** A box drawn in one go round the corners, running a little past where it began. */
export function box(r: Box, g: Rng, pad = g.range(3, 5)): Gesture[] {
  const x0 = r.x - pad;
  const y0 = r.y - pad * 0.8;
  const x1 = r.x + r.w + pad;
  const y1 = r.y + r.h + pad * 0.8;
  const j = () => g.range(-1, 1);
  const c: P[] = [
    [x0 + j(), y0 + j()],
    [x1 + j(), y0 + j()],
    [x1 + j(), y1 + j()],
    [x0 + j(), y1 + j()],
  ];
  const pts: P[] = [];
  for (let i = 0; i < 4; i++) {
    const seg = bowed(c[i], c[(i + 1) % 4], g.range(-0.012, 0.012), 10);
    pts.push(...(i ? seg.slice(1) : seg));
  }
  const over = Math.min(12, (x1 - x0) * 0.12);
  pts.push([c[0][0] + over, c[0][1] + g.range(-1, 1)]);
  return [{ pts: resample(pts), tool: 'pen' }];
}

/**
 * A plain pen line (table rules): a bow of 1..3% of its length (never more than 4 px, so it stays between rows of
 * writing), up to 0.6 degrees off the given direction, sometimes a hair past its end, and one in ten ends in a small
 * flick.
 */
export function line(a: P, b: P, g: Rng, over = g.range(0, 0.03)): Gesture[] {
  const len = dist(a, b) || 1;
  const rot = g.range(-0.6, 0.6) * DEG;
  const dx = (b[0] - a[0]) * (1 + over);
  const dy = (b[1] - a[1]) * (1 + over);
  const end: P = [a[0] + dx * Math.cos(rot) - dy * Math.sin(rot), a[1] + dx * Math.sin(rot) + dy * Math.cos(rot)];
  let pts = bowed(a, end, Math.min(g.range(0.01, 0.03), 4 / len) * g.sign());
  if (g.chance(FLICK)) pts = flick(pts, g, g.sign());
  return [{ pts: resample(pts), tool: 'pen' }];
}
