/**
 * From an explanation step to ink: which strokes, where, and how long each takes. Page marks are planned in the
 * page card's own pixels (so scrolling only moves them), margin cards in the lane's or the phone sheet's pixels, and
 * an arrow that crosses from the page into the lane in stage pixels. Every mark's shape and pace come from its own
 * seeded streams, and every duration is kept in `durs` for the step, so a zoom (which re-plans the shapes) never
 * changes the pace mid-stroke. Pure, for tests.
 */
import type { Explanation, Prim } from '../explain-core';
import type { PageItem } from '../page-items';
import { edgePoint, itemRect, placePt, union, type Rect } from '../geometry';
import { marginPrims, pageMarks, stackLane } from '../player';
import { streams, type Rng } from './rand';
import { arrow, box, bracket, check, circle, cross, highlight, length, line, underline, resample, type Gesture, type P, type Tool } from './strokes';
import { gestureMs, pressures, sampleTimes, writeMs } from './timing';
import { measure, write, type Font } from './hand';

export type Layer = 'page' | 'cross' | 'lane' | 'sheet';

export interface InkStroke {
  /** The <path> it is drawn into: a mark's gestures share one, each written word has its own. */
  key: string;
  layer: Layer;
  tool: Tool;
  /** Nominal width, px. */
  w: number;
  pts: P[];
  /** ms from the stroke's start at each sample; the last is dur. */
  ts: number[];
  /** Pen pressure per sample. */
  pr: number[];
  dur: number;
  /** Least pen-up time before it, ms. */
  lift: number;
  /** A line of text revealed left to right instead of written (scripts the pen font lacks). */
  wipe?: { text: string; x: number; y: number; size: number; w: number };
}

export interface Card {
  layer: 'lane' | 'sheet';
  x: number;
  y: number;
  w: number;
  h: number;
  /** Degrees. */
  rot: number;
}

export interface InkMark {
  id: string;
  step: number;
  kind: Prim['kind'];
  /** Not animated: an earlier step's mark, or the summary. Drawn complete. */
  quiet: boolean;
  /** An earlier step's mark while a later step plays: shown faint. */
  dim: boolean;
  strokes: InkStroke[];
  card?: Card;
  /** Pause with the pen over the spot before it draws, ms. */
  dwell: number;
}

export interface PlanIn {
  ex: Explanation;
  step: number;
  /** The summary: every step's marks, all quiet. */
  summary: boolean;
  items: ReadonlyMap<string, PageItem>;
  /** Stage pixels. */
  page: Rect;
  quarter: number;
  /** The laptop margin column, stage pixels; null on a phone. */
  lane: Rect | null;
  /** Phone: the width of the sheet's drawing area; null on a laptop. */
  sheetW: number | null;
  font: Font | null;
  /** Durations kept for the step (key -> ms). */
  durs: Map<string, number>;
}

export interface Plan {
  marks: InkMark[];
  /** Height the sheet's drawing area needs (phone). */
  sheetH: number;
}

/** Pen width for a page shown `w` px wide. */
export const penWidth = (w: number) => Math.min(2.6, Math.max(1.5, w * 0.0029));
/** Handwriting cap height on the page and on the cards, px. */
export const pageWriting = (w: number) => Math.min(15, Math.max(9, w * 0.019));
export const CARD_WRITING = 12;
const CARD_PAD = 12;

const PAPER_ROT = 0.9;

interface Ctx {
  durs: Map<string, number>;
  pen: number;
  font: Font | null;
}

/** Turns gestures into timed strokes: a mark's gestures share 250..900 ms by length, +-10% each. */
function gestures(c: Ctx, key: string, layer: Layer, gs: Gesture[], t: Rng, markerW?: number): InkStroke[] {
  const lens = gs.map((g) => length(g.pts));
  const total = lens.reduce((a, b) => a + b, 0) || 1;
  const budget = gestureMs(total);
  return gs.map((g, i) => {
    const k = `${key}.${i}`;
    const dur = c.durs.get(k) ?? Math.max(60, budget * (lens[i] / total) * t.range(0.9, 1.1));
    c.durs.set(k, dur);
    const ts = sampleTimes(g.pts, dur);
    return {
      key: `${key}.${g.tool}`,
      layer,
      tool: g.tool,
      w: g.tool === 'marker' ? (markerW ?? 10) : c.pen,
      pts: g.pts,
      ts,
      pr: g.tool === 'marker' ? g.pts.map(() => 0.5) : pressures(ts, g.pts),
      dur,
      lift: g.lift ?? 0,
    };
  });
}

