import { describe, expect, it } from 'vitest';
import { besideChat, waitingAt } from '../people-list';

const chat = (id: string, at: string, last: string | undefined = 'hi') => ({ id, at, last });

describe('the chat a laptop shows when none was picked', () => {
  const old = chat('a', '2026-12-01T10:00:00Z');
  const fresh = chat('b', '2026-12-02T10:00:00Z');
  it('is the last one written in, never one with no messages', () => {
    expect(besideChat([old, fresh])).toBe('b');
    expect(besideChat([old, chat('c', '2026-12-05T10:00:00Z', '')])).toBe('a');
    expect(besideChat([])).toBeUndefined();
  });
  it('stays when another chat gets a newer message, and moves on only when it is gone', () => {
    expect(besideChat([old, fresh], 'a')).toBe('a');
    expect(besideChat([fresh], 'a')).toBe('b');
  });
});

describe('the waiting card', () => {
  it('goes round with Next, and never points past the list after an answer', () => {
    expect(waitingAt(['x', 'y'], 1)).toBe(1);
    expect(waitingAt(['x', 'y'], 2)).toBe(0);
    expect(waitingAt(['x'], 1)).toBe(0);
    expect(waitingAt([], 3)).toBe(0);
  });
  it('shows the request that is open beside it', () => {
    expect(waitingAt(['x', 'y'], 0, 'y')).toBe(1);
    expect(waitingAt(['x', 'y'], 1, 'gone')).toBe(1);
  });
});
