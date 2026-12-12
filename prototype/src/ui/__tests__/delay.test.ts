import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SKELETON_DELAY_MS, afterDelay } from '../delay';

describe('afterDelay', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows nothing before 300 ms and fires at 300 ms', () => {
    expect(SKELETON_DELAY_MS).toBe(300);
    const show = vi.fn();
    afterDelay(SKELETON_DELAY_MS, show);
    vi.advanceTimersByTime(299);
    expect(show).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('a load that finishes first cancels the skeleton', () => {
    const show = vi.fn();
    const cancel = afterDelay(SKELETON_DELAY_MS, show);
    vi.advanceTimersByTime(120);
    cancel();
    vi.advanceTimersByTime(1000);
    expect(show).not.toHaveBeenCalled();
  });
});