/** Writes text as timed strokes: about 200 ms per cm of ink, a short lift between letters, 120..200 ms between
 * words, 400 ms after a full stop. One path per word. */
function writing(c: Ctx, key: string, layer: Layer, text: string, x: number, y: number, size: number, maxW: number, g: Rng, t: Rng, maxLines = 4): { strokes: InkStroke[]; w: number; h: number } {
  const r = write(text, c.font, { x, y, size, maxW, g, maxLines });
  const out: InkStroke[] = [];
  if (r.kind === 'wipe') {
    r.lines.forEach((l, i) => {
      const k = `${key}.wipe${i}`;
      const pts = resample([[l.x, l.y], [l.x + l.w, l.y]], 3);
      const dur = c.durs.get(k) ?? Math.max(250, writeMs(l.w * 2.4) * t.range(0.9, 1.1));
      c.durs.set(k, dur);
      out.push({ key: k, layer, tool: 'pen', w: c.pen, pts, ts: sampleTimes(pts, dur), pr: pts.map(() => 0.5), dur, lift: i ? 260 : 0, wipe: { text: l.text, x: l.x, y: l.y, size: r.size, w: l.w } });
    });
    return { strokes: out, w: r.w, h: r.h };
  }
  const w = Math.max(1.2, size * 0.125);
  r.words.forEach((word, wi) => {
    word.strokes.forEach((pts, si) => {
      const k = `${key}.w${wi}.${si}`;
      const dur = c.durs.get(k) ?? Math.max(40, writeMs(length(pts)) * t.range(0.9, 1.1));
      c.durs.set(k, dur);
      const prev = r.words[wi - 1];
      const lift = si ? t.range(40, 70) : wi ? (prev?.stop ? 400 : t.range(120, 200)) : 0;
      const ts = sampleTimes(pts, dur);
      out.push({ key: `${key}.w${wi}`, layer, tool: 'pen', w, pts, ts, pr: pressures(ts, pts), dur, lift });
    });
  });
  return { strokes: out, w: r.w, h: r.h };
}

const shift = (s: InkStroke, dx: number, dy: number): InkStroke => ({
  ...s,
  pts: s.pts.map(([x, y]) => [x + dx, y + dy] as P),
  ...(s.wipe ? { wipe: { ...s.wipe, x: s.wipe.x + dx, y: s.wipe.y + dy } } : {}),
});

/** A margin card's content, laid out from its own top left. */
interface CardBody {
  h: number;
  /** Strokes from (0, 0); `left` is the point an arrow aims at. */
  draw: (c: Ctx, key: string, layer: Layer, g: Rng, t: Rng) => InkStroke[];
}

