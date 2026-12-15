/**
 * From an explanation step to ink: which strokes, where, and how long each takes. Page marks are planned in the
 * page card's own pixels (so scrolling only moves them), the notebook sheet's blocks in the sheet's pixels, and a
 * leader that crosses from the page to the sheet in stage pixels. Every mark's shape and pace come from its own
 * seeded streams, and every duration is kept in `durs` for the step, so a zoom (which re-plans the shapes) never
 * changes the pace mid-stroke. Pure, for tests.
 *
 * The sheet is one continuous notebook page down the margin: every step's notes, tables and graphs stay on it,
 * stacked top to bottom in step order. Earlier steps are dim; the current step draws in at full strength; at the
 * end it is the summary. On a laptop the current step's arrow becomes a leader routed round the text to its note;
 * on compact widths there are no leaders: a small numbered tag goes beside the page mark instead, and the same
 * number sits beside the note on the sheet.
 */
import type { Explanation, Prim } from '../explain-core';
import type { PageItem } from '../page-items';
import { itemRect, leaderRoute, placePt, union, type Rect } from '../geometry';
import { inMargin, onSheet } from '../player';
import { streams, type Rng } from './rand';
import { arrow, box, bracket, check, circle, cross, highlight, leader, length, line, underline, resample, type Gesture, type P, type Tool } from './strokes';
import { gestureMs, pressures, sampleTimes, writeMs } from './timing';
import { measure, write, type Font } from './hand';

export type Layer = 'page' | 'cross' | 'sheet';
export type MarkKind = Prim['kind'] | 'tag';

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

