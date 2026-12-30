import MiniSearch, { type SearchResult } from 'minisearch';
import pageText from './page-text.json';
import { files, pageTags, HOME_COLLEGE, type Circle } from './seed-notes';
import { marksPart, pastQuestions } from './seed-pyq';
import { channels, knowledge, messages, nodes, people } from './seed';
import type { ID, Resource } from './types';
import type { LocalFile } from './local-db';
import type { ServerHit } from './api/types';
import { REAL } from './mode';
import { realClass } from './real-boot';

/**
 * L4 search. One record per PDF page (so a hit opens on that page), plus past exam questions,
 * kept answers and class messages. Everything carries the smallest circle that can see it:
 * your class, your college, or all of KTU. A wider circle always includes the narrower ones.
 *
 * Text is extracted from the PDFs at build time (scripts/extract-page-text.mjs). A production
 * backend does the same on upload and swaps MiniSearch for Meilisearch or Typesense.
 */

export type Kind = 'page' | 'pyq' | 'kept' | 'message';

export interface Doc {
  id: string;
  kind: Kind;
  /** File id, past question id, kept answer id or message id. */
  ref: ID;
  page?: number;
  title: string;
  topic: string;
  /** Subject and module, in words and codes, so "cn m2" and "computer networks" both find it. */
  where: string;
  text: string;
  nodeId?: ID;
  circle: Circle;
  /** A page found by the server search: the file as the server sent it, for a file this device has no copy of. */
  file?: Resource;
}

export const RANK: Record<Circle, number> = { class: 0, college: 1, ktu: 2 };
// The demo knows its class by the seed's cohort and teachers. A real class knows it by the class id on each row.
const DEMO_COHORT = 'S5 CSE B';
const DEMO_TEACHERS = new Set(['u-meera', 'u-joseph', 'u-anjali', 'u-harish', 'u-binu']);
const personById = new Map(people.map((p) => [p.id, p]));
const fromDemoClass = (personId: ID) => personById.get(personId)?.cohort === DEMO_COHORT || DEMO_TEACHERS.has(personId);

/**
 * The smallest circle that can see a row. With a server the row's class_id says it: the student's own class, else
 * their college, else the wider ring when it is shared that wide. Never a cohort name.
 */
export function circleOf(row: { institutionId: ID; scope: string; classId?: ID | null }, authorId: ID, myClassId = REAL ? realClass.classId : ''): Circle | null {
  if (row.institutionId !== HOME_COLLEGE) return row.scope === 'global' ? 'ktu' : null;
  if (REAL || row.classId !== undefined) return !!myClassId && row.classId === myClassId ? 'class' : 'college';
  return fromDemoClass(authorId) ? 'class' : 'college';
}

// ---------- Words ----------

const STOP = new Set(
  'a an the is are was were be been do does did why how what when where which who whom can could should would will of in on at to for from with by and or but if then so as it its this that these those i my me we our you your not no vs about into than give show find explain write each every one'.split(' '),
);

