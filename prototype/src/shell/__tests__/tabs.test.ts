import { describe, expect, it } from 'vitest';
import { inChatThread, tabOf } from '../tabs';

describe('tabOf', () => {
  it('maps each tab root and its children', () => {
    expect(tabOf('/today')).toBe('today');
    expect(tabOf('/notes/abc')).toBe('notes');
    expect(tabOf('/search')).toBe('search');
    expect(tabOf('/classroom/timetable')).toBe('classroom');
    expect(tabOf('/me')).toBe('me');
  });
  it('puts Messages and Help under the Notebook tab, so a phone always has a way back', () => {
    for (const p of ['/messages', '/messages/c1', '/messages/requests/r1', '/help', '/me/settings']) expect(tabOf(p)).toBe('me');
  });
  it('matches whole segments only', () => {
    expect(tabOf('/meetings')).toBeUndefined();
    expect(tabOf('/helpful')).toBeUndefined();
    expect(tabOf('/notesx')).toBeUndefined();
    expect(tabOf('/practice/daa-m3')).toBeUndefined();
  });
});

describe('inChatThread', () => {
  it('is true only inside one open chat', () => {
    expect(inChatThread('/messages/c1')).toBe(true);
    expect(inChatThread('/messages/c1/')).toBe(true);
    expect(inChatThread('/messages')).toBe(false);
    expect(inChatThread('/messages/requests')).toBe(false);
    expect(inChatThread('/messages/requests/r1')).toBe(false);
    expect(inChatThread('/me')).toBe(false);
    expect(inChatThread('/help')).toBe(false);
  });
});
