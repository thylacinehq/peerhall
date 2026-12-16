import type { PageTag } from './data';

/** One row of the reader's "Where these pages go" list: neighbouring tags that land on the same topic. */
export interface PageRun {
  /** The tags in this row, in page order. The first one is where a tap goes. */
  tags: PageTag[];
  nodeId: string;
  topic?: string;
}

/**
 * Folds neighbouring tags with the same module and topic into one row (issues #4, #5). Only neighbours in the list
 * fold: a topic that comes back after another one stays its own row, so the list still reads in page order.
 * `topicOf` is the topic as shown, so a hand fix that makes two neighbours match folds them too.
 */
export function pageRuns(tags: PageTag[], topicOf: (t: PageTag) => string | undefined = (t) => t.topic): PageRun[] {
  const runs: PageRun[] = [];
  for (const t of tags) {
    const topic = topicOf(t);
    const last = runs[runs.length - 1];
    if (last && last.nodeId === t.nodeId && last.topic === topic) last.tags.push(t);
    else runs.push({ tags: [t], nodeId: t.nodeId, topic });
  }
  return runs;
}

/** "p 1-2, 4-5": the row's page ranges, with touching ranges joined ("p 1-2" + "p 3" reads "p 1-3"). */
export function runPagesText(run: PageRun): string {
  const spans: [number, number][] = [];
  for (const t of run.tags) {
    const last = spans[spans.length - 1];
    if (last && t.from <= last[1] + 1) last[1] = Math.max(last[1], t.to);
    else spans.push([t.from, t.to]);
  }
  return `p ${spans.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ')}`;
}

/** The row holding `page`, or -1. */
export const runAt = (runs: PageRun[], page: number) => runs.findIndex((r) => r.tags.some((t) => page >= t.from && page <= t.to));
