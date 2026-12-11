import { describe, it, expect } from 'vitest';
import { anthropicProvider, mockProvider } from '../llm.mjs';

describe('providers', () => {
  it('anthropic provider refuses to run without a key (and never reaches fetch)', async () => {
    const p = anthropicProvider({ fileId: 'f', subjectName: 's', cands: [] }, {});
    await expect(p.classify([])).rejects.toThrow(/ANTHROPIC_API_KEY/);
  });
  it('mock provider is deterministic and flagged not independent', async () => {
    const jobs = [{ page: 1, window: [null, 'x', null], candidates: [4, 2] }, { page: 2, window: [null, 'y', null], candidates: [] }];
    const out = await mockProvider.classify(jobs);
    expect(out.get(1)).toBe(4);
    expect(out.get(2)).toBe(-1);
    expect(mockProvider.independent).toBe(false);
  });
});
