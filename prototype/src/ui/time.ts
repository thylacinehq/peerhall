import { differenceInCalendarDays, format, formatDistanceToNowStrict } from './datefmt';

// Clock and day words follow the device's locale and hour cycle (docs/specs/apple/me-settings.md, "Formatting
// rules"). No 'h:mm a' and no 'd MMM': Intl decides 12/24 hours and the date order.

/** "9:05 pm", "21:05" or "9:05 PM", whichever the device writes. */
export const clock = (iso: string, locale?: string) =>
  new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

/** "Today", "Yesterday", otherwise the locale's weekday and date ("Saturday 12 Dec", "Saturday, Dec 12"). */
export function dayLabel(iso: string, now = new Date(), locale?: string) {
  const d = new Date(iso);
  const diff = differenceInCalendarDays(d, now);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'short' }).format(d);
}

export const ago = (iso: string) => `${formatDistanceToNowStrict(new Date(iso))} ago`;

/** A short "how long ago" for a list: "now", else the locale's narrow words ("3h ago", "vor 3 Std."). */
export function shortAgo(iso: string, now = Date.now(), locale?: string): string {
  const s = Math.round((now - Date.parse(iso)) / 1000);
  if (s < 60) return 'now';
  const [n, unit]: [number, Intl.RelativeTimeFormatUnit] =
    s < 3600 ? [Math.round(s / 60), 'minute']
      : s < 86400 ? [Math.round(s / 3600), 'hour']
        : s < 86400 * 30 ? [Math.round(s / 86400), 'day']
          : s < 86400 * 365 ? [Math.round(s / (86400 * 30)), 'month']
            : [Math.round(s / (86400 * 365)), 'year'];
  return new Intl.RelativeTimeFormat(locale, { style: 'narrow', numeric: 'always' }).format(-n, unit);
}

export const dayKey = (iso: string) => format(new Date(iso), 'yyyy-MM-dd');