function cardBody(p: Prim, w: number, font: Font | null): CardBody | null {
  const inner = w - CARD_PAD * 2;
  const size = CARD_WRITING;
  const textCard = (text: string): CardBody => {
    const m = measure(text, font, size, inner);
    return {
      h: m.h + CARD_PAD * 2 - size * 0.6,
      draw: (c, key, layer, g, t) => writing(c, key, layer, text, CARD_PAD, CARD_PAD + size, size, inner, g, t).strokes,
    };
  };
  switch (p.kind) {
    case 'arrow':
      return p.label ? textCard(p.label) : null;
    case 'note':
      return textCard(p.text);
    case 'table': {
      const cols = Math.max(...p.rows.map((r) => r.length));
      let s = size;
      let widths: number[] = [];
      for (; s >= 7; s -= 0.5) {
        widths = Array.from({ length: cols }, (_, j) => Math.max(18, ...p.rows.map((r) => measure(r[j] ?? '', font, s, 999, 1).w)) + 14);
        if (widths.reduce((a, b) => a + b, 0) <= inner) break;
      }
      const sum = widths.reduce((a, b) => a + b, 0);
      // Spread spare room over the columns, so the grid fills the card like a ruled table.
      const k = sum < inner ? inner / sum : 1;
      widths = widths.map((x) => x * k);
      const rowH = s * 2.5;
      const h = rowH * p.rows.length;
      return {
        h: h + CARD_PAD * 2 - 4,
        draw: (c, key, layer, g, t) => {
          const out: InkStroke[] = [];
          const x0 = CARD_PAD;
          const y0 = CARD_PAD - 2;
          const xs = widths.reduce<number[]>((a, wd) => [...a, a[a.length - 1] + wd], [x0]);
          const right = Math.min(x0 + inner, xs[xs.length - 1]);
          // The rules first, then the cells row by row, as a person fills in a trace table.
          const rules: Gesture[] = [];
          for (let i = 1; i < p.rows.length; i++) {
            const y = y0 + i * rowH + g.range(-0.6, 0.6);
            rules.push(...line([x0 - 2, y], [right + 2, y + g.range(-0.8, 0.8)], g));
          }
          for (let j = 1; j < cols; j++) {
            const x = xs[j] + g.range(-0.6, 0.6);
            rules.push(...line([x, y0 + 2], [x + g.range(-1, 1), y0 + h - 2], g));
          }
          rules.forEach((r, i) => out.push(...gestures(c, `${key}.r${i}`, layer, [r], t)));
          p.rows.forEach((row, i) => {
            row.forEach((cell, j) => {
              if (!cell) return;
              out.push(...writing(c, `${key}.c${i}.${j}`, layer, cell, xs[j] + 7, y0 + i * rowH + rowH / 2 + s / 2, s, widths[j] - 10, g, t, 1).strokes);
            });
          });
          return out;
        },
      };
    }
    case 'graph': {
      const W = inner;
      const H = Math.min(124, Math.max(100, W * 0.46));
      return {
        h: H + CARD_PAD * 2,
        draw: (c, key, layer, g, t) => {
          const out: InkStroke[] = [];
          const n = p.nodes.length;
          const cx = CARD_PAD + W / 2;
          const cy = CARD_PAD + H / 2;
          const rr = 13;
          const pos = new Map<string, P>(
            p.nodes.map((nd, i) => {
              const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
              return [nd.id, [cx + Math.cos(a) * (W / 2 - rr - 6), cy + Math.sin(a) * (H / 2 - rr - 2)]];
            }),
          );
          p.nodes.forEach((nd, i) => {
            const [x, y] = pos.get(nd.id)!;
            out.push(...gestures(c, `${key}.n${i}`, layer, circle({ x: x - rr + 5, y: y - rr + 5, w: rr * 2 - 10, h: rr * 2 - 10 }, g, 4), t));
            const lw = measure(nd.label.slice(0, 3), c.font, CARD_WRITING, 60, 1).w;
            out.push(...writing(c, `${key}.l${i}`, layer, nd.label.slice(0, 3), x - lw / 2, y + CARD_WRITING / 2, CARD_WRITING, 60, g, t, 1).strokes);
          });
          p.edges.forEach((e, i) => {
            const a = pos.get(e[0])!;
            const b = pos.get(e[1])!;
            const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            const ux = (b[0] - a[0]) / d;
            const uy = (b[1] - a[1]) / d;
            const from: P = [a[0] + ux * (rr + 4), a[1] + uy * (rr + 4)];
            const to: P = [b[0] - ux * (rr + 5), b[1] - uy * (rr + 5)];
            out.push(...gestures(c, `${key}.e${i}`, layer, arrow(from, to, g, 0.35).map((s, k) => (k ? { ...s, pts: resample(s.pts.map(([x, y]) => [to[0] + (x - to[0]) * 0.7, to[1] + (y - to[1]) * 0.7] as P)) } : s)), t));
            if (e[2]) {
              const lw = measure(e[2], c.font, CARD_WRITING * 0.9, 60, 1).w;
              // The label sits beside the edge's middle, on the outside of the ring of nodes.
              const mx = (a[0] + b[0]) / 2;
              const my = (a[1] + b[1]) / 2;
              const ox = mx - cx;
              const oy = my - cy;
              const ol = Math.hypot(ox, oy) || 1;
              const lx = mx + (ox / ol) * 13 - lw / 2;
              const ly = my + (oy / ol) * 13 + CARD_WRITING * 0.45;
              out.push(...writing(c, `${key}.el${i}`, layer, e[2], lx, ly, CARD_WRITING * 0.9, 60, g, t, 1).strokes);
            }
          });
          return out;
        },
      };
    }
    default:
      return null;
  }
}

