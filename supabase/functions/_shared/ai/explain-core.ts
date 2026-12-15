// "Explain this page": the output shape, its schema and the cleaner. Self-contained on purpose (no imports): the
// SAME file is copied to prototype/src/features/notes/explain/explain-core.ts so the reader drops what the server
// drops, and supabase/tests/explain-page.test.js fails if the two copies ever differ.
//
// Coordinates are page coordinates normalised to 0..1, origin top left. x between 1 and 2 is the right margin
// beside the page (a table, a graph, the far end of an arrow).

export type Pt = { x: number; y: number };
/** How a highlight is drawn: marker over the words (the default), a pen underline, or a bracket down the left of a
 * block. Optional and added later: a reader that does not know it draws the default. */
export const HIGHLIGHT_STYLES = ['marker', 'underline', 'bracket'] as const;
/** How a circle is drawn: a ring (the default), a box, a tick or a cross just after the words, or 'warn': a ring in
 * the red pen, for a mistake or a counter-example. Added later: a reader that does not know it draws a plain ring. */
export const CIRCLE_STYLES = ['ring', 'box', 'check', 'cross', 'warn'] as const;
/** How an area is drawn: a ring (the default) or a box. */
export const AREA_STYLES = ['ring', 'box'] as const;
export type HighlightStyle = (typeof HIGHLIGHT_STYLES)[number];
export type CircleStyle = (typeof CIRCLE_STYLES)[number];
export type AreaStyle = (typeof AREA_STYLES)[number];
/** How a table fills in: 'step' writes the plain cells first, then each result cell after the arrows into it, so the
 * pen works the cell out in front of the student. Without it the cells go row by row. */
export const TABLE_FILLS = ['step'] as const;
export type TableFill = (typeof TABLE_FILLS)[number];
/** A short arrow on a table from a source cell to a result cell: [row, col, row, col], counted from 0. */
export type CellArrow = [number, number, number, number];
export type Prim =
  | { kind: 'highlight'; items: string[]; style?: HighlightStyle }
  | { kind: 'circle'; items: string[]; style?: CircleStyle }
  | { kind: 'arrow'; fromItem: string; to: Pt; label?: string }
  | { kind: 'note'; at: Pt; text: string }
  /** `fill` and `arrows` were added with prompt v8 and are optional: a reader that does not know them writes the
   * cells row by row and draws no arrows. */
  | { kind: 'table'; at?: Pt; rows: string[][]; fill?: TableFill; arrows?: CellArrow[] }
  | { kind: 'graph'; at?: Pt; nodes: { id: string; label: string }[]; edges: [string, string, string?][] }
  /** Part of the page picture with no text items in it (a piece of a figure, a formula, a scan): [x0, y0, x1, y1] in
   * page coordinates 0..1. Added with prompt v7; a reader that does not know it draws nothing for it. */
  | { kind: 'area'; box: [number, number, number, number]; style?: AreaStyle };
export type Step = { say: string; draw: Prim[] };
export type Explanation = { explanation: string; steps: Step[] };

export const LIMITS = {
  words: 120, steps: 6, prims: 8, items: 12, say: 300, label: 60, note: 80, rows: 6, cols: 4, cell: 40,
  nodes: 10, edges: 16, nodeLabel: 24, arrows: 6,
} as const;

type S = {
  type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';
  properties?: Record<string, S>; required?: string[]; additionalProperties?: boolean; items?: S;
  enum?: readonly unknown[]; maxLength?: number; minimum?: number; maximum?: number; maxItems?: number;
};
const str = (maxLength: number): S => ({ type: 'string', maxLength });
const point: S = {
  type: 'object', required: ['x', 'y'], additionalProperties: false,
  properties: { x: { type: 'number', minimum: -0.5, maximum: 2.5 }, y: { type: 'number', minimum: -0.5, maximum: 1.5 } },
};

/** What the model must return. Strict on shape and generous on lengths: lengths are cut by cleanExplanation, a wrong
 * shape is an error. One object type covers every primitive (Gemini's schema has no unions); `kind` says which
 * fields count, and the cleaner keeps only those.
 * `work` (added for prompt v5, unused since v6) is optional scratch working: a plan that carries it still passes, and
 * cleanExplanation never copies it to the reader. The request sends EXPLAIN_ASK_SCHEMA, which leaves it out, so the
 * model does not spend time writing it. */