// Old Malayalam text writes chillu letters as consonant + virama + ZWJ; new text uses one code point.
const CHILLU: [RegExp, string][] = [
  [/ണ്‍/g, 'ൺ'],
  [/ന്‍/g, 'ൻ'],
  [/ര്‍/g, 'ർ'],
  [/ല്‍/g, 'ൽ'],
  [/ള്‍/g, 'ൾ'],
];
// "Dijkstra's" and "Dijkstra’s" are Dijkstra: without this the 's becomes a stray token that no page has.
const POSSESSIVE = /(?<=\p{L})['\u2019\u2018]s(?![\p{L}\p{M}\p{N}])/giu;
export const normalise = (s: string) => CHILLU.reduce((t, [re, ch]) => t.replace(re, ch), s.normalize('NFC')).replace(POSSESSIVE, '');

/** Splits on anything that is not a letter, a combining mark or a digit. Keeping \p{M} stops
 * Malayalam (and every Indic script) from being cut apart at its vowel signs. */
export const tokenize = (s: string) => normalise(s).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
// A plural is its singular: "vectors" finds "vector" without a fuzzy pass. Words ending ss, us or is
// ("class", "bus", "analysis") are not plurals.
const singular = (w: string) => (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w);
const processTerm = (t: string) => {
  const w = t.toLowerCase();
  return STOP.has(w) ? null : singular(w);
};
export const queryWords = (q: string) => tokenize(q).map(processTerm).filter((x): x is string => !!x);

// ---------- Documents ----------

const nodeName = new Map<string, { subj: string; subjCode: string; mod: string; modCode: string }>();
function nameNodes() {
  nodeName.clear();
  for (const n of nodes) {
    if (n.kind !== 'module') continue;
    const s = nodes.find((x) => x.id === n.parentId);
    if (s) nodeName.set(n.id, { subj: s.name, subjCode: s.code ?? '', mod: n.name, modCode: n.code ?? '' });
  }
}
nameNodes();
const whereOf = (nodeId?: ID) => {
  if (!nodeId) return '';
  const w = nodeName.get(nodeId);
  if (w) return `${w.subjCode} ${w.modCode} ${w.subj} ${w.mod} module ${w.modCode.replace('M', '')}`;
  const s = nodes.find((x) => x.id === nodeId);
  return s ? `${s.code ?? ''} ${s.name}` : '';
};

// The demo's page text. A signed-in build has its own sources, so the bundler can leave the file out.
const PAGES: Record<string, string[]> = REAL ? {} : (pageText as { pages: Record<string, string[]> }).pages;
// "DAA M3 6 / 14 " is the generated page header: useful to a reader, noise to a search.
const stripHeader = (t: string) => t.replace(/^[A-Z]{2,3} M\d+ \d+ \/ \d+ /, '').replace(/^\d+ \/ \d+ /, '');

function buildDocs(): Doc[] {
  const docs: Doc[] = [];
  for (const f of files) {
    const circle = circleOf(f, f.uploaderId);
    if (!circle) continue;
    const texts = PAGES[f.id] ?? [];
    const tags = pageTags[f.id] ?? [];
    texts.forEach((text, i) => {
      const p = i + 1;
      const tag = tags.find((t) => p >= t.from && p <= t.to);
      let body = stripHeader(text);
      // Pages open with their topic as a heading; the result already shows the topic.
      if (tag?.topic && body.startsWith(tag.topic)) body = body.slice(tag.topic.length).trim();
      docs.push({
        id: `page:${f.id}:${p}`, kind: 'page', ref: f.id, page: p, title: f.title,
        topic: tag?.topic ?? '', where: whereOf(tag?.nodeId ?? f.nodeId), text: body,
        nodeId: tag?.nodeId ?? f.nodeId, circle,
      });
    });
  }
  for (const q of pastQuestions) {
    docs.push({
      id: `pyq:${q.id}`, kind: 'pyq', ref: q.id, title: `${q.year} ${q.exam}${marksPart(q.marks)}`, topic: q.topic,
      where: whereOf(q.nodeId), text: q.text, nodeId: q.nodeId,
      // Your own college's old series papers stay in the college; university papers are open to all.
      circle: q.institutionId === HOME_COLLEGE ? 'college' : 'ktu',
    });
  }
  for (const k of knowledge) {
    const circle = circleOf(k, k.authorId);
    if (!circle) continue;
    docs.push({ id: `kept:${k.id}`, kind: 'kept', ref: k.id, title: k.title, topic: '', where: whereOf(k.nodeId), text: k.body, nodeId: k.nodeId, circle });
  }
  const chan = new Map(channels.map((c) => [c.id, c]));
  for (const m of messages) {
    const c = chan.get(m.channelId);
    // Private channels and DMs never show up in search, not even to their members' wider circles.
    if (!c || c.visibility === 'private') continue;
    const circle: Circle = c.workspaceId === 'ws-commons' ? 'ktu' : c.kind === 'announcements' ? 'college' : 'class';
    docs.push({ id: `msg:${m.id}`, kind: 'message', ref: m.id, title: `#${c.name}`, topic: '', where: whereOf(c.nodeId), text: m.body, nodeId: c.nodeId, circle });
  }
  return docs;
}

/** The shared docs (the class's files, past questions, kept answers, messages). Rebuilt when those lists change. */
export let docs = buildDocs();
const byId = new Map(docs.map((d) => [d.id, d]));

/** Words that appear in titles, topics and subject names: the vocabulary a run-together query can be split into. */
const vocab = new Set<string>();
const learn = (d: Doc) => {
  for (const f of [d.title, d.topic, d.where]) for (const w of queryWords(f)) vocab.add(w);
};
docs.forEach(learn);

/** What the shared docs were built from. The lists are refilled in place (sign-in, an elective pick), never replaced. */
const sourceKey = () =>
  [files, pastQuestions, knowledge, messages, nodes].map((list) => list.map((x) => x.id).join()).join('|') + `|${HOME_COLLEGE}|${REAL ? realClass.classId : ''}`;
let builtFrom = sourceKey();

/**
 * Brings the shared docs up to date with the lists they came from, so a kept answer or file read after the page
 * loaded is found without a reload. Cheap when nothing changed (a string compare); called before every query.
 */
export function refreshShared(): boolean {
  const key = sourceKey();
  if (key === builtFrom) return false;
  builtFrom = key;
  nameNodes();
  for (const d of docs) forget(d);
  docs = buildDocs();
  for (const d of docs) {
    if (index.has(d.id)) index.replace(d);
    else index.add(d);
    byId.set(d.id, d);
    learn(d);
  }
  return true;
}

const FUZZY = (t: string) => (t.length > 4 ? 0.2 : false);
const index = new MiniSearch<Doc>({
  fields: ['title', 'topic', 'where', 'text'],
  storeFields: ['id'],
  tokenize,
  processTerm,
  searchOptions: {
    boost: { topic: 3, title: 2, where: 1.5 },
    prefix: (t) => t.length > 2,
    fuzzy: FUZZY,
  },
});
index.addAll(docs);

// ---------- Files added on this device ----------

const localDocs = new Map<string, Doc[]>();

function docsForLocal(f: LocalFile): Doc[] {
  const mods = new Map(nodes.filter((n) => n.kind === 'module' && n.parentId === f.subjectId).map((n) => [n.code, n.id]));
  const title = f.name.replace(/\.pdf$/i, '');
  return f.pages
    .filter((p) => p.text)
    .map((p) => {
      const nodeId = (p.module && mods.get(p.module)) || f.subjectId;
      return {
        id: `page:${f.id}:${p.page}`, kind: 'page' as const, ref: f.id, page: p.page, title,
        topic: p.topic ?? '', where: whereOf(nodeId), text: p.text, nodeId, circle: 'class' as Circle,
      };
    });
}

/** The LocalFile object each file's docs were built from; an unchanged object needs no work. */
const syncedFrom = new Map<string, LocalFile>();

function forget(d: Doc) {
  if (index.has(d.id)) index.discard(d.id);
  byId.delete(d.id);
}

/** Drops from the index every local file that is no longer in `list`. Returns true if it removed any. */
export function dropMissingLocalFiles(list: LocalFile[]): boolean {
  const keep = new Set(list.map((f) => f.id));
  let changed = false;
  for (const [id, old] of localDocs) {
    if (keep.has(id)) continue;
    old.forEach(forget);
    localDocs.delete(id);
    syncedFrom.delete(id);
    changed = true;
  }
  return changed;
}

/**
 * Adds or refreshes one local file's pages, pausing after every `batch` pages so a caller can give
 * the main thread back (indexing 250 pages takes about 140 ms in a browser). Resolves to false,
 * having done nothing, when the file is already current.
 */
export function* syncLocalFileSteps(f: LocalFile, batch = 40): Generator<void, boolean> {
  if (syncedFrom.get(f.id) === f) return false;
  const next = docsForLocal(f);
  const now = new Set(next.map((d) => d.id));
  for (const d of localDocs.get(f.id) ?? []) if (!now.has(d.id)) forget(d);
  // Recorded before the pages go in, so a file removed half way through still has every page found and dropped.
  localDocs.set(f.id, next);
  for (let i = 0; i < next.length; i++) {
    const d = next[i];
    if (index.has(d.id)) index.replace(d);
    else index.add(d);
    byId.set(d.id, d);
    // The student's own uploads teach the typo and run-together vocabulary too, not only the shared notes.
    learn(d);
    if ((i + 1) % batch === 0 && i + 1 < next.length) yield;
  }
  syncedFrom.set(f.id, f);
  return true;
}

/** All of `syncLocalFileSteps` in one go. */
export function syncLocalFile(f: LocalFile): boolean {
  const steps = syncLocalFileSteps(f);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/**
 * Makes the pages of files added on this device searchable. Safe to call again after a fix: a file
 * whose record has not changed is skipped, so adding one file does not re-index all the others.
 */
export function syncLocalFiles(list: LocalFile[]) {
  dropMissingLocalFiles(list);
  for (const f of list) syncLocalFile(f);
}

// ---------- Queries ----------

/** A pasted exam question rather than a few keywords. */
export function looksLikeQuestion(q: string) {
  const t = q.trim();
  if (!t) return false;
  return (
    t.split(/\s+/).length >= 7 ||
    /\?$/.test(t) ||
    /^(q\s?\d+[.:)]?\s|what|why|how|explain|define|compare|derive|prove|find|solve|describe|differentiate|trace|state|distinguish|illustrate)\b/i.test(t)
  );
}

export interface Hit {
  doc: Doc;
  score: number;
  terms: string[];
}

/**
 * Short forms students type, each mapped to the words the notes use. "mst" then finds pages that
 * say "minimum spanning tree", and still finds pages that say "MST". Two-letter forms are only
 * expanded here, never fuzzy-matched, so "dp" does not drift into "dpi".
 */
export const SHORT_FORMS: Record<string, string> = {
  mst: 'minimum spanning tree',
  dp: 'dynamic programming',
  dv: 'distance vector',
  dvr: 'distance vector routing',
  ls: 'link state',
  lsr: 'link state routing',
  bf: 'bellman ford',
  fw: 'floyd warshall',
  mcm: 'matrix chain multiplication',
  scc: 'strongly connected components',
  dsu: 'disjoint sets',
  sssp: 'shortest paths',
  gbn: 'go back n',
  sr: 'selective repeat',
  cwnd: 'congestion window',
  rwnd: 'receiver window',
  svm: 'support vector machines',
  nn: 'neural networks',
  ann: 'neural networks',
  bp: 'backpropagation',
  pca: 'principal component',
  mle: 'maximum likelihood',
  fol: 'first order logic',
  pl: 'propositional logic',
  mdp: 'markov decision',
  rl: 'reinforcement learning',
  qp: 'question paper',
  pyq: 'past question',
};

type Query = string | { combineWith: 'AND' | 'OR'; queries: Query[] };

/** The query as MiniSearch query objects, with each short form widened to "itself OR its long form". */
function expand(q: string, combineWith: 'AND' | 'OR'): Query {
  const words = queryWords(q);
  const alt = (w: string): string[] | undefined => (SHORT_FORMS[w] ? queryWords(SHORT_FORMS[w]) : splitCompound(w));
  if (!words.some((w) => alt(w))) return q;
  return {
    combineWith,
    queries: words.map((w) => {
      const a = alt(w);
      return a ? { combineWith: 'OR' as const, queries: [w, { combineWith: 'AND' as const, queries: a }] } : w;
    }),
  };
}

/** "linkstate" for "link state": two words the notes already use, typed without the space. */
function splitCompound(w: string): string[] | undefined {
  if (w.length < 6 || vocab.has(w)) return undefined;
  for (let i = 3; i <= w.length - 3; i++) {
    const a = w.slice(0, i);
    const b = w.slice(i);
    if (vocab.has(a) && vocab.has(b)) return [a, b];
  }
  return undefined;
}

/** Fewer hits than this and the query is searched again allowing typos. */
const FEW = 3;

/**
 * Exact words and prefixes first: fuzzy matching walks the whole term tree and is most of the cost of
 * a query. Typos are only paid for when the exact pass finds almost nothing, which is when a student
 * has misspelt something.
 */
function find(q: string, combineWith: 'AND' | 'OR', literal = false): SearchResult[] {
  refreshShared();
  // The cast: MiniSearch accepts nested query objects, its exported type for them is narrower.
  const query = expand(q, combineWith) as Parameters<typeof index.search>[0];
  const exact = index.search(query, { combineWith, fuzzy: false });
  return exact.length >= FEW || literal ? exact : index.search(query, { combineWith, fuzzy: FUZZY });
}

function run(q: string, literal = false): Hit[] {
  const question = looksLikeQuestion(q);
  const many = queryWords(q).length > 3;
  const mode = question || many ? 'OR' : 'AND';
  // Short queries must match every word; long ones (pasted questions) rank by how many match.
  let res = find(q, mode, literal);
  if (!res.length && !question) res = find(q, 'OR', literal);
  if (question || many) {
    // OR on a long question matches half the library on "the" level words; keep the strong part.
    const top = res[0]?.score ?? 0;
    res = res.filter((r) => r.score >= top * 0.3);
  }
  return res.map((r) => ({ doc: byId.get(r.id as string)!, score: r.score, terms: r.terms }));
}

export interface Group {
  key: string;
  kind: Kind;
  hits: Hit[];
  score: number;
}

/** A file added on this device that has since been shared answers to its server id, so both copies are one file. */
export const sharedId = (ref: ID) => syncedFrom.get(ref)?.serverId ?? ref;

/** Page hits of one file sit together; everything else stands alone. */
function group(hits: Hit[]): Group[] {
  const m = new Map<string, Group>();
  for (const h of hits) {
    const key = h.doc.kind === 'page' ? `file:${sharedId(h.doc.ref)}` : h.doc.id;
    const g = m.get(key) ?? { key, kind: h.doc.kind, hits: [], score: 0 };
    g.hits.push(h);
    g.score = Math.max(g.score, h.score);
    m.set(key, g);
  }
  return [...m.values()].sort((a, b) => b.score - a.score);
}

export interface TopicGuess {
  nodeId: ID;
  topic: string;
}

/** For a pasted question: the syllabus topic most of the strong hits sit on. */
function guessTopic(hits: Hit[]): TopicGuess | undefined {
  const tally = new Map<string, number>();
  for (const h of hits.slice(0, 25)) {
    if (!h.doc.nodeId || !h.doc.topic) continue;
    const k = `${h.doc.nodeId}|${h.doc.topic}`;
    tally.set(k, (tally.get(k) ?? 0) + h.score);
  }
  const best = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!best) return undefined;
  const [nodeId, topic] = best[0].split('|');
  return { nodeId, topic };
}

