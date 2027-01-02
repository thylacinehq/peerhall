import { peopleById, institutionsById } from '../store';
import { screenMessage, mediaAllowed } from '../../chat/moderation-rules';
import { emitChat } from './chat-bus';
import type { Api, ChatMessage, ChatSummary, ChatThread, MessageRequest, Reach, RequestTopic, SentRequest } from './types';

/**
 * Demo chat. Nothing leaves the browser and nothing is kept past the visit. The screen is the real one
 * (src/chat/moderation-rules.ts); only the AI check is a stand-in: after a short wait it holds anything that
 * reads like an invitation to meet in private and delivers the rest. The real one is the `moderate-message`
 * Edge Function (supabase/functions).
 */
const ME = 'u-me';
const AI_WAIT_MS = 1100;
const REPLY_MS = 1700;

const DAY = 86_400_000;
const iso = (agoMs: number) => new Date(Date.now() - agoMs).toISOString();
/** How long ago yesterday at 7 pm was. A fixed "29 hours ago" is two days back between midnight and 5 am. */
const yesterdayEvening = () => { const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(19, 0, 0, 0); return Date.now() - d.getTime(); };

interface Chat {
  id: string;
  kind: 'dm' | 'group';
  peerId: string;
  /** Not in the same class: every message goes to the AI check. */
  stranger: boolean;
  messages: ChatMessage[];
  /** A group's own name. */
  title?: string;
  hidden?: boolean;
}

const sameClass = (id: string) => {
  const p = peopleById.get(id);
  const me = peopleById.get(ME);
  return !!p && !!me && p.cohort !== undefined && p.cohort === me.cohort && id !== ME;
};
const nameOf = (id: string) => peopleById.get(id)?.name ?? 'Someone';
const collegeOf = (id: string) => institutionsById.get(peopleById.get(id)?.institutionId ?? '')?.short ?? '';

let n = 0;
const mid = () => `cm-${++n}`;
const msg = (mine: boolean, peerId: string, body: string, agoMs: number, state: ChatMessage['state'] = 'delivered'): ChatMessage => ({
  id: mid(), mine, author: mine ? 'You' : nameOf(peerId), body, at: iso(agoMs), state,
});

const chats: Chat[] = [
  {
    id: 'chat-fathima', kind: 'dm', peerId: 'u-fathima', stranger: false,
    messages: [
      // The first exchange was the day before, so the thread shows a day separator and a grouped run.
      msg(false, 'u-fathima', 'Did you finish the Dijkstra example from Module 3?', yesterdayEvening()),
      msg(true, 'u-fathima', 'Half of it. I get stuck on why the visited set never needs to be revisited.', yesterdayEvening() - 240_000),
      msg(false, 'u-fathima', 'Because once a vertex is picked its distance cannot improve, as long as no edge is negative.', yesterdayEvening() - 420_000),
      msg(false, 'u-fathima', 'I wrote that up in the greedy notes.', yesterdayEvening() - 480_000),
      msg(true, 'u-fathima', 'Thanks, that fixes it. Do you want to meet up in the library before the series test?', 3 * 3600_000, 'held'),
    ],
  },
  {
    id: 'chat-arjun', kind: 'dm', peerId: 'u-arjun', stranger: false,
    messages: [msg(false, 'u-arjun', 'Are the CN assignment answers handwritten or typed?', 2 * DAY)],
  },
];

// A request from a student at another KTU college, about a syllabus topic.
let requests: (MessageRequest & { fromId: string })[] = [
  {
    id: 'req-ameen', fromId: 'u-ameen', from: nameOf('u-ameen'), college: collegeOf('u-ameen'),
    topic: { kind: 'node', ref: 'daa-m3', label: 'Dijkstra, Module 3' },
    firstMessage: 'Hi, I am in S5 at another KTU college. I read your answer about negative edges. Could you explain how you handle the relaxation step when two paths tie?',
    at: iso(40 * 60_000),
  },
];
let sent: SentRequest[] = [];
const reports: { chatId: string; messageId: string; reason: string }[] = [];
let sentToday = 0;

const CANNED = [
  'Yes, that matches how I understood it too.',
  'Good question. Check the example on page 6 of the greedy notes.',
  'I would write the recurrence first, then the table.',
];
let cannedAt = 0;

const mediaOpen = (c: Chat) => mediaAllowed(c.messages.filter((m) => m.state === 'delivered').map((m) => (m.mine ? 'me' : 'them')));
// A message that was blocked never previews in the inbox; one still held or being checked does, for its author.
const lastOf = (c: Chat) => [...c.messages].reverse().find((m) => m.state === 'delivered' || (m.mine && m.state !== 'blocked'));
const summary = (c: Chat): ChatSummary => {
  const last = lastOf(c);
  return { id: c.id, kind: c.kind, title: c.title ?? nameOf(c.peerId), ...(c.kind === 'dm' ? { college: collegeOf(c.peerId), peerId: c.peerId } : {}), classmate: !c.stranger, last: last?.body, lastMine: last?.mine, at: last?.at ?? iso(0) };
};
const visible = (c: Chat) => !c.hidden;

