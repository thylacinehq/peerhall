import { describe, expect, it } from 'vitest';
import { docs, search, looksLikeQuestion, snippet, tokenize } from '../search';
import { channels, messages } from '../seed';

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
    expect(search('dijkstra', 'ktu').counts).toEqual({ class: 6, college: 7, ktu: 10 });
  });

  it('"support vectors" has fewer class results than ktu results', () => {
    const { counts } = search('support vectors', 'class');
    expect(counts.class).toBeLessThan(counts.ktu);
    expect(counts).toEqual({ class: 1, college: 1, ktu: 5 });
  });

  it('the circle argument limits groups to that circle', () => {
    const r = search('support vectors', 'class');
    expect(r.groups).toHaveLength(r.counts.class);
    expect(search('support vectors', 'ktu').groups).toHaveLength(r.counts.ktu);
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
