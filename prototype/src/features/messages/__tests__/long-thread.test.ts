import { describe, expect, it } from 'vitest';
import { createSupabaseChat } from '../../../data/api/supabase-chat';
import { fakeClient } from '../../../data/api/__tests__/fake-client';
import { THREAD_MAX } from '../thread-shape';

/** A chat with more messages than one read returns must show the newest ones, in reading order. */
describe('a long chat', () => {
  const total = THREAD_MAX + 20;
  const stored = Array.from({ length: total }, (_, i) => ({
    id: `m${i}`, author_id: i % 2 ? 'u1' : 'u2', body: `message ${i}`, state: 'delivered', category: null, hidden: false,
    created_at: new Date(Date.UTC(2026, 10, 1) + i * 60_000).toISOString(),
  }));
  const chat = () => {
    const { client } = fakeClient({}, {
      rpc: () => ({ data: [{ conversation_id: 'c1', kind: 'dm', name: null, peer_id: 'u2', peer_name: 'Asha', peer_college: null, last_body: 'x', last_at: '2026-12-01T00:00:00Z' }], error: null }),
      // Honours order and limit, as the server does.
      respond: (c) => {
        if (c.table !== 'conversation_messages') return undefined;
        const order = c.ops.find(([n]) => n === 'order')?.[2] as { ascending: boolean };
        const limit = c.ops.find(([n]) => n === 'limit')?.[1] as number;
        const rows = order.ascending ? [...stored] : [...stored].reverse();
        return { data: rows.slice(0, limit), error: null };
      },
    });
    return createSupabaseChat(client, async () => ({ userId: 'u1', classId: 'k1' }));
  };

  it('ends on the newest message, oldest first', async () => {
    const t = (await chat().thread('c1'))!;
    expect(t.messages).toHaveLength(THREAD_MAX);
    expect(t.messages.at(-1)!.body).toBe(`message ${total - 1}`);
    expect(t.messages[0].body).toBe(`message ${total - THREAD_MAX}`);
    expect(t.mediaOpen).toBe(true);
  });
});