export interface Results {
  query: string;
  question: boolean;
  groups: Group[];
  /**
   * Matches visible from each circle (#13). A match is one page, one past question, one kept answer or one message:
   * a file that matches on 21 pages is 21, not 1, so the number agrees with "21 pages match" on its card.
   */
  counts: Record<Circle, number>;
  /** Files with a matching page, per circle: the "in 2 files" beside a page count. */
  files: Record<Circle, number>;
  /** Matches of each kind in the chosen circle: pages, questions, answers, messages. They add up to counts[circle]. */
  byKind: Record<Kind, number>;
  topic?: TopicGuess;
  /** A spelling fix when nothing matched. */
  suggestion?: string;
  /**
   * When typo matching changed a word, the query as it was searched ("dijkstra negative" for "djikstra negative"),
   * so the page can say so out loud instead of correcting in silence.
   */
  corrected?: string;
}

const EMPTY_KINDS: Record<Kind, number> = { page: 0, pyq: 0, kept: 0, message: 0 };

/**
 * Edit distance between two words, stopping early: anything over `cap` comes back as cap + 1. Enough to tell a typo
 * ("djikstra", "dijkstra") from a different word.
 */
export function editDistance(a: string, b: string, cap = 3): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      low = Math.min(low, cur[j]);
    }
    if (low > cap) return cap + 1;
    prev = cur;
  }
  return Math.min(prev[b.length], cap + 1);
}

