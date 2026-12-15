/**
 * What is on screen at a given step. The current step's marks draw in; earlier steps' marks on the page stay,
 * dimmed, so the page builds up like a tutor's annotated copy. In the pen look the margin things (tables, graphs,
 * arrow labels) stay too, stacked on the notebook sheet (ink/plan.ts); the classic look shows the current step's
 * only (marginPrims). Pure, for tests.
 */
import type { Explanation, Prim } from './explain-core';
import { itemRect, placePt, type Rect } from './geometry';
import type { Box, PageItem } from './page-items';

export interface Mark {
  prim: Prim;
  step: number;
  /** Drawn in this step (animated); false = an earlier step's mark, dimmed. */
  current: boolean;
  /** Order within its step, for the stagger. */
  order: number;
}

/** Drawn on the notebook sheet only, never on the page. */
export const inMargin = (p: Prim) => p.kind === 'table' || p.kind === 'graph' || (p.kind === 'note' && p.at.x > 1);
/** Gets a block on the sheet: margin things, and the label of an arrow. */
export const onSheet = (p: Prim) => inMargin(p) || (p.kind === 'arrow' && !!p.label);

/** The text boxes a step marks (step -1: every step), on `page`: what the page scrolls into view, and what lights up
 * when a note of that step on the sheet is hovered. */
export function stepRects(ex: Explanation, step: number, items: ReadonlyMap<string, PageItem>, page: Rect, quarter: number): Rect[] {
  const rs: Rect[] = [];
  const box = (id: string) => {
    const it = items.get(id);
    if (it) rs.push(itemRect(it.box, page, quarter));
  };
  ex.steps.forEach((s, i) => {
    if (step >= 0 && i !== step) return;
    for (const p of s.draw) {
      if (p.kind === 'highlight' || p.kind === 'circle') p.items.forEach(box);
      else if (p.kind === 'arrow') box(p.fromItem);
      else if (p.kind === 'area') rs.push(itemRect(areaToBox(p.box), page, quarter));
      else if (p.kind === 'note' && p.at.x <= 1) {
        const at = placePt(p.at, page, null, quarter);
        rs.push({ x: at.x, y: at.y - 18, w: 1, h: 24 });
      }
    }
  });
  return rs;
}

/** An area mark's [x0, y0, x1, y1] as an item box [x, y, w, h]. */
export const areaToBox = (b: readonly number[]): Box => [b[0], b[1], b[2] - b[0], b[3] - b[1]];

/** What a sheet block says, as text: its real equivalent for screen readers and for "Save to my notes". */
export function blockText(p: Prim): string {
  switch (p.kind) {
    case 'table': {
      const rows = p.rows.map((r) => r.join(', ')).join('; ');
      // Where each worked cell comes from, in words.
      const to = [...new Set((p.arrows ?? []).map((a) => `${a[2]},${a[3]}`))];
      const from = to.map((k) => {
        const [i, j] = k.split(',').map(Number);
        const src = (p.arrows ?? []).filter((a) => a[2] === i && a[3] === j).map((a) => p.rows[a[0]][a[1]]);
        return `${p.rows[i][j]} comes from ${src.join(' and ')}`;
      });
      return from.length ? `${rows}. ${from.join('. ')}.` : rows;
    }
    case 'graph': {
      const edges = p.edges.map((e) => `${labelOf(p, e[0])} to ${labelOf(p, e[1])}${e[2] ? `, weight ${e[2]}` : ''}`);
      return `A graph with ${p.nodes.map((n) => n.label).join(', ')}. Edges: ${edges.join('; ')}.`;
    }
    case 'note':
      return p.text;
    case 'arrow':
      return p.label ?? '';
    default:
      return '';
  }
}
const labelOf = (p: Extract<Prim, { kind: 'graph' }>, id: string) => p.nodes.find((n) => n.id === id)?.label ?? id;

