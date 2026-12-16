import { describe, expect, it } from 'vitest';
import { shownState } from '../supabase-chat';
import { fakeClient } from './fake-client';
import { createSupabaseChat } from '../supabase-chat';

describe('what the author sees for a waiting message (audit #29)', () => {
  it('without the AI check, a soft-flagged DM reads "held for review", not "sending"', () => {
    expect(shownState('pending', 'borderline', false)).toBe('held');
    expect(shownState('pending', 'romance', false)).toBe('held');
  });
  it('a stranger-chat message waits for the AI check alone and keeps "sending"', () => {
    expect(shownState('pending', 'stranger', false)).toBe('sending');
  });
  it('with the AI check on, waiting is "sending"; settled states pass through', () => {
    expect(shownState('pending', 'borderline', true)).toBe('sending');
    for (const s of ['delivered', 'held', 'blocked'] as const) expect(shownState(s, null, false)).toBe(s);
  });
});

describe('group chats are not listed in a real account (audit #41)', () => {
  it('lists DMs only, and counts only them', async () => {
    const rows = [
      { conversation_id: 'c1', kind: 'dm', name: null, peer_id: 'u2', peer_name: 'Asha', peer_college: null, last_body: 'hi', last_at: '2026-12-01T00:00:00Z' },
      { conversation_id: 'g1', kind: 'group', name: 'Lab group', peer_id: null, peer_name: 'Lab group', peer_college: null, last_body: 'x', last_at: '2026-12-02T00:00:00Z' },
    ];
    const { client } = fakeClient({}, { rpc: (fn: string) => ({ data: fn === 'my_chats' ? rows : [], error: null }) });
    const chat = createSupabaseChat(client, async () => ({ userId: 'u1', classId: 'k1' }));
    expect((await chat.list()).map((c) => c.id)).toEqual(['c1']);
    expect(await chat.thread('g1')).toBeUndefined();
    expect((await chat.counts()).chats).toBe(1);
  });
});
