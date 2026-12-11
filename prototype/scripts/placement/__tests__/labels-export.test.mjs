import { describe, it, expect } from 'vitest';
import { parseLabels, labelsForFile } from '../labels.mjs';
import { applyFix, confirmRange, labelsCsv } from '../../../src/placement/review.ts';

// The CSV the review screen downloads must be readable by the parser eval.mjs uses.
describe('review export -> labels.mjs', () => {
  it('round-trips, including commas, none and an empty topic', () => {
    const pages = Array.from({ length: 8 }, (_, i) => ({ page: i + 1, text: '', needsVision: false, module: 'M3', topic: 'Prim', confidence: 'low', checked: false }));
    let p = applyFix(pages, 1, 3, { module: 'M1', topic: 'Best, worst and average case' });
    p = applyFix(p, 4, 5, { module: 'M2', topic: null });
    p = applyFix(p, 6, 6, 'off');
    p = confirmRange(p, 7, 8);
    const rows = parseLabels(labelsCsv('my, notes.pdf', 'daa', p));
    const m = labelsForFile(rows, 'my, notes.pdf');
    expect(m.get(2)).toMatchObject({ module: 'M1', topic: 'Best, worst and average case', subject: 'daa' });
    expect(m.get(5)).toMatchObject({ module: 'M2', topic: '' });
    expect(m.get(6)).toMatchObject({ module: 'none' });
    expect(m.get(8)).toMatchObject({ module: 'M3', topic: 'Prim' });
    expect(m.size).toBe(8);
  });
});
