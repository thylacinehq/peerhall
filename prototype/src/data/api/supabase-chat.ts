import type { SupabaseClient } from '@supabase/supabase-js';
import { REASON, screenMessage, mediaAllowed } from '../../chat/moderation-rules';
import { features } from '../features';
import type { Api, ChatMessage, ChatMessageState, ChatSummary, MessageRequest, SentRequest } from './types';

/**
 * Chat against the real schema (supabase/migrations/20261214000400_chat_moderation.sql). The browser screens
 * a message first for instant feedback, but the database screens it again on insert and is the one that counts.
 * A message the server holds as 'pending' is waiting for the moderate-message Edge Function (not deployed yet).
 * Group chats are left out: there is no way to make one in the app yet, so only DMs are listed (audit #41).
 */
interface ChatRow { conversation_id: string; kind: 'dm' | 'group'; name: string | null; peer_id: string | null; peer_name: string; peer_college: string | null; last_body: string | null; last_at: string }
interface MsgRow { id: string; author_id: string; body: string; state: 'pending' | 'delivered' | 'held' | 'blocked'; category: string | null; hidden: boolean; created_at: string }
interface ReqRow { id: string; sender_name: string; sender_college: string | null; topic_kind: 'node' | 'file' | 'question'; topic_ref: string; topic_label: string; first_message: string; created_at: string }
interface SentRow { id: string; recipient_name: string; topic_label: string; status: 'pending' | 'accepted'; conversation_id: string | null; created_at: string }

const fail = (e: { message: string; code?: string }): never => {
  throw Object.assign(new Error(friendly(e)), { code: e.code });
};
const friendly = (e: { message: string; code?: string }): string => {
  const m = /^blocked:(\w+)/.exec(e.message);
  if (m) return REASON[m[1] as keyof typeof REASON] ?? 'Peerhall chats stay academic. This was not sent.';
  if (e.code === 'PH203') return 'Chat is paused for a day after repeated messages that were not allowed.';
  if (e.code === 'PH201') return 'Pictures and files open once you have both replied.';
  if (e.code === 'PH210') return 'You are in the same class, so message them directly.';
  if (e.code === 'PH211') return 'You already have a chat with this person.';
  if (e.code === '54000') return 'You have reached today\'s limit. Try again tomorrow.';
  return e.message;
};
/**
 * What the author sees for a stored state. 'pending' is "sending" while the AI check runs. Without that check, a
 * message a soft rule flagged waits in the moderator queue (migration 20261217000400), so it reads "Held for review".
 * A stranger-chat message waits for the AI check alone and keeps its own "not switched on yet" line.
 */
export function shownState(state: 'pending' | 'delivered' | 'held' | 'blocked', category: string | null, aiCheck = features.moderation): ChatMessageState {
  if (state !== 'pending') return state;
  return !aiCheck && category !== 'stranger' ? 'held' : 'sending';
}
type Answer = { data: unknown; error: { message: string; code?: string } | null };
/** How far apart two reads can start and still count as one poll. Short, so a read that hangs is asked again. */
const TOGETHER_MS = 1000;
const must = <T>(r: { data: unknown; error: { message: string; code?: string } | null }): T => (r.error ? fail(r.error) : (r.data as T));