/** A suggestion is offered only when every query word is a near miss of one of its words: "zzqxv blorf" is not "block". */
export function suggestionFits(query: string, suggestion: string): boolean {
  const q = queryWords(query);
  const s = queryWords(suggestion);
  return q.length > 0 && q.every((w) => s.some((x) => editDistance(w, x, 2) <= 2));
}

/** The query with each word the typo pass replaced swapped for the word it matched, or undefined when nothing changed. */
function correctionOf(query: string, hits: Hit[]): string | undefined {
  const matched = new Map<string, number>();
  for (const h of hits.slice(0, 25)) for (const t of h.terms) matched.set(t, (matched.get(t) ?? 0) + 1);
  let changed = false;
  const out = tokenize(query).map((tok) => {
    const w = processTerm(tok);
    if (!w || w.length < 5 || SHORT_FORMS[w] || vocab.has(w)) return tok;
    // Found as typed, or as the start of a longer word: not a typo.
    if ([...matched.keys()].some((t) => t === w || t.startsWith(w))) return tok;
    const best = [...matched.entries()]
      .filter(([t]) => editDistance(w, t, 2) <= 2)
      .sort((a, b) => b[1] - a[1] || editDistance(w, a[0], 2) - editDistance(w, b[0], 2))[0];
    if (!best) return tok;
    changed = true;
    return best[0];
  });
  return changed ? out.join(' ') : undefined;
}

