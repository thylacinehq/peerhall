// The whole placement pipeline for one document: shortlist -> LLM -> Viterbi -> confidence.
import { buildIndex, scoreAll, normalize, argmax, shortlist } from './shortlist.mjs';
import { smoothPlacements, DEFAULTS } from './smooth.mjs';
import { confidence } from './confidence.mjs';

export const SHORTLIST_K = 6;

/** Stage 1 and the LLM jobs, split out so --dry-run can stop before calling any provider. */
export function prepare(pages, index, k = SHORTLIST_K) {
  const rows = pages.map((p) => {
    const raw = p.needsVision ? new Float64Array(index.N) : scoreAll(index, p.text);
    return { ...p, raw, norm: normalize(raw), short: p.needsVision ? [] : shortlist(raw, k) };
  });
  const jobs = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => !r.needsVision && r.short.length > 0)
    .map(({ r, i }) => ({
      page: r.page,
      window: [i > 0 ? rows[i - 1].text : null, r.text, i + 1 < rows.length ? rows[i + 1].text : null],
      candidates: r.short,
    }));
  return { rows, jobs };
}

const asPick = (cands, k) => (k == null || k < 0 || k >= cands.length ? null : { topic: cands[k].topic, module: cands[k].module, moduleId: cands[k].moduleId });

/**
 * @param pages [{page, text, needsVision}]
 * @returns per page: { page, needsVision, bm25, llm, smooth, module, topic, confidence, reasons }
 */
export async function placePages(pages, { subjects, subjectId, provider, opts = {}, keywords }) {
  const index = buildIndex(subjects, subjectId, keywords);
  const { rows, jobs } = prepare(pages, index, opts.k ?? SHORTLIST_K);
  const answers = jobs.length ? await provider.classify(jobs, index) : new Map();
  const N = index.N;
  const moduleIds = index.cands.map((c) => c.moduleId);

  const sm = smoothPlacements(
    rows.map((r) => ({ norm: r.norm, noText: r.needsVision, llm: provider.independent ? answers.get(r.page) : undefined })),
    moduleIds,
    opts,
  );

  const smoothPicks = sm.map((s) => (s === N ? null : asPick(index.cands, s)));
  return rows.map((r, i) => {
    const bm25 = r.short.length ? asPick(index.cands, argmax(r.raw)) : null;
    const llmAns = provider.independent ? answers.get(r.page) : undefined;
    const llm = llmAns === undefined || llmAns === -1 ? null : asPick(index.cands, llmAns);
    const smooth = smoothPicks[i];
    const conf = confidence({
      bm25, llm, smooth,
      prev: i > 0 ? smoothPicks[i - 1] : null,
      next: i + 1 < rows.length ? smoothPicks[i + 1] : null,
      hasLlm: provider.independent && llmAns !== undefined,
      noText: r.needsVision,
    });
    return {
      page: r.page,
      needs_vision: r.needsVision,
      module: smooth?.module ?? null,
      topic: smooth?.topic ?? null,
      confidence: conf.level,
      reasons: conf.reasons,
      bm25: bm25 && { module: bm25.module, topic: bm25.topic },
      llm: llm && { module: llm.module, topic: llm.topic },
    };
  });
}

export { DEFAULTS };
