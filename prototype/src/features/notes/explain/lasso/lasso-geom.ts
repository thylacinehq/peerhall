/**
 * Lasso-to-ask, the pure part: screen points to page points, the loop thinned to what the server takes, the page's
 * words grouped into lines for the keyboard path, and where the ask box goes beside a loop. No DOM, for tests.
 */
import { FOCUS_LIMITS, itemsInPolygon, polygonArea, type Pt } from '../explain-core';
import { turnPt, type Rect } from '../geometry';
import type { PageItem } from '../page-items';

/** A loop smaller than this share of the page (about a 2.5% square) is a slip, not a question. */
export const MIN_LOOP_AREA = 0.0006;
/** A stroke shorter than this (px) was a tap. */
export const MIN_LOOP_PX = 36;

/** A point on screen (the page card's own pixels, relative to the same origin as `page`) as a page point: 0..1,
 * origin top left, in the page's own orientation (the reader may have turned it `quarter` times). */
export function toPage(p: Pt, page: Rect, quarter = 0): Pt {
  const q = { x: (p.x - page.x) / page.w, y: (p.y - page.y) / page.h };
  const t = turnPt(q, (4 - (((quarter % 4) + 4) % 4)) % 4);
  return { x: Math.min(1, Math.max(0, t.x)), y: Math.min(1, Math.max(0, t.y)) };
}

/** A page point on screen: the inverse of toPage. */
export function toScreen(p: Pt, page: Rect, quarter = 0): Pt {
  const t = turnPt(p, quarter);
  return { x: page.x + t.x * page.w, y: page.y + t.y * page.h };
}

const segDist = (p: Pt, a: Pt, b: Pt) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};

function rdp(pts: readonly Pt[], eps: number): Pt[] {
  if (pts.length < 3) return [...pts];
  let best = 0;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i], pts[0], pts[pts.length - 1]);
    if (d > best) {
      best = d;
      at = i;
    }
  }
  if (best <= eps) return [pts[0], pts[pts.length - 1]];
  return [...rdp(pts.slice(0, at + 1), eps).slice(0, -1), ...rdp(pts.slice(at), eps)];
}

/** The loop with as few points as keep its shape, never more than the server takes. Rounded to 4 decimals. */
export function simplify(pts: readonly Pt[], max: number = FOCUS_LIMITS.points): Pt[] {
  let eps = 0.0015;
  let out = rdp(pts, eps);
  while (out.length > max) {
    eps *= 1.6;
    out = rdp(pts, eps);
  }
  return out.map((p) => ({ x: Math.round(p.x * 10000) / 10000, y: Math.round(p.y * 10000) / 10000 }));
}

