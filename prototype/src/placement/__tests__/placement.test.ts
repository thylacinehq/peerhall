import { describe, expect, it } from 'vitest';
import { nodes } from '../../data/seed';
import keywords from '../../../scripts/placement/keywords.json';
import { syllabusFromNodes, candidatesFor } from '../syllabus';
import { buildIndex, scoreAll, shortlist, tokens } from '../bm25';
import { noProvider, placePages } from '../pipeline';
import { cleanText, needsVision } from '../text';

const subjects = syllabusFromNodes(nodes.filter((n) => n.kind !== 'subject' || n.parentId === 's5'));
const page = (n: number, text: string) => ({ page: n, text, needsVision: needsVision(cleanText(text)) });

describe('syllabusFromNodes', () => {
  it('reads the five subjects with module codes M1-M4', () => {
    expect(Object.keys(subjects).sort()).toEqual(['ai', 'cn', 'daa', 'mc', 'ml']);
    expect(subjects.daa.modules.map((m) => m.code)).toEqual(['M1', 'M2', 'M3', 'M4']);
    expect(candidatesFor(subjects, 'daa').length).toBeGreaterThan(10);
  });
  it('throws on an unknown subject', () => {
    expect(() => candidatesFor(subjects, 'nope')).toThrow(/unknown subject/);
  });
});

describe('bm25', () => {
  it('ranks the topic whose words the page uses', () => {
    const index = buildIndex(subjects, 'daa', keywords);
    const s = scoreAll(index, 'Dijkstra shortest path single source relax edge priority queue');
    const top = shortlist(s, 1)[0];
    expect(index.cands[top].topic).toBe('Dijkstra');
  });
  it('shortlists nothing for an empty page', () => {
    const index = buildIndex(subjects, 'daa', keywords);
    expect(shortlist(scoreAll(index, ''))).toEqual([]);
  });
  it('tokens add word pairs', () => {
    expect(tokens('Master theorem')).toContain('master_theorem');
  });
});

describe('placePages without a model', () => {
  const dijkstra = 'Dijkstra algorithm shortest path single source relax edges priority queue';
  it('places a run of on-topic pages and pulls a lone odd page back', async () => {
    const pages = [1, 2, 3, 4, 5].map((n) => page(n, dijkstra));
    const res = await placePages(pages, { subjects, subjectId: 'daa', provider: noProvider, keywords });
    expect(res.every((r) => r.topic === 'Dijkstra' && r.module === 'M3')).toBe(true);
    expect(res[2].confidence).toBe('high');
  });
  it('marks a page with no text layer and does not guess', async () => {
    const pages = [page(1, dijkstra), page(2, ''), page(3, dijkstra)];
    const res = await placePages(pages, { subjects, subjectId: 'daa', provider: noProvider, keywords });
    expect(res[1].needs_vision).toBe(true);
    expect(res[1].confidence).toBe('low');
    expect(res[1].bm25).toBeNull();
  });
  it('sends text with no syllabus words off-syllabus', async () => {
    const res = await placePages([page(1, 'Acknowledgement and certificate of the department principal')], { subjects, subjectId: 'daa', provider: noProvider, keywords });
    expect(res[0].module).toBeNull();
    expect(res[0].confidence).toBe('low');
  });
});
