/**
 * From an explanation step to ink: which strokes, where, and how long each takes. Page marks are planned in the
 * page card's own pixels (so scrolling only moves them), the notebook sheet's blocks in the sheet's pixels, and a
 * short arrow that crosses from the page to the sheet in stage pixels. Every mark's shape and pace come from its own
 * seeded streams, and every duration is kept in `durs` for the step, so a zoom (which re-plans the shapes) never
 * changes the pace mid-stroke. Pure, for tests.
 *
 * The sheet is one continuous notebook page down the margin: every step's notes, tables and graphs stay on it,
 * stacked top to bottom in step order. Earlier steps are dim; the current step draws in at full strength; at the
 * end it is the summary. Nothing is routed across the page to the sheet: each step's page mark gets a small circled
 * step number, written with the pen in white space beside it, the same number that sits beside its note on the
 * sheet. Only when the note is close (the line's end within ARROW_REACH of the sheet, on a laptop) and the way is
 * clear of text does the pen add one short curved arrow from the number to the note.
 */
import type { Explanation, Prim } from '../explain-core';
import type { PageItem } from '../page-items';
import { itemRect, overlaps, placePt, tagSpot, union, type Rect } from '../geometry';
import { areaToBox, inMargin, onSheet } from '../player';
import { streams, type Rng } from './rand';
import { arrow, box, bracket, check, circle, cross, highlight, length, line, underline, resample, type Gesture, type P, type Tool } from './strokes';
import { gestureMs, handPace, penStroke, pressures, sampleTimes, writeMs, type Shape } from './timing';
import { descentOf, handEm, measure, write, writeWidth, type Font } from './hand';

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
  /** Drawn with the red pen (a warning, a mistake, a counter-example). */
  warn?: boolean;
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
  /** Laptop: where the sheet's visible box is on the stage and how far it has scrolled, for a short arrow to a
   * note that sits close. Null on compact widths (no arrows across, the numbered tags link note and page). */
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
/** A short arrow to the sheet only when the line's end (or its number) is this close to the sheet's left edge, px. */
export const ARROW_REACH = 120;
/** ...and the whole arrow is no longer than this, px. */
const ARROW_MAX = 180;

interface Ctx {
  durs: Map<string, number>;
  pen: number;
  font: Font | null;
}

/**
 * Turns gestures into timed strokes. A mark's time comes from its whole ink length by its shape's power law (a ring
 * twice as long takes only 1.33x as long), shared out by length^0.5 so a short arrowhead still gets a real flick, +-10%
 * each. Every stroke starts with the pen resting a moment.
 */
function gestures(c: Ctx, key: string, layer: Layer, gs: Gesture[], t: Rng, o: { shape?: Shape; markerW?: number; warn?: boolean } = {}): InkStroke[] {
  const lens = gs.map((g) => length(g.pts));
  const total = lens.reduce((a, b) => a + b, 0) || 1;
  const budget = gestureMs(total, o.shape ?? 'line');
  const roots = lens.map((l) => Math.sqrt(Math.max(1, l)));
  const rs = roots.reduce((a, b) => a + b, 0) || 1;
  return gs.map((g, i) => {
    const k = `${key}.${i}`;
    const dur = c.durs.get(k) ?? Math.max(80, budget * (roots[i] / rs) * t.range(0.9, 1.1));
    c.durs.set(k, dur);
    const marker = g.tool === 'marker';
    const ps = penStroke(g.pts, dur, { kind: 'mark', rnd: t });
    return {
      key: `${key}.${g.tool}`,
      layer,
      tool: g.tool,
      w: marker ? (o.markerW ?? 10) : c.pen,
      pts: ps.pts,
      ts: ps.ts,
      pr: marker ? ps.pts.map(() => 0.5) : ps.pr,
      dur,
      lift: g.lift ?? 0,
      ...(o.warn && !marker ? { warn: true } : {}),
    };
  });
}

