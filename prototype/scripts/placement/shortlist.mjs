// BM25 over one subject's topics. Each topic is a tiny document: its name (weighted), its
// hand-made keywords from keywords.json, and its module's name. A page is the query.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { candidatesFor } from './syllabus.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const loadKeywords = (path = join(HERE, 'keywords.json')) => JSON.parse(readFileSync(path, 'utf8'));

const STOP = new Set(['and', 'the', 'of', 'in', 'to', 'for', 'on', 'with', 'is', 'are', 'an', 'at', 'as', 'by', 'it', 'be', 'or', 'we', 'this', 'that', 'from']);
const stem = (w) => (w.length > 3 ? w.replace(/(ing|es|s)$/, '') : w);

/** Words plus adjacent-word pairs ("master_theorem"), so phrases outrank scattered words. */
export function tokens(s) {
  const words = s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ')
    .filter((w) => (w.length > 1 || /\d/.test(w)) && !STOP.has(w)).map(stem);
  const out = [...words];
  for (let i = 0; i + 1 < words.length; i++) out.push(words[i] + '_' + words[i + 1]);
  return out;
}

export const NAME_WEIGHT = 3; // the topic name counts three times in its own document
const K1 = 1.2;
const B = 0.75;

export function buildIndex(subjects, subjectId, keywords = loadKeywords()) {
  const cands = candidatesFor(subjects, subjectId);
  const docs = cands.map((c) => {
    const terms = [];
    for (let i = 0; i < NAME_WEIGHT; i++) terms.push(...tokens(c.topic));
    for (const k of keywords[c.topic] ?? []) terms.push(...tokens(k));
    terms.push(...tokens(c.moduleName));
    const tf = new Map();
    for (const t of terms) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { terms, tf };
  });
  const N = docs.length;
  const avg = docs.reduce((a, d) => a + d.terms.length, 0) / N;
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  return { cands, docs, N, avg, df };
}

/** Raw BM25 score for every topic, in candidate order. */
export function scoreAll(index, text) {
  const q = new Set(tokens(text));
  const s = new Float64Array(index.N);
  for (let i = 0; i < index.N; i++) {
    const d = index.docs[i];
    for (const w of q) {
      const f = d.tf.get(w);
      if (!f) continue;
      const n = index.df.get(w);
      const idf = Math.log(1 + (index.N - n + 0.5) / (n + 0.5));
      s[i] += (idf * f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.terms.length) / index.avg));
    }
  }
  return s;
}

/** Scores scaled so the best topic is 1 (all zeros stay zeros). */
export function normalize(scores) {
  let mx = 0;
  for (const v of scores) if (v > mx) mx = v;
  return Float64Array.from(scores, (v) => (mx > 0 ? v / mx : 0));
}

export function argmax(a) {
  let k = 0;
  for (let i = 1; i < a.length; i++) if (a[i] > a[k]) k = i;
  return k;
}

/** Top-k candidate indices, best first; drops zero scores so an empty page shortlists nothing. */
export function shortlist(scores, k = 6) {
  return [...scores.keys()].filter((i) => scores[i] > 0).sort((a, b) => scores[b] - scores[a]).slice(0, k);
}