/** Near-duplicate snippets: two texts whose word sets overlap by more than 60% of the smaller one. */
export function nearDuplicate(a: string, b: string): boolean {
  const x = new Set(tokenize(a.toLowerCase()));
  const y = new Set(tokenize(b.toLowerCase()));
  const small = Math.min(x.size, y.size);
  if (!small) return false;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / small > 0.6;
}

// ---------- Server hits ----------

/** The server's ring (0 class, 1 college, 2 university, 3 elsewhere) as a search circle. */
export const circleOfRing = (ring: number): Circle => (ring <= 0 ? 'class' : ring === 1 ? 'college' : 'ktu');

/** ts_headline marks matches with <b></b>. The text without the tags, and the marked words, so `snippet` can mark them again. */
export function readHeadline(h: string): { text: string; terms: string[] } {
  const terms = [...h.matchAll(/<b>(.*?)<\/b>/g)].map((m) => m[1].toLowerCase()).filter(Boolean);
  return { text: h.replace(/<\/?b>/g, '').replace(/\s+/g, ' ').trim(), terms: [...new Set(terms)] };
}

/** Page hits from the server as search hits. Only pages: the screen has nothing to show other kinds from other classes with. */
export function serverHits(hits: ServerHit[]): Hit[] {
  return hits
    .filter((h) => h.kind === 'page' && h.page)
    .map((h) => {
      const { text, terms } = readHeadline(h.snippet);
      const doc: Doc = {
        id: `page:${h.refId}:${h.page}`, kind: 'page', ref: h.refId, page: h.page, title: h.file?.title ?? '', topic: '', where: '',
        text, nodeId: h.file?.nodeId || undefined, circle: circleOfRing(h.ring), file: h.file,
      };
      return { doc, score: h.rank, terms };
    });
}

