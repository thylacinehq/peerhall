import { describe, expect, it } from 'vitest';
import { clockLeft, clockPause, clockResume, clockStart } from '../toast-clock';
import { UNDO_MS } from '../../data/pending-delete';

describe('undo clock', () => {
  it('one undo window for the whole app: 6 seconds', () => {
    expect(UNDO_MS).toBe(6000);
  });
  it('runs down with time', () => {
    const c = clockStart(1000, 6000);
    expect(clockLeft(c, 1000)).toBe(6000);
    expect(clockLeft(c, 3500)).toBe(3500);
    expect(clockLeft(c, 99999)).toBe(0);
  });
  it('holds while paused (hover or focus) and carries on after', () => {
    let c = clockStart(0, 6000);
    c = clockPause(c, 2000);
    expect(clockLeft(c, 2000)).toBe(4000);
    expect(clockLeft(c, 60000)).toBe(4000);
    c = clockResume(c, 60000);
    expect(clockLeft(c, 61000)).toBe(3000);
  });
  it('pausing twice or resuming a running clock changes nothing', () => {
    let c = clockPause(clockStart(0, 6000), 1000);
    expect(clockPause(c, 5000)).toBe(c);
    c = clockResume(c, 2000);
    expect(clockResume(c, 3000)).toBe(c);
    expect(clockLeft(c, 3000)).toBe(4000);
  });
});
