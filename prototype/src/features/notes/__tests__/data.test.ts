import { describe, expect, it } from 'vitest';
import { buildIndex } from '../../../data/api/syllabus';
import type { NoteFile } from '../../../data/api/types';
import type { KNode, Resource } from '../../../data/types';
import { byStage, matching } from '../data';

const nodes: KNode[] = [
  { id: 'cd', kind: 'subject', name: 'Compiler Design', code: 'CD', parentId: null, stage: 6 },
  { id: 'cd-m1', kind: 'module', name: 'Lexing', code: 'M1', parentId: 'cd', topics: ['Tokens'] },
  { id: 'dm', kind: 'subject', name: 'Data Mining', code: 'DM', parentId: null, stage: 6 },
  { id: 'ml', kind: 'subject', name: 'Machine Learning', code: 'ML', parentId: null, stage: 5 },
  { id: 'ml-m2', kind: 'module', name: 'Regression', code: 'M2', parentId: 'ml', topics: ['Lasso'] },
];
const syl = buildIndex({ nodes, subjectIds: ['cd', 'dm'], examPortion: [] });
const file = (id: string, nodeId: string): Resource =>
  ({ id, title: id, kind: 'notes', nodeId, institutionId: 'c', uploaderId: '', source: { kind: 'native' }, at: '', scope: 'private', pages: 4 }) as Resource;
const files: NoteFile[] = [
  { file: file('placed', 'cd'), tags: [{ nodeId: 'cd-m1', topic: 'Tokens', from: 1, to: 2, conf: 1 }] as NoteFile['tags'] },
  { file: file('scan', 'cd'), tags: [] },
  { file: file('dm-scan', 'dm'), tags: [] },
  { file: file('old', 'ml'), tags: [{ nodeId: 'ml-m2', topic: 'Lasso', from: 1, to: 4, conf: 1 }] as NoteFile['tags'] },
  { file: file('old-scan', 'ml'), tags: [] },
];
const ids = (xs: { f: { id: string } }[]) => xs.map((x) => x.f.id);

describe('matching: scans and unplaced files show under their subject', () => {
  it('a subject lists its placed files and the files filed under it with no placed page', () => {
    expect(ids(matching(files, syl, 'cd'))).toEqual(['placed', 'scan']);
    expect(ids(matching(files, syl, 'dm'))).toEqual(['dm-scan']);
  });
  it('a module or a topic lists placed pages only', () => {
    expect(ids(matching(files, syl, 'cd-m1'))).toEqual(['placed']);
    expect(ids(matching(files, syl, 'cd-m1', 'Tokens'))).toEqual(['placed']);
  });
  it('All files lists everything', () => {
    expect(matching(files, syl)).toHaveLength(files.length);
  });
});

describe('byStage: another stage folds under the list, never dropped', () => {
  it('splits the class stage from the others', () => {
    const { here, other } = byStage(matching(files, syl), syl);
    expect(ids(here)).toEqual(['placed', 'scan', 'dm-scan']);
    expect(ids(other)).toEqual(['old', 'old-scan']);
  });
  it('the demo (no stages) keeps everything in the main list', () => {
    const flat = buildIndex({ nodes: nodes.map(({ stage: _s, ...n }) => n), subjectIds: ['cd', 'dm'], examPortion: [] });
    expect(byStage(matching(files, flat), flat).other).toHaveLength(0);
  });
});
