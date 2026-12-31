import type { ChatMessage } from '../../data/api/types';
import { dayLabel } from '../../ui/time';
import { localDay } from '../../ui/intl';

/** Messages from one author closer than this sit in one run: one time stamp, under the last. */
export const RUN_GAP_MS = 5 * 60_000;

/** How many of a chat's newest messages are read at once. A thread this long may have older ones that are not shown. */
export const THREAD_MAX = 300;

export type ThreadItem =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'msg'; key: string; m: ChatMessage; first: boolean; last: boolean };

/**
 * The log as the student reads it: a day separator before each new local day, and consecutive messages from
 * one author within RUN_GAP_MS grouped into a run. A message that is not plainly delivered (sending, held,
 * blocked) ends its run, because it carries its own status line.
 */
export function shapeThread(messages: ChatMessage[], now = new Date(), locale?: string): ThreadItem[] {
  const out: ThreadItem[] = [];
  let day = '';
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    const d = localDay(new Date(m.at));
    if (d !== day) {
      day = d;
      out.push({ kind: 'day', key: `day-${d}`, label: dayLabel(m.at, now, locale) });
    }
    const prev = messages[i - 1];
    const next = messages[i + 1];
    out.push({ kind: 'msg', key: m.id, m, first: !joins(prev, m), last: !joins(m, next) });
  }
  return out;
}

function joins(a: ChatMessage | undefined, b: ChatMessage | undefined): boolean {
  if (!a || !b) return false;
  if (a.mine !== b.mine || a.author !== b.author) return false;
  if (a.state !== 'delivered' || b.state !== 'delivered') return false;
  if (localDay(new Date(a.at)) !== localDay(new Date(b.at))) return false;
  return Math.abs(Date.parse(b.at) - Date.parse(a.at)) <= RUN_GAP_MS;
}
