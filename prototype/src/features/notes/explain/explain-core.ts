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

function prim(v: unknown, ids: ReadonlySet<string>): Prim | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  switch (o.kind) {
    case 'highlight':
    case 'circle': {
      const items = [...new Set((Array.isArray(o.items) ? o.items : []).filter((i): i is string => typeof i === 'string' && ids.has(i)))].slice(0, LIMITS.items);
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
      if (typeof o.fromItem !== 'string' || !ids.has(o.fromItem) || !to) return null;
      const label = text(o.label, LIMITS.label);
      return { kind: 'arrow', fromItem: o.fromItem, to, ...(label ? { label } : {}) };
    }
    case 'note': {
      const at = pt(o.at);
      const t = text(o.text, LIMITS.note);
      return at && t ? { kind: 'note', at, text: t } : null;
    }
    case 'table': {
      const rows = (Array.isArray(o.rows) ? o.rows : [])
        .filter(Array.isArray)
        .slice(0, LIMITS.rows)
        .map((r) => (r as unknown[]).slice(0, LIMITS.cols).map((c) => text(typeof c === 'number' ? String(c) : c, LIMITS.cell)))
        .filter((r) => r.some(Boolean));
      if (!rows.length) return null;
      const at = pt(o.at);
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
      const at = pt(o.at);
      return { kind: 'graph', ...(at ? { at } : {}), nodes, edges };
    }
    default:
      return null;
  }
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

/** The geometry guards for one step's marks, in order: rings split, headings unmarked, at most two highlights. */
function guard(draw: Prim[], shape: PageShape): Prim[] {
  const out: Prim[] = [];
  let highlights = 0;
  for (const p of draw) {
    if (p.kind === 'circle') out.push(...splitRing(p, shape));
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
 * With the page's items (their boxes), the geometry guards run too: see guard(). */
export function cleanExplanation(raw: unknown, ids: ReadonlySet<string>, page?: readonly ItemBox[]): Explanation {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const shape = page ? pageShape(page.filter((i) => ids.has(i.id))) : null;
  const steps: Step[] = [];
  for (const s of Array.isArray(o.steps) ? o.steps : []) {
    if (steps.length >= LIMITS.steps || !s || typeof s !== 'object') continue;
    const so = s as Record<string, unknown>;
    const say = text(so.say, LIMITS.say);
    let draw = (Array.isArray(so.draw) ? so.draw : []).map((p) => prim(p, ids)).filter((p): p is Prim => !!p);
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

/** What is wrong with a cleaned plan, as short codes. 'no_sheet' (nothing written on the sheet) is the one the job
 * retries once; the rest are signal for the logs and the examples page. */
export function planProblems(ex: Explanation): string[] {
  const out: string[] = [];
  const all = ex.steps.flatMap((s) => s.draw);
  const sheet = all.filter((p) => onTheSheet(p) || p.kind === 'note').length;
  if (ex.steps.length && sheet === 0) out.push('no_sheet');
  else if (sheet < Math.floor(ex.steps.length / 2)) out.push('few_sheet');
  if (ex.steps.some((s) => BANNED_OPENERS.test(s.say))) out.push('reads_back');
  if (ex.steps.length && all.every((p) => p.kind === 'highlight')) out.push('only_highlights');
  return out;
}

/** The short correction sent with the one retry of a plan that wrote nothing on the sheet. */
export const NO_SHEET_RETRY =
  'Your last plan only marked the page and wrote nothing on the sheet. Plan it again: write a note, table or graph on the sheet (x from 1.05 to 1.9) at least every two steps, and teach the why, do not read the page back.';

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