/** Where a block sits on the sheet, sheet pixels. */
export interface Card {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface InkMark {
  id: string;
  step: number;
  kind: MarkKind;
  /** Not animated: an earlier step's mark, or the summary. Drawn complete. */
  quiet: boolean;
  /** An earlier step's mark while a later step plays: shown faint. */
  dim: boolean;
  strokes: InkStroke[];
  /** A block on the notebook sheet. */
  card?: Card;
  /** Pause with the pen over the spot before it draws, ms. */
  dwell: number;
}

/** One thing on the notebook sheet: the hover target, the step number and the text equivalent sit on it. */
export interface SheetBlock {
  /** The id of its ink mark. */
  id: string;
  step: number;
  y: number;
  h: number;
  prim: Prim;
  /** The step's first block: the step number is written beside it. */
  first: boolean;
}

export interface PlanIn {
  ex: Explanation;
  step: number;
  /** The summary: every step's marks, all quiet, none dim. */
  summary: boolean;
  items: ReadonlyMap<string, PageItem>;
  /** Stage pixels. */
  page: Rect;
  quarter: number;
  /** Width of the notebook sheet, px. */
  sheetW: number;
  /** Laptop: where the sheet's visible box is on the stage and how far it has scrolled, for the leaders. Null on
   * compact widths: numbered tags instead of leaders. */
  sheet: (Rect & { scroll: number }) | null;
  font: Font | null;
  /** Durations kept for the step (key -> ms). */
  durs: Map<string, number>;
}

export interface Plan {
  marks: InkMark[];
  blocks: SheetBlock[];
  /** Height the sheet's content needs. */
  sheetH: number;
}

/** Pen width for a page shown `w` px wide. */
export const penWidth = (w: number) => Math.min(2.6, Math.max(1.5, w * 0.0029));
/** Handwriting cap height on the page and on the sheet, px. */
export const pageWriting = (w: number) => Math.min(15, Math.max(9, w * 0.019));
export const CARD_WRITING = 12;
const CARD_PAD = 8;
/** The notebook's left margin, where the step numbers sit; its rule is drawn at this x. */
export const SHEET_MARGIN = 32;
const SHEET_TOP = 10;
const BLOCK_GAP = 2;
const STEP_GAP = 12;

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

/** A sheet block's content, laid out from its own top left. */
interface CardBody {
  h: number;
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
      // Spread some spare room over the columns, like a ruled table, but never stretch two short columns across the sheet.
      const k = sum < inner ? Math.min(inner / sum, 1.35) : 1;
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
            rules.push(...line([x0 - 2, y], [right + 2, y + g.range(-0.8, 0.8)], g, 0));
          }
          for (let j = 1; j < cols; j++) {
            const x = xs[j] + g.range(-0.6, 0.6);
            rules.push(...line([x, y0 + 2], [x + g.range(-1, 1), y0 + h - 2], g, 0));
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
      const W = Math.min(inner, 260);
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

interface Boxed {
  r: Rect;
  str: string;
}

/** A page mark's strokes, in page pixels (origin: the page card's top left). */
function pageInk(c: Ctx, id: string, p: Prim, rect: (ids: string[]) => Boxed[], g: Rng, t: Rng, page: Rect, quarter: number): InkStroke[] {
  switch (p.kind) {
    case 'highlight': {
      const bs = rect(p.items);
      if (!bs.length) return [];
      const rs = bs.map((b) => b.r);
      if (p.style === 'underline') return gestures(c, id, 'page', bs.flatMap((b) => underline(b.r, g, b.str)), t);
      if (p.style === 'bracket') return gestures(c, id, 'page', bracket(union(rs)!, g), t);
      // Marker: one pass per line of text; the passes of a mark share one budget.
      const hs = rs.map((r) => highlight(r, g));
      return gestures(c, id, 'page', hs.flatMap((h) => h.strokes.map((s, i) => ({ ...s, lift: i ? 0 : 90 }))), t, Math.max(...hs.map((h) => h.width)));
    }
    case 'circle': {
      const u = union(rect(p.items).map((b) => b.r));
      if (!u) return [];
      const gs = p.style === 'box' ? box(u, g) : p.style === 'check' ? check(u, g) : p.style === 'cross' ? cross(u, g) : circle(u, g);
      return gestures(c, id, 'page', gs, t);
    }
    case 'arrow': {
      // An arrow from words to another spot on the page.
      const from = union(rect([p.fromItem]).map((b) => b.r));
      if (!from) return [];
      const q = placePt(p.to, { x: 0, y: 0, w: page.w, h: page.h }, null, quarter);
      const to: P = [q.x, q.y];
      // A pen leaves a line of text from its end, not through the line above it.
      const side = to[0] > from.x + from.w ? 1 : to[0] < from.x ? -1 : 0;
      const e = side ? { x: side > 0 ? from.x + from.w : from.x, y: from.y + from.h / 2 } : { x: from.x + from.w / 2, y: to[1] < from.y ? from.y : from.y + from.h };
      const dx = to[0] - e.x;
      const dy = to[1] - e.y;
      const d = Math.hypot(dx, dy) || 1;
      return gestures(c, id, 'page', arrow([e.x + (dx / d) * 4, e.y + (dy / d) * 4], to, g), t);
    }
    case 'note': {
      const size = pageWriting(page.w);
      const at = placePt(p.at, { x: 0, y: 0, w: page.w, h: page.h }, null, quarter);
      // As wide as a short line needs (up to 60% of the page), so a small page does not strand one word on a line.
      const maxW = Math.max(120, page.w * 0.6 - 8);
      const m = measure(p.text, c.font, size, maxW);
      // Right of 62% of the page, the note ends at the point instead of starting there; otherwise it starts there,
      // moved left just enough to stay on the page.
      const x = at.x > page.w * 0.62 ? Math.max(8, at.x - m.w) : Math.max(8, Math.min(at.x, page.w - 10 - m.w));
      return writing(c, id, 'page', p.text, x, at.y, size, maxW, g, t).strokes;
    }
    default:
      return [];
  }
}

/** Where a step's numbered tag goes on a compact screen: after the words its arrow leaves, else after the last
 * words it marks. */
function tagAnchor(draw: readonly Prim[], rect: (ids: string[]) => Boxed[]): Rect | null {
  for (const p of draw) if (p.kind === 'arrow') {
    const b = rect([p.fromItem])[0];
    if (b) return b.r;
  }
  for (const p of draw) if (p.kind === 'highlight' || p.kind === 'circle') {
    const bs = rect(p.items);
    if (bs.length) return bs[bs.length - 1].r;
  }
  return null;
}

/** The leader's end on the sheet: just inside its left edge, level with the top of the block, kept on screen. */
export function sheetPoint(sheet: Rect & { scroll: number }, b: { y: number; h: number }): P {
  const y = sheet.y + b.y - sheet.scroll + Math.min(16, b.h / 2);
  return [sheet.x + 4, Math.min(sheet.y + sheet.h - 10, Math.max(sheet.y + 10, y))];
}

export function plan(a: PlanIn): Plan {
  const { ex, step, summary, items, page, quarter, sheet } = a;
  const c: Ctx = { durs: a.durs, pen: penWidth(page.w), font: a.font };
  const local: Rect = { x: 0, y: 0, w: page.w, h: page.h };
  const rect = (ids: string[]): Boxed[] =>
    ids
      .map((id) => items.get(id))
      .filter((i): i is PageItem => !!i)
      .map((i) => ({ r: itemRect(i.box, local, quarter), str: i.str }));
  const last = summary ? ex.steps.length - 1 : step;
  const quietOf = (s: number) => summary || s < step;
  const dimOf = (s: number) => !summary && s < step;

  // The sheet first: every step's blocks, stacked in order, so leaders know where they land.
  const cardX = SHEET_MARGIN + 4;
  const cardW = Math.max(0, a.sheetW - cardX - 6);
  const blocks: SheetBlock[] = [];
  const bodies = new Map<string, CardBody>();
  let y = SHEET_TOP;
  for (let s = 0; s <= last; s++) {
    let first = true;
    ex.steps[s]?.draw.forEach((p, order) => {
      if (!onSheet(p)) return;
      const b = cardW > 80 ? cardBody(p, cardW, a.font) : null;
      if (!b) return;
      if (blocks.length) y += first ? STEP_GAP : BLOCK_GAP;
      const id = p.kind === 'arrow' ? `${s}.${order}.label` : `${s}.${order}`;
      blocks.push({ id, step: s, y, h: b.h, prim: p, first });
      bodies.set(id, b);
      y += b.h;
      first = false;
    });
  }
  const sheetH = blocks.length ? y + SHEET_TOP : 0;

  // Every text box on the page, stage pixels: a leader is routed round them.
  const texts = sheet ? [...items.values()].map((i) => itemRect(i.box, page, quarter)) : [];

  const marks: InkMark[] = [];
  for (let s = 0; s <= last; s++) {
    const draw = ex.steps[s]?.draw ?? [];
    const quiet = quietOf(s);
    const dim = dimOf(s);
    const mine = blocks.filter((b) => b.step === s);
    draw.forEach((p, order) => {
      if (inMargin(p)) return;
      const id = `${s}.${order}`;
      const { geo, time } = streams(id);
      let strokes: InkStroke[];
      if (p.kind === 'arrow' && p.to.x > 1) {
        // Into the margin: on a laptop the current step's arrow is a leader to its note; earlier steps' leaders and
        // every leader on a compact screen are left out (hover and the numbered tags link note and page instead).
        const lb = blocks.find((b) => b.id === `${id}.label`);
        const from = items.get(p.fromItem);
        if (!sheet || quiet || !lb || !from) return;
        const to = sheetPoint(sheet, lb);
        const route = leaderRoute(itemRect(from.box, page, quarter), texts, { x: to[0], y: to[1] }, sheet.x);
        strokes = gestures(c, id, 'cross', leader(route.map((q) => [q.x, q.y] as P), geo), time);
      } else {
        strokes = pageInk(c, id, p, rect, geo, time, page, quarter);
      }
      if (strokes.length) marks.push({ id, step: s, kind: p.kind, quiet, dim, strokes, dwell: time.range(150, 300) });
    });
    // Compact: a numbered tag beside the page mark, the same number as beside its note on the sheet.
    if (!sheet && mine.length) {
      const r = tagAnchor(draw, rect);
      if (r) {
        const id = `${s}.tag`;
        const { geo, time } = streams(id);
        const size = Math.max(8, pageWriting(page.w) * 0.78);
        const text = String(s + 1);
        const m = measure(text, c.font, size, 40, 1);
        const tx = Math.min(page.w - m.w - 8, r.x + r.w + 12);
        const base = r.y + r.h * 0.5 + size * 0.5;
        const ring = gestures(c, `${id}.ring`, 'page', circle({ x: tx - 1, y: base - size - 1, w: m.w + 2, h: size + 2 }, geo, 2.5), time);
        const num = writing(c, id, 'page', text, tx, base, size, 40, geo, time, 1).strokes;
        marks.push({ id, step: s, kind: 'tag', quiet, dim, strokes: [...num, ...ring], dwell: time.range(120, 200) });
      }
    }
    // The step's blocks on the sheet.
    for (const b of mine) {
      const body = bodies.get(b.id)!;
      const { geo, time } = streams(b.id);
      const card: Card = { x: cardX, y: b.y, w: cardW, h: b.h };
      const strokes = body.draw(c, b.id, 'sheet', geo, time).map((st) => shift(st, card.x, card.y));
      // An arrow's label is a note on the sheet.
      marks.push({ id: b.id, step: s, kind: b.prim.kind === 'arrow' ? 'note' : b.prim.kind, quiet, dim, strokes, card, dwell: time.range(150, 300) });
    }
  }
  return { marks, blocks, sheetH };
}

/** How many <path> elements a plan needs (one per stroke key, one per wipe line). */
export function pathCount(p: Plan): number {
  const keys = new Set<string>();
  for (const m of p.marks) for (const s of m.strokes) keys.add(s.key);
  return keys.size;
}