export const EXPLAIN_SCHEMA: S = {
  type: 'object', required: ['explanation', 'steps'], additionalProperties: false,
  properties: {
    work: str(3000),
    explanation: str(1500),
    steps: {
      type: 'array', maxItems: 10,
      items: {
        type: 'object', required: ['say', 'draw'], additionalProperties: false,
        properties: {
          say: str(600),
          draw: {
            type: 'array', maxItems: 16,
            items: {
              type: 'object', required: ['kind'], additionalProperties: false,
              properties: {
                kind: { type: 'string', enum: ['highlight', 'circle', 'arrow', 'note', 'table', 'graph', 'area'] },
                items: { type: 'array', maxItems: 40, items: str(12) },
                style: { type: 'string', enum: [...HIGHLIGHT_STYLES, ...CIRCLE_STYLES] },
                fromItem: str(12),
                to: point,
                label: str(200),
                at: point,
                text: str(300),
                rows: { type: 'array', maxItems: 20, items: { type: 'array', maxItems: 10, items: str(200) } },
                nodes: {
                  type: 'array', maxItems: 30,
                  items: { type: 'object', required: ['id', 'label'], additionalProperties: false, properties: { id: str(24), label: str(80) } },
                },
                edges: { type: 'array', maxItems: 40, items: { type: 'array', maxItems: 3, items: str(80) } },
                box: { type: 'array', maxItems: 4, items: { type: 'number' } },
                // A free string and plain numbers, not an enum and integers: a stray value is dropped by the cleaner
                // instead of failing the whole plan.
                fill: str(12),
                arrows: { type: 'array', maxItems: 20, items: { type: 'array', maxItems: 4, items: { type: 'number' } } },
              },
            },
          },
        },
      },
    },
  },
};

/** The schema sent with a request: the same without `work` (prompt v6 does not ask for it; v5's work-first measured no
 * better and 0.8 s slower). */
export const EXPLAIN_ASK_SCHEMA: S = (() => {
  const properties = { ...EXPLAIN_SCHEMA.properties };
  delete properties.work;
  return { ...EXPLAIN_SCHEMA, properties };
})();

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
function pt(v: unknown): Pt | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const x = num(o.x, 0, 2);
  const y = num(o.y, 0, 1);
  return x === null || y === null ? null : { x, y };
}

/** An area mark smaller than this on a side (a share of the page) is a slip, not a part of a figure. */
export const AREA_MIN_SIDE = 0.01;
/** A ring (an area, or a circle round words) over more than this share of the page marks nothing in particular: a loop
 * round the whole page is not teaching. */
export const AREA_MAX_SHARE = 0.35;
/** ...and a ring round more than this share of the page's text items marks nothing in particular either. */
export const RING_MAX_ITEMS = 0.6;
/** The item-share rule only counts on a page with at least this many items: on a tiny page two of three is a normal ring. */
const RING_MIN_PAGE_ITEMS = 5;

/** An area's box, checked: 4 finite numbers, clamped to the page, corners put in order, rounded to 3 decimals. Null when
 * it is too thin to see or covers too much of the page to mean anything. */
export function areaBox(v: unknown): [number, number, number, number] | null {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const c = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;
  const [a, b, x, y] = (v as number[]).map(c);
  const box: [number, number, number, number] = [Math.min(a, x), Math.min(b, y), Math.max(a, x), Math.max(b, y)];
  const w = box[2] - box[0];
  const h = box[3] - box[1];
  if (w < AREA_MIN_SIDE || h < AREA_MIN_SIDE || w * h > AREA_MAX_SHARE) return null;
  return box;
}

/** At most `n` words; a cut ends with an ellipsis. */
export function capWords(s: string, n: number): string {
  const w = s.split(' ').filter(Boolean);
  return w.length <= n ? w.join(' ') : `${w.slice(0, n).join(' ')}…`;
}