/** A page mark's strokes, in page pixels (origin: the page card's top left). */
function pageInk(c: Ctx, id: string, layer: Layer, p: Prim, rect: (ids: string[]) => Rect[], g: Rng, t: Rng, page: Rect, quarter: number, toPt: (prim: Extract<Prim, { kind: 'arrow' }>) => P | null): InkStroke[] {
  switch (p.kind) {
    case 'highlight': {
      const rs = rect(p.items);
      if (!rs.length) return [];
      if (p.style === 'underline') return gestures(c, id, layer, rs.flatMap((r) => underline(r, g)), t);
      if (p.style === 'bracket') return gestures(c, id, layer, bracket(union(rs)!, g), t);
      // Marker: one pass per line of text; the passes of a mark share one budget.
      const hs = rs.map((r) => highlight(r, g));
      return gestures(c, id, layer, hs.flatMap((h) => h.strokes.map((s, i) => ({ ...s, lift: i ? 0 : 90 }))), t, Math.max(...hs.map((h) => h.width)));
    }
    case 'circle': {
      const u = union(rect(p.items));
      if (!u) return [];
      const gs = p.style === 'box' ? box(u, g) : p.style === 'check' ? check(u, g) : p.style === 'cross' ? cross(u, g) : circle(u, g);
      return gestures(c, id, layer, gs, t);
    }
    case 'arrow': {
      const from = union(rect([p.fromItem]));
      const to = toPt(p);
      if (!from || !to) return [];
      // A pen leaves a line of text from its end, not through the line above it: past either end of the words,
      // start at that end; otherwise from the edge that faces the target.
      const side = to[0] > from.x + from.w ? 1 : to[0] < from.x ? -1 : 0;
      const e = side ? { x: side > 0 ? from.x + from.w : from.x, y: from.y + from.h / 2 } : edgePoint(from, { x: to[0], y: to[1] });
      const dx = to[0] - e.x;
      const dy = to[1] - e.y;
      const d = Math.hypot(dx, dy) || 1;
      return gestures(c, id, layer, arrow([e.x + (dx / d) * 4, e.y + (dy / d) * 4], to, g), t);
    }
    case 'note': {
      const size = pageWriting(page.w);
      const at = placePt(p.at, { x: 0, y: 0, w: page.w, h: page.h }, null, quarter);
      const maxW = Math.max(120, Math.min(page.w * 0.42, page.w - at.x - 12));
      const m = measure(p.text, c.font, size, maxW);
      // Right of 62% of the page, the note ends at the point instead of starting there.
      const x = at.x > page.w * 0.62 ? Math.max(8, at.x - m.w) : at.x;
      return writing(c, id, layer, p.text, x, at.y, size, maxW, g, t).strokes;
    }
    default:
      return [];
  }
}

