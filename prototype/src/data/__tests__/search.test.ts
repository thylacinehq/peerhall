import { describe, expect, it } from 'vitest';
import { docs, dropMissingLocalFiles, editDistance, nearDuplicate, search, suggestionFits, looksLikeQuestion, snippet, syncLocalFile, syncLocalFileSteps, syncLocalFiles, tokenize } from '../search';
import { channels, messages, nodes } from '../seed';
import type { LocalFile } from '../local-db';

const privateChannels = new Set(channels.filter((c) => c.visibility === 'private').map((c) => c.id));

describe('search', () => {
  it('finds the greedy-algorithms pages for dijkstra in class, page group first', () => {
    const r = search('dijkstra', 'class');
    expect(r.groups.length).toBeGreaterThan(0);
    expect(r.groups[0].kind).toBe('page');
    expect(r.groups[0].key).toBe('file:r-daa-greedy');
    expect(r.groups[0].hits.every((h) => h.doc.ref === 'r-daa-greedy')).toBe(true);
    expect(r.groups[0].hits.length).toBeGreaterThan(1);
  });

  it('counts are cumulative: class <= college <= ktu', () => {
    for (const q of ['dijkstra', 'knapsack', 'support vectors', 'tcp']) {
      const { counts } = search(q, 'ktu');
      expect(counts.class).toBeLessThanOrEqual(counts.college);
      expect(counts.college).toBeLessThanOrEqual(counts.ktu);
    }
    // Matches, not results: every matching page counts (#13).
    expect(search('dijkstra', 'ktu').counts).toEqual({ class: 23, college: 24, ktu: 28 });
  });

  it('a scope count is the sum of its hits, and the kind counts add up to it (#13)', () => {
    for (const q of ['dijkstra', 'support vectors', 'tcp']) {
      for (const c of ['class', 'college', 'ktu'] as const) {
        const r = search(q, c);
        const hits = r.groups.reduce((n, g) => n + g.hits.length, 0);
        expect(r.counts[c]).toBe(hits);
        expect(Object.values(r.byKind).reduce((a, b) => a + b, 0)).toBe(hits);
        // Pages count pages; files are the page groups.
        expect(r.byKind.page).toBe(r.groups.filter((g) => g.kind === 'page').reduce((n, g) => n + g.hits.length, 0));
        expect(r.files[c]).toBe(r.groups.filter((g) => g.kind === 'page').length);
      }
    }
  });

  it('"Notes pages" counts pages, not files: one file with many matching pages is many (#13)', () => {
    const r = search('dijkstra', 'class');
    const greedy = r.groups.find((g) => g.key === 'file:r-daa-greedy')!;
    expect(greedy.hits.length).toBeGreaterThan(1);
    expect(r.byKind.page).toBeGreaterThan(r.files.class);
    expect(r.byKind.page).toBeGreaterThanOrEqual(greedy.hits.length);
  });

  it('"support vectors" has fewer class results than ktu results', () => {
    const { counts } = search('support vectors', 'class');
    expect(counts.class).toBeLessThan(counts.ktu);
    expect(counts).toEqual({ class: 1, college: 1, ktu: 10 });
  });

  it('the circle argument limits groups to that circle', () => {
    const r = search('support vectors', 'class');
    const hits = (x: typeof r) => x.groups.reduce((n, g) => n + g.hits.length, 0);
    expect(hits(r)).toBe(r.counts.class);
    expect(hits(search('support vectors', 'ktu'))).toBe(r.counts.ktu);
  });

  it.each(['dijsktra', 'knapsak'])('typo "%s" still finds results', (q) => {
    expect(search(q, 'ktu').groups.length).toBeGreaterThan(0);
  });

  it('a pasted question is detected and its topic guessed', () => {
    const q = 'Explain TCP congestion control with slow start';
    expect(looksLikeQuestion(q)).toBe(true);
    const r = search(q, 'ktu');
    expect(r.question).toBe(true);
    expect(r.topic).toEqual({ nodeId: 'cn-m2', topic: 'TCP and congestion control' });
  });

  it('keyword queries are not questions and get no topic guess', () => {
    expect(looksLikeQuestion('dijkstra')).toBe(false);
    expect(looksLikeQuestion('   ')).toBe(false);
    expect(search('dijkstra', 'ktu').topic).toBeUndefined();
  });

  it('never returns anything from a private channel or a DM', () => {
    expect(privateChannels.has('c-study')).toBe(true);
    expect(privateChannels.has('dm-rahul')).toBe(true);
    const privateMsgs = messages.filter((m) => privateChannels.has(m.channelId));
    const privateIds = new Set(privateMsgs.map((m) => m.id));
    // Nothing from them is indexed at all.
    expect(docs.some((d) => d.kind === 'message' && privateIds.has(d.ref))).toBe(false);
    // And searching for their exact text does not surface them.
    for (const m of privateMsgs) {
      const r = search(m.body, 'ktu');
      for (const g of r.groups) for (const h of g.hits) expect(h.doc.kind === 'message' && privateIds.has(h.doc.ref)).toBe(false);
    }
    // Public-channel messages are indexed, so the check above is not vacuous.
    expect(docs.some((d) => d.kind === 'message')).toBe(true);
  });

  it('a query with no results returns empty groups without throwing', () => {
    const r = search('zzzqqq', 'ktu');
    expect(r.groups).toEqual([]);
    expect(r.counts).toEqual({ class: 0, college: 0, ktu: 0 });
    expect(r.files).toEqual({ class: 0, college: 0, ktu: 0 });
    expect(r.byKind).toEqual({ page: 0, pyq: 0, kept: 0, message: 0 });
  });

  it('an empty query returns empty groups', () => {
    expect(search('   ', 'ktu').groups).toEqual([]);
  });
});

