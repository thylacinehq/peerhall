// Dates, times and the time of day, in the device's own locale (docs/specs/apple/00-system.md, conflicts 11 and 12).
// Nothing here names a country, a timezone, a date order or a 12/24-hour clock: Intl picks all of that.

export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'late';

/** Device clock, hours only, no timezone: 5-11 morning, 12-16 afternoon, 17-22 evening, 23-4 late. */
export function timeOfDay(hour: number): TimeOfDay {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 23) return 'evening';
  return 'late';
}

/** "Monday 14 December" or "Monday, December 14", whichever the locale writes. */
export const formatDate = (d: Date, opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }, locale?: string) =>
  new Intl.DateTimeFormat(locale, opts).format(d);

/** A wall-clock "HH:MM" from the timetable, in the locale's own clock ("9:00 am", "09:00", "9:00 AM"). */
export function formatClock(hhmm: string, locale?: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(new Date(2001, 0, 1, h, m || 0));
}

/** The device's local calendar date as YYYY-MM-DD, for once-a-day keys. Not UTC: midnight is the student's. */
export const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
