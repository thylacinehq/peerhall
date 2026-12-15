/**
 * The pen's gestures, as point lists in pixels. Each generator takes the box it marks and the mark's geometry stream,
 * so the same mark on the same page is always the same ink. The randomness is small on purpose: a steady teacher's
 * hand, not a wobbly one. Pure, for tests.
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

/** Letters that hang below the baseline. */
export const DESCENDS = /[gjpqyQ,;()[\]{}|_]/;

/** The baseline of a text item's box: glyphs sit 0.78 of the box above it (page-items.ts). */
export const baselineOf = (r: Box) => r.y + r.h * 0.78;

/**
 * An underline: 2 to 3 px under the baseline, or just under the descenders when the words have any, so it never
 * runs through letters and never reads as a strikethrough. A hair of slope (under half a pixel over the whole line) and a
 * bow that only ever sags down, running a little past the word. Sometimes a second, shorter pass below.
 */
export function underline(r: Box, g: Rng, text = ''): Gesture[] {
  const over = r.w * g.range(0.03, 0.06);
  const x0 = r.x - r.w * g.range(0, 0.015) - 1;
  const x1 = r.x + r.w + over;
  const len = Math.max(1, x1 - x0);
  const slope = Math.max(-0.4 / len, Math.min(0.4 / len, Math.tan(g.range(-0.7, 0.7) * DEG)));
  const base = baselineOf(r);
  const y = DESCENDS.test(text) ? r.y + r.h + 1.5 : base + g.range(2.4, 3);
  // Sags at most 2 px: an upward bow on a long line would cut through the words above it.
  const bow = Math.min(g.range(0.01, 0.02), 2 / len);
  const first = bowed([x0, y], [x1, y + slope * (x1 - x0)], bow);
  const out: Gesture[] = [{ pts: resample(first), tool: 'pen' }];
  if (g.chance(0.4)) {
    const y2 = y + g.range(2.5, 3.5);
    const a: P = [x0 + r.w * g.range(0.04, 0.12), y2 + g.range(-0.5, 0.5)];
    const b: P = [x1 - r.w * g.range(0.02, 0.1), y2 + slope * (x1 - x0) + g.range(-0.6, 0.6)];
    out.push({ pts: resample(bowed(a, b, Math.min(g.range(0.006, 0.014), 1.5 / len))), tool: 'pen', lift: 70 });
  }
  return out;
}

/**
 * A leader from words on the page to the notebook sheet, along a route of four points (see leaderRoute): out level
 * from the end of the words, a rounded bend in the gutter, down or up the gutter, a bend, and level into the sheet,
 * where a small head points at the note. The legs stay nearly straight (under 1.5 px of bow) so they keep to the
 * white space they were routed through.
 */
export function leader(route: readonly P[], g: Rng): Gesture[] {
  const [a, c1, c2, b] = route;
  const tiny = (p: P, q: P) => Math.min(0.004, 1.2 / Math.max(1, dist(p, q))) * g.sign();
  const dy = c2[1] - c1[1];
  const sy = Math.sign(dy) || 1;
  const r = Math.min(9, Math.abs(dy) / 2, (c1[0] - a[0]) / 2, (b[0] - c2[0]) / 2);
  let pts: P[];
  if (r < 1.5) {
    pts = bowed(a, [b[0], a[1] + dy], tiny(a, b), 24);
  } else {
    const p1: P = [c1[0] - r, c1[1]];
    const p2: P = [c1[0], c1[1] + sy * r];
    const p3: P = [c2[0], c2[1] - sy * r];
    const p4: P = [c2[0] + r, c2[1]];
    pts = [
      ...bowed(a, p1, tiny(a, p1), 16),
      ...quad(p1, c1, p2, 6).slice(1),
      ...bowed(p2, p3, tiny(p2, p3), 16).slice(1),
      ...quad(p3, c2, p4, 6).slice(1),
      ...bowed(p4, b, tiny(p4, b), 8).slice(1),
    ];
  }
  const end = pts[pts.length - 1];
  const hl = 7.5 * g.range(0.92, 1.08);
  const barb = (side: number): P => {
    const ang = Math.PI - side * g.range(26, 32) * DEG;
    return [end[0] + Math.cos(ang) * hl, end[1] + Math.sin(ang) * hl];
  };
  return [
    { pts: resample(pts), tool: 'pen' },
    { pts: resample(bowed(barb(1), end, g.range(-0.04, 0.04), 6)), tool: 'pen', lift: 60 },
    { pts: resample(bowed(end, barb(-1), g.range(-0.04, 0.04), 6)), tool: 'pen', lift: 60 },
  ];
}

