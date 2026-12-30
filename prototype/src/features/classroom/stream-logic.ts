// Classroom: the rules behind the Now strip, the "New since you looked" divider and a guessed due date
// (docs/specs/apple/classroom.md). Pure where it can be, so it is tested without a DOM.
// Times and dates go through Intl with the device locale: no timezone, date order or clock is assumed here.

import type { ClassTimetable, ID, ModuleState } from '../../data/types';
import type { SlotInfo } from '../../data/api/types';
import type { NoticeCard } from '../../ingest/notice';
import { dayPlan, nextClassDay, toMin } from '../../data/week';
import { formatClock } from '../../ui/intl';
import { REAL } from '../../data/mode';

export interface NowStrip {
  /** One line: "Now · ML, until 10:00 · Next DAA 10:00". */
  text: string;
  /** How much of the current period has passed, 0 to 1, when there is one. */
  progress?: number;
}

/**
 * What is on right now, from the class timetable. Undefined when there is no timetable, so the strip is hidden
 * rather than empty. `isLab` merges a lab's consecutive periods into one, as the week grid does.
 */
export function nowStrip(tt: ClassTimetable, slots: Record<ID, SlotInfo>, now: Date, locale?: string): NowStrip | undefined {
  if (!tt.periods.length || !tt.days.length) return undefined;
  const t = (hhmm: string) => formatClock(hhmm, locale);
  const code = (id: ID | null) => (id ? slots[id]?.code ?? '' : '');
  const tomorrow = () => {
    const next = nextClassDay(tt, now);
    if (next?.inDays !== 1) return '';
    const first = dayPlan(tt, next.day, undefined, (id) => !!slots[id]?.lab).find((r) => r.slot);
    return first ? ` · Tomorrow starts ${t(first.start)} with ${code(first.slot)}` : '';
  };
  const today = now.getDay() as ClassTimetable['days'][number];
  const rows = dayPlan(tt, today, now, (id) => !!slots[id]?.lab);
  if (!rows.some((r) => r.slot)) return { text: `No classes today${tomorrow()}` };
  const mins = now.getHours() * 60 + now.getMinutes();
  const cur = rows.find((r) => r.state === 'now');
  const next = rows.find((r) => r.state === 'later' && r.slot);
  const nextText = next ? ` · Next ${code(next.slot)} ${t(next.start)}` : '';
  if (cur) {
    const progress = Math.min(1, Math.max(0, (mins - toMin(cur.start)) / Math.max(1, toMin(cur.end) - toMin(cur.start))));
    const what = cur.slot ? `Now · ${code(cur.slot)}, until ${t(cur.end)}` : `Free now, until ${t(cur.end)}`;
    return { text: `${what}${nextText}`, progress };
  }
  if (next) return { text: `Next · ${code(next.slot)} at ${t(next.start)}` };
  return { text: `No more classes today${tomorrow()}` };
}

// ---------- New since you looked ----------

export const STREAM_SEEN_KEY = 'peerhall-stream-seen';

/** When the student last looked at the stream (ISO), or undefined on a first visit. */
export function readSeen(): string | undefined {
  try {
    const v = localStorage.getItem(STREAM_SEEN_KEY);
    return v && Number.isFinite(Date.parse(v)) ? v : undefined;
  } catch {
    return undefined;
  }
}

export function writeSeen(iso: string): void {
  try {
    localStorage.setItem(STREAM_SEEN_KEY, iso);
  } catch {
    /* storage full or blocked: the divider just shows again next time */
  }
}

/** How many items (newest first) arrived after the last look. Zero on a first visit: nothing is "new" to someone who never looked. */
export function countNew(ats: string[], seen: string | undefined): number {
  if (!seen) return 0;
  const s = Date.parse(seen);
  return ats.filter((a) => Date.parse(a) > s).length;
}

/** "9:40 pm" today, else "Mon 9:40 pm" (or the locale's own words and clock). */
export function seenLabel(seen: string, now: Date, locale?: string): string {
  const d = new Date(seen);
  const sameDay = d.toDateString() === now.toDateString();
  const opts: Intl.DateTimeFormatOptions = sameDay ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'short', hour: 'numeric', minute: '2-digit' };
  return new Intl.DateTimeFormat(locale, opts).format(d);
}