export function plan(a: PlanIn): Plan {
  const { ex, step, summary, items, page, quarter, lane } = a;
  const c: Ctx = { durs: a.durs, pen: penWidth(page.w), font: a.font };
  const local: Rect = { x: 0, y: 0, w: page.w, h: page.h };
  const rect = (ids: string[]) => ids.map((id) => items.get(id)).filter((i): i is PageItem => !!i).map((i) => itemRect(i.box, local, quarter));
  const last = summary ? ex.steps.length - 1 : step;
  const marks: InkMark[] = [];

  // The current step's margin cards: laid out first, so arrows know where they land.
  const margin = summary ? [] : marginPrims(ex, step);
  const cardW = lane ? lane.w - 16 : (a.sheetW ?? 0);
  const bodies = new Map<Prim, CardBody>();
  for (const p of margin) {
    const b = cardBody(p, cardW, a.font);
    if (b && cardW > 80) bodies.set(p, b);
  }
  const cards = new Map<Prim, Card>();
  if (lane) {
    const list = [...bodies.entries()];
    const want = (p: Prim) => {
      const y = p.kind === 'arrow' ? p.to.y : p.kind === 'note' ? p.at.y : p.kind === 'table' || p.kind === 'graph' ? (p.at?.y ?? 0) : 0;
      return page.y + y * page.h - lane.y;
    };
    const tops = stackLane(list.map(([p, b]) => ({ want: want(p), h: b.h })), 8, lane.h - 8, 12);
    list.forEach(([p, b], i) => {
      const { geo } = streams(`${step}.card.${i}`);
      cards.set(p, { layer: 'lane', x: 8, y: tops[i], w: cardW, h: b.h, rot: geo.range(-PAPER_ROT, PAPER_ROT) });
    });
  } else {
    let y = 4;
    [...bodies.entries()].forEach(([p, b], i) => {
      const { geo } = streams(`${step}.card.${i}`);
      cards.set(p, { layer: 'sheet', x: 0, y, w: cardW, h: b.h, rot: geo.range(-PAPER_ROT * 0.5, PAPER_ROT * 0.5) });
      y += b.h + 10;
    });
  }

  const arrowTo = (p: Extract<Prim, { kind: 'arrow' }>, current: boolean): { pt: P; layer: Layer } | null => {
    const card = current ? cards.get(p) : undefined;
    if (card && lane && card.layer === 'lane') return { pt: [lane.x + card.x - 2, lane.y + card.y + Math.min(20, card.h / 2)], layer: 'cross' };
    const q = placePt(p.to, local, null, quarter);
    return { pt: [q.x, q.y], layer: 'page' };
  };

  for (const m of pageMarks(ex, last)) {
    const id = `${m.step}.${m.order}`;
    const { geo, time } = streams(id);
    const quiet = summary || !m.current;
    let strokes: InkStroke[];
    let card: Card | undefined;
    if (m.prim.kind === 'arrow') {
      const p = m.prim;
      const to = arrowTo(p, !quiet);
      if (!to) continue;
      // An arrow into the lane is drawn in stage pixels: page and lane move apart when the page scrolls.
      const shiftIn = to.layer === 'cross';
      const pageRect = (ids: string[]) => rect(ids).map((r) => (shiftIn ? { ...r, x: r.x + page.x, y: r.y + page.y } : r));
      strokes = pageInk(c, id, to.layer, p, pageRect, geo, time, page, quarter, () => to.pt);
      const body = bodies.get(p);
      card = !quiet ? cards.get(p) : undefined;
      if (body && card) strokes = [...strokes, ...body.draw(c, `${id}.card`, card.layer, geo, time).map((s) => shift(s, card!.x, card!.y))];
    } else {
      strokes = pageInk(c, id, 'page', m.prim, rect, geo, time, page, quarter, () => null);
    }
    if (!strokes.length && !card) continue;
    marks.push({ id, step: m.step, kind: m.prim.kind, quiet, dim: !summary && !m.current, strokes, card, dwell: time.range(150, 300) });
  }

  // Margin-only marks (tables, graphs, margin notes), in their place in the step's order.
  if (!summary) {
    ex.steps[step]?.draw.forEach((p, order) => {
      if (p.kind === 'arrow') return;
      const body = bodies.get(p);
      const card = cards.get(p);
      if (!body || !card) return;
      const id = `${step}.${order}`;
      const { geo, time } = streams(id);
      const strokes = body.draw(c, id, card.layer, geo, time).map((s) => shift(s, card.x, card.y));
      const mk: InkMark = { id, step, kind: p.kind, quiet: false, dim: false, strokes, card, dwell: time.range(150, 300) };
      // Keep the step's own order: insert before the first current mark that comes later in the list.
      const at = marks.findIndex((x) => !x.quiet && x.step === step && Number(x.id.split('.')[1]) > order);
      if (at < 0) marks.push(mk);
      else marks.splice(at, 0, mk);
    });
  }

  const sheetH = lane ? 0 : [...cards.values()].reduce((h, k) => Math.max(h, k.y + k.h + 6), 0);
  return { marks, sheetH };
}

/** How many <path> elements a plan needs (one per stroke key, one per wipe line). */
export function pathCount(p: Plan): number {
  const keys = new Set<string>();
  for (const m of p.marks) for (const s of m.strokes) keys.add(s.key);
  return keys.size;
}
