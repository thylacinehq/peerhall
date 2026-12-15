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
export type HighlightStyle = (typeof HIGHLIGHT_STYLES)[number];
export type CircleStyle = (typeof CIRCLE_STYLES)[number];
export type Prim =
  | { kind: 'highlight'; items: string[]; style?: HighlightStyle }
  | { kind: 'circle'; items: string[]; style?: CircleStyle }
  | { kind: 'arrow'; fromItem: string; to: Pt; label?: string }
  | { kind: 'note'; at: Pt; text: string }
  | { kind: 'table'; at?: Pt; rows: string[][] }
  | { kind: 'graph'; at?: Pt; nodes: { id: string; label: string }[]; edges: [string, string, string?][] };
export type Step = { say: string; draw: Prim[] };
export type Explanation = { explanation: string; steps: Step[] };

export const LIMITS = {
  words: 120, steps: 6, prims: 8, items: 12, say: 300, label: 60, note: 80, rows: 6, cols: 4, cell: 40,
  nodes: 10, edges: 16, nodeLabel: 24,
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
 * fields count, and the cleaner keeps only those. */
export const EXPLAIN_SCHEMA: S = {
  type: 'object', required: ['explanation', 'steps'], additionalProperties: false,
  properties: {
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
                kind: { type: 'string', enum: ['highlight', 'circle', 'arrow', 'note', 'table', 'graph'] },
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
              },
            },
          },
        },
      },
    },
  },
};

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
function pt(v: unknown): Pt | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const x = num(o.x, 0, 2);
  const y = num(o.y, 0, 1);
  return x === null || y === null ? null : { x, y };
}

/** At most `n` words; a cut ends with an ellipsis. */
export function capWords(s: string, n: number): string {
  const w = s.split(' ').filter(Boolean);
  return w.length <= n ? w.join(' ') : `${w.slice(0, n).join(' ')}…`;
}

function prim(v: unknown, ids: ReadonlySet<string>, scope?: FocusScope): Prim | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  // A question about one part of the page: marks stay on that part (ids near it, page points inside its box). The
  // margin (x above 1) is always allowed: tables, graphs and arrow labels live there.
  const nearId = (i: string) => ids.has(i) && (!scope || scope.near.has(i));
  const onPart = (p: Pt) => !scope || p.x > 1 || inArea(p, scope.area);
  switch (o.kind) {
    case 'highlight':
    case 'circle': {
      const items = [...new Set((Array.isArray(o.items) ? o.items : []).filter((i): i is string => typeof i === 'string' && nearId(i)))].slice(0, LIMITS.items);
      if (!items.length) return null;
      // A style that belongs to the other kind (or to nothing) is dropped, not guessed at.
      const styles: readonly string[] = o.kind === 'highlight' ? HIGHLIGHT_STYLES : CIRCLE_STYLES;
      const style = typeof o.style === 'string' && styles.includes(o.style) ? o.style : null;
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
      const rows = (Array.isArray(o.rows) ? o.rows : [])
        .filter(Array.isArray)
        .slice(0, LIMITS.rows)
        .map((r) => (r as unknown[]).slice(0, LIMITS.cols).map((c) => text(typeof c === 'number' ? String(c) : c, LIMITS.cell)))
        .filter((r) => r.some(Boolean));
      if (!rows.length) return null;
      const at0 = pt(o.at);
      const at = at0 && onPart(at0) ? at0 : null;
      return { kind: 'table', ...(at ? { at } : {}), rows };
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
    default:
      return null;
  }
}

/** Keeps only what can be drawn honestly: ids that are on the page, points inside page and margin, short text.
 * Fields that do not belong to a primitive's kind are dropped. A step with nothing to say and nothing to draw goes.
 * With a `scope` (the student looped one part, see focusScope) marks far from that part are dropped as well. */
export function cleanExplanation(raw: unknown, ids: ReadonlySet<string>, scope?: FocusScope): Explanation {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const steps: Step[] = [];
  for (const s of Array.isArray(o.steps) ? o.steps : []) {
    if (steps.length >= LIMITS.steps || !s || typeof s !== 'object') continue;
    const so = s as Record<string, unknown>;
    const say = text(so.say, LIMITS.say);
    const draw = (Array.isArray(so.draw) ? so.draw : []).map((p) => prim(p, ids, scope)).filter((p): p is Prim => !!p).slice(0, LIMITS.prims);
    if (say || draw.length) steps.push({ say, draw });
  }
  return { explanation: capWords(text(o.explanation, 2000), LIMITS.words), steps };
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
