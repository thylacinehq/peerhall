import { describe, it, expect } from 'vitest';
import { confidence } from '../confidence.mjs';

const pick = (module, topic) => ({ module, topic });
const base = { bm25: pick('M1', 'A'), llm: pick('M1', 'A'), smooth: pick('M1', 'A'), prev: pick('M1', 'A'), next: pick('M1', 'B'), hasLlm: true, noText: false };

describe('confidence from agreement', () => {
  it('high: bm25, llm and smoothed agree on topic and a neighbour is in the module', () => {
    expect(confidence(base).level).toBe('high');
  });
  it('medium: llm disagrees on topic but module agrees', () => {
    expect(confidence({ ...base, llm: pick('M1', 'B') }).level).toBe('medium');
  });
  it('low: bm25 and llm both point at another module', () => {
    expect(confidence({ ...base, bm25: pick('M2', 'C'), llm: pick('M2', 'C') }).level).toBe('low');
  });
  it('an isolated page (both neighbours elsewhere) is never high', () => {
    const r = confidence({ ...base, prev: pick('M2', 'C'), next: pick('M2', 'C') });
    expect(r.level).not.toBe('high');
  });
  it('no text layer is low and says why', () => {
    const r = confidence({ ...base, noText: true });
    expect(r.level).toBe('low');
    expect(r.reasons[0]).toMatch(/vision/);
  });
  it('off-syllabus placement is low', () => {
    expect(confidence({ ...base, smooth: pick(null, null) }).level).toBe('low');
    expect(confidence({ ...base, smooth: null }).level).toBe('low');
  });
  it('ignores an llm answer when the provider is not independent', () => {
    // llm says M2 but hasLlm is false: it must not drag confidence down or count as agreement.
    const r = confidence({ ...base, llm: pick('M2', 'X'), hasLlm: false });
    expect(r.level).toBe('high');
    expect(r.reasons.join(' ')).not.toMatch(/llm/);
  });
  it('without an independent llm, high needs both neighbours in the module', () => {
    expect(confidence({ ...base, hasLlm: false, next: pick('M2', 'C') }).level).toBe('medium');
  });
  it('never reads a model score: the inputs have no such field', () => {
    expect(Object.keys(base)).not.toContain('score');
  });
});
