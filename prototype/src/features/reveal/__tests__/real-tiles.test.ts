import { describe, expect, it } from 'vitest';
import { realTiles } from '../useReveal';
import type { Visible } from '../../../data/reveal';

const all = (on: boolean) =>
  Object.fromEntries(
    ['subjects', 'comingUp', 'today', 'statExam', 'statDue', 'statReady', 'statStudied', 'ready', 'guide', 'focus', 'goal', 'circle', 'asked', 'shelf'].map((t) => [t, on]),
  ) as Visible['tiles'];

describe('Home tiles signed in', () => {
  it('shows "Due this week" whenever the reveal shows it: its rows are the class notices, so it is real data', () => {
    const v = { calm: true, day: 3, tabs: { today: true, notes: true, search: true, classroom: true, me: true }, tiles: all(true) } as Visible;
    expect(realTiles(v).tiles.statDue).toBe(true);
    expect(realTiles({ ...v, tiles: all(false) }).tiles.statDue).toBe(false);
  });

  it('still keeps the tiles with no real source out', () => {
    const v = { calm: true, day: 3, tabs: { today: true, notes: true, search: true, classroom: true, me: true }, tiles: all(true) } as Visible;
    const t = realTiles(v).tiles;
    expect([t.statReady, t.statStudied, t.ready, t.guide, t.focus, t.goal, t.circle, t.asked]).toEqual([false, false, false, false, false, false, false, false]);
  });
});
