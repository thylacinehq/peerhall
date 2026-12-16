import type { ClassStage } from '../../data/api/types';

/**
 * When to ask the class "New term?" (gap #14). The class confirms a move; the calendar only suggests one, so this
 * reads data only: the stage the class is in, the last stage its scheme places courses in, and when it got there.
 * How long a stage lasts is not in the data. A scheme whose word for a stage is a year gets 12 months; anything
 * else gets 6, about half a year. No month, country or term calendar is assumed.
 */
export const monthsPerStage = (word: string) => (/year/i.test(word) ? 12 : 6);

/** "Not yet" hides the card on this device for this long. */
export const SNOOZE_DAYS = 14;
const SNOOZE_KEY = 'peerhall-stage-snooze';

/** The scheme's own label for the next stage, e.g. "Semester 6". Null when the scheme has no next stage or the class is at the cap. */
export function nextStage(s: ClassStage): { n: number; label: string } | null {
  const n = s.stage + 1;
  if (n > 8 || (s.count !== undefined && n > s.count)) return null;
  return { n, label: `${s.word} ${n}` };
}

/** True once the class has sat on its stage for about a stage's length. */
export function likelyEnded(s: ClassStage, now: Date = new Date()): boolean {
  if (!nextStage(s)) return false;
  const since = new Date(s.since);
  if (Number.isNaN(since.getTime())) return false;
  const due = new Date(since);
  due.setUTCMonth(due.getUTCMonth() + monthsPerStage(s.word));
  return now.getTime() >= due.getTime();
}

const snoozeTag = (s: ClassStage) => `${s.classId}:${s.stage}`;

export function snoozed(s: ClassStage, now: Date = new Date()): boolean {
  try {
    const raw = localStorage.getItem(SNOOZE_KEY);
    if (!raw) return false;
    const v = JSON.parse(raw) as { tag?: string; until?: number };
    return v.tag === snoozeTag(s) && typeof v.until === 'number' && now.getTime() < v.until;
  } catch {
    return false;
  }
}

export function snooze(s: ClassStage, now: Date = new Date()): void {
  try {
    localStorage.setItem(SNOOZE_KEY, JSON.stringify({ tag: snoozeTag(s), until: now.getTime() + SNOOZE_DAYS * 86_400_000 }));
  } catch {
    /* storage blocked: the card comes back next visit, which is harmless */
  }
}

/** Show the card: the term has likely ended and nobody said "Not yet" on this device in the last two weeks. */
export const showStagePrompt = (s: ClassStage | null | undefined, now: Date = new Date()) => !!s && likelyEnded(s, now) && !snoozed(s, now);