function prim(v: unknown, ids: ReadonlySet<string>, scope?: FocusScope, shape?: PageShape | null): Prim | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  // A question about one part of the page: marks stay on that part (ids near it, page points inside its box). The
  // margin (x above 1) is always allowed: tables, graphs and arrow labels live there.
  const nearId = (i: string) => ids.has(i) && (!scope || scope.near.has(i));
  const onPart = (p: Pt) => !scope || p.x > 1 || inArea(p, scope.area);
  switch (o.kind) {
    case 'highlight':
    case 'circle': {
      const all = [...new Set((Array.isArray(o.items) ? o.items : []).filter((i): i is string => typeof i === 'string' && nearId(i)))];
      const items = all.slice(0, LIMITS.items);
      if (!items.length) return null;
      // A style that belongs to the other kind (or to nothing) is dropped, not guessed at.
      const styles: readonly string[] = o.kind === 'highlight' ? HIGHLIGHT_STYLES : CIRCLE_STYLES;
      const style = typeof o.style === 'string' && styles.includes(o.style) ? o.style : null;
      // A ring round most of the page is judged on every item it named, before the cut to LIMITS.items.
      if (o.kind === 'circle' && shape && hugeRing({ kind: 'circle', items: all, ...(style ? { style: style as CircleStyle } : {}) }, shape)) return null;
      return o.kind === 'highlight'
        ? { kind: 'highlight', items, ...(style ? { style: style as HighlightStyle } : {}) }
        : { kind: 'circle', items, ...(style ? { style: style as CircleStyle } : {}) };
    }
    case 'arrow': {
      const to = pt(o.to);
      if (typeof o.fromItem !== 'string' || !nearId(o.fromItem) || !to || !onPart(to)) return null;
      const label = text(o.label, LIMITS.label);
      return { kind: 'arrow', fromItem: o.fromItem, to, ...(label ? { label } : {}) };
    }
    case 'note': {
      const at = pt(o.at);
      const t = text(o.text, LIMITS.note);
      return at && t && onPart(at) ? { kind: 'note', at, text: t } : null;
    }
    case 'table': {
      // Row numbers in `arrows` count the rows as sent, so the kept rows remember where they came from.
      const kept = (Array.isArray(o.rows) ? o.rows : [])
        .slice(0, LIMITS.rows)
        .map((r, i) => ({ i, r: Array.isArray(r) ? (r as unknown[]).slice(0, LIMITS.cols).map((c) => text(typeof c === 'number' ? String(c) : c, LIMITS.cell)) : [] }))
        .filter((k) => k.r.some(Boolean));
      if (!kept.length) return null;
      const rows = kept.map((k) => k.r);
      const at0 = pt(o.at);
      const at = at0 && onPart(at0) ? at0 : null;
      const fill = typeof o.fill === 'string' && (TABLE_FILLS as readonly string[]).includes(o.fill) ? (o.fill as TableFill) : null;
      const arrows = cellArrows(o.arrows, kept.map((k) => k.i), rows);
      return { kind: 'table', ...(at ? { at } : {}), rows, ...(fill ? { fill } : {}), ...(arrows.length ? { arrows } : {}) };
    }
    case 'graph': {
      const seen = new Set<string>();
      const nodes: { id: string; label: string }[] = [];
      for (const n of Array.isArray(o.nodes) ? o.nodes : []) {
        const id = text((n as Record<string, unknown> | null)?.id, 24);
        if (!id || seen.has(id) || nodes.length >= LIMITS.nodes) continue;
        seen.add(id);
        nodes.push({ id, label: text((n as Record<string, unknown>).label, LIMITS.nodeLabel) || id });
      }
      const edges: [string, string, string?][] = [];
      for (const e of Array.isArray(o.edges) ? o.edges : []) {
        if (!Array.isArray(e) || edges.length >= LIMITS.edges) continue;
        const a = text(e[0], 24);
        const b = text(e[1], 24);
        if (!seen.has(a) || !seen.has(b) || a === b) continue;
        const l = text(typeof e[2] === 'number' ? String(e[2]) : e[2], LIMITS.nodeLabel);
        edges.push(l ? [a, b, l] : [a, b]);
      }
      if (nodes.length < 2) return null;
      const at0 = pt(o.at);
      const at = at0 && onPart(at0) ? at0 : null;
      return { kind: 'graph', ...(at ? { at } : {}), nodes, edges };
    }
    case 'area': {
      const box = areaBox(o.box);
      // On a looped part, the area's middle must be on that part.
      if (!box || !onPart({ x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 })) return null;
      const style = typeof o.style === 'string' && (AREA_STYLES as readonly string[]).includes(o.style) ? (o.style as AreaStyle) : null;
      return { kind: 'area', box, ...(style ? { style } : {}) };
    }
    default:
      return null;
  }
}

/** A table's arrows, checked: whole numbers, both cells in the table, the result cell written, not a cell to itself,
 * no repeats, at most LIMITS.arrows. `from` maps a row as sent to its row in `rows` (empty rows are dropped). */
function cellArrows(v: unknown, from: readonly number[], rows: readonly string[][]): CellArrow[] {
  const out: CellArrow[] = [];
  const seen = new Set<string>();
  const cell = (r: unknown, c: unknown): [number, number] | null => {
    if (!Number.isInteger(r) || !Number.isInteger(c)) return null;
    const i = from.indexOf(r as number);
    return i >= 0 && (c as number) >= 0 && (c as number) < rows[i].length ? [i, c as number] : null;
  };
  for (const a of Array.isArray(v) ? v : []) {
    if (out.length >= LIMITS.arrows) break;
    if (!Array.isArray(a) || a.length !== 4) continue;
    const s = cell(a[0], a[1]);
    const d = cell(a[2], a[3]);
    if (!s || !d || (s[0] === d[0] && s[1] === d[1]) || !rows[d[0]][d[1]]) continue;
    const k = [...s, ...d].join(',');
    if (seen.has(k)) continue;
    seen.add(k);
    out.push([s[0], s[1], d[0], d[1]]);
  }
  return out;
}

/** A text item with its box (page coordinates 0..1, [x, y, w, h]), as the page was sent to the model. */
export interface ItemBox { id: string; str?: string; box: readonly number[] }

/** At most this many highlights in one step: more and nothing stands out. */
export const HIGHLIGHTS_PER_STEP = 2;
/** A ring split into separate rings makes at most this many. */
const MAX_SPLIT = 4;

/** What the geometry guards need to know about a page: which items are titles or headings, and where items sit. */
export interface PageShape {
  by: ReadonlyMap<string, ItemBox>;
  /** Largest-font items: the page or section title. */
  title: ReadonlySet<string>;
  /** Short lines in a font a little bigger than the body: subheadings. */
  sub: ReadonlySet<string>;
  /** The page has body text besides its titles (a title-only slide keeps its highlight). */
  hasBody: boolean;
}