/**
 * This device's hits and the server's as one list. Each side is scaled to its own best hit (MiniSearch and ts_rank
 * scores are not on one scale), then a page found by both is kept once with the better score. A page of a file shared
 * from this device is the same page as the server's, so the device copy answers to the server id.
 */
export function mergeHits(local: Hit[], server: Hit[]): Hit[] {
  const scale = (hs: Hit[]) => {
    const top = Math.max(0, ...hs.map((h) => h.score));
    return hs.map((h) => ({ ...h, score: top > 0 ? h.score / top : 0 }));
  };
  const key = (d: Doc) => (d.kind === 'page' ? `page:${sharedId(d.ref)}:${d.page}` : d.id);
  const out = new Map<string, Hit>();
  // The device's copy first: it carries the topic and the full page text, so on a tie it is the one kept.
  for (const h of [...scale(local), ...scale(server)]) {
    const k = key(h.doc);
    const had = out.get(k);
    if (!had) out.set(k, h);
    else {
      // One page, two finds: the device's text, the better score, both sets of marked words, and the server's file record.
      const doc = had.doc.file || !h.doc.file ? had.doc : { ...had.doc, file: h.doc.file };
      out.set(k, { doc, score: Math.max(had.score, h.score), terms: [...new Set([...had.terms, ...h.terms])] });
    }
  }
  return [...out.values()].sort((a, b) => b.score - a.score);
}

