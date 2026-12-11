// Viterbi over the page sequence. Notes stay in one module for many pages and switch rarely,
// so a lone page whose own evidence disagrees with both neighbours gets pulled back.

export const DEFAULTS = { penTopic: 0.35, penModule: 1.0, noneEmission: 0.15, llmBoost: 1.0 };
export type SmoothOpts = Partial<typeof DEFAULTS>;

/**
 * Generic max-sum Viterbi. emissions[t][k] is the score of state k on page t (higher is better);
 * cost(i, j) is what moving from state i to state j costs (0 when i === j).
 * Returns the best state path.
 */
export function viterbi(emissions: number[][], cost: (i: number, j: number) => number): number[] {
  const T = emissions.length;
  if (T === 0) return [];
  const N = emissions[0].length;
  let prev = Array.from(emissions[0]);
  const back: number[][] = [];
  for (let t = 1; t < T; t++) {
    const cur = new Array<number>(N);
    const bp = new Array<number>(N);
    for (let j = 0; j < N; j++) {
      let best = -Infinity, arg = 0;
      for (let i = 0; i < N; i++) {
        const v = prev[i] - cost(i, j);
        if (v > best) { best = v; arg = i; }
      }
      cur[j] = best + emissions[t][j];
      bp[j] = arg;
    }
    back.push(bp);
    prev = cur;
  }
  let k = 0;
  for (let j = 1; j < N; j++) if (prev[j] > prev[k]) k = j;
  const path = new Array<number>(T);
  for (let t = T - 1; t >= 0; t--) {
    path[t] = k;
    if (t > 0) k = back[t - 1][k];
  }
  return path;
}

/** Transition cost with two levels: switching topic inside a module is cheap, switching module is dear. */
export function twoLevelCost(moduleOf: string[], penTopic: number, penModule: number) {
  return (i: number, j: number) => {
    if (i === j) return 0;
    return moduleOf[i] !== undefined && moduleOf[i] === moduleOf[j] ? penTopic : penModule;
  };
}

export interface SmoothPage {
  /** BM25 scaled to max 1. */
  norm: ArrayLike<number>;
  /** Topic index the classifier picked, -1 for "none", null/undefined for no answer. */
  llm?: number | null;
  noText?: boolean;
}

/**
 * Build per-page emissions and run Viterbi.
 *  moduleIds: module id per topic index. State N (= moduleIds.length) is "none / off-syllabus".
 * Returns state index per page (N means none).
 */
export function smoothPlacements(pages: SmoothPage[], moduleIds: string[], opts: SmoothOpts = {}): number[] {
  const o = { ...DEFAULTS, ...opts };
  const N = moduleIds.length;
  const moduleOf = [...moduleIds, '__none__'];
  const emissions = pages.map((p) => {
    const e = new Array<number>(N + 1).fill(0);
    if (p.noText) return e; // no evidence: let the neighbours decide
    for (let k = 0; k < N; k++) e[k] = p.norm[k] + (p.llm === k ? o.llmBoost : 0);
    e[N] = o.noneEmission + (p.llm === -1 ? o.llmBoost : 0);
    return e;
  });
  return viterbi(emissions, twoLevelCost(moduleOf, o.penTopic, o.penModule));
}