export function pageShape(items: readonly ItemBox[]): PageShape {
  const by = new Map(items.map((i) => [i.id, i]));
  const maxH = Math.max(0, ...items.map((i) => i.box[3]));
  // Body text height: the median over characters of the text that is not tiny (a footer, a page number and figure
  // labels would otherwise outvote a short page's prose).
  const sized = items.filter((i) => i.box[3] >= 0.6 * maxH);
  const hs = sized.map((i) => [i.box[3], Math.max(1, (i.str ?? '').length)] as const).sort((a, b) => a[0] - b[0]);
  const total = hs.reduce((s, [, n]) => s + n, 0);
  let acc = 0;
  let body = hs[0]?.[0] ?? 0;
  for (const [h, n] of hs) {
    acc += n;
    if (acc * 2 >= total) { body = h; break; }
  }
  const title = new Set<string>();
  const sub = new Set<string>();
  if (body > 0 && maxH >= 1.2 * body) {
    for (const i of items) {
      const h = i.box[3];
      const s = (i.str ?? '').trim();
      if (h >= 0.9 * maxH) title.add(i.id);
      else if (h >= 1.1 * body && s.split(/\s+/).length <= 5 && !/[=<>]/.test(s)) sub.add(i.id);
    }
  }
  // Body text: a few lines besides the titles, or text not much smaller than them. A footer or a page number alone
  // is not body.
  const rest = items.filter((i) => !title.has(i.id));
  const hasBody = rest.length >= 3 || rest.some((i) => i.box[3] >= 0.4 * maxH);
  return { by, title, sub, hasBody };
}

const cy = (b: readonly number[]) => b[1] + b[3] / 2;
const sameLine = (a: readonly number[], b: readonly number[]) => Math.abs(cy(a) - cy(b)) <= 0.5 * Math.max(a[3], b[3]);
/** Next to each other on one line: no more than about a word space and a half apart. */
const adjacent = (a: readonly number[], b: readonly number[]) =>
  sameLine(a, b) && Math.max(a[0], b[0]) - Math.min(a[0] + a[2], b[0] + b[2]) <= Math.max(a[3], b[3]);

/** Items in groups of neighbours on one line, each group in the order first given. */
export function lineClusters(ids: readonly string[], by: ReadonlyMap<string, ItemBox>): string[][] {
  const groups: string[][] = [];
  for (const id of ids) {
    const b = by.get(id)?.box;
    if (!b) continue;
    const hit = groups.filter((g) => g.some((o) => adjacent(b, by.get(o)!.box)));
    if (!hit.length) groups.push([id]);
    else {
      // The new item may join two groups into one.
      const merged = hit.flat().concat(id);
      for (const g of hit) groups.splice(groups.indexOf(g), 1);
      groups.push(merged);
    }
  }
  return groups.map((g) => ids.filter((i) => g.includes(i)));
}

/** A ring round more text than this (a whole line) is drawn as a box: an ellipse that wide spills onto the lines
 * above and below. */
const RING_CHARS = 24;

/** A ring (or box) of far-apart items is drawn as one big shape over everything between them, so: groups that stack
 * into a clean block (one group per line, no other item inside) get one box; anything else gets one ring (or box) per
 * group. A plain ring round a whole line becomes a box. The red 'warn' pen always stays a ring. Tick and cross are
 * left as they are. */
export function splitRing(p: Prim & { kind: 'circle' }, shape: PageShape): Prim[] {
  const style = p.style ?? 'ring';
  if (style !== 'ring' && style !== 'warn' && style !== 'box') return [p];
  const wide = (items: string[]) => style === 'ring' && items.reduce((n, id) => n + (shape.by.get(id)?.str ?? '').trim().length, 0) > RING_CHARS;
  const out = (items: string[]): Prim => (wide(items) ? { kind: 'circle', items, style: 'box' } : { kind: 'circle', items, ...(p.style ? { style: p.style } : {}) });
  if (p.items.length < 2) return [out(p.items)];
  const groups = lineClusters(p.items, shape.by);
  if (groups.length <= 1) return [out(p.items)];
  const boxes = groups.map((g) => g.map((id) => shape.by.get(id)!.box));
  const oneLineEach = !boxes.some((a, i) => boxes.some((b, j) => j > i && a.some((x) => b.some((y) => sameLine(x, y)))));
  if (style !== 'warn' && oneLineEach) {
    const all = boxes.flat();
    const x0 = Math.min(...all.map((b) => b[0]));
    const y0 = Math.min(...all.map((b) => b[1]));
    const x1 = Math.max(...all.map((b) => b[0] + b[2]));
    const y1 = Math.max(...all.map((b) => b[1] + b[3]));
    const inside = [...shape.by.values()].some((o) => {
      if (p.items.includes(o.id)) return false;
      const cx = o.box[0] + o.box[2] / 2;
      const c = cy(o.box);
      return cx > x0 && cx < x1 && c > y0 && c < y1;
    });
    if (!inside) return [{ kind: 'circle', items: p.items, style: 'box' }];
  }
  return groups.slice(0, MAX_SPLIT).map(out);
}

