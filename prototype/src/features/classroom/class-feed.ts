// What the Class page, its sidebar and the lead card all read: the class's notices as one list, newest first, and
// which of them this person has not looked at yet. The rules are pure, so they are tested without a DOM.

import { useMemo } from 'react';
import { create } from 'zustand';
import { channels } from '../../data/seed';
import { nodesById, peopleById, useApp, type ChatNotice } from '../../data/store';
import type { ID, Message, SourceKind } from '../../data/types';
import type { NoticeCard } from '../../ingest/notice';
import { classNotices } from './classNotices';
import { STREAM_SEEN_KEY, byline, canRemove, seenLabel } from './stream-logic';

/** One notice, whichever of the three places it came from: the class's messages, a chat export, or a notice card. */
export interface FeedItem {
  id: ID;
  at: string;
  /** Its first sentence. */
  title: string;
  /** What follows the first sentence, when there is more. */
  rest?: string;
  who: string;
  source?: SourceKind;
  subjectId?: ID;
  /** Added by this person, so it is never "new" to them. */
  mine: boolean;
  msg?: Message;
  chat?: ChatNotice;
  card?: NoticeCard;
}

/** A notice's first sentence and what follows it. One that never ends a sentence is all title. */
export function splitNotice(text: string): { title: string; rest?: string } {
  const t = text.trim();
  const line = t.indexOf('\n');
  // A stop counts only before a space and a capital, and never after a title, so "3.30", "5 p.m. today" and "Dr. Thomas" stay whole.
  const stop = /(?<!\b(?:Prof|Dr|Mrs?|Ms|No))[.!?](?=\s+\p{Lu})/u.exec(t);
  const cut = [line, stop ? stop.index + 1 : -1].filter((n) => n > 0).sort((a, b) => a - b)[0];
  if (!cut) return { title: t };
  const rest = t.slice(cut).trim();
  return { title: t.slice(0, cut).trim(), ...(rest ? { rest } : {}) };
}

export function feedItems(msgs: Message[], chat: ChatNotice[], cards: NoticeCard[]): FeedItem[] {
  const fromMsg = msgs.map((m): FeedItem => {
    const node = nodesById.get(channels.find((c) => c.id === m.channelId)?.nodeId ?? '');
    return {
      id: m.id,
      at: m.at,
      ...splitNotice(m.body),
      who: m.source.originalSender ?? peopleById.get(m.authorId)?.name ?? 'A classmate',
      source: m.source.kind === 'native' ? undefined : m.source.kind,
      subjectId: node?.kind === 'subject' ? node.id : undefined,
      mine: false,
      msg: m,
    };
  });
  // Ticked by this person out of their own export: they have read these already.
  const fromChat = chat.map((c): FeedItem => ({ id: c.id, at: c.at, ...splitNotice(c.text || c.attachments.join(', ')), who: c.author, source: 'whatsapp', mine: true, chat: c }));
  const fromCard = cards.map((c): FeedItem => ({ id: c.id, at: c.receivedAt, title: c.title, who: byline(c), source: c.from?.kind, subjectId: c.subjectId, mine: canRemove(c), card: c }));
  return [...fromMsg, ...fromChat, ...fromCard].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// ---------- what is new ----------

/** `since`: everything up to here has been looked at. `got`: newer ones already answered with "Got it". */
export interface Looked {
  since: string;
  got: ID[];
}

/** Someone who stayed away is not met with a month of notices one at a time: only the last week waits. */
export const NEW_FOR_DAYS = 7;

/** Stored as "ISO|id,id". The part before the bar is what earlier versions wrote. A first visit counts from midnight. */
export function parseLooked(raw: string | null, now: Date): Looked {
  const [iso = '', ids = ''] = (raw ?? '').split('|');
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!Number.isFinite(Date.parse(iso))) return { since: midnight.toISOString(), got: [] };
  const oldest = now.getTime() - NEW_FOR_DAYS * 86_400_000;
  return { since: Date.parse(iso) < oldest ? new Date(oldest).toISOString() : iso, got: ids ? ids.split(',') : [] };
}

export const freshOf = (all: FeedItem[], l: Looked): FeedItem[] => all.filter((i) => !i.mine && Date.parse(i.at) > Date.parse(l.since) && !l.got.includes(i.id));

/** After "Got it" on one notice. The last one moves `since` up to the newest notice held, not to the clock: one posted a moment ago and not read yet stays new. */
export function afterGot(all: FeedItem[], l: Looked, id: ID): Looked {
  const next = { since: l.since, got: [...l.got, id] };
  if (freshOf(all, next).length) return next;
  const newest = all.filter((i) => !i.mine).reduce((t, i) => Math.max(t, Date.parse(i.at)), Date.parse(l.since));
  return { since: new Date(newest).toISOString(), got: [] };
}

/** "New today", or "New since Mon 9:40 pm". */
export function sinceLabel(since: string, now: Date, locale?: string): string {
  const d = new Date(since);
  const midnight = d.getHours() + d.getMinutes() + d.getSeconds() + d.getMilliseconds() === 0;
  return midnight && d.toDateString() === now.toDateString() ? 'New today' : `New since ${seenLabel(since, now, locale)}`;
}

const read = (): Looked => {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STREAM_SEEN_KEY);
  } catch {
    /* storage blocked: today's notices are new again next time */
  }
  return parseLooked(raw, new Date());
};
const keep = (l: Looked) => {
  try {
    localStorage.setItem(STREAM_SEEN_KEY, [l.since, l.got.join(',')].filter(Boolean).join('|'));
  } catch {
    /* as above */
  }
};

/** One copy for the page and its sidebar, so "2 new" counts down in both at once. */
const useLooked = create<Looked>(() => {
  const l = read();
  // Written down on the first visit too, so what was new today is still waiting tomorrow if nobody pressed "Got it".
  keep(l);
  return l;
});

/** Goes up when a question is asked here, so the list and the sidebar's count are read again. */
export const useQuestionsRev = create<{ rev: number; bump: () => void }>((set) => ({ rev: 0, bump: () => set((s) => ({ rev: s.rev + 1 })) }));

export function useClassFeed() {
  const chat = useApp((s) => s.chatNotices);
  const cards = useApp((s) => s.noticeCards);
  const looked = useLooked();
  const all = useMemo(() => feedItems(classNotices(), chat, cards), [chat, cards]);
  const fresh = freshOf(all, looked);
  const gotIt = (id: ID) => {
    const next = afterGot(all, looked, id);
    keep(next);
    useLooked.setState(next);
  };
  return { all, fresh, done: looked.got.length, since: looked.since, gotIt };
}
