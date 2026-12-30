import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSupabaseApi } from '../supabase';
import { createSupabaseChat } from '../supabase-chat';
import { callsTo, fakeClient, ops } from './fake-client';

/** Screens that open together share one read. These pin what sharing must never do: cross people, or hide a write. */
const member = {
  role: 'student',
  class: { id: 'class-1', college_id: 'col-1', program_id: 'prog-1', semester: 5, division: 'B', program: { code: 'CSE' }, college: { short: 'PCE' } },
};
const base = { class_members: [member], curricula: [], colleges: [{ id: 'col-1', short: 'PCE' }] };
const filesAsked = (calls: Parameters<typeof callsTo>[0]) => callsTo(calls, 'files_shown').length;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the shared notes list', () => {
  it('is read once for callers that ask together, and again a little later', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { client, calls } = fakeClient(base);
    const api = createSupabaseApi(client);
    const seen: string[] = [];
    const [a, b] = await Promise.all([api.notes.list('class'), api.notes.list('class', (d, t) => seen.push(`${d}/${t}`))]);
    expect(b).toEqual(a);
    expect(seen.at(-1)).toBe('4/4');
    expect(filesAsked(calls)).toBe(1);
    await api.notes.list('ktu');
    expect(filesAsked(calls)).toBe(2);
    vi.setSystemTime(Date.now() + 2_001);
    await api.notes.list('class');
    expect(filesAsked(calls)).toBe(3);
  });

  it('is never handed to the next person who signs in', async () => {
    const { client, calls, raw } = fakeClient(base, {
      respond: (c) => (c.table === 'class_members' && ops(c).includes('eq("user_id","u9")') ? { data: [{ ...member, class: { ...member.class, id: 'class-9' } }], error: null } : undefined),
    });
    const api = createSupabaseApi(client);
    await api.notes.list('class');
    raw.auth.getSession = async () => ({ data: { session: { user: { id: 'u9' } } } });
    await api.notes.list('class');
    await api.notes.list('ktu');
    raw.auth.getSession = async () => ({ data: { session: { user: { id: 'u1' } } } });
    await api.notes.list('ktu');
    const asked = callsTo(calls, 'files_shown').map((c) => ops(c).find((o) => o.startsWith('eq("class_id"')));
    expect(asked).toEqual(['eq("class_id","class-1")', 'eq("class_id","class-9")', undefined, undefined]);
  });

  it('is read again after a write and after a failure', async () => {
    let fail = false;
    const { client, calls } = fakeClient(base, { respond: (c) => (fail && c.table === 'files_shown' ? { data: null, error: { message: 'down' } } : undefined) });
    const api = createSupabaseApi(client);
    const writes = [
      () => api.files.setTags!('f1', { form: 'slides' }),
      () => api.files.placePages!('f1', { from: 1, to: 2 }, null),
      () => api.files.flag('f1'),
    ];
    await api.notes.list('class');
    for (const [i, write] of writes.entries()) {
      await write();
      await api.notes.list('class');
      expect(filesAsked(calls)).toBe(i + 2);
    }
    await api.files.flag('f1');
    fail = true;
    await expect(api.notes.list('class')).rejects.toThrow('down');
    fail = false;
    expect((await api.notes.list('class')).files).toEqual([]);
  });
});

describe('the shared chat reads', () => {
  it('drops a read that was already running when a request is answered', async () => {
    let waiting: unknown[] = [{ id: 'r1' }];
    const answers: (() => void)[] = [];
    const { client, raw } = fakeClient({});
    raw.rpc = ((fn: string) => {
      if (fn !== 'my_message_requests') return (waiting = []), Promise.resolve({ data: null, error: null });
      const data = waiting;
      return new Promise((ok) => answers.push(() => ok({ data, error: null })));
    }) as unknown as typeof raw.rpc;
    const chat = createSupabaseChat(client, async () => ({ userId: 'u1', classId: 'class-1' }));
    const before = [chat.requests(), chat.requests()];
    expect(answers).toHaveLength(1);
    await chat.respond('r1', 'decline');
    const after = chat.requests();
    answers.forEach((go) => go());
    expect((await Promise.all(before)).map((r) => r.length)).toEqual([1, 1]);
    expect(await after).toEqual([]);
  });

  it('polls every watcher on one timer, skips a hidden tab, and stops with the last watcher', () => {
    vi.useFakeTimers();
    const page = { hidden: false };
    vi.stubGlobal('document', page);
    vi.stubGlobal('window', globalThis);
    const api = createSupabaseApi(fakeClient(base).client);
    const a = vi.fn();
    const b = vi.fn();
    const offA = api.subscribe('chat', a);
    const offB = api.subscribe('chat', b);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(8000);
    page.hidden = true;
    vi.advanceTimersByTime(8000);
    page.hidden = false;
    offA();
    vi.advanceTimersByTime(8000);
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([1, 2]);
    offB();
    expect(vi.getTimerCount()).toBe(0);
  });
});