/** Highlights stay off titles, and off a subheading that is marked along with its body (the body is the point).
 * A page that is nothing but a title keeps it. */
export function dropHeadings(p: Prim & { kind: 'highlight' }, shape: PageShape): Prim | null {
  if (!shape.hasBody) return p;
  const plain = p.items.filter((id) => !shape.title.has(id) && !shape.sub.has(id));
  const items = p.items.filter((id) => !shape.title.has(id) && (plain.length === 0 || !shape.sub.has(id)));
  if (!items.length) return null;
  return items.length === p.items.length ? p : { ...p, items };
}

/** The share of the page (0..1) that the box round these items covers. */
function itemsShare(items: readonly string[], shape: PageShape): number {
  const bs = items.map((id) => shape.by.get(id)?.box).filter((b): b is readonly number[] => !!b);
  if (!bs.length) return 0;
  const w = Math.max(...bs.map((b) => b[0] + b[2])) - Math.min(...bs.map((b) => b[0]));
  const h = Math.max(...bs.map((b) => b[1] + b[3])) - Math.min(...bs.map((b) => b[1]));
  return w * h;
}

/** Too many of the page's items to mean anything (see RING_MAX_ITEMS). */
const mostOfPage = (n: number, shape: PageShape) => shape.by.size >= RING_MIN_PAGE_ITEMS && n > RING_MAX_ITEMS * shape.by.size;

/** A ring that loops most of the page: over AREA_MAX_SHARE of its area or RING_MAX_ITEMS of its items. A loop round
 * the whole page (seen on a knapsack table, 2026-12-15) points at nothing. Ticks and crosses are not rings. */
export function hugeRing(p: Prim, shape: PageShape): boolean {
  if (p.kind === 'circle') {
    if (p.style === 'check' || p.style === 'cross') return false;
    return mostOfPage(p.items.length, shape) || itemsShare(p.items, shape) > AREA_MAX_SHARE;
  }
  if (p.kind === 'area') {
    const [x0, y0, x1, y1] = p.box;
    const inside = [...shape.by.values()].filter((i) => {
      const cx = i.box[0] + i.box[2] / 2;
      const c = cy(i.box);
      return cx >= x0 && cx <= x1 && c >= y0 && c <= y1;
    }).length;
    return (x1 - x0) * (y1 - y0) > AREA_MAX_SHARE || mostOfPage(inside, shape);
  }
  return false;
}

/** The geometry guards for one step's marks, in order: rings that loop most of the page dropped, rings split,
 * headings unmarked, at most two highlights. */
function guard(draw: Prim[], shape: PageShape): Prim[] {
  const out: Prim[] = [];
  let highlights = 0;
  for (const p of draw) {
    if (hugeRing(p, shape)) continue;
    if (p.kind === 'circle') out.push(...splitRing(p, shape).filter((q) => !hugeRing(q, shape)));
    else if (p.kind === 'highlight') {
      const h = dropHeadings(p, shape);
      if (h && highlights < HIGHLIGHTS_PER_STEP) {
        highlights++;
        out.push(h);
      }
    } else out.push(p);
  }
  return out;
}

/** Keeps only what can be drawn honestly: ids that are on the page, points inside page and margin, short text.
 * Fields that do not belong to a primitive's kind are dropped. A step with nothing to say and nothing to draw goes.
 * With the page's items (their boxes), the geometry guards run too: see guard(). With a `scope` (the student looped
 * one part, see focusScope) marks far from that part are dropped as well. */
export function cleanExplanation(raw: unknown, ids: ReadonlySet<string>, page?: readonly ItemBox[], scope?: FocusScope): Explanation {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const shape = page ? pageShape(page.filter((i) => ids.has(i.id))) : null;
  const steps: Step[] = [];
  for (const s of Array.isArray(o.steps) ? o.steps : []) {
    if (steps.length >= LIMITS.steps || !s || typeof s !== 'object') continue;
    const so = s as Record<string, unknown>;
    const say = text(so.say, LIMITS.say);
    let draw = (Array.isArray(so.draw) ? so.draw : []).map((p) => prim(p, ids, scope, shape)).filter((p): p is Prim => !!p);
    if (shape) draw = guard(draw, shape);
    draw = draw.slice(0, LIMITS.prims);
    if (say || draw.length) steps.push({ say, draw });
  }
  return { explanation: capWords(text(o.explanation, 2000), LIMITS.words), steps };
}

