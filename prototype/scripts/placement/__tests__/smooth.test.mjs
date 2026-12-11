import { describe, it, expect } from 'vitest';
import { viterbi, twoLevelCost, smoothPlacements } from '../smooth.mjs';

const onehot = (n, k, v = 1) => Array.from({ length: n }, (_, i) => (i === k ? v : 0));

describe('viterbi', () => {
  it('returns [] for no pages', () => expect(viterbi([], () => 0)).toEqual([]));
  it('follows the evidence when switching is free', () => {
    const e = [onehot(3, 0), onehot(3, 2), onehot(3, 1)];
    expect(viterbi(e, (i, j) => (i === j ? 0 : 0))).toEqual([0, 2, 1]);
  });
  it('pulls a lone weak outlier back into the run when switching is dear', () => {
    const e = [onehot(2, 0), onehot(2, 0), onehot(2, 1, 0.3), onehot(2, 0), onehot(2, 0)];
    expect(viterbi(e, (i, j) => (i === j ? 0 : 1))).toEqual([0, 0, 0, 0, 0]);
  });
  it('still switches for a sustained change', () => {
    const e = [0, 0, 0, 1, 1, 1].map((k) => onehot(2, k));
    expect(viterbi(e, (i, j) => (i === j ? 0 : 1))).toEqual([0, 0, 0, 1, 1, 1]);
  });
});

describe('twoLevelCost', () => {
  const cost = twoLevelCost(['a', 'a', 'b'], 0.3, 1);
  it('is free to stay, cheap inside a module, dear across modules', () => {
    expect(cost(0, 0)).toBe(0);
    expect(cost(0, 1)).toBe(0.3);
    expect(cost(0, 2)).toBe(1);
  });
});

describe('smoothPlacements', () => {
  const modules = ['m1', 'm1', 'm2'];
  const page = (k, v = 1) => ({ norm: Float64Array.from(onehot(3, k, v)), noText: false });
  it('keeps a module run through a one-page topic wobble inside the module (cheap) but not across modules (dear)', () => {
    const pages = [page(0), page(0), page(2, 0.5), page(0), page(0)];
    expect(smoothPlacements(pages, modules)).toEqual([0, 0, 0, 0, 0]);
  });
  it('lets neighbours decide a page with no text', () => {
    const pages = [page(2), { norm: new Float64Array(3), noText: true }, page(2)];
    expect(smoothPlacements(pages, modules)).toEqual([2, 2, 2]);
  });
  it('an independent LLM vote can win over a weaker BM25 pick', () => {
    const p = { norm: Float64Array.from([0.6, 0.5, 0]), noText: false, llm: 1 };
    expect(smoothPlacements([p], modules)).toEqual([1]);
  });
  it('places a page with no evidence at all as none (state N) when the llm says none', () => {
    const p = { norm: new Float64Array(3), noText: false, llm: -1 };
    expect(smoothPlacements([p], modules)).toEqual([3]);
  });
});