// ---------- Composer examples ----------

export const COMPOSER_USED_KEY = 'peerhall-composer-used';

/** The "Try one" examples show until the student adds a first real notice, then never again. */
export function composerUsed(): boolean {
  try {
    return localStorage.getItem(COMPOSER_USED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markComposerUsed(): void {
  try {
    localStorage.setItem(COMPOSER_USED_KEY, '1');
  } catch {
    /* ignore */
  }
}

// ---------- Guessed dates ----------

/**
 * A due line that never prints a guess as fact. Sure: "Due Wed 16 Dec". Not sure between readings:
 * "Due 5 Jan or 1 May?" (shown in copper until the student picks). No date: "No date".
 */
export function dueLine(due: string | undefined, options: string[], unsure: boolean): { text: string; guessed: boolean } {
  if (unsure && options.length > 1) return { text: `Due ${options.join(' or ')}?`, guessed: true };
  if (unsure && options.length === 1) return { text: `Due ${options[0]}?`, guessed: true };
  if (due) return { text: `Due ${due}`, guessed: false };
  return { text: 'No date', guessed: false };
}

/** What is still missing before a card can be added, named plainly ("Pick a date above first"). */
export function missingLine(needDate: boolean, needSubject: boolean): string {
  if (needDate && needSubject) return 'Pick a date and a subject above first.';
  if (needDate) return 'Pick a date above first.';
  if (needSubject) return 'Pick a subject above first.';
  return 'Settle the question above first.';
}

// ---------- The module to practise ----------

const ORDER: Record<ModuleState, number> = { shaky: 0, due: 1, untouched: 2, solid: 3 };

/** The shakiest exam-portion module that has practice cards, or undefined. Never a hard-coded module. */
export function shakiestWithDeck(portion: ID[], state: (id: ID) => ModuleState, hasDeck: (id: ID) => boolean): ID | undefined {
  return portion
    .filter((m) => hasDeck(m) && state(m) !== 'solid')
    .sort((a, b) => ORDER[state(a)] - ORDER[state(b)])[0];
}

/**
 * Where the exam card's button goes. The demo practises the shakiest module that has a deck. Signed in there is no
 * practice (#37): the button opens the notes of the shakiest portion module instead.
 */
export function examStep(real: boolean, portion: ID[], state: (id: ID) => ModuleState, hasDeck: (id: ID) => boolean): { id: ID; to: string; practice: boolean } | undefined {
  const id = real ? shakiestWithDeck(portion, state, () => true) : shakiestWithDeck(portion, state, hasDeck);
  if (!id) return undefined;
  return real ? { id, to: `/notes?node=${encodeURIComponent(id)}`, practice: false } : { id, to: `/practice/${id}`, practice: true };
}

const SERVER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Postable = Pick<NoticeCard, 'id' | 'from' | 'postedBy' | 'postedByMe' | 'waiting' | 'layer'>;

/** Said on a college- or syllabus-wide post that only its poster sees so far. */
export const WAITING_LINE = 'waiting for one more person to confirm';

/**
 * Whose notice this is. A card only on this device is the person's own; a class notice names its first poster. A wider
 * post that still waits for a second person says so: nobody else sees it yet. A confirmed one names nobody, because its
 * readers are in other classes and do not know the poster.
 */
export function byline(c: Postable, real = REAL): string {
  const others = c.layer === 'college' ? 'people at your college' : c.layer === 'ktu' ? 'people on your syllabus' : c.postedBy || 'a classmate';
  const by = c.from ? c.from.author : !SERVER_ID.test(c.id) || c.postedByMe ? 'Posted by you' : `Posted by ${others}`;
  // Signed in, a card still on this device has not reached anyone who could confirm it.
  return c.waiting && (!real || SERVER_ID.test(c.id)) ? `${by}, ${WAITING_LINE}` : by;
}

/** For more people than the class: the server takes no "Looks right" on it (posting it again confirms it) and names nobody. */
export const isWide = (c: Pick<NoticeCard, 'layer'>): boolean => !!c.layer && c.layer !== 'class';

/** Remove is offered only to whoever can take it back: the poster, or the device that holds the only copy. */
export const canRemove = (c: Postable): boolean => !SERVER_ID.test(c.id) || !!c.postedByMe;