/** Written on the sheet beside the page: notes there, tables, graphs. This is where the teaching is. */
export const onTheSheet = (p: Prim) => p.kind === 'table' || p.kind === 'graph' || (p.kind === 'note' && p.at.x > 1);
/** Openers that read the page back instead of teaching it (prompt v3 bans them). */
export const BANNED_OPENERS = /^(let'?s (look|start|take a look)|here (is|are|we have)|finally\b|in this (page|section)|this page)/i;

/** The model's scratch working from a raw reply, for logs and the server-side cache only. Never sent to the reader. */
export const planWork = (raw: unknown): string => text((raw as Record<string, unknown> | null)?.work, 3000);

/** A label: at most 3 words and 24 characters (a grid cell, a node, a box in a flow, a table value). */
const isLabel = (s: string) => s.length <= 24 && s.split(' ').length <= 3;
/**
 * Whether the page holds a figure: a diagram, a grid, a table of values, a row of boxes. Only the text layer is sent,
 * so this reads the figure's labels: 4 or more very short ones (5 characters or less: grid cells, node names, table
 * numbers), or 3 or more labels on one line with gaps between them (a row of boxes, a table row). The running header
 * and footer bands (an item whose middle is in the top or bottom 7% of the page) do not count: page numbers split into short items there.
 */
export function pageHasFigure(items: readonly ItemBox[]): boolean {
  const body = items.filter((i) => cy(i.box) > 0.07 && cy(i.box) < 0.93).map((i) => ({ ...i, s: (i.str ?? '').replace(/\s+/g, ' ').trim() })).filter((i) => i.s);
  if (body.filter((i) => i.s.length <= 5).length >= 4) return true;
  const labels = body.filter((i) => isLabel(i.s));
  for (const a of labels) {
    const row = labels.filter((b) => sameLine(a.box, b.box)).sort((p, q) => p.box[0] - q.box[0]);
    let apart = 1;
    for (let k = 1; k < row.length; k++) if (row[k].box[0] - (row[k - 1].box[0] + row[k - 1].box[2]) > 1.5 * Math.max(row[k].box[3], row[k - 1].box[3])) apart++;
    if (apart >= 3) return true;
  }
  return false;
}

const NUMBER = /^[-+]?\d+(?:\.\d+)?$/;
/** Plain numbers joined by operators, with brackets: "1500 + 3000", "(3 - 2) x 4". A times x needs spaces round it,
 * so hex (0x683) and sizes (10x30) are not sums. */
const SUM = String.raw`\(?\s*-?\d+(?:\.\d+)?(?:\s*\)?\s*(?:[-+*/\u00d7\u2212]|(?<=\s)x(?=\s))\s*\(?\s*-?\d+(?:\.\d+)?)+\s*\)?`;
/** A line that works numbers out: a SUM on one side of '=' that ends there ("= 1500 + 3000 = 4500", "3 - 2 = 1"). A
 * formula with letters in it ("1 / (1 + 2a)", "T(n) = 2T(n/2) + n") is not one. */
const WORKED_LINE = new RegExp(String.raw`=\s*${SUM}(?=\s*(?:[=,;)]|\.(?!\d)|$))|(?:^|[^\w.\])])${SUM}\s*=`);
/**
 * Whether the page holds a worked numeric example: a grid of at least 9 short numbers in at least 3 rows of at least
 * 3 (a DP table, a matrix; an item may hold one number or a run of them), or a line that works numbers out (see
 * WORKED_LINE). The running header and footer bands do not count (page numbers), as in pageHasFigure.
 */
export function pageHasWorking(items: readonly ItemBox[]): boolean {
  const body = items.filter((i) => cy(i.box) > 0.07 && cy(i.box) < 0.93).map((i) => ({ box: i.box, s: (i.str ?? '').replace(/\s+/g, ' ').trim() })).filter((i) => i.s);
  if (body.some((i) => WORKED_LINE.test(i.s))) return true;
  const nums = body.map((i) => ({ box: i.box, n: i.s.split(' ') })).filter((i) => i.n.every((t) => t.length <= 6 && NUMBER.test(t)));
  const lines: { box: readonly number[]; n: number }[][] = [];
  for (const i of nums) {
    const line = lines.find((l) => sameLine(l[0].box, i.box));
    if (line) line.push({ box: i.box, n: i.n.length });
    else lines.push([{ box: i.box, n: i.n.length }]);
  }
  const rows = lines.map((l) => l.reduce((a, b) => a + b.n, 0)).filter((n) => n >= 3);
  return rows.length >= 3 && rows.reduce((a, b) => a + b, 0) >= 9;
}

/** Working with numbers: a digit, an operator (+ - x * / max min) and another digit, or '=' beside a digit. */
const ARITHMETIC = /\d\s*(?:[-+*/\u00d7\u00f7\u2212]|(?<=\s)x(?=\s)|max|min)\s*\(?\s*\d|=\s*\(?\s*-?\d|\d\s*\)?\s*=|\b(?:max|min)\s*\(\s*-?\d/i;
/** Whether a plan works any numbers out where the student sees it: in what it says, a note, a table row or an
 * arrow's label. */
export function planHasArithmetic(ex: Explanation): boolean {
  const texts = ex.steps.flatMap((s) => [s.say, ...s.draw.flatMap((p) =>
    p.kind === 'note' ? [p.text] : p.kind === 'table' ? p.rows.map((r) => r.join(' ; ')) : p.kind === 'arrow' && p.label ? [p.label] : [])]);
  // "0/1" is a name (0/1 knapsack), not a division.
  return texts.some((t) => ARITHMETIC.test(t.replace(/\b0\/1\b/g, '')));
}

/** What is wrong with a cleaned plan, as short codes. 'no_sheet' (nothing written on the sheet), 'needs_sketch'
 * (the page has a figure, see pageHasFigure, and the plan redrew nothing as a graph or table) and 'needs_working'
 * (the page has a worked numeric example, see pageHasWorking, and the plan worked no numbers out) are the ones the job
 * retries, once in total; the rest are signal for the logs and the examples page. `page` is the items the plan is
 * about (the looped ones for a focused question); without it there is no sketch or working check. */
export function planProblems(ex: Explanation, page?: readonly ItemBox[]): string[] {
  const out: string[] = [];
  const all = ex.steps.flatMap((s) => s.draw);
  const sheet = all.filter((p) => onTheSheet(p) || p.kind === 'note').length;
  if (ex.steps.length && sheet === 0) out.push('no_sheet');
  else if (sheet < Math.floor(ex.steps.length / 2)) out.push('few_sheet');
  if (ex.steps.some((s) => BANNED_OPENERS.test(s.say))) out.push('reads_back');
  if (ex.steps.length && all.every((p) => p.kind === 'highlight')) out.push('only_highlights');
  if (page && ex.steps.length && pageHasFigure(page) && !all.some((p) => p.kind === 'graph' || p.kind === 'table')) out.push('needs_sketch');
  if (page && ex.steps.length && pageHasWorking(page) && !planHasArithmetic(ex)) out.push('needs_working');
  return out;
}

/** The problems that earn the one corrective retry. */
export const RETRY_ON = ['no_sheet', 'needs_sketch', 'needs_working'] as const;
/** Of a plan's problems, the ones the retry is for, in RETRY_ON order. Empty: no retry. */
export const retryProblems = (problems: readonly string[]): string[] => RETRY_ON.filter((p) => problems.includes(p));

/** The short correction sent with the one retry of a plan that wrote nothing on the sheet. */
export const NO_SHEET_RETRY =
  'Your last plan only marked the page and wrote nothing on the sheet. Plan it again: write a note, table or graph on the sheet (x from 1.05 to 1.9) at least every two steps, and teach the why, do not read the page back.';

/** The short correction for a page with a figure that the plan never redrew. */
export const SKETCH_RETRY =
  'The page has a diagram, grid or table and your plan redrew none of it. Plan it again: redraw it small on the sheet with a graph (nodes and links, nested sets, a flow) or a table (a grid, values), with the numbers on the page.';

/** The short correction for a page with a worked numeric example (a DP table, a calculation) that the plan copied
 * without working any of it. */
export const WORKING_RETRY =
  'Your plan worked none of the numbers on the page. Plan it again: work one non-trivial cell or result with real numbers: show where it comes from (for a table, the source cells and the rule), in a table or note on the sheet.';

/** The one correction sent with the one retry, for every retry problem the plan has. */
export function retryNote(problems: readonly string[]): string {
  const p = retryProblems(problems);
  return [p.includes('no_sheet') ? NO_SHEET_RETRY : '', p.includes('needs_sketch') ? SKETCH_RETRY : '', p.includes('needs_working') ? WORKING_RETRY : ''].filter(Boolean).join(' ');
}

type RawStep = { say?: unknown; draw?: unknown };
const norm = (s: unknown) => (typeof s === 'string' ? s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() : '');
const sameStep = (a: RawStep, b: RawStep) => (norm(a.say) !== '' && norm(a.say) === norm(b.say)) || JSON.stringify(a.draw ?? null) === JSON.stringify(b.draw ?? null);
export const REDO_SAY = 'Let me redo that more carefully.';

/** Steps were already drawn from a stream that then failed, and a second answer came back. If the second answer
 * starts with the same steps, the drawn ones stay and only the rest are taken from it. If not, the plan starts over
 * with a short spoken "let me redo that" (redo: true, the reader goes back to step 1). With no second answer, the
 * drawn steps are the plan. */
export function resumePlan(sent: readonly RawStep[], retry: { explanation?: unknown; steps?: unknown } | null): { explanation: unknown; steps: RawStep[]; redo: boolean } {
  const next = (retry && Array.isArray(retry.steps) ? retry.steps : []) as RawStep[];
  if (!retry || !next.length) return { explanation: retry?.explanation ?? '', steps: [...sent], redo: false };
  if (!sent.length) return { explanation: retry.explanation, steps: next, redo: false };
  if (next.length >= sent.length && sent.every((s, i) => sameStep(s, next[i]))) {
    return { explanation: retry.explanation, steps: [...sent, ...next.slice(sent.length)], redo: false };
  }
  const [first, ...rest] = next;
  return { explanation: retry.explanation, steps: [{ ...first, say: `${REDO_SAY} ${typeof first.say === 'string' ? first.say : ''}`.trim() }, ...rest], redo: true };
}

/** The page as the model reads it: one line per item, `id [x, y, w, h] text`, boxes to 3 decimals. */
export function itemLines(items: readonly { id: string; str: string; box: readonly number[] }[]): string {
  return items.map((i) => `${i.id} [${i.box.map((n) => Math.round(n * 1000) / 1000).join(', ')}] ${i.str}`).join('\n');
}

// ---- Ask about one part of the page (the lasso). Added later and optional everywhere: a request without `focus` and
// a plan made without one are exactly what they were. The reader sends the loop as a polygon in page coordinates; the
// server works out the words inside it with the same function the reader uses, so the two can never disagree.

/** What the reader sends with `focus`: the loop, the words it caught (ids and their text) and the question. */
export type Focus = { polygon: Pt[]; items: string[]; text: string; question: string };
/** The box around the loop, grown by FOCUS_TOLERANCE, and the ids of every item that touches it. */
export type FocusScope = { area: [number, number, number, number]; near: ReadonlySet<string> };

export const FOCUS_LIMITS = { points: 64, items: 80, text: 1200, question: 300 } as const;
/** How far (a share of the page) a mark may sit outside the loop's box and still count as "on that part". */
export const FOCUS_TOLERANCE = 0.06;

/** Even-odd ray test: a point inside a closed polygon (the last point joins the first). */
export function pointInPolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Area of a polygon (shoelace), in the polygon's own units squared. */
export function polygonArea(poly: readonly Pt[]): number {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += (poly[j].x + poly[i].x) * (poly[j].y - poly[i].y);
  return Math.abs(s) / 2;
}

/** [x0, y0, x1, y1] around the polygon. */
export function polygonBounds(poly: readonly Pt[]): [number, number, number, number] {
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * The items a loop caught: an item counts when its middle is inside the loop, or when more than half of its midline
 * is (7 points across the box at half height). A long line looped for most of its length counts; a line the loop
 * only grazes above or below does not, because a hand-drawn loop wanders through the lines next to the one it holds.
 * Reading order kept.
 */
export function itemsInPolygon<T extends { id: string; box: readonly number[] }>(poly: readonly Pt[], items: readonly T[]): T[] {
  if (poly.length < 3) return [];
  const [bx0, by0, bx1, by1] = polygonBounds(poly);
  return items.filter((it) => {
    const [x, y, w, h] = it.box;
    if (x > bx1 || x + w < bx0 || y > by1 || y + h < by0) return false;
    const my = y + h / 2;
    if (pointInPolygon({ x: x + w / 2, y: my }, poly)) return true;
    let n = 0;
    for (let i = 0; i < 7; i++) if (pointInPolygon({ x: x + (w * (i + 0.5)) / 7, y: my }, poly)) n++;
    return n >= 4;
  });
}

const inArea = (p: Pt, a: readonly number[]) => p.x >= a[0] && p.x <= a[2] && p.y >= a[1] && p.y <= a[3];

/** The part of the page a focused answer must stay on: the loop's box grown by `tol`, and the ids touching it. */
export function focusScope(poly: readonly Pt[], items: readonly { id: string; box: readonly number[] }[], tol = FOCUS_TOLERANCE): FocusScope {
  const [x0, y0, x1, y1] = polygonBounds(poly);
  const area: [number, number, number, number] = [Math.max(0, x0 - tol), Math.max(0, y0 - tol), Math.min(1, x1 + tol), Math.min(1, y1 + tol)];
  const near = new Set(items.filter((i) => i.box[0] <= area[2] && i.box[0] + i.box[2] >= area[0] && i.box[1] <= area[3] && i.box[1] + i.box[3] >= area[1]).map((i) => i.id));
  return { area, near };
}

/**
 * A request's `focus`, checked: 3 to 64 points on the page, item ids that exist, short text and question. Anything
 * else is null (the server answers 400). `undefined` in, `undefined` out: focus is optional.
 */
export function cleanFocus(v: unknown, ids: ReadonlySet<string>): Focus | null | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.polygon) || o.polygon.length < 3 || o.polygon.length > FOCUS_LIMITS.points) return null;
  const polygon: Pt[] = [];
  for (const q of o.polygon) {
    const r = (q && typeof q === 'object' ? q : {}) as Record<string, unknown>;
    if (typeof r.x !== 'number' || typeof r.y !== 'number' || !Number.isFinite(r.x) || !Number.isFinite(r.y)) return null;
    if (r.x < 0 || r.x > 1 || r.y < 0 || r.y > 1) return null;
    polygon.push({ x: r.x, y: r.y });
  }
  const its = o.items === undefined ? [] : o.items;
  if (!Array.isArray(its) || its.length > FOCUS_LIMITS.items || !its.every((i) => typeof i === 'string' && ids.has(i))) return null;
  if (o.text !== undefined && (typeof o.text !== 'string' || o.text.length > FOCUS_LIMITS.text)) return null;
  if (typeof o.question !== 'string' || !o.question.trim() || o.question.length > FOCUS_LIMITS.question) return null;
  return { polygon, items: [...new Set(its as string[])], text: text(o.text, FOCUS_LIMITS.text), question: text(o.question, FOCUS_LIMITS.question) };
}
