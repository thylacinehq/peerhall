import { describe, expect, it } from 'vitest';
import { applyFix, fromPlacement, confirmRange, counts, labelsCsv, reviewOrder, runEnd, runs, type PlacedPage } from '../review';

const pg = (page: number, module: string | null, topic: string | null, over: Partial<PlacedPage> = {}): PlacedPage => ({
  page, text: '', needsVision: false, module, topic, confidence: 'medium', checked: false, ...over,
});
const sample = () => [
  pg(1, 'M3', 'Fractional knapsack', { confidence: 'high' }),
  pg(2, 'M3', 'Fractional knapsack', { confidence: 'high' }),
  pg(3, 'M3', 'Prim', { confidence: 'low' }),
  pg(4, 'M3', 'Prim', { confidence: 'low' }),
  pg(5, 'M3', 'Prim'),
  pg(6, null, null, { needsVision: true, confidence: 'low' }),
  pg(7, 'M3', 'Kruskal', { confidence: 'high' }),
];

describe('applyFix', () => {
  it('fixes a range and marks it checked and high', () => {
    const out = applyFix(sample(), 3, 5, { module: 'M3', topic: 'Dijkstra' });
    expect(out.slice(2, 5).every((p) => p.topic === 'Dijkstra' && p.checked && p.confidence === 'high')).toBe(true);
    expect(out[1].topic).toBe('Fractional knapsack');
    expect(out[5].topic).toBeNull();
  });
  it('accepts a reversed range', () => {
    expect(applyFix(sample(), 5, 3, { module: 'M2', topic: null }).filter((p) => p.module === 'M2')).toHaveLength(3);
  });
  it('moves pages off the syllabus', () => {
    const out = applyFix(sample(), 1, 2, 'off');
    expect(out[0]).toMatchObject({ module: null, topic: null, checked: true });
  });
  it('does not change the input', () => {
    const s = sample();
    applyFix(s, 1, 7, 'off');
    expect(s[0].module).toBe('M3');
  });
  it('fixes a photo page that had no text', () => {
    const out = applyFix(sample(), 6, 6, { module: 'M3', topic: 'Prim' });
    expect(out[5]).toMatchObject({ module: 'M3', topic: 'Prim', checked: true });
  });
});

describe('fromPlacement', () => {
  it('leaves a page with no text unplaced even if the smoother gave it a topic', () => {
    const out = fromPlacement(['a', '', 'c'], [
      { page: 1, needs_vision: false, module: 'M3', topic: 'Prim', confidence: 'high' },
      { page: 2, needs_vision: true, module: 'M3', topic: 'Prim', confidence: 'low' },
      { page: 3, needs_vision: false, module: 'M3', topic: 'Prim', confidence: 'high' },
    ]);
    expect(out[1]).toMatchObject({ needsVision: true, module: null, topic: null, checked: false });
    expect(out[0]).toMatchObject({ text: 'a', module: 'M3', topic: 'Prim' });
  });
});

describe('runs', () => {
  it('groups consecutive pages with the same placement', () => {
    expect(runs(sample()).map((r) => [r.from, r.to])).toEqual([[1, 2], [3, 5], [6, 6], [7, 7]]);
  });
  it('breaks a run at a page the filter drops', () => {
    const s = confirmRange(sample(), 3, 3).map((p) => (p.page === 4 ? p : p));
    const only = runs(applyFix(s, 5, 5, { module: 'M3', topic: 'Prim' }), (p) => p.checked);
    expect(only.map((r) => [r.from, r.to])).toEqual([[3, 3], [5, 5]]);
  });
  it('runEnd finds the end of the run', () => {
    expect(runEnd(sample(), 3)).toBe(5);
    expect(runEnd(sample(), 1)).toBe(2);
    expect(runEnd(sample(), 99)).toBe(99);
  });
});

describe('reviewOrder and counts', () => {
  it('lists no-text pages first, then low, medium, high, and checked pages last', () => {
    const order = reviewOrder(confirmRange(sample(), 1, 1)).map((p) => p.page);
    expect(order).toEqual([6, 3, 4, 5, 2, 7, 1]);
  });
  it('counts levels, no-text and checked', () => {
    expect(counts(confirmRange(sample(), 1, 2))).toEqual({ total: 7, high: 3, medium: 1, low: 2, noText: 1, checked: 2 });
  });
});

describe('labelsCsv formula injection', () => {
  it('neutralises cells that start with = + - @', () => {
    const s = [{ page: 1, module: '=cmd|x', topic: '@SUM(1)', confidence: 'high', needsVision: false, checked: true, source: 'text' }] as unknown as PlacedPage[];
    for (const lead of ['=', '+', '-', '@']) {
      const row = labelsCsv(`${lead}HYPERLINK("http://evil")x.pdf`, '+daa', s).split('\n')[1]!;
      expect(row.startsWith(`"'${lead}HYPERLINK`) || row.startsWith(`'${lead}HYPERLINK`)).toBe(true);
    }
    const row = labelsCsv('a.pdf', '+daa', s).split('\n')[1]!;
    expect(row).toContain("'=cmd|x");
    expect(row).toContain("'@SUM(1)");
    expect(row).toContain("'+daa");
  });
});

describe('labelsCsv', () => {
  it('exports only checked pages, as ranges, in the labels format', () => {
    let s = applyFix(sample(), 3, 5, { module: 'M3', topic: 'Dijkstra' });
    s = applyFix(s, 6, 6, 'off');
    s = confirmRange(s, 1, 2);
    expect(labelsCsv('notes.pdf', 'daa', s)).toBe(
      ['file,page_from,page_to,module,topic,subject', 'notes.pdf,1,2,M3,Fractional knapsack,daa', 'notes.pdf,3,5,M3,Dijkstra,daa', 'notes.pdf,6,6,none,,daa', ''].join('\n'),
    );
  });
  it('quotes names and topics that contain commas', () => {
    const s = applyFix(sample(), 1, 1, { module: 'M1', topic: 'Best, worst and average case' });
    expect(labelsCsv('my, notes.pdf', 'daa', s)).toContain('"my, notes.pdf",1,1,M1,"Best, worst and average case",daa');
  });
  it('has only the header when nothing is checked', () => {
    expect(labelsCsv('a.pdf', 'daa', sample())).toBe('file,page_from,page_to,module,topic,subject\n');
  });
});
