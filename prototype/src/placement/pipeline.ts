// The whole placement pipeline for one document: shortlist -> LLM -> Viterbi -> confidence.
// Pure functions, no I/O: the browser worker and the Node scripts call exactly this.
import { buildIndex, scoreAll, normalize, argmax, shortlist, type Bm25Index, type Keywords } from './bm25.ts';
import { smoothPlacements, DEFAULTS, type SmoothOpts } from './smooth.ts';
import { confidence, type Level, type Pick } from './confidence.ts';
import type { Candidate, Subjects } from './syllabus.ts';

export const SHORTLIST_K = 6;

export interface PageIn { page: number; text: string; needsVision: boolean }
export interface Job { page: number; window: (string | null)[]; candidates: number[] }
export interface Provider {
  name: string;
  independent: boolean;
  classify(jobs: Job[], index: Bm25Index): Promise<Map<number, number>>;
}
/** Placement with no LLM: BM25 and smoothing only. What the browser uses. */
export const noProvider: Provider = { name: 'bm25', independent: false, classify: async () => new Map() };

export interface PagePlacement {
  page: number;
  needs_vision: boolean;
  module: string | null;
  topic: string | null;
  confidence: Level;
  reasons: string[];
  bm25: { module: string | null; topic: string | null } | null;
  llm: { module: string | null; topic: string | null } | null;
}

/** Stage 1 and the LLM jobs, split out so --dry-run can stop before calling any provider. */
export function prepare(pages: PageIn[], index: Bm25Index, k = SHORTLIST_K) {
  const rows = pages.map((p) => {
    const raw = p.needsVision ? new Float64Array(index.N) : scoreAll(index, p.text);
    return { ...p, raw, norm: normalize(raw), short: p.needsVision ? [] : shortlist(raw, k) };
  });
  const jobs: Job[] = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => !r.needsVision && r.short.length > 0)
    .map(({ r, i }) => ({
      page: r.page,
      window: [i > 0 ? rows[i - 1].text : null, r.text, i + 1 < rows.length ? rows[i + 1].text : null],
      candidates: r.short,
    }));
  return { rows, jobs };
}

const asPick = (cands: Candidate[], k: number | undefined | null): Pick | null =>
  k == null || k < 0 || k >= cands.length ? null : { topic: cands[k].topic, module: cands[k].module, moduleId: cands[k].moduleId };

export interface PlaceArgs {
  subjects: Subjects;
  subjectId: string;
  provider: Provider;
  opts?: SmoothOpts & { k?: number };
  keywords?: Keywords;
}

/** One entry per page: { page, needs_vision, module, topic, confidence, reasons, bm25, llm }. */
export async function placePages(pages: PageIn[], { subjects, subjectId, provider, opts = {}, keywords }: PlaceArgs): Promise<PagePlacement[]> {
  const index = buildIndex(subjects, subjectId, keywords);
  const { rows, jobs } = prepare(pages, index, opts.k ?? SHORTLIST_K);
  const answers = jobs.length ? await provider.classify(jobs, index) : new Map<number, number>();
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
