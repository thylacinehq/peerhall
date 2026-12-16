import { describe, expect, it } from 'vitest';
import { BASE_NEED, NEED_MIN, needOf, shelf, type Candidate, type ShelfInput } from '../shelf';
import { currentModules } from '../shelf-build';
import type { KNode } from '../types';

const NOW = new Date('2026-12-14T10:00:00Z');
const cand = (id: string, moduleId: string): Candidate => ({
  fileId: id, title: id, from: 1, to: 8, moduleId, moduleLabel: moduleId, role: 'notes', confidence: 'high', legibility: 1, scope: 'class',
});
// A signed-in class on day 8: no exam date, no practice, consent on. Before the base need this shelf was always empty.
const real = (over: Partial<ShelfInput> = {}): ShelfInput => ({
  now: NOW, candidates: [cand('f1', 'm1'), cand('f2', 'm9')], practice: {}, openedAt: {}, personalise: true, classSize: 6, current: ['m1'], ...over,
});

describe('read-next shelf with no exam and no practice', () => {
  it('a current-subject module clears NEED_MIN on its base need alone', () => {
    expect(BASE_NEED).toBeGreaterThanOrEqual(NEED_MIN);
    expect(needOf('m1', real()).need).toBeGreaterThanOrEqual(NEED_MIN);
    expect(needOf('m9', real()).need).toBeLessThan(NEED_MIN);
  });

  it('shows the current module and leaves out modules of other subjects', () => {
    expect(shelf(real()).map((p) => p.candidate.fileId)).toEqual(['f1']);
    expect(shelf(real({ current: undefined }))).toEqual([]);
  });

  it('a class of 6 never shows a class count', () => {
    const [p] = shelf(real({ candidates: [{ ...cand('f1', 'm1'), kept: 6 }] }));
    expect(p.reasons.join(' ')).not.toMatch(/Kept by/);
  });

  it('currentModules lists the modules under the given subjects only', () => {
    const nodes = [
      { id: 's1', kind: 'subject' }, { id: 'm1', kind: 'module', parentId: 's1' }, { id: 's2', kind: 'subject' }, { id: 'm9', kind: 'module', parentId: 's2' },
    ] as KNode[];
    expect(currentModules(nodes, ['s1'])).toEqual(['m1']);
  });
});