export interface SearchExtra {
  /** Page hits from the server's search, for files this device has no copy of. */
  server?: ServerHit[];
  /** True for a subject of the class's current stage: those results come first. */
  preferred?: (nodeId?: ID) => boolean;
}

/** `literal` searches the words as typed, with no typo matching ("Search djikstra instead"). */
export function search(q: string, circle: Circle, kind?: Kind, literal = false, extra: SearchExtra = {}): Results {
  const query = q.trim();
  if (!query) return { query, question: false, groups: [], counts: { class: 0, college: 0, ktu: 0 }, files: { class: 0, college: 0, ktu: 0 }, byKind: { ...EMPTY_KINDS } };
  const local = run(query, literal);
  const all = extra.server?.length ? mergeHits(local, serverHits(extra.server)) : local;
  const counts = { class: 0, college: 0, ktu: 0 } as Record<Circle, number>;
  const inFiles = { class: 0, college: 0, ktu: 0 } as Record<Circle, number>;
  for (const c of ['class', 'college', 'ktu'] as Circle[]) {
    const seen = group(all.filter((h) => RANK[h.doc.circle] <= RANK[c]));
    counts[c] = seen.reduce((n, g) => n + g.hits.length, 0);
    inFiles[c] = seen.filter((g) => g.kind === 'page').length;
  }
  const visible = all.filter((h) => RANK[h.doc.circle] <= RANK[circle]);
  const pref = extra.preferred;
  // Stable sort: within each half the order by score stays.
  const groups = pref ? group(visible).sort((a, b) => Number(pref(b.hits[0].doc.nodeId)) - Number(pref(a.hits[0].doc.nodeId))) : group(visible);
  const byKind = { ...EMPTY_KINDS };
  groups.forEach((g) => (byKind[g.kind] += g.hits.length));
  const question = looksLikeQuestion(query);
  let suggestion: string | undefined;
  if (!all.length) {
    const s = index.autoSuggest(query, { fuzzy: 0.3, prefix: true, combineWith: 'OR' })[0];
    if (s && s.suggestion.toLowerCase() !== query.toLowerCase() && suggestionFits(query, s.suggestion)) suggestion = s.suggestion;
  }
  return {
    query,
    question,
    groups: kind ? groups.filter((g) => g.kind === kind) : groups,
    counts,
    files: inFiles,
    byKind,
    topic: question ? guessTopic(visible.length ? visible : all) : undefined,
    suggestion,
    corrected: literal || !local.length ? undefined : correctionOf(query, local),
  };
}

// ---------- Snippets ----------

export interface Piece {
  t: string;
  hit: boolean;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** About `len` characters around the first matched word, with matches marked. A mark covers the whole word: "weights", not "weight|s". */
export function snippet(text: string, terms: string[], len = 190): Piece[] {
  const words = [...new Set(terms)].filter((t) => t.length > 1).sort((a, b) => b.length - a.length);
  if (!words.length) return [{ t: text.length > len ? `${text.slice(0, len).replace(/\s\S*$/, '')}…` : text, hit: false }];
  const re = new RegExp(`([\\p{L}\\p{M}\\p{N}]*(?:${words.map(esc).join('|')})[\\p{L}\\p{M}\\p{N}]*)`, 'giu');
  const first = text.search(re);
  let start = Math.max(0, first - 50);
  if (start > 0) start = text.indexOf(' ', start) + 1;
  let end = Math.min(text.length, start + len);
  if (end < text.length) end = text.lastIndexOf(' ', end);
  const cut = `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
  // split() with one capturing group puts the matches at the odd places.
  return cut
    .split(re)
    .map((t, i) => ({ t, hit: i % 2 === 1 }))
    .filter((p) => p.t);
}
