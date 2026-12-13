import { format, formatDistanceToNowStrict, isToday, isYesterday } from './datefmt';

export const clock = (iso: string) => format(new Date(iso), 'h:mm a');

export function dayLabel(iso: string) {
  const d = new Date(iso);
  if (isToday(d)) return 'Today';
  if (isYesterday(d)) return 'Yesterday';
  return format(d, 'EEEE, d MMM');
}

export const ago = (iso: string) => `${formatDistanceToNowStrict(new Date(iso))} ago`;

export const dayKey = (iso: string) => format(new Date(iso), 'yyyy-MM-dd');
