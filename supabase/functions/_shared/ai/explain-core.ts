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

/** Keeps only what can be drawn honestly: ids that are on the page, points inside page and margin, short text.
 * Fields that do not belong to a primitive's kind are dropped. A step with nothing to say and nothing to draw goes. */
export function cleanExplanation(raw: unknown, ids: ReadonlySet<string>): Explanation {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const steps: Step[] = [];
  for (const s of Array.isArray(o.steps) ? o.steps : []) {
    if (steps.length >= LIMITS.steps || !s || typeof s !== 'object') continue;
    const so = s as Record<string, unknown>;
    const say = text(so.say, LIMITS.say);
    const draw = (Array.isArray(so.draw) ? so.draw : []).map((p) => prim(p, ids)).filter((p): p is Prim => !!p).slice(0, LIMITS.prims);
    if (say || draw.length) steps.push({ say, draw });
  }
  return { explanation: capWords(text(o.explanation, 2000), LIMITS.words), steps };
}

/** The page as the model reads it: one line per item, `id [x, y, w, h] text`, boxes to 3 decimals. */
export function itemLines(items: readonly { id: string; str: string; box: readonly number[] }[]): string {
  return items.map((i) => `${i.id} [${i.box.map((n) => Math.round(n * 1000) / 1000).join(', ')}] ${i.str}`).join('\n');
}
