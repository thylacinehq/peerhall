import { describe, expect, it } from 'vitest';
import { makeStageLookup, stageCode } from '../stage';
import type { KNode } from '../types';

const nodes: KNode[] = [
  { id: 'cd', kind: 'subject', name: 'Compiler Design', code: 'CD', parentId: null, stage: 6 },
  { id: 'cd-m1', kind: 'module', name: 'Lexing', code: 'M1', parentId: 'cd' },
  { id: 'pe', kind: 'subject', name: 'An unpicked elective', code: 'PE', parentId: null, stage: 6 },
  { id: 'ml', kind: 'subject', name: 'Machine Learning', code: 'ML', parentId: null, stage: 5 },
  { id: 'ml-m2', kind: 'module', name: 'Regression', code: 'M2', parentId: 'ml' },
  { id: 'x', kind: 'subject', name: 'No stage', code: 'X', parentId: null },
];

describe('makeStageLookup: files from another stage', () => {
  const { elsewhere } = makeStageLookup(nodes, ['cd']);
  it('finds the subject of a node in another stage, from the subject or one of its modules', () => {
    expect(elsewhere('ml')?.id).toBe('ml');
    expect(elsewhere('ml-m2')?.id).toBe('ml');
  });
  it('the own stage, an unpicked option of the same stage, an unknown stage or an unknown node are not elsewhere', () => {
    expect(elsewhere('cd')).toBeUndefined();
    expect(elsewhere('cd-m1')).toBeUndefined();
    expect(elsewhere('pe')).toBeUndefined();
    expect(elsewhere('x')).toBeUndefined();
    expect(elsewhere('nope')).toBeUndefined();
    expect(elsewhere('')).toBeUndefined();
  });
  it('says nothing when the student has no staged subject (the demo seed has no stages)', () => {
    expect(makeStageLookup(nodes, []).elsewhere('ml')).toBeUndefined();
    expect(makeStageLookup(nodes.map(({ stage: _s, ...n }) => n), ['cd']).elsewhere('ml')).toBeUndefined();
  });
  it('writes the stage as the class label does', () => {
    expect(stageCode(5)).toBe('S5');
  });
});
