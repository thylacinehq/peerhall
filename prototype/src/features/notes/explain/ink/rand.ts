/**
 * Seeded randomness for the pen. Every mark gets two streams from its id: one for its shape, one for its timing, so
 * Replay draws the very same strokes at the very same pace, and a change to the timing never moves the ink.
 */

/** FNV-1a, 32 bit. */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a tiny, fast, good-enough PRNG. Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Rng {
  /** [0, 1) */
  next(): number;
  /** A value between lo and hi. */
  range(lo: number, hi: number): number;
  /** -1 or 1. */
  sign(): number;
  /** True with probability p. */
  chance(p: number): boolean;
}

export function rng(seed: number): Rng {
  const f = mulberry32(seed);
  return {
    next: f,
    range: (lo, hi) => lo + (hi - lo) * f(),
    sign: () => (f() < 0.5 ? -1 : 1),
    chance: (p) => f() < p,
  };
}

/** The two streams of one mark. */
export function streams(id: string): { geo: Rng; time: Rng } {
  return { geo: rng(hash(`${id}:geo`)), time: rng(hash(`${id}:time`)) };
}
