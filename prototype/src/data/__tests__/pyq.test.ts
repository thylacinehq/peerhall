import { describe, expect, it } from 'vitest';
import { askedIn, marksPart, pastQuestions, timesAsked } from '../seed-pyq';

describe('seed-pyq counts', () => {
  it('has 33 past questions with unique ids', () => {
    expect(pastQuestions).toHaveLength(33);
    expect(new Set(pastQuestions.map((p) => p.id)).size).toBe(33);
  });

  it('timesAsked matches the seed, pinned', () => {
    expect(timesAsked('daa-m3', 'Dijkstra')).toBe(3);
    expect(timesAsked('daa-m3', '0/1 knapsack')).toBe(2);
    expect(timesAsked('cn-m2', 'Subnetting')).toBe(3);
    expect(timesAsked('cn-m2', 'TCP and congestion control')).toBe(2);
    expect(timesAsked('ml-m3', 'Support vector machines')).toBe(2);
    expect(timesAsked('daa-m3', 'No such topic')).toBe(0);
    expect(timesAsked('no-such-node', 'Dijkstra')).toBe(0);
  });

  it('timesAsked agrees with a direct count of the seed', () => {
    for (const p of pastQuestions) {
      expect(timesAsked(p.nodeId, p.topic)).toBe(pastQuestions.filter((x) => x.nodeId === p.nodeId && x.topic === p.topic).length);
    }
  });

  it('askedIn lists topics most asked first, pinned for daa-m3', () => {
    expect(askedIn('daa-m3')).toEqual([
      { topic: 'Dijkstra', n: 3 },
      { topic: '0/1 knapsack', n: 2 },
      { topic: 'Matrix chain multiplication', n: 1 },
      { topic: 'Kruskal', n: 1 },
    ]);
    expect(askedIn('no-such-node')).toEqual([]);
  });

  it('askedIn counts sum to the questions of the module', () => {
    for (const id of new Set(pastQuestions.map((p) => p.nodeId))) {
      const sum = askedIn(id).reduce((a, t) => a + t.n, 0);
      expect(sum).toBe(pastQuestions.filter((p) => p.nodeId === id).length);
      const ns = askedIn(id).map((t) => t.n);
      expect(ns).toEqual([...ns].sort((a, b) => b - a));
    }
  });
});

describe('marksPart', () => {
  it('names the marks, or says nothing when a question read from a paper has none', () => {
    expect(marksPart(7)).toBe(' · 7 marks');
    expect(marksPart(0)).toBe('');
  });
});