function schedulePeerReply(c: Chat) {
  setTimeout(() => {
    if (c.hidden) return;
    c.messages.push(msg(false, c.peerId, CANNED[cannedAt++ % CANNED.length], 0));
    emitChat();
  }, REPLY_MS);
}

/** Stand-in for the AI check: invitations to meet in private are held, anything else is delivered. */
const demoAi = (body: string): 'delivered' | 'held' =>
  /\b(meet\s?up|come over|hang\s?out|alone|where do you live|your address)\b/i.test(body) ? 'held' : 'delivered';

const find = (id: string) => chats.find((c) => c.id === id && visible(c));

/** An accepted group invite opens as a chat with the person who asked. Kept for the visit, like the rest. */
export function joinDemoGroup(id: string, title: string, byName: string) {
  const by = [...peopleById.values()].find((p) => p.name === byName);
  if (!by || chats.some((c) => c.id === id)) return;
  chats.push({ id, kind: 'group', title, peerId: by.id, stranger: false, messages: [msg(false, by.id, 'Welcome. We go through one module a night until the exam.', 0)] });
  emitChat();
}

export const demoChat: Api['chat'] = {
  async list() {
    return chats.filter(visible).map(summary).sort((a, b) => b.at.localeCompare(a.at));
  },
  async thread(id) {
    const c = find(id);
    if (!c) return undefined;
    const t: ChatThread = { ...summary(c), messages: [...c.messages], mediaOpen: mediaOpen(c), peerId: c.peerId };
    return t;
  },
  async send(id, body) {
    const c = find(id);
    if (!c) throw new Error('This chat is not available.');
    const text = body.trim();
    if (!text) throw new Error('Write something first.');
    const recent = c.messages.filter((m) => m.mine).map((m) => m.body);
    const verdict = screenMessage(text, { mutualReply: mediaOpen(c), stranger: c.stranger, recent });
    const m: ChatMessage = { id: mid(), mine: true, author: 'You', body: text, at: iso(0), state: 'delivered' };
    if (verdict.verdict === 'block') {
      m.state = 'blocked';
      m.reason = verdict.reason;
    } else if (verdict.verdict === 'check') {
      m.state = 'sending';
      c.messages.push(m);
      setTimeout(() => {
        m.state = demoAi(text);
        if (m.state === 'delivered') schedulePeerReply(c);
        emitChat();
      }, AI_WAIT_MS);
      emitChat();
      return { ...m };
    }
    c.messages.push(m);
    if (m.state === 'delivered') schedulePeerReply(c);
    emitChat();
    return { ...m };
  },
  async reach(personId): Promise<Reach> {
    if (personId === ME || !peopleById.has(personId)) return { mode: 'none' };
    return sameClass(personId) ? { mode: 'direct' } : { mode: 'request' };
  },
  async open(personId) {
    const have = chats.find((c) => c.peerId === personId);
    if (have) { have.hidden = false; return have.id; }
    if (!sameClass(personId)) throw new Error('You can message classmates directly. Everyone else needs a request.');
    const c: Chat = { id: `chat-${personId}`, kind: 'dm', peerId: personId, stranger: false, messages: [] };
    chats.push(c);
    emitChat();
    return c.id;
  },
  async requests() {
    return [...requests];
  },
  async sent() {
    return [...sent];
  },
  async respond(requestId, action) {
    const r = requests.find((x) => x.id === requestId);
    if (!r) throw new Error('That request is no longer here.');
    requests = requests.filter((x) => x.id !== requestId);
    if (action !== 'accept') {
      emitChat();
      return null;
    }
    const c: Chat = {
      id: `chat-${r.fromId}`, kind: 'dm', peerId: r.fromId, stranger: !sameClass(r.fromId),
      messages: [{ id: mid(), mine: false, author: r.from, body: `About: ${r.topic.label}\n${r.firstMessage}`, at: r.at, state: 'delivered' }],
    };
    chats.push(c);
    emitChat();
    return c.id;
  },
  async request(personId: string, topic: RequestTopic, body: string) {
    if (!peopleById.has(personId) || personId === ME) throw new Error('That person cannot be reached.');
    if (sameClass(personId)) throw new Error('You are in the same class, so message them directly.');
    if (sentToday >= 5) throw new Error('You have used your 5 requests for today. Try again tomorrow.');
    const v = screenMessage(`${body} ${topic.label}`, { mutualReply: false });
    if (v.verdict === 'block') throw new Error(v.reason);
    sentToday++;
    sent = [{ id: `sent-${sentToday}`, to: nameOf(personId), topicLabel: topic.label, at: iso(0), status: 'waiting' }, ...sent];
    emitChat();
  },
  async report(chatId, messageId, reason) {
    reports.push({ chatId, messageId, reason });
    emitChat();
  },
  async block(chatId) {
    const c = chats.find((x) => x.id === chatId);
    if (c) c.hidden = true;
    emitChat();
  },
  async counts() {
    return { chats: chats.filter(visible).length, requests: requests.length };
  },
};
