import type { ChatSummary, Classmate } from '../../data/api/types';
import type { Presence } from '../../data/seed-student';

/** Which part of People is open: everyone, the chats already started, or groups. */
export type PeopleTab = 'all' | 'chats' | 'groups';
/** An old /messages?tab=requests link lands on Everyone, where what is waiting comes first. */
export const tabOf = (raw: string | null): PeopleTab => (raw === 'chats' || raw === 'groups' ? raw : 'all');

export interface PersonRow {
  id: string;
  name: string;
  ring: 'class' | 'beyond' | 'teacher';
  /** The chat with them, when there is one. */
  chat?: ChatSummary;
  presence?: Presence;
}

const ORDER = { studying: 0, online: 1, away: 2, offline: 3 } as const;
const rank = (p: PersonRow) => ORDER[p.presence?.state ?? 'offline'];

/**
 * Everyone the student can message, each person once: a chat belongs to its person's row, never a second row of its
 * own. Someone whose request is waiting is only in "Waiting for you" until it is answered.
 */
export function peopleRows(i: {
  circle: { id: string; ring: PersonRow['ring'] }[];
  classmates: Classmate[];
  chats: ChatSummary[];
  presence: Record<string, Presence>;
  nameOf: (id: string) => string | undefined;
  waiting: (string | undefined)[];
}): PersonRow[] {
  const by = new Map<string, PersonRow>();
  const put = (id: string, name: string | undefined, ring: PersonRow['ring']) => {
    if (name && !by.has(id) && !i.waiting.includes(id)) by.set(id, { id, name, ring, presence: i.presence[id] });
  };
  for (const c of i.circle) put(c.id, i.nameOf(c.id), c.ring);
  if (i.circle.length === 0) for (const c of i.classmates) put(c.id, c.name, 'class');
  for (const c of i.chats) {
    if (c.kind !== 'dm') continue;
    const id = c.peerId ?? c.id;
    put(id, c.title, c.classmate ? 'class' : 'beyond');
    const row = by.get(id);
    if (row) row.chat = c;
  }
  return [...by.values()].sort((a, b) => rank(a) - rank(b));
}

/** The list's sections in order. People on the student's own module come first, whatever ring they are in. */
export function peopleSections(rows: PersonRow[], myModule?: string): { id: string; rows: PersonRow[] }[] {
  const near = (r: PersonRow) => !!myModule && r.presence?.state === 'studying' && r.presence.nodeId === myModule;
  const rest = rows.filter((r) => !near(r));
  return [
    { id: 'near', rows: rows.filter(near) },
    { id: 'class', rows: rest.filter((r) => r.ring === 'class') },
    { id: 'beyond', rows: rest.filter((r) => r.ring === 'beyond') },
    { id: 'teacher', rows: rest.filter((r) => r.ring === 'teacher') },
  ].filter((s) => s.rows.length > 0);
}

/**
 * The chat a laptop shows beside the list when none was picked: the last one written in. Once one is showing it stays,
 * so a message arriving in another chat never swaps the one being read; it changes only when that chat is gone.
 */
export function besideChat(chats: Pick<ChatSummary, 'id' | 'at' | 'last'>[], showing?: string): string | undefined {
  if (showing && chats.some((c) => c.id === showing)) return showing;
  return chats.filter((c) => c.last).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0]?.id;
}

/** Which waiting item the card shows: the request open beside it, else where "Next" got to, kept inside the list. */
export function waitingAt(ids: string[], at: number, open?: string): number {
  const i = open ? ids.indexOf(open) : -1;
  return i >= 0 ? i : ids.length ? at % ids.length : 0;
}
