/**
 * What is on screen at a given step. The current step's marks draw in; earlier steps' marks on the page stay,
 * dimmed, so the page builds up like a tutor's annotated copy. Margin things (tables, graphs, arrow labels) belong to
 * the current step only, so the margin never fills up. Pure, for tests.
 */
import type { Explanation, Prim } from './explain-core';

export interface Mark {
  prim: Prim;
  step: number;
  /** Drawn in this step (animated); false = an earlier step's mark, dimmed. */
  current: boolean;
  /** Order within its step, for the stagger. */
  order: number;
}

const inMargin = (p: Prim) => p.kind === 'table' || p.kind === 'graph' || (p.kind === 'note' && p.at.x > 1);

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
