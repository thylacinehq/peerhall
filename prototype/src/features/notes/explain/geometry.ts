/**
 * Where the tutor's marks go on screen. Everything the model says is in page coordinates (0..1, origin top left, the
 * page's own orientation); the overlay measures where the page card sits in the stage each frame and maps through
 * here, so zoom, fit, scroll and the reader's rotate button all move the marks with the page. Pure, for tests.
 */
import type { Box } from './page-items';
import type { Pt } from './explain-core';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A page-coordinate point after the reader turned the page `quarter` times 90 degrees clockwise. */
export function turnPt(p: Pt, quarter: number): Pt {
  switch (((quarter % 4) + 4) % 4) {
    case 1:
      return { x: 1 - p.y, y: p.x };
    case 2:
      return { x: 1 - p.x, y: 1 - p.y };
    case 3:
      return { x: p.y, y: 1 - p.x };
    default:
      return p;
  }
}

/** An item's box on screen: its page box, turned with the page, scaled onto the page card. */
export function itemRect(box: Box, page: Rect, quarter = 0): Rect {
  const a = turnPt({ x: box[0], y: box[1] }, quarter);
  const b = turnPt({ x: box[0] + box[2], y: box[1] + box[3] }, quarter);
  const x0 = Math.min(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  return { x: page.x + x0 * page.w, y: page.y + y0 * page.h, w: Math.abs(a.x - b.x) * page.w, h: Math.abs(a.y - b.y) * page.h };
}

/** The smallest rectangle around several. */
export function union(rs: readonly Rect[]): Rect | null {
  if (!rs.length) return null;
  const x0 = Math.min(...rs.map((r) => r.x));
  const y0 = Math.min(...rs.map((r) => r.y));
  const x1 = Math.max(...rs.map((r) => r.x + r.w));
  const y1 = Math.max(...rs.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * A point the model gave. x up to 1 is on the page; x above 1 is the margin to the right of it. With a margin column
 * on screen (laptop) the margin part maps into that column; without one (phone) it is pulled back to the page's
 * right edge, so an arrow never points off screen.
 */
export function placePt(p: Pt, page: Rect, margin: Rect | null, quarter = 0): Pt {
  const clampY = (y: number, r: Rect) => Math.min(r.y + r.h - 12, Math.max(r.y + 12, y));
  if (p.x <= 1) {
    const t = turnPt({ x: Math.max(0, p.x), y: p.y }, quarter);
    return { x: page.x + t.x * page.w, y: page.y + t.y * page.h };
  }
  const y = page.y + p.y * page.h;
  if (margin && margin.w > 40) {
    const f = Math.min(1, Math.max(0, p.x - 1));
    return { x: margin.x + 16 + f * (margin.w - 32), y: clampY(y, margin) };
  }
  return { x: page.x + page.w * 0.96, y: clampY(y, page) };
}

/**
 * The route of a leader from words on the page to a point on the notebook sheet, as a teacher's pen would take it
 * without crossing any text: level out from the END of the line the words sit on, through the white space to a
 * gutter right of every line between the two heights, along the gutter, and level into the sheet. The only bends are
 * in the gutter. `texts`: every text box on the page; `limitX`: the sheet's left edge (the gutter stops short of it).
 * Returns [start, bend, bend, end].
 */
export function leaderRoute(from: Rect, texts: readonly Rect[], to: Pt, limitX: number): [Pt, Pt, Pt, Pt] {
  const y0 = from.y + from.h * 0.55;
  const onLine = texts.filter((t) => t.y <= y0 && y0 <= t.y + t.h && t.x + t.w > from.x);
  const x0 = Math.max(from.x + from.w, ...onLine.map((t) => t.x + t.w)) + 4;
  const lo = Math.min(y0, to.y) - 4;
  const hi = Math.max(y0, to.y) + 4;
  const across = texts.filter((t) => t.y < hi && t.y + t.h > lo);
  const gx = Math.min(limitX - 10, Math.max(x0 + 10, ...across.map((t) => t.x + t.w + 12)));
  return [
    { x: x0, y: y0 },
    { x: gx, y: y0 },
    { x: gx, y: to.y },
    { x: Math.max(to.x, gx + 4), y: to.y },
  ];
}

const f1 = (n: number) => Math.round(n * 10) / 10;

/** A marker swipe through the middle of a line of text: a thick butt-capped stroke, drawn left to right. */
export function markerPath(r: Rect): { d: string; width: number } {
  const y = r.y + r.h / 2;
  return { d: `M${f1(r.x - 2)} ${f1(y)} L${f1(r.x + r.w + 2)} ${f1(y + 0.3)}`, width: Math.max(6, r.h * 1.15) };
}

/** The pen line under the marker, so the mark keeps 3:1 contrast on white where the yellow alone would not. */
export function underlinePath(r: Rect): string {
  const y = r.y + r.h + 1.5;
  return `M${f1(r.x - 1)} ${f1(y)} Q${f1(r.x + r.w / 2)} ${f1(y + 1.2)} ${f1(r.x + r.w + 1)} ${f1(y - 0.4)}`;
}

/** A hand-drawn ring: an ellipse around the box that starts a little past where it ends, like a pen circling. */
export function ringPath(r: Rect, pad = 6): string {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const rx = r.w / 2 + pad + Math.min(10, r.w * 0.08);
  const ry = r.h / 2 + pad;
  const pts: string[] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const a = -2.2 + (i / steps) * (Math.PI * 2 + 0.45);
    const wob = 1 + 0.035 * Math.sin(i * 1.7);
    pts.push(`${f1(cx + Math.cos(a) * rx * wob)} ${f1(cy + Math.sin(a) * ry * wob)}`);
  }
  return `M${pts[0]} L${pts.slice(1).join(' L')}`;
}

/** Where an arrow leaves a box: the edge point facing the target. */
export function edgePoint(r: Rect, to: Pt): Pt {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const dx = to.x - cx;
  const dy = to.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const sx = dx ? r.w / 2 / Math.abs(dx) : Infinity;
  const sy = dy ? r.h / 2 / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s };
}

/** A gently bent arrow from an item to a point, with its head. */
export function arrowPath(from: Rect, to: Pt): { d: string; head: string; end: Pt } {
  const a = edgePoint(from, to);
  const a2 = { x: a.x + Math.sign(to.x - a.x) * 4, y: a.y };
  const dx = to.x - a2.x;
  const dy = to.y - a2.y;
  const len = Math.hypot(dx, dy) || 1;
  // Bend to one side by a tenth of the length, like a quick pen stroke.
  const bend = Math.min(40, len * 0.12);
  const c = { x: (a2.x + to.x) / 2 - (dy / len) * bend, y: (a2.y + to.y) / 2 + (dx / len) * bend };
  const ang = Math.atan2(to.y - c.y, to.x - c.x);
  const hl = 9;
  const h1 = { x: to.x - hl * Math.cos(ang - 0.45), y: to.y - hl * Math.sin(ang - 0.45) };
  const h2 = { x: to.x - hl * Math.cos(ang + 0.45), y: to.y - hl * Math.sin(ang + 0.45) };
  return {
    d: `M${f1(a2.x)} ${f1(a2.y)} Q${f1(c.x)} ${f1(c.y)} ${f1(to.x)} ${f1(to.y)}`,
    head: `M${f1(h1.x)} ${f1(h1.y)} L${f1(to.x)} ${f1(to.y)} L${f1(h2.x)} ${f1(h2.y)}`,
    end: to,
  };
}
