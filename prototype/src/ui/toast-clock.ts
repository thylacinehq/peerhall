/** The undo window as data: how long it runs, how much has gone, and whether it is held (hover or focus). */
export interface Clock {
  total: number;
  /** When the current run started. */
  startedAt: number;
  /** Time used before the current run. */
  used: number;
  /** Set while held. */
  pausedAt: number | null;
}

export const clockStart = (now: number, total: number): Clock => ({ total, startedAt: now, used: 0, pausedAt: null });

export function clockLeft(c: Clock, now: number): number {
  const ran = c.pausedAt !== null ? c.used : c.used + (now - c.startedAt);
  return Math.max(0, c.total - ran);
}

export function clockPause(c: Clock, now: number): Clock {
  if (c.pausedAt !== null) return c;
  return { ...c, used: c.used + (now - c.startedAt), pausedAt: now };
}

export function clockResume(c: Clock, now: number): Clock {
  if (c.pausedAt === null) return c;
  return { ...c, startedAt: now, pausedAt: null };
}
