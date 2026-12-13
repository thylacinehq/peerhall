import { describe, expect, it } from 'vitest';
import { FILLED_AT, frameAt, holdAt, LOOP_MS, SCENES, sceneLength, STATIC_FRAME, TIMING } from '../demoTimeline';

describe('hero demo timeline', () => {
  it('starts empty on the first query', () => {
    expect(frameAt(0)).toMatchObject({ scene: 0, typed: 0, shown: 0, rung: -1, leaving: false });
  });
  it('types one character at a time, never past the query', () => {
    const q = SCENES[0].query;
    expect(frameAt(TIMING.lead + 1).typed).toBe(1);
    expect(frameAt(TIMING.lead + TIMING.perChar * 3 + 1).typed).toBe(4);
    expect(frameAt(TIMING.lead + TIMING.perChar * 50).typed).toBe(q.length);
  });
  it('reveals results one by one after typing', () => {
    const s = SCENES[0];
    const start = TIMING.lead + s.query.length * TIMING.perChar + TIMING.beforeResults;
    expect(frameAt(start - 1).shown).toBe(0);
    expect(frameAt(start).shown).toBe(1);
    expect(frameAt(start + TIMING.perResult).shown).toBe(2);
    expect(frameAt(start + TIMING.perResult * 10).shown).toBe(s.results.length);
  });
  it('widens the scope ladder on the second query', () => {
    const base = sceneLength(SCENES[0]);
    const s = SCENES[1];
    const start = base + TIMING.lead + s.query.length * TIMING.perChar + TIMING.beforeResults;
    expect(frameAt(start).scene).toBe(1);
    expect(frameAt(start).rung).toBe(0);
    expect(frameAt(start + TIMING.perResult).rung).toBe(1);
    expect(frameAt(start + TIMING.perResult * 2).rung).toBe(2);
  });
  it('loops and dims before each switch', () => {
    expect(frameAt(LOOP_MS)).toEqual(frameAt(0));
    expect(frameAt(sceneLength(SCENES[0]) - 1).leaving).toBe(true);
  });
  it('has a static frame that is the finished first scene', () => {
    expect(STATIC_FRAME.shown).toBe(SCENES[0].results.length);
    expect(STATIC_FRAME.typed).toBe(SCENES[0].query.length);
  });
});

describe('first paint', () => {
  it('starts on a filled frame: the first scene typed and all its results shown', async () => {
    const { FILLED_AT, frameAt, SCENES } = await import('../demoTimeline');
    const f = frameAt(FILLED_AT);
    expect(f.scene).toBe(0);
    expect(f.typed).toBe(SCENES[0].query.length);
    expect(f.shown).toBe(SCENES[0].results.length);
    expect(f.leaving).toBe(false);
  });
});

describe('holdAt', () => {
  it('a paused demo always shows a filled scene', () => {
    for (let ms = 0; ms < LOOP_MS * 2; ms += 97) {
      const f = frameAt(holdAt(ms));
      const s = SCENES[f.scene];
      expect(f.typed).toBe(s.query.length);
      expect(f.shown).toBe(s.results.length);
      expect(f.leaving).toBe(false);
    }
  });
  it('leaves an already-filled moment alone', () => {
    expect(holdAt(FILLED_AT + 10)).toBe(FILLED_AT + 10);
  });
});
