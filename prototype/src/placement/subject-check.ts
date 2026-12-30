// Did the student pick the right subject? Each page votes for the subject whose topics match it best (BM25 over
// that subject's topics, the same index placement uses). When most pages that match anything vote for one other
// subject, the sheet asks "Most pages look like CN, not DAA. Move it to CN?". Cheap: no model, no network.
import { buildIndex, scoreTokens, tokens, type Bm25Index, type Keywords } from './bm25';
import type { Subjects } from './syllabus';

/** A page must score at least this to vote, so a cover or a blank page says nothing. */
export const MIN_VOTE = 1.5;
/** How many voting pages are needed before the sheet says anything. */
export const MIN_PAGES = 3;

export interface SubjectVote {
  /** The subject most pages match, when it is not the one picked. */
  better: string;
  /** Pages that voted for it, and pages that voted at all. */
  votes: number;
  voters: number;
}

/**
 * The subject most pages look like, if it is not `picked` and it wins a clear majority (more than half of the pages
 * that voted, and at least twice the picked subject's votes). Null when the pick looks right or there is too little
 * text to say.
 */
export function betterSubject(texts: string[], subjects: Subjects, picked: string, keywords: Keywords = {}): SubjectVote | null {
  const ids = Object.keys(subjects).filter((id) => subjects[id].modules.some((m) => m.topics.length));
  if (ids.length < 2 || !ids.includes(picked)) return null;
  const idx = new Map<string, Bm25Index>(ids.map((id) => [id, buildIndex(subjects, id, keywords)]));
  const votes = new Map<string, number>();
  let voters = 0;
  for (const t of texts) {
    if (!t.trim()) continue;
    const words = new Set(tokens(t));
    let best = '';
    let top = MIN_VOTE;
    for (const id of ids) {
      const s = scoreTokens(idx.get(id)!, words);
      const m = s.length ? Math.max(...s) : 0;
      if (m > top) (top = m), (best = id);
    }
    if (!best) continue;
    voters++;
    votes.set(best, (votes.get(best) ?? 0) + 1);
  }
  if (voters < MIN_PAGES) return null;
  let better = '';
  let n = 0;
  for (const [id, v] of votes) if (id !== picked && v > n) (better = id), (n = v);
  const mine = votes.get(picked) ?? 0;
  return better && n * 2 > voters && n >= mine * 2 ? { better, votes: n, voters } : null;
}

/**
 * The real syllabus reads topic names for the class's own stage only, so a subject from another stage arrives with
 * bare modules. Give each such module its own name as its one topic, so those subjects can still win a vote (an S5
 * file shared into an S6 class). Modules that have topics are left as they are.
 */
export function withModuleNames(subjects: Subjects): Subjects {
  const out: Subjects = {};
  for (const [id, s] of Object.entries(subjects)) {
    out[id] = { ...s, modules: s.modules.map((m) => (m.topics.length ? m : { ...m, topics: [m.name] })) };
  }
  return out;
}
