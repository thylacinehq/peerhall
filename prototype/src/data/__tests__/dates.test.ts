import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { daysUntil } from '../store';

describe('daysUntil', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 10, 15, 30)); // 10 Dec 2026, 15:30 local
  });
  afterEach(() => vi.useRealTimers());

  it('gives the same number for two times on the same calendar date', () => {
    const early = new Date(2026, 11, 15, 0, 5).toISOString();
    const late = new Date(2026, 11, 15, 23, 59).toISOString();
    expect(daysUntil(early)).toBe(daysUntil(late));
    expect(daysUntil(early)).toBe(5);
  });

  it('is 0 later today and even earlier today, -1 yesterday', () => {
    expect(daysUntil(new Date(2026, 11, 10, 23, 59).toISOString())).toBe(0);
    expect(daysUntil(new Date(2026, 11, 10, 0, 1).toISOString())).toBe(0);
    expect(daysUntil(new Date(2026, 11, 9, 23, 59).toISOString())).toBe(-1);
  });

  it('crosses midnight as a whole day even when under 24 hours apart', () => {
    vi.setSystemTime(new Date(2026, 11, 10, 23, 50));
    expect(daysUntil(new Date(2026, 11, 11, 0, 10).toISOString())).toBe(1);
  });
});
