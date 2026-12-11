// Confidence comes from AGREEMENT between independent signals, never from a model's own score.
// Signals: BM25's top pick, the LLM's pick (only when the provider is independent of BM25),
// and the Viterbi-smoothed answer, which also folds in the neighbouring pages.

export interface Pick { topic: string | null; module: string | null; moduleId?: string }
export type Level = 'high' | 'medium' | 'low';

export interface ConfidenceInput {
  /** BM25 top-1 (null if nothing matched). */
  bm25: Pick | null;
  /** The LLM's pick, or null (no independent answer, or it said none). */
  llm?: Pick | null;
  /** Smoothed pick; module/topic null for none. */
  smooth: Pick | null;
  /** Smoothed picks of the neighbouring pages (null at the edges). */
  prev?: Pick | null;
  next?: Pick | null;
  /** True when llm signals are independent of BM25. */
  hasLlm?: boolean;
  /** Page has no text layer. */
  noText?: boolean;
}

export function confidence({ bm25, llm, smooth, prev, next, hasLlm, noText }: ConfidenceInput): { level: Level; reasons: string[] } {
  const reasons: string[] = [];
  if (noText) return { level: 'low', reasons: ['no text layer: needs vision'] };
  if (!smooth || smooth.module == null) return { level: 'low', reasons: ['placed off-syllabus'] };

  const bm25Topic = !!bm25 && bm25.topic === smooth.topic;
  const bm25Module = !!bm25 && bm25.module === smooth.module;
  const llmTopic = !!hasLlm && !!llm && llm.topic === smooth.topic;
  const llmModule = !!hasLlm && !!llm && llm.module === smooth.module;
  const nbrs = [prev, next].filter((n): n is Pick => !!n);
  const nbrSameModule = nbrs.filter((n) => n.module === smooth.module).length;
  const isolated = nbrs.length > 0 && nbrSameModule === 0;

  if (bm25Topic) reasons.push('bm25 agrees on topic'); else if (bm25Module) reasons.push('bm25 agrees on module only'); else reasons.push('bm25 disagrees');
  if (hasLlm) reasons.push(llmTopic ? 'llm agrees on topic' : llmModule ? 'llm agrees on module only' : 'llm disagrees');
  reasons.push(nbrs.length === 0 ? 'no neighbours' : nbrSameModule === nbrs.length ? 'neighbours in same module' : isolated ? 'neighbours in other module' : 'one neighbour in other module');

  let level: Level;
  if (hasLlm) {
    if (bm25Topic && llmTopic && !isolated) level = 'high';
    else if ((bm25Module || llmModule) && !isolated) level = 'medium';
    else if (bm25Module && llmModule) level = 'medium';
    else level = 'low';
  } else {
    // Without an independent classifier, agreement is weaker evidence: never above medium
    // unless BM25 and the smoothed path agree on the topic AND both neighbours sit in the module.
    if (bm25Topic && nbrs.length > 0 && nbrSameModule === nbrs.length) level = 'high';
    else if (bm25Module && !isolated) level = 'medium';
    else level = 'low';
  }
  return { level, reasons };
}