describe('snippet', () => {
  it('marks the matched words', () => {
    const pieces = snippet('The Dijkstra algorithm picks the nearest vertex first.', ['dijkstra']);
    expect(pieces.filter((p) => p.hit).map((p) => p.t)).toEqual(['Dijkstra']);
    expect(pieces.map((p) => p.t).join('')).toBe('The Dijkstra algorithm picks the nearest vertex first.');
  });

  it('marks nothing when there are no terms', () => {
    expect(snippet('plain text', [])).toEqual([{ t: 'plain text', hit: false }]);
  });

  it('marks a hit from a real search result', () => {
    const h = search('dijkstra', 'class').groups[0].hits[0];
    const pieces = snippet(h.doc.text || h.doc.title, h.terms);
    expect(pieces.some((p) => p.hit)).toBe(true);
  });
});

describe('tokenize', () => {
  it('keeps a Malayalam word with its combining marks as one token', () => {
    expect(tokenize('മലയാളം')).toEqual(['മലയാളം']);
    expect(tokenize('മലയാളം പഠിക്കുക')).toEqual(['മലയാളം', 'പഠിക്കുക']);
  });

  it('splits Latin text on punctuation and keeps digits', () => {
    expect(tokenize('Go-back-N, window=7')).toEqual(['Go', 'back', 'N', 'window', '7']);
  });
});

describe('local files in the index', () => {
  const page = (n: number, text: string) => ({ page: n, text, topic: null, module: null, confidence: 'high', checked: false, reason: '' });
  const file = (id: string, pages: ReturnType<typeof page>[]) =>
    ({ id, name: `${id}.pdf`, subjectId: nodes.find((n) => n.kind === 'subject')!.id, size: 1, addedAt: '2026-12-13', ccBy: false, timings: { text: 0, place: 0, total: 0 }, pages }) as unknown as LocalFile;

  it('skips a file whose record is unchanged and re-indexes one that changed', () => {
    const a = file('up-a', [page(1, 'zymurgy fermentation tanks')]);
    expect(syncLocalFile(a)).toBe(true);
    expect(syncLocalFile(a)).toBe(false);
    expect(search('zymurgy', 'class').groups).toHaveLength(1);
    const a2 = { ...a, pages: [page(1, 'brewing vats only')] } as unknown as LocalFile;
    expect(syncLocalFile(a2)).toBe(true);
    expect(search('zymurgy', 'class').groups).toHaveLength(0);
    expect(search('brewing vats', 'class').groups).toHaveLength(1);
  });

  it('indexes a long file in batches, and a file abandoned half way leaves nothing behind', () => {
    const long = file('up-long', Array.from({ length: 100 }, (_, i) => page(i + 1, `vermicelli noodle page ${i}`)));
    const steps = syncLocalFileSteps(long, 40);
    let pauses = 0;
    for (let r = steps.next(); !r.done; r = steps.next()) pauses++;
    expect(pauses).toBe(2);
    expect(search('vermicelli', 'class').groups[0].hits).toHaveLength(100);
    syncLocalFiles([]);

    const half = file('up-half', Array.from({ length: 100 }, (_, i) => page(i + 1, `gorgonzola rind page ${i}`)));
    const cut = syncLocalFileSteps(half, 40);
    cut.next();
    expect(search('gorgonzola', 'class').groups[0].hits.length).toBeGreaterThan(0);
    expect(dropMissingLocalFiles([])).toBe(true);
    expect(search('gorgonzola', 'class').groups).toHaveLength(0);
  });

  it('drops files that left the list and keeps the rest', () => {
    const a = file('up-a', [page(1, 'quixotic alpha')]);
    const b = file('up-b', [page(1, 'quixotic beta')]);
    syncLocalFiles([a, b]);
    expect(search('quixotic', 'class').groups).toHaveLength(2);
    expect(dropMissingLocalFiles([b])).toBe(true);
    expect(dropMissingLocalFiles([b])).toBe(false);
    expect(search('quixotic', 'class').groups).toHaveLength(1);
    syncLocalFiles([]);
    expect(search('quixotic', 'class').groups).toHaveLength(0);
  });
});