/** The words a step marks first, quoted briefly, for the spoken caption: `Marked: "Dijkstra".` */
export function markedLine(ex: Explanation, step: number, strOf: (id: string) => string | undefined, max = 60): string {
  for (const p of ex.steps[step]?.draw ?? []) {
    const ids = p.kind === 'highlight' || p.kind === 'circle' ? p.items : p.kind === 'arrow' ? [p.fromItem] : [];
    const text = ids.map(strOf).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    return `Marked: "${text.length > max ? `${text.slice(0, max - 3).trimEnd()}...` : text}".`;
  }
  return '';
}

/** Page marks up to and including `step` (arrows count as page marks: they start on the page). */
export function pageMarks(ex: Explanation, step: number): Mark[] {
  const out: Mark[] = [];
  ex.steps.forEach((s, i) => {
    if (i > step) return;
    s.draw.forEach((prim, order) => {
      if (inMargin(prim)) return;
      // An earlier step's arrow into the margin would point at a label that is gone.
      if (i < step && prim.kind === 'arrow' && prim.to.x > 1) return;
      out.push({ prim, step: i, current: i === step, order });
    });
  });
  return out;
}

/** The current step's margin blocks, in the order the model gave them. */
export function marginPrims(ex: Explanation, step: number): Prim[] {
  return (ex.steps[step]?.draw ?? []).filter((p) => inMargin(p) || (p.kind === 'arrow' && !!p.label));
}

export interface Block {
  /** Where it wants its middle (px, stage coordinates). */
  want: number;
  h: number;
}

/** Stacks blocks in a column between top and bottom: each as near its wanted spot as the ones above allow, then the
 * whole stack is pushed up if it runs off the bottom. Returns each block's top. */
export function stackLane(blocks: readonly Block[], top: number, bottom: number, gap = 8): number[] {
  const order = blocks.map((_, i) => i).sort((a, b) => blocks[a].want - blocks[b].want);
  const tops = new Array<number>(blocks.length).fill(top);
  let next = top;
  for (const i of order) {
    const t = Math.max(next, blocks[i].want - blocks[i].h / 2);
    tops[i] = t;
    next = t + blocks[i].h + gap;
  }
  const over = next - gap - bottom;
  if (over > 0) {
    let floor = top;
    for (const i of order) {
      tops[i] = Math.max(floor, tops[i] - over);
      floor = tops[i] + blocks[i].h + gap;
    }
  }
  return tops;
}

/** Rough height of a margin block before it is drawn, so arrows can aim at it in the same frame. */
export function blockHeight(p: Prim, laneW: number): number {
  switch (p.kind) {
    case 'table':
      return 12 + p.rows.length * 26;
    case 'graph':
      return 136;
    case 'note':
      return 18 + Math.ceil((p.text.length * 7.4) / Math.max(120, laneW - 24)) * 20;
    case 'arrow':
      return 16 + Math.ceil(((p.label ?? '').length * 7.4) / Math.max(120, laneW - 40)) * 19;
    default:
      return 0;
  }
}

/** At most this many marks are drawn in one step: a teacher makes one point at a time. */
export const MARKS_PER_STEP = 3;

/**
 * Splits a step with more than three marks into steps of three, in order. The later parts say nothing new: the
 * caption stays the step's line (see sayFor) and the voice does not repeat it.
 */
export function paceSteps(ex: Explanation, max = MARKS_PER_STEP): Explanation {
  const steps: Explanation['steps'] = [];
  for (const s of ex.steps) {
    if (s.draw.length <= max) {
      steps.push(s);
      continue;
    }
    for (let i = 0; i < s.draw.length; i += max) steps.push({ say: i ? '' : s.say, draw: s.draw.slice(i, i + max) });
  }
  return { ...ex, steps };
}

/** The line shown and spoken for a step: its own, or (a continuation) the last one before it. */
export function sayFor(ex: Explanation, step: number): { text: string; fresh: boolean } {
  for (let i = Math.min(step, ex.steps.length - 1); i >= 0; i--) if (ex.steps[i].say) return { text: ex.steps[i].say, fresh: i === step };
  return { text: '', fresh: false };
}