export { writeWidth };

/**
 * Writes text as timed strokes, in the founder's own rhythm: each recorded letter keeps its recorded timing point by
 * point and its pauses between strokes, scaled by handPace to a pen's speed at this size (+-10% per stroke). Between
 * letters the pen lifts for as long as he did between letters in his recorded words (25th..75th percentile), between
 * words as long as his pause at a word break, and 400 ms after a full stop. A Hershey letter (one he did not record)
 * takes WRITE_MS_CM per cm of ink. One path per word.
 */
function writing(c: Ctx, key: string, layer: Layer, text: string, x: number, y: number, size: number, maxW: number, g: Rng, t: Rng, maxLines = 4): { strokes: InkStroke[]; w: number; h: number } {
  const r = write(text, c.font, { x, y, size, maxW, g, maxLines });
  const out: InkStroke[] = [];
  if (r.kind === 'wipe') {
    r.lines.forEach((l, i) => {
      const k = `${key}.wipe${i}`;
      const pts = resample([[l.x, l.y], [l.x + l.w, l.y]], 3);
      const dur = c.durs.get(k) ?? Math.max(250, writeMs(l.w * 2.4, size) * t.range(0.9, 1.1));
      c.durs.set(k, dur);
      out.push({ key: k, layer, tool: 'pen', w: c.pen, pts, ts: sampleTimes(pts, dur), pr: pts.map(() => 0.5), dur, lift: i ? 260 : 0, wipe: { text: l.text, x: l.x, y: l.y, size: r.size, w: l.w } });
    });
    return { strokes: out, w: r.w, h: r.h };
  }
  const w = writeWidth(size);
  const hand = c.font?.hand ?? null;
  const pace = hand ? handPace(size, hand.speed, handEm(size)) : 1;
  const [g25, , g75] = hand?.stats.letterGap ?? [60, 0, 100];
  const wordGap = hand ? hand.stats.wordGap * pace : 160;
  r.words.forEach((word, wi) => {
    word.strokes.forEach((pts, si) => {
      const k = `${key}.w${wi}.${si}`;
      const rec = word.rec[si];
      const recMs = rec ? rec.ts[rec.ts.length - 1] * pace : 0;
      const dur = c.durs.get(k) ?? Math.max(rec ? 30 : 40, (rec ? recMs : writeMs(length(pts), size)) * t.range(0.9, 1.1));
      c.durs.set(k, dur);
      const prev = r.words[wi - 1];
      const lift = si
        ? rec?.gap != null
          ? rec.gap * pace * t.range(0.9, 1.1)
          : t.range(g25, g75) * (hand ? pace : 1)
        : wi
          ? prev?.stop
            ? 400
            : wordGap * t.range(0.85, 1.15)
          : 0;
      if (rec && pts.length > 1) {
        // His rhythm, stretched to this stroke's time.
        const end = rec.ts[rec.ts.length - 1] || 1;
        const ts = rec.ts.map((v) => (v / end) * dur);
        ts[ts.length - 1] = dur;
        for (let i = 1; i < ts.length; i++) if (!(ts[i] > ts[i - 1])) ts[i] = ts[i - 1] + 1e-3;
        out.push({ key: `${key}.w${wi}`, layer, tool: 'pen', w, pts: pts.map((p) => [p[0], p[1]] as P), ts, pr: pressures(ts, pts, t), dur, lift });
        return;
      }
      const ps = penStroke(pts, dur, { kind: 'write', rnd: t });
      out.push({ key: `${key}.w${wi}`, layer, tool: 'pen', w, pts: ps.pts, ts: ps.ts, pr: ps.pr, dur, lift });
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
      // The last line's descenders need the room under it: EMS Tech's run deeper than the plotter font's (0.64 of the
      // size, against 0.33), and so do the founder's (0.7), so a note in either keeps more.
      h: m.h + CARD_PAD * 2 - size * (font?.hand ? 0.4 : 0.93 - descentOf(font)),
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
          const cell = (i: number, j: number) => {
            if (p.rows[i]?.[j]) out.push(...writing(c, `${key}.c${i}.${j}`, layer, p.rows[i][j], xs[j] + 7, y0 + i * rowH + rowH / 2 + s / 2, s, widths[j] - 10, g, t, 1).strokes);
          };
          const arrows = p.arrows ?? [];
          // A short arrow from a source cell to a result cell, from the edge of one cell's words to the other's.
          const cellArrow = (a: readonly number[], n: number) => {
            const mid = (i: number, j: number): P => [xs[j] + widths[j] / 2, y0 + i * rowH + rowH / 2];
            const half = (i: number, j: number) => ({ w: Math.min(widths[j] / 2, measure(p.rows[i][j] ?? '', c.font, s, 999, 1).w / 2 + 6), h: rowH * 0.32 });
            const from = mid(a[0], a[1]);
            const to = mid(a[2], a[3]);
            const d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
            const ux = (to[0] - from[0]) / d;
            const uy = (to[1] - from[1]) / d;
            const edge = (hb: { w: number; h: number }) => Math.min(ux ? hb.w / Math.abs(ux) : Infinity, uy ? hb.h / Math.abs(uy) : Infinity);
            const e0 = edge(half(a[0], a[1]));
            const e1 = edge(half(a[2], a[3]));
            // Cells side by side: no room for an arrow between the words, so it runs centre to centre, kept short.
            const [k0, k1] = e0 + e1 + 8 < d ? [e0, e1] : [d * 0.25, d * 0.25];
            const g0: P = [from[0] + ux * k0, from[1] + uy * k0];
            const g1: P = [to[0] - ux * k1, to[1] - uy * k1];
            out.push(...gestures(c, `${key}.a${n}`, layer, arrow(g0, g1, g, 0.6), t));
          };
          if (p.fill === 'step' && arrows.length) {
            // Worked out in front of the student: the plain cells first, then for each result its arrows, then the
            // result itself, so the pen reaches the answer last.
            const result = (i: number, j: number) => arrows.some((a) => a[2] === i && a[3] === j);
            p.rows.forEach((row, i) => row.forEach((_, j) => !result(i, j) && cell(i, j)));
            const done = new Set<string>();
            arrows.forEach((a) => {
              const k = `${a[2]},${a[3]}`;
              if (done.has(k)) return;
              done.add(k);
              arrows.forEach((b, n) => b[2] === a[2] && b[3] === a[3] && cellArrow(b, n));
              cell(a[2], a[3]);
            });
          } else {
            // The cells row by row, then any arrows.
            p.rows.forEach((row, i) => row.forEach((_, j) => cell(i, j)));
            arrows.forEach((a, n) => cellArrow(a, n));
          }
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
            out.push(...gestures(c, `${key}.n${i}`, layer, circle({ x: x - rr + 5, y: y - rr + 5, w: rr * 2 - 10, h: rr * 2 - 10 }, g, 4), t, { shape: 'ring' }));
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
      if (p.style === 'bracket') return gestures(c, id, 'page', bracket(union(rs)!, g), t, { shape: 'box' });
      // Marker: one pass per line of text; the passes of a mark share one budget.
      const hs = rs.map((r) => highlight(r, g));
      return gestures(c, id, 'page', hs.flatMap((h) => h.strokes.map((s, i) => ({ ...s, lift: i ? 0 : 90 }))), t, { markerW: Math.max(...hs.map((h) => h.width)) });
    }
    case 'circle': {
      const u = union(rect(p.items).map((b) => b.r));
      if (!u) return [];
      // The red pen: a ring marked 'warn' (a mistake, a counter-example) and every cross.
      const warn = p.style === 'warn' || p.style === 'cross';
      const shape: Shape = p.style === 'box' || p.style === 'check' ? 'box' : p.style === 'cross' ? 'line' : 'ring';
      const gs = p.style === 'box' ? box(u, g) : p.style === 'check' ? check(u, g) : p.style === 'cross' ? cross(u, g) : circle(u, g);
      return gestures(c, id, 'page', gs, t, { shape, warn });
    }
    case 'area': {
      // Part of the picture with no words in it: ringed (or boxed) by hand, like a circle round words.
      const u = areaRect(p.box, page, quarter);
      return gestures(c, id, 'page', p.style === 'box' ? box(u, g) : circle(u, g), t, { shape: p.style === 'box' ? 'box' : 'ring' });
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

/** An area mark's box ([x0, y0, x1, y1], page 0..1) in page-card pixels, turned with the page. */
export const areaRect = (b: readonly number[], page: Rect, quarter: number): Rect =>
  itemRect(areaToBox(b), { x: 0, y: 0, w: page.w, h: page.h }, quarter);

/** Where a step's numbered tag goes: after the words its arrow leaves, else after the last words it marks, else beside
 * an area it rings. */
function tagAnchor(draw: readonly Prim[], rect: (ids: string[]) => Boxed[], page: Rect, quarter: number): Boxed | null {
  for (const p of draw) if (p.kind === 'arrow') {
    const b = rect([p.fromItem])[0];
    if (b) return b;
  }
  for (const p of draw) if (p.kind === 'highlight' || p.kind === 'circle') {
    const bs = rect(p.items);
    if (bs.length) return bs[bs.length - 1];
  }
  for (const p of draw) if (p.kind === 'area') return { r: areaRect(p.box, page, quarter), str: '' };
  return null;
}

/** Room between the words and their tag, px. A label of one or two characters is most likely inside a figure (a
 * vertex in its circle, an edge weight): the tag keeps well clear of the drawing round it. */
const tagGap = (b: Boxed) => (b.str.trim().length <= 2 ? Math.max(10, b.r.h * 1.5) : 10);

/** Numeral size of a step's tag on a page shown `w` px wide, and the side of the square its ring needs. */
export const tagSize = (w: number) => {
  const s = Math.min(12, Math.max(9, pageWriting(w) * 0.8));
  return { s, d: Math.ceil((s * 1.32 + 5) * 1.1) };
};

/** Where a short arrow lands on the sheet: just inside its left edge, level with the top of the block, kept on screen. */
export function sheetPoint(sheet: Rect & { scroll: number }, b: { y: number; h: number }): P {
  const y = sheet.y + b.y - sheet.scroll + Math.min(16, b.h / 2);
  return [sheet.x + 4, Math.min(sheet.y + sheet.h - 10, Math.max(sheet.y + 10, y))];
}

/**
 * A short curved arrow from the end of a line (or from its circled number, when that sits at the line's end) to the
 * note on the sheet, in stage pixels: one bowed shaft and two head strokes. Null when the note is not close, its top
 * is scrolled out of the sheet's view, or every bow tried would cross text.
 */
function shortArrow(c: Ctx, id: string, from: Rect, tag: Rect | null, texts: readonly Rect[], page: Rect, sheet: Rect & { scroll: number }, b: SheetBlock): InkStroke[] | null {
  const top = sheet.y + b.y - sheet.scroll;
  if (top < sheet.y || top > sheet.y + sheet.h - 16) return null;
  const cy = from.y + from.h / 2;
  const band = texts.filter((t) => t.y < cy + 2 && t.y + t.h > cy - 2 && t.x + t.w > from.x);
  let sx = Math.max(from.x + from.w, ...band.map((t) => t.x + t.w)) + 5;
  let sy = cy;
  if (tag && tag.x >= from.x + from.w && Math.abs(tag.y + tag.h / 2 - cy) < tag.h / 2) {
    sx = tag.x + tag.w + 3;
    sy = tag.y + tag.h / 2;
  }
  const start: P = [page.x + sx, page.y + sy];
  const end = sheetPoint(sheet, b);
  if (end[0] - start[0] > ARROW_REACH || end[0] - start[0] < 16 || Math.hypot(end[0] - start[0], end[1] - start[1]) > ARROW_MAX) return null;
  const onStage = texts.map((t) => ({ x: t.x + page.x - 1.5, y: t.y + page.y - 1.5, w: t.w + 3, h: t.h + 3 }));
  const { geo, time } = streams(id);
  for (const bow of [1, -1]) {
    const gs = arrow(start, end, geo, bow);
    const hits = gs.some((g) => g.pts.some(([x, y]) => onStage.some((t) => overlaps({ x, y, w: 0.01, h: 0.01 }, t))));
    if (!hits) return gestures(c, id, 'cross', gs, time);
  }
  return null;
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

  // The sheet first: every step's blocks, stacked in order, so a short arrow knows where it lands.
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

  // Every text box on the page, page pixels: the numbered tags and the short arrows keep off them.
  const texts = [...items.values()].map((i) => itemRect(i.box, local, quarter));
  const { s: tagS, d: tagD } = tagSize(page.w);

  const marks: InkMark[] = [];
  for (let s = 0; s <= last; s++) {
    const draw = ex.steps[s]?.draw ?? [];
    const quiet = quietOf(s);
    const dim = dimOf(s);
    const mine = blocks.filter((b) => b.step === s);
    let toSheet: { id: string; p: Extract<Prim, { kind: 'arrow' }> } | null = null;
    draw.forEach((p, order) => {
      if (inMargin(p)) return;
      const id = `${s}.${order}`;
      if (p.kind === 'arrow' && p.to.x > 1) {
        // Into the margin: its words are a note on the sheet; at most a short arrow points there (after the tag).
        toSheet = { id, p };
        return;
      }
      const { geo, time } = streams(id);
      const strokes = pageInk(c, id, p, rect, geo, time, page, quarter);
      if (strokes.length) marks.push({ id, step: s, kind: p.kind, quiet, dim, strokes, dwell: time.range(150, 300) });
    });
    // A small circled step number beside the page mark, the same number as beside its note on the sheet.
    let tag: Rect | null = null;
    if (mine.length) {
      const r = tagAnchor(draw, rect, page, quarter);
      const spot = r && tagSpot(r.r, texts, local, tagD, tagGap(r));
      if (spot) {
        tag = spot;
        const id = `${s}.tag`;
        const { geo, time } = streams(id);
        const text = String(s + 1);
        const m = measure(text, c.font, tagS, 40, 1);
        const cx = spot.x + spot.w / 2;
        const cy = spot.y + spot.h / 2;
        const bw = Math.max(tagS, m.w + 2);
        const num = writing(c, id, 'page', text, cx - m.w / 2, cy + tagS / 2, tagS, 40, geo, time, 1).strokes;
        const ring = gestures(c, `${id}.ring`, 'page', circle({ x: cx - bw / 2, y: cy - tagS / 2, w: bw, h: tagS }, geo, 2.5), time, { shape: 'ring' });
        marks.push({ id, step: s, kind: 'tag', quiet, dim, strokes: [...num, ...ring], dwell: time.range(120, 200) });
      }
    }
    // The current step's short arrow, only when its note sits close and the way is clear.
    const ts = toSheet as { id: string; p: Extract<Prim, { kind: 'arrow' }> } | null;
    if (ts && sheet && !quiet) {
      const lb = blocks.find((b) => b.id === `${ts.id}.label`);
      const from = items.get(ts.p.fromItem);
      const strokes = lb && from ? shortArrow(c, ts.id, itemRect(from.box, local, quarter), tag, texts, page, sheet, lb) : null;
      if (strokes) marks.push({ id: ts.id, step: s, kind: 'arrow', quiet, dim, strokes, dwell: streams(ts.id).time.range(150, 300) });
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
