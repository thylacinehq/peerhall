// BM25 over one subject's topics. Each topic is a tiny document: its name (weighted), its
// hand-made keywords from keywords.json, and its module's name. A page is the query.
import { candidatesFor, type Candidate, type Subjects } from './syllabus.ts';

export type Keywords = Record<string, string[] | string>;

const STOP = new Set(['and', 'the', 'of', 'in', 'to', 'for', 'on', 'with', 'is', 'are', 'an', 'at', 'as', 'by', 'it', 'be', 'or', 'we', 'this', 'that', 'from']);
const stem = (w: string) => (w.length > 3 ? w.replace(/(ing|es|s)$/, '') : w);

/** Words plus adjacent-word pairs ("master_theorem"), so phrases outrank scattered words. */
export function tokens(s: string): string[] {
  const words = s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ')
    .filter((w) => (w.length > 1 || /\d/.test(w)) && !STOP.has(w)).map(stem);
  const out = [...words];
  for (let i = 0; i + 1 < words.length; i++) out.push(words[i] + '_' + words[i + 1]);
  return out;
}

export const NAME_WEIGHT = 3; // the topic name counts three times in its own document
const K1 = 1.2;
const B = 0.75;

export interface Doc { terms: string[]; tf: Map<string, number> }
export interface Bm25Index { cands: Candidate[]; docs: Doc[]; N: number; avg: number; df: Map<string, number> }

export function buildIndex(subjects: Subjects, subjectId: string, keywords: Keywords = {}): Bm25Index {
  const cands = candidatesFor(subjects, subjectId);
  const docs = cands.map((c) => {
    const terms: string[] = [];
    for (let i = 0; i < NAME_WEIGHT; i++) terms.push(...tokens(c.topic));
    const kw = keywords[c.topic];
    for (const k of Array.isArray(kw) ? kw : []) terms.push(...tokens(k));
    terms.push(...tokens(c.moduleName));
    const tf = new Map<string, number>();
    for (const t of terms) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { terms, tf };
  });
  const N = docs.length;
  const avg = docs.reduce((a, d) => a + d.terms.length, 0) / N;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  return { cands, docs, N, avg, df };
}

/** Raw BM25 score for every topic, in candidate order. */
export const scoreAll = (index: Bm25Index, text: string): Float64Array => scoreTokens(index, new Set(tokens(text)));

/** The same scores for a page already split into tokens, so one page can be scored against several indexes. */
export function scoreTokens(index: Bm25Index, page: Set<string>): Float64Array {
  // Only words some topic uses can score, so the rest go before the topic loop.
  const q = [...page].filter((w) => index.df.has(w));
  const s = new Float64Array(index.N);
  for (let i = 0; i < index.N; i++) {
    const d = index.docs[i];
    for (const w of q) {
      const f = d.tf.get(w);
      if (!f) continue;
      const n = index.df.get(w) as number;
      const idf = Math.log(1 + (index.N - n + 0.5) / (n + 0.5));
      s[i] += (idf * f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.terms.length) / index.avg));
    }
  }
  return s;
}

/** Scores scaled so the best topic is 1 (all zeros stay zeros). */
export function normalize(scores: ArrayLike<number>): Float64Array {
  let mx = 0;
  for (let i = 0; i < scores.length; i++) if (scores[i] > mx) mx = scores[i];
  return Float64Array.from(scores as ArrayLike<number>, (v) => (mx > 0 ? v / mx : 0));
}

export function argmax(a: ArrayLike<number>): number {
  let k = 0;
  for (let i = 1; i < a.length; i++) if (a[i] > a[k]) k = i;
  return k;
}

/** Top-k candidate indices, best first; drops zero scores so an empty page shortlists nothing. */
export function shortlist(scores: ArrayLike<number>, k = 6): number[] {
  return Array.from({ length: scores.length }, (_, i) => i).filter((i) => scores[i] > 0).sort((a, b) => scores[b] - scores[a]).slice(0, k);
}