export const strokeLength = (pts: readonly Pt[]) => pts.reduce((n, p, i) => (i ? n + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);

export type Caught = { polygon: Pt[]; items: PageItem[] };
/**
 * What a finished loop asks about: the simplified polygon and the words inside. `null` items when the loop is too
 * small to mean anything; an empty list when it holds no words (the reader says so gently and asks nothing).
 */
export function catchLoop(pagePts: readonly Pt[], items: readonly PageItem[]): Caught & { tiny: boolean } {
  const polygon = simplify(pagePts);
  if (polygon.length < 3 || polygonArea(polygon) < MIN_LOOP_AREA) return { polygon, items: [], tiny: true };
  return { polygon, items: itemsInPolygon(polygon, items), tiny: false };
}

/** The words a loop caught, as one line of text (what the ask box quotes and the request carries). */
export const caughtText = (items: readonly PageItem[], max: number = FOCUS_LIMITS.text) => items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** One stop for the keyboard: a line of text, or a figure's scattered labels taken together. */
export interface Unit {
  ids: string[];
  /** x, y, w, h on the page. */
  box: [number, number, number, number];
  text: string;
  figure: boolean;
}

const short = (s: string) => s.trim().length <= 3;

/**
 * The page as stops for the arrow keys: items on the same line merge (their middles within 0.6 of a line height),
 * and runs of lines made only of short labels (a graph's vertex names and weights) close together become one
 * figure. Top to bottom.
 */
export function units(items: readonly PageItem[]): Unit[] {
  const sorted = [...items].sort((a, b) => a.box[1] + a.box[3] / 2 - (b.box[1] + b.box[3] / 2) || a.box[0] - b.box[0]);
  const lines: PageItem[][] = [];
  for (const it of sorted) {
    const cy = it.box[1] + it.box[3] / 2;
    const last = lines[lines.length - 1];
    if (last) {
      const ref = last[0];
      if (Math.abs(ref.box[1] + ref.box[3] / 2 - cy) < Math.max(ref.box[3], it.box[3]) * 0.6) {
        last.push(it);
        continue;
      }
    }
    lines.push([it]);
  }
  const groups: { items: PageItem[]; figure: boolean }[] = [];
  for (const l of lines) {
    const fig = l.every((i) => short(i.str));
    const prev = groups[groups.length - 1];
    if (fig && prev?.figure) {
      const bottom = Math.max(...prev.items.map((i) => i.box[1] + i.box[3]));
      if (Math.min(...l.map((i) => i.box[1])) - bottom < 0.045) {
        prev.items.push(...l);
        continue;
      }
    }
    groups.push({ items: [...l], figure: fig });
  }
  return groups.map((g) => {
    const x0 = Math.min(...g.items.map((i) => i.box[0]));
    const y0 = Math.min(...g.items.map((i) => i.box[1]));
    const x1 = Math.max(...g.items.map((i) => i.box[0] + i.box[2]));
    const y1 = Math.max(...g.items.map((i) => i.box[1] + i.box[3]));
    const inOrder = [...g.items].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
    // A figure with a single short line is still a figure only if it has more than one label.
    const figure = g.figure && g.items.length > 1;
    return { ids: inOrder.map((i) => i.id), box: [x0, y0, x1 - x0, y1 - y0], text: inOrder.map((i) => i.str).join(' '), figure };
  });
}

/** The keyboard's selection (units a..b) as a loop: a rectangle a little bigger than the words, on the page. */
export function unitsPolygon(us: readonly Unit[], pad = 0.008): Pt[] {
  const x0 = Math.min(...us.map((u) => u.box[0])) - pad;
  const y0 = Math.min(...us.map((u) => u.box[1])) - pad;
  const x1 = Math.max(...us.map((u) => u.box[0] + u.box[2])) + pad;
  const y1 = Math.max(...us.map((u) => u.box[1] + u.box[3])) + pad;
  const c = (v: number) => Math.min(1, Math.max(0, Math.round(v * 10000) / 10000));
  return [{ x: c(x0), y: c(y0) }, { x: c(x1), y: c(y0) }, { x: c(x1), y: c(y1) }, { x: c(x0), y: c(y1) }];
}

/**
 * Where the ask box goes beside a loop (all in the same pixels): right of it, else left, else under, else over,
 * always inside `room` with an 8 px edge. `box` is the ask box's own size.
 */
export function askSpot(loop: Rect, box: { w: number; h: number }, room: Rect, gap = 14): { x: number; y: number; side: 'right' | 'left' | 'below' | 'above' } {
  const e = 8;
  const clampX = (x: number) => Math.min(room.x + room.w - box.w - e, Math.max(room.x + e, x));
  const clampY = (y: number) => Math.min(room.y + room.h - box.h - e, Math.max(room.y + e, y));
  const midY = loop.y + loop.h / 2 - box.h / 2;
  if (loop.x + loop.w + gap + box.w <= room.x + room.w - e) return { x: loop.x + loop.w + gap, y: clampY(midY), side: 'right' };
  if (loop.x - gap - box.w >= room.x + e) return { x: loop.x - gap - box.w, y: clampY(midY), side: 'left' };
  const midX = clampX(loop.x + loop.w / 2 - box.w / 2);
  if (loop.y + loop.h + gap + box.h <= room.y + room.h - e) return { x: midX, y: loop.y + loop.h + gap, side: 'below' };
  if (loop.y - gap - box.h >= room.y + e) return { x: midX, y: loop.y - gap - box.h, side: 'above' };
  return { x: midX, y: clampY(loop.y + loop.h + gap), side: 'below' };
}
