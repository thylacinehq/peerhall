import { describe, expect, it } from 'vitest';
import { MAX_MATCHES, countLabel, findMatches, firstFrom, flatten, scannedNote, scannedPages, stepMatch } from '../find-text';

const pages = [
  'Greedy method notes (knapsack, Kruskal, Prim, Dijkstra)',
  '', // a scanned page: pdf.js gives no text
  'Dijkstra\nSingle-source shortest paths. DIJKSTRA needs non-negative weights; dijkstra again.',
  'Prim and Kruskal build a minimum spanning tree.',
  '   ',
];

describe('findMatches', () => {
  it('finds every occurrence, case ignored, page by page in reading order', () => {
    const m = findMatches(pages, 'dijkstra');
    expect(m.map((x) => x.page)).toEqual([1, 3, 3, 3]);
    expect(m.map((x) => x.hit)).toEqual(['Dijkstra', 'Dijkstra', 'DIJKSTRA', 'dijkstra']);
    expect(m.length).toBe(4);
  });

  it('is a plain substring search, not a word search', () => {
    expect(findMatches(pages, 'krus').length).toBe(2);
    expect(findMatches(pages, 'source shortest').map((x) => x.page)).toEqual([3]);
  });

  it('finds a phrase broken across two lines and ignores extra spaces in the query', () => {
    expect(findMatches(pages, 'dijkstra   single').map((x) => x.page)).toEqual([3]);
  });

  it('treats regex characters as text', () => {
    expect(findMatches(['a (b) c.*d'], '(b)').length).toBe(1);
    expect(findMatches(['a (b) c.*d'], '.*').length).toBe(1);
  });

  it('finds nothing for a blank query or an empty file', () => {
    expect(findMatches(pages, '   ')).toEqual([]);
    expect(findMatches([], 'prim')).toEqual([]);
    expect(findMatches(pages, 'wumpus')).toEqual([]);
  });

  it('gives a short snippet around the match with ellipses where text was cut', () => {
    const long = `${'alpha '.repeat(20)}target word${' omega'.repeat(20)}`;
    const [m] = findMatches([long], 'TARGET', 20);
    expect(m.hit).toBe('target');
    expect(m.before.startsWith('…')).toBe(true);
    expect(m.after.endsWith('…')).toBe(true);
    expect((m.before + m.hit + m.after).length).toBeLessThan(60);
    const [short] = findMatches(['the target'], 'target');
    expect(short.before).toBe('the ');
    expect(short.after).toBe('');
  });

  it('stops counting at the cap', () => {
    expect(findMatches(['a'.repeat(MAX_MATCHES + 50)], 'a').length).toBe(MAX_MATCHES);
  });
});

describe('stepping through matches', () => {
  it('next and previous wrap at both ends', () => {
    expect(stepMatch(0, 4, 1)).toBe(1);
    expect(stepMatch(3, 4, 1)).toBe(0);
    expect(stepMatch(0, 4, -1)).toBe(3);
    expect(stepMatch(2, 4, -1)).toBe(1);
    expect(stepMatch(0, 1, 1)).toBe(0);
  });

  it('with no current match, next is the first and previous the last; with none at all, -1', () => {
    expect(stepMatch(-1, 4, 1)).toBe(0);
    expect(stepMatch(-1, 4, -1)).toBe(3);
    expect(stepMatch(0, 0, 1)).toBe(-1);
  });

  it('starts from the page being read, wrapping to the top when nothing is below', () => {
    const m = findMatches(pages, 'kruskal');
    expect(m.map((x) => x.page)).toEqual([1, 4]);
    expect(firstFrom(m, 1)).toBe(0);
    expect(firstFrom(m, 2)).toBe(1);
    expect(firstFrom(m, 5)).toBe(0);
    expect(firstFrom([], 1)).toBe(-1);
  });
});

describe('labels', () => {
  it('reads "3 of 12" with grouped digits, and says when nothing matched', () => {
    expect(countLabel(2, 12, 'en')).toBe('3 of 12');
    expect(countLabel(998, 999, 'de')).toBe('999 of 999');
    expect(countLabel(0, 1200, 'en')).toBe('1 of 1,000+');
    expect(countLabel(4, MAX_MATCHES, 'en')).toBe('5 of 1,000+');
    expect(countLabel(-1, 0, 'en')).toBe('No matches');
  });

  it('counts pages with no text as scanned, honestly', () => {
    expect(scannedPages(pages)).toBe(2);
    expect(scannedPages(['x', null, undefined])).toBe(2);
    expect(scannedNote(2, 5, 'en')).toBe('No searchable text on 2 pages (scanned)');
    expect(scannedNote(1, 5, 'en')).toBe('No searchable text on 1 page (scanned)');
    expect(scannedNote(5, 5, 'en')).toBe('No searchable text in this file (scanned pages)');
    expect(scannedNote(0, 5, 'en')).toBeNull();
  });

  it('flattens line breaks and runs of spaces', () => {
    expect(flatten('  a\n\n b\t c ')).toBe('a b c');
  });
});
