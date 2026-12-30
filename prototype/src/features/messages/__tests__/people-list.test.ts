import { describe, expect, it } from 'vitest';
import type { ChatSummary } from '../../../data/api/types';
import type { Presence } from '../../../data/seed-student';
import { peopleRows, peopleSections, tabOf } from '../people-list';

const chat = (id: string, peerId: string | undefined, title: string, classmate = true): ChatSummary => ({ id, kind: 'dm', title, peerId, classmate, at: '2026-12-28T10:00:00Z' });
const presence: Record<string, Presence> = {
  a: { state: 'offline', seen: '' },
  b: { state: 'studying', nodeId: 'm3', minutes: 5 },
  x: { state: 'studying', nodeId: 'm3', minutes: 9 },
};
const circle = [{ id: 'a', ring: 'class' as const }, { id: 'b', ring: 'class' as const }, { id: 'x', ring: 'beyond' as const }, { id: 't', ring: 'teacher' as const }];
const names: Record<string, string> = { a: 'Asha', b: 'Bala', x: 'Xavier', t: 'Dr. Tara' };
const base = { circle, classmates: [], chats: [], presence, nameOf: (id: string) => names[id], waiting: [] };
const shape = (rows: ReturnType<typeof peopleRows>, mine?: string) => peopleSections(rows, mine).map((s) => [s.id, s.rows.map((r) => r.id)]);

describe('peopleRows', () => {
  it('lists a person with a chat once, with the chat on their row', () => {
    const rows = peopleRows({ ...base, chats: [chat('c1', 'a', 'Asha')] });
    expect(rows.filter((r) => r.name === 'Asha')).toHaveLength(1);
    expect(rows.find((r) => r.id === 'a')?.chat?.id).toBe('c1');
  });
  it('leaves out someone whose request is still waiting', () => {
    expect(peopleRows({ ...base, waiting: ['x'] }).some((r) => r.id === 'x')).toBe(false);
  });
  it('signed in: classmates come from the class, and a chat with anyone else is another college', () => {
    const rows = peopleRows({ ...base, circle: [], classmates: [{ id: 'a', name: 'Asha' }], chats: [chat('c1', 'a', 'Asha'), chat('c2', 'q', 'Qadir', false)], presence: {} });
    expect(shape(rows)).toEqual([['class', ['a']], ['beyond', ['q']]]);
  });
  it('groups are not people', () => {
    expect(peopleRows({ ...base, circle: [], chats: [{ ...chat('g', undefined, 'Revision'), kind: 'group' }] })).toEqual([]);
  });
});

describe('peopleSections', () => {
  it('puts whoever is on my module first, from any ring, and nobody twice', () => {
    expect(shape(peopleRows(base), 'm3')).toEqual([['near', ['b', 'x']], ['class', ['a']], ['teacher', ['t']]]);
  });
  it('without a module, keeps the rings', () => {
    expect(shape(peopleRows(base))).toEqual([['class', ['b', 'a']], ['beyond', ['x']], ['teacher', ['t']]]);
  });
});

it('an old requests link opens Everyone', () => {
  expect([tabOf('requests'), tabOf(null), tabOf('chats')]).toEqual(['all', 'all', 'chats']);
});