describe('query words', () => {
  const groups = (q: string) => search(q, 'ktu').groups.length;

  it("a possessive is the same search: Dijkstra's, Dijkstra’s and Dijkstra find the same files", () => {
    expect(tokenize("Dijkstra's algorithm")).toEqual(['Dijkstra', 'algorithm']);
    expect(tokenize('Dijkstra’s algorithm')).toEqual(['Dijkstra', 'algorithm']);
    expect(groups("dijkstra's algorithm")).toBe(groups('dijkstra algorithm'));
    expect(groups('dijkstra’s algorithm')).toBe(groups('dijkstra algorithm'));
    expect(groups("dijkstra's algorithm")).toBeGreaterThan(0);
  });

  it('a plural finds the singular without a typo pass', () => {
    expect(groups('vectors')).toBe(groups('vector'));
  });

  it('typos still find the page: the fuzzy pass runs when the exact pass finds too little', () => {
    expect(groups('dijsktra')).toBe(groups('dijkstra'));
    expect(groups('knapsak')).toBeGreaterThan(0);
    expect(groups('xyzzy')).toBe(0);
  });

  it('exact matches are not widened by typo matches', () => {
    // "sublist" is a plain word with 4+ exact hits, so its near neighbours must not join the results.
    const exact = search('subnet', 'ktu').groups.length;
    expect(exact).toBeGreaterThanOrEqual(3);
    expect(search('subnet', 'ktu').groups.every((g) => g.hits.every((h) => h.terms.every((t) => t.startsWith('subnet'))))).toBe(true);
  });

  it('a compound typed without its space finds the two words: linkstate for link state', () => {
    expect(groups('link state')).toBeGreaterThan(0);
    expect(groups('linkstate')).toBe(groups('link state'));
  });
});

describe('search quality (Batch 2)', () => {
  it('marks whole words, not the matched stem', () => {
    const pieces = snippet('Dijkstra fails with negative edge weights.', ['weight']);
    expect(pieces.filter((p) => p.hit).map((p) => p.t)).toEqual(['weights']);
    expect(pieces.map((p) => p.t).join('')).toBe('Dijkstra fails with negative edge weights.');
  });

  it('edit distance tells a typo from another word', () => {
    expect(editDistance('djikstra', 'dijkstra')).toBe(2);
    expect(editDistance('knapsak', 'knapsack')).toBe(1);
    expect(editDistance('zzqxv', 'block')).toBeGreaterThan(2);
    expect(editDistance('same', 'same')).toBe(0);
  });

  it('offers a suggestion only when every word is a near miss', () => {
    expect(suggestionFits('djikstra', 'dijkstra')).toBe(true);
    expect(suggestionFits('zzqxv blorf', 'block')).toBe(false);
    expect(search('zzqxv blorf', 'ktu').suggestion).toBeUndefined();
  });

  it('says when typo matching changed the query, and not when it did not', () => {
    expect(search('djikstra', 'ktu').corrected).toBe('dijkstra');
    expect(search('dijkstra', 'ktu').corrected).toBeUndefined();
  });

  it('a literal search skips typo matching', () => {
    const r = search('djikstra', 'ktu', undefined, true);
    expect(r.corrected).toBeUndefined();
    expect(r.groups.length).toBeLessThanOrEqual(search('djikstra', 'ktu').groups.length);
  });

  it('near-duplicate snippets are caught, different ones are not', () => {
    expect(nearDuplicate('Dijkstra finalises the closest vertex first', 'Dijkstra finalises the closest vertex first, always')).toBe(true);
    expect(nearDuplicate('Dijkstra finalises the closest vertex', 'Bellman Ford relaxes every edge V-1 times')).toBe(false);
    expect(nearDuplicate('', 'anything')).toBe(false);
  });
});
