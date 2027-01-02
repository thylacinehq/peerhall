import { afterEach, describe, expect, it, vi } from 'vitest';
import { shapeThread } from '../../../features/messages/thread-shape';

// The live deploy of 0.21.0 stopped at 04:15 UTC: "29 hours ago" is two days back between midnight and 5 am.
describe('the sample chat starts the day before, at any hour', () => {
  afterEach(() => { vi.useRealTimers(); vi.resetModules(); });
  it.each([[0, 5], [2, 30], [4, 15], [5, 30], [12, 0], [23, 55]])('opened at %i:%i', async (h, m) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 2, h, m) });
    vi.resetModules();
    const { demoChat } = await import('../demo-chat');
    const messages = (await demoChat.thread('chat-fathima'))!.messages;
    const days = shapeThread(messages, new Date()).flatMap((i) => (i.kind === 'day' ? [i.label] : []));
    expect(days[0]).toBe('Yesterday');
    const times = messages.map((x) => Date.parse(x.at));
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});
