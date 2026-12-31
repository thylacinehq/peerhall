import { afterEach, describe, expect, it, vi } from 'vitest';
import { features } from '../../features';
import { createSupabaseChat } from '../supabase-chat';
import { createFilesApi } from '../supabase-files';
import { createSupabaseQuestions } from '../supabase-questions';
import { fakeClient } from './fake-client';

const ROW = { conversation_id: 'c1', kind: 'dm', name: null, peer_id: 'u2', peer_name: 'Asha', peer_college: 'LIT', last_body: 'hi', last_at: '2026-12-01T00:00:00Z' };
const ok = (data: unknown) => ({ data, error: null });

describe('chat on a real account', () => {
  const make = (tables: Record<string, unknown[]> = { class_members: [{ user_id: 'u2' }] }) => {
    const changed = vi.fn();
    const f = fakeClient(tables, { rpc: (fn) => ok(fn === 'my_chats' ? [ROW] : fn === 'respond_message_request' ? 'c1' : []) });
    return { ...f, changed, chat: createSupabaseChat(f.client, async () => ({ userId: 'u1', classId: 'k1' }), changed) };
  };

  it('tells the screens after a message is sent and after a request is answered', async () => {
    const { chat, changed } = make();
    await chat.send('c1', 'Module 3 at five?');
    expect(changed).toHaveBeenCalledTimes(1);
    await chat.respond('r1', 'accept');
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('a message refused in the browser says why and is not sent', async () => {
    const { chat, calls } = make();
    await expect(chat.send('c1', 'call me on 9876543210')).rejects.toThrow(/\w/);
    expect(calls.some((c) => c.ops.some(([n]) => n === 'insert'))).toBe(false);
  });

  it('only people in this class are called classmates, and each is looked up once', async () => {
    const mate = make();
    expect((await mate.chat.list())[0].classmate).toBe(true);
    await mate.chat.list();
    expect(mate.calls.filter((c) => c.table === 'class_members')).toHaveLength(1);
    expect((await make({ class_members: [] }).chat.list())[0].classmate).toBe(false);
  });
});

describe('people outside the class, while the AI check is off', () => {
  afterEach(() => void (features.moderation = true));
  it('shows, counts and starts no requests, and brings them back when the check is on', async () => {
    const REQ = { id: 'r1', sender_name: 'Ravi', sender_college: 'X', topic_kind: 'node', topic_ref: 'n1', topic_label: 'Trees', first_message: 'Hi', created_at: '2026-12-01T00:00:00Z' };
    const chatFor = (members: unknown[]) => createSupabaseChat(fakeClient({ class_members: members }, { rpc: (fn) => ok(fn === 'my_message_requests' ? [REQ] : []) }).client, async () => ({ userId: 'u1', classId: 'k1' }), () => undefined);
    features.moderation = false;
    expect(await chatFor([]).requests()).toEqual([]);
    expect((await chatFor([]).counts()).requests).toBe(0);
    expect(await chatFor([]).reach('u9')).toEqual({ mode: 'none' });
    expect(await chatFor([{ user_id: 'u2' }]).reach('u2')).toEqual({ mode: 'direct' });
    features.moderation = true;
    expect(await chatFor([]).requests()).toHaveLength(1);
    expect((await chatFor([]).counts()).requests).toBe(1);
    expect(await chatFor([]).reach('u9')).toEqual({ mode: 'request' });
  });
});

describe('one page asks once', () => {
  it('question counts asked together share a read, and a new question starts another', async () => {
    const { client, rpcCalls } = fakeClient({}, { rpc: (fn) => ok(fn === 'question_counts' ? { all: 2, needs: 1 } : { id: 'q1', title: 'Why is it so?' }) });
    const q = createSupabaseQuestions(client, async () => ({ classId: 'k1' }));
    const asked = () => rpcCalls.filter((c) => c.fn === 'question_counts').length;
    await Promise.all([q.counts(), q.counts({ reach: 'class' })]);
    expect(asked()).toBe(1);
    await q.counts({ reach: 'college' });
    expect(asked()).toBe(2);
    await q.ask({ title: 'Why is it so?' });
    await q.counts();
    expect(asked()).toBe(3);
  });

  it("the class's numbers are kept for the next page, a failed read is not", async () => {
    let down = true;
    const { client, rpcCalls } = fakeClient({}, { rpc: () => (down ? { data: null, error: { message: 'down' } } : ok({ class_members: 6, syllabus_students: null, label: 'X' })) });
    const files = createFilesApi({ client, ctx: async () => ({ classId: 'k1' }), syllabus: async () => ({ nodes: [], subjectIds: [] }) as never });
    await expect(files.reach()).rejects.toThrow('down');
    down = false;
    expect((await files.reach()).classMembers).toBe(6);
    await files.reach();
    expect(rpcCalls).toHaveLength(2);
  });
});
