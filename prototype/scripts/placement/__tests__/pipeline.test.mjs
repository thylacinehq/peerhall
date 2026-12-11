import { describe, it, expect } from 'vitest';
import { placePages } from '../pipeline.mjs';
import { loadSyllabus } from '../syllabus.mjs';
import { mockProvider } from '../llm.mjs';

describe('pipeline on the real syllabus', () => {
  const subjects = loadSyllabus();
  const pages = [
    { page: 1, text: 'Dijkstra single source shortest path relaxation distance array', needsVision: false },
    { page: 2, text: '', needsVision: true },
    { page: 3, text: 'Dijkstra shortest path priority queue relax edges', needsVision: false },
  ];
  it('marks a page with no text layer for vision and lets neighbours place it', async () => {
    const out = await placePages(pages, { subjects, subjectId: 'daa', provider: mockProvider });
    expect(out[1].needs_vision).toBe(true);
    expect(out[1].confidence).toBe('low');
    expect(out[1].topic).toBe('Dijkstra');
    expect(out[0]).toMatchObject({ module: 'M3', topic: 'Dijkstra' });
  });
  it('rejects an unknown subject', async () => {
    await expect(placePages(pages, { subjects, subjectId: 'zzz', provider: mockProvider })).rejects.toThrow(/unknown subject/);
  });
});