/**
 * A ring around a word. Starts at the upper left and goes round anticlockwise (as most right hands do), a little more
 * than once (1.08 to 1.15 turns) while the radius grows to 1.06, so the end runs past the start on the outside and
 * the ring stays open. Tilted up to 5 degrees.
 */
export function circle(r: Box, g: Rng, pad = g.range(4, 6)): Gesture[] {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  // An ellipse that holds the box: a rectangle's corners sit on an ellipse sqrt(2) times its half sides.
  const rx = Math.max(r.w / 2 + pad, (r.w / 2) * 1.12 + pad * 0.6);
  const ry = Math.max(r.h / 2 + pad, (r.h / 2) * 1.32 + pad * 0.5);
  const tilt = g.range(-5, 5) * DEG;
  const turns = g.range(1.08, 1.15);
  const start = g.range(-2.55, -2.15);
  const phase = g.range(0, Math.PI * 2);
  const wob = g.range(0.01, 0.022);
  const per = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const n = Math.max(24, Math.ceil((per * turns) / 3));
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const pts: P[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const a = start - u * turns * Math.PI * 2;
    const k = (1 + 0.06 * u) * (1 + wob * Math.sin(2 * a + phase));
    const ex = Math.cos(a) * rx * k;
    const ey = Math.sin(a) * ry * k;
    pts.push([cx + ex * cos - ey * sin, cy + ex * sin + ey * cos]);
  }
  return [{ pts: resample(pts), tool: 'pen' }];
}

/** A square bracket down the left of a block: one stroke, rounded corners. */
export function bracket(r: Box, g: Rng): Gesture[] {
  const x = r.x - g.range(7, 10);
  const top = r.y - g.range(1, 3);
  const bot = r.y + r.h + g.range(1, 3);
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

/** An arrow: a bowed shaft, then two head strokes after a short lift, each about 30 degrees off the shaft. */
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
    const a = ang + Math.PI - side * g.range(26, 34) * DEG;
    return [to[0] + Math.cos(a) * hl, to[1] + Math.sin(a) * hl];
  };
  const b1 = barb(1);
  const b2 = barb(-1);
  return [
    { pts: resample(shaft), tool: 'pen' },
    { pts: resample(bowed(b1, to, g.range(-0.04, 0.04), 6)), tool: 'pen', lift: 60 },
    { pts: resample(bowed(to, b2, g.range(-0.04, 0.04), 6)), tool: 'pen', lift: 60 },
  ];
}

/** A tick just after a word. */
export function check(r: Box, g: Rng): Gesture[] {
  const h = Math.min(22, Math.max(10, r.h * 1.1)) * g.range(0.92, 1.08);
  const x = r.x + r.w + g.range(5, 8);
  const y = r.y + r.h * 0.95;
  const low: P = [x + h * 0.35, y];
  const pts = [...bowed([x, y - h * 0.42], low, g.range(-0.05, 0.05), 6), ...bowed(low, [x + h * 1.05, y - h * 1.15], g.range(-0.06, 0.02), 14).slice(1)];
  return [{ pts: resample(pts), tool: 'pen' }];
}

/** A small cross just after a word (the word itself stays readable). */
export function cross(r: Box, g: Rng): Gesture[] {
  const h = Math.min(18, Math.max(9, r.h * 0.95)) * g.range(0.92, 1.08);
  const x = r.x + r.w + g.range(5, 8);
  const y = r.y + (r.h - h) / 2;
  return [
    { pts: resample(bowed([x, y], [x + h, y + h], g.range(-0.05, 0.05), 8)), tool: 'pen' },
    { pts: resample(bowed([x + h * g.range(0.95, 1.05), y + g.range(-1, 1)], [x, y + h], g.range(-0.05, 0.05), 8)), tool: 'pen', lift: 60 },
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

/** A plain pen line (table rules, graph edges): a slight bow, sometimes a hair past its end. */
export function line(a: P, b: P, g: Rng, over = g.range(0, 0.03)): Gesture[] {
  const end: P = [b[0] + (b[0] - a[0]) * over, b[1] + (b[1] - a[1]) * over];
  return [{ pts: resample(bowed(a, end, g.range(0.006, 0.016) * g.sign())), tool: 'pen' }];
}
