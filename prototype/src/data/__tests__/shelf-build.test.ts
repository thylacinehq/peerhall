import { describe, expect, it } from 'vitest';
import { buildCandidates, confidenceOf, pick, type BuildInput } from '../shelf-build';
import { emptyPrefs, hide, closeTerm } from '../library';
import { toOptionalConsents, toUsage } from '../api/mappers';
import type { NoteFile } from '../api/types';
import type { KNode } from '../types';

const nodes = [
  { id: 'daa', kind: 'subject', name: 'Design and Analysis of Algorithms', code: 'DAA' },
  { id: 'daa-m3', kind: 'module', name: 'Greedy and DP', code: 'M3', parentId: 'daa' },
  { id: 'daa-m4', kind: 'module', name: 'NP', code: 'M4', parentId: 'daa' },
] as unknown as KNode[];
const nf = (id: string, over: Record<string, unknown> = {}, tags = [{ from: 1, to: 8, nodeId: 'daa-m3', conf: 0.95 }]): NoteFile =>
  ({ file: { id, title: id, kind: 'notes', nodeId: 'daa-m3', institutionId: 'pce', uploaderId: 'x', at: '2026-12-01T00:00:00Z', scope: 'college', source: { kind: 'native', label: '' }, excerpt: '', ...over }, tags }) as NoteFile;
const input = (over: Partial<BuildInput> = {}): BuildInput => ({
  classFiles: [], allFiles: [], homeCollege: 'pce', nodes, prefs: emptyPrefs(), localTags: {}, now: new Date('2026-12-14T10:00:00Z'),
  exam: { name: 'Series 2', daysLeft: 6, portion: ['daa-m3'] }, practice: {}, personalise: false, classSize: 58, ...over,
});

describe('shelf candidates', () => {
  it('confidence from a page range\'s agreement score', () => {
    expect([1, 0.95, 0.85, 0.75, 0.7, 0.62].map(confidenceOf)).toEqual(['checked', 'high', 'high', 'medium', 'medium', 'low']);
  });
  it('scope: in my class, my college but not my class, or another college', () => {
    const a = nf('a');
    const b = nf('b');
    const c = nf('c', { institutionId: 'mit', scope: 'global' });
    const out = buildCandidates(input({ classFiles: [a], allFiles: [a, b, c] }));
    expect(Object.fromEntries(out.map((x) => [x.fileId, x.scope]))).toEqual({ a: 'class', b: 'college', c: 'syllabus' });
    expect(out[0].moduleLabel).toBe('DAA Module 3');
  });
  it('role and form come from the file kind, or from the uploader\'s tags when it is on this device', () => {
    const paper = nf('p', { kind: 'question-paper' });
    const slides = nf('s', { kind: 'slides' });
    const mine = nf('up-1');
    const tags = { form: { value: 'handwritten' }, role: { value: 'solutions' }, scheme: { value: '2024' }, legibility: 0.8 } as never;
    const out = buildCandidates(input({ classFiles: [paper, slides, mine], allFiles: [paper, slides, mine], localTags: { 'up-1': { tags, sha256: 'abc' } } }));
    const by = Object.fromEntries(out.map((x) => [x.fileId, x]));
    expect([by.p.role, by.s.role, by.s.form]).toEqual(['paper', 'notes', 'slides']);
    expect(by['up-1']).toMatchObject({ role: 'solutions', form: 'handwritten', scheme: '2024', legibility: 0.8, dupKey: 'abc' });
  });
  it('a range on a node the syllabus does not have is dropped; files I hid or archived are not offered', () => {
    const odd = nf('odd', {}, [{ from: 1, to: 2, nodeId: 'nope', conf: 0.9 }]);
    const hidden = nf('h');
    const old = nf('old', { at: '2026-01-01T00:00:00Z' });
    const keep = nf('keep', { at: '2026-12-13T00:00:00Z' });
    let prefs = hide(emptyPrefs(), 'h', new Date());
    prefs = closeTerm(prefs, new Date('2026-12-10T00:00:00Z'));
    const out = buildCandidates(input({ classFiles: [odd, hidden, old, keep], allFiles: [odd, hidden, old, keep], prefs }));
    expect(out.map((x) => x.fileId)).toEqual(['keep']);
  });
  it('pick runs the shelf end to end, with the reason', () => {
    const a = nf('a');
    const out = pick(input({ classFiles: [a], allFiles: [a] }));
    expect(out).toHaveLength(1);
    expect(out[0].reasons[0]).toBe('Series 2 covers DAA Module 3 in 6 days.');
  });
});

describe('api mappers for the library', () => {
  it('optional consents: latest answer per kind, absent is off', () => {
    expect(toOptionalConsents([])).toEqual({ personalise: false, class_stats: false });
    expect(toOptionalConsents([{ kind: 'personalise', granted: true }, { kind: 'class_stats', granted: false }])).toEqual({ personalise: true, class_stats: false });
  });
  it('usage: bigint strings become numbers; no row is null', () => {
    expect(toUsage({ used_bytes: '431038464', quota_bytes: '2147483648', files: '7' })).toEqual({ usedBytes: 431038464, quotaBytes: 2147483648, files: 7 });
    expect(toUsage(undefined)).toBeNull();
    expect(toUsage({ used_bytes: 'x', quota_bytes: 1, files: 0 })?.usedBytes).toBe(0);
  });
});