export function createSupabaseChat(client: SupabaseClient, me: () => Promise<{ userId: string; classId: string }>): Api['chat'] {
  const summary = (r: ChatRow): ChatSummary => ({
    id: r.conversation_id, kind: r.kind, title: r.kind === 'dm' ? r.peer_name : r.name ?? 'Group', college: r.peer_college ?? undefined,
    classmate: true, peerId: r.peer_id ?? undefined, last: r.last_body ?? undefined, at: r.last_at,
  });
  // One poll tick wakes every watcher, and several ask for the same thing. Reads that start together share the answer;
  // a write drops it, so what is read after the write shows the write.
  const asking = new Map<string, { at: number; answer: Promise<Answer> }>();
  const ask = (fn: 'my_chats' | 'my_message_requests'): Promise<Answer> => {
    const have = asking.get(fn);
    if (have && Date.now() - have.at < TOGETHER_MS) return have.answer;
    const answer = Promise.resolve(client.rpc(fn));
    const mine = { at: Date.now(), answer };
    asking.set(fn, mine);
    const drop = () => void (asking.get(fn) === mine && asking.delete(fn));
    answer.then(drop, drop);
    return answer;
  };
  const chatRows = async () => must<ChatRow[]>(await ask('my_chats')).filter((r) => r.kind === 'dm');

  return {
    async list() {
      return (await chatRows()).map(summary);
    },
    async thread(id) {
      const { userId } = await me();
      const row = (await chatRows()).find((r) => r.conversation_id === id);
      if (!row) return undefined;
      const rows = must<MsgRow[]>(
        await client.from('conversation_messages').select('id,author_id,body,state,category,hidden,created_at').eq('conversation_id', id).order('created_at', { ascending: true }).limit(300),
      );
      const messages: ChatMessage[] = rows.map((m) => ({
        id: m.id, mine: m.author_id === userId, author: m.author_id === userId ? 'You' : row.peer_name, body: m.body, at: m.created_at,
        state: shownState(m.state, m.category),
        reason: m.state === 'blocked' ? REASON[(m.category ?? 'contact') as keyof typeof REASON] ?? REASON.abuse : undefined,
      }));
      const delivered = rows.filter((m) => m.state === 'delivered' && !m.hidden).map((m) => m.author_id);
      return { ...summary(row), messages, mediaOpen: mediaAllowed(delivered), peerId: row.peer_id ?? undefined };
    },
    async send(id, body) {
      const { userId } = await me();
      const text = body.trim();
      const t = await this.thread(id);
      const verdict = screenMessage(text, { mutualReply: !!t?.mediaOpen, stranger: t ? !t.classmate : false, recent: t?.messages.filter((m) => m.mine).map((m) => m.body) });
      // Clear hits never leave the browser; the server would block them too, but then it would count a strike.
      if (verdict.verdict === 'block') return { id: `local-${Date.now()}`, mine: true, author: 'You', body: text, at: new Date().toISOString(), state: 'blocked', reason: verdict.reason };
      const row = must<MsgRow>(
        await client.from('conversation_messages').insert({ conversation_id: id, author_id: userId, body: text }).select('id,author_id,body,state,category,hidden,created_at').single(),
      );
      asking.clear();
      return {
        id: row.id, mine: true, author: 'You', body: row.body, at: row.created_at, state: shownState(row.state, row.category),
        reason: row.state === 'blocked' ? REASON[(row.category ?? 'contact') as keyof typeof REASON] : undefined,
      };
    },
    async reach(personId) {
      const c = await me();
      if (personId === c.userId) return { mode: 'none' };
      const { data } = await client.from('class_members').select('user_id').eq('class_id', c.classId).eq('user_id', personId).limit(1);
      return { mode: data?.length ? 'direct' : 'request' };
    },
    async open(personId) {
      const { userId } = await me();
      const key = [userId, personId].sort().join(':');
      const have = must<{ id: string }[]>(await client.from('conversations').select('id').eq('dm_key', key).limit(1));
      if (have[0]) return have[0].id;
      const conv = must<{ id: string }>(await client.from('conversations').insert({ kind: 'dm', dm_key: key, created_by: userId }).select('id').single());
      must(await client.from('conversation_members').insert([{ conversation_id: conv.id, user_id: userId }, { conversation_id: conv.id, user_id: personId }]));
      asking.clear();
      return conv.id;
    },
    async requests() {
      return must<ReqRow[]>(await ask('my_message_requests')).map((r): MessageRequest => ({
        id: r.id, from: r.sender_name, college: r.sender_college ?? '', topic: { kind: r.topic_kind, ref: r.topic_ref, label: r.topic_label }, firstMessage: r.first_message, at: r.created_at,
      }));
    },
    async sent() {
      return must<SentRow[]>(await client.rpc('my_sent_requests')).map((r): SentRequest => ({
        id: r.id, to: r.recipient_name, topicLabel: r.topic_label, at: r.created_at, status: r.status === 'accepted' ? 'accepted' : 'waiting', chatId: r.conversation_id ?? undefined,
      }));
    },
    async respond(requestId, action) {
      const { data, error } = await client.rpc('respond_message_request', { p_request: requestId, p_action: action });
      asking.clear();
      if (error) fail(error);
      return (data as string | null) ?? null;
    },
    async request(personId, topic, body) {
      const v = screenMessage(`${body} ${topic.label}`);
      if (v.verdict === 'block') throw new Error(v.reason);
      const { error } = await client.rpc('send_message_request', { p_recipient: personId, p_topic_kind: topic.kind, p_topic_ref: topic.ref, p_topic_label: topic.label, p_body: body });
      if (error) fail(error);
    },
    async report(_chatId, messageId, reason, details) {
      const { error } = await client.rpc('report_message', { p_message: messageId, p_reason: reason, p_details: details ?? null });
      if (error) fail(error);
    },
    async block(chatId) {
      const { userId } = await me();
      const row = (await chatRows()).find((r) => r.conversation_id === chatId);
      if (!row?.peer_id) return;
      must(await client.from('chat_blocks').upsert({ blocker_id: userId, blocked_id: row.peer_id }, { ignoreDuplicates: true }));
      asking.clear();
    },
    async counts() {
      const [chats, reqs] = await Promise.all([chatRows(), ask('my_message_requests')]);
      return { chats: chats.length, requests: ((reqs.data ?? []) as unknown[]).length };
    },
  };
}
