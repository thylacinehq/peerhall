import { afterEach, describe, expect, it, vi } from 'vitest';
import * as df from 'date-fns';
import * as mine from '../ui/datefmt';

afterEach(() => vi.useRealTimers());

const SAMPLES = ['2026-01-01T00:00:00', '2026-03-08T12:05:00', '2026-12-13T23:59:00', '2024-02-29T09:30:00', '2026-07-04T13:07:00'];
const PATTERNS = ['EEEE d MMMM', 'EEE d MMM', 'd MMM, h:mm a', 'd MMM yyyy', 'd MMM yyyy, h:mm a', 'h:mm a', 'EEEE, d MMM', 'yyyy-MM-dd'];

describe('datefmt matches date-fns', () => {
  it('format', () => {
    for (const s of SAMPLES) for (const p of PATTERNS) expect(mine.format(new Date(s), p)).toBe(df.format(new Date(s), p));
  });
  it('parseISO', () => {
    for (const s of ['2026-05-02', '2026-05-02T10:00:00', '2026-05-02T10:00:00Z']) expect(mine.parseISO(s).getTime()).toBe(df.parseISO(s).getTime());
  });
  it('calendar arithmetic', () => {
    const a = new Date('2026-03-08T23:30:00'), b = new Date('2026-03-01T00:10:00');
    expect(mine.differenceInCalendarDays(a, b)).toBe(df.differenceInCalendarDays(a, b));
    expect(mine.differenceInCalendarDays(b, a)).toBe(df.differenceInCalendarDays(b, a));
    for (const s of SAMPLES) {
      const d = new Date(s);
      expect(mine.addDays(d, 9).getTime()).toBe(df.addDays(d, 9).getTime());
      expect(mine.addDays(d, -40).getTime()).toBe(df.addDays(d, -40).getTime());
      expect(mine.startOfWeek(d, { weekStartsOn: 1 }).getTime()).toBe(df.startOfWeek(d, { weekStartsOn: 1 }).getTime());
    }
  });
  it('isToday / isYesterday', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T10:00:00'));
    for (const s of ['2026-12-13T00:00:01', '2026-12-12T23:59:00', '2026-12-11T12:00:00', '2026-12-14T00:00:00']) {
      expect(mine.isToday(new Date(s))).toBe(df.isToday(new Date(s)));
      expect(mine.isYesterday(new Date(s))).toBe(df.isYesterday(new Date(s)));
    }
  });
  it('formatDistanceToNowStrict', () => {
    vi.useFakeTimers();
    const now = new Date('2026-12-13T10:00:00');
    vi.setSystemTime(now);
    const offsets = [0, 1, 29, 59, 60, 89, 90, 3599, 3600, 5400, 86399, 86400, 129600, 86400 * 10, 86400 * 29, 86400 * 30, 86400 * 45, 86400 * 200, 86400 * 364, 86400 * 365, 86400 * 400, 86400 * 800, 86400 * 1200];
    for (const o of offsets) for (const sign of [1, -1]) {
      const d = new Date(now.getTime() + sign * o * 1000);
      expect(mine.formatDistanceToNowStrict(d)).toBe(df.formatDistanceToNowStrict(d));
      expect(mine.formatDistanceToNowStrict(d, { addSuffix: true })).toBe(df.formatDistanceToNowStrict(d, { addSuffix: true }));
    }
  });
});
