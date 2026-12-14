import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../../../data/api/types';
import { RUN_GAP_MS, shapeThread } from '../thread-shape';
import { draftKey, readDraft, writeDraft } from '../drafts';
import { CHAT_DRAFT_PREFIX, clearOnSignOut } from '../../../data/signout-clear';
import { clock, dayLabel, shortAgo } from '../../../ui/time';

const at = (d: Date) => d.toISOString();
const now = new Date(2026, 11, 14, 21, 0);
let n = 0;
const m = (over: Partial<ChatMessage> & { when: Date }): ChatMessage => ({
  id: `m${++n}`, mine: false, author: 'Fathima', body: 'x', state: 'delivered', ...over, at: at(over.when),
});

const store = (init: Record<string, string> = {}) => {
  const map = new Map(Object.entries(init));
  return {
    map,
    get length() { return map.size; },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
};

describe('shapeThread', () => {
  it('puts a day separator before each new local day: Yesterday, then Today', () => {
    const items = shapeThread([
      m({ when: new Date(2026, 11, 13, 23, 58) }),
      m({ when: new Date(2026, 11, 14, 18, 58) }),
    ], now, 'en-GB');
    expect(items.filter((i) => i.kind === 'day').map((i) => (i.kind === 'day' ? i.label : ''))).toEqual(['Yesterday', 'Today']);
    expect(items.map((i) => i.kind)).toEqual(['day', 'msg', 'day', 'msg']);
  });

  it('groups one author within 5 minutes into a run, first and last marked', () => {
    const t = new Date(2026, 11, 14, 20, 0).getTime();
    const items = shapeThread([
      m({ when: new Date(t) }),
      m({ when: new Date(t + 60_000) }),
      m({ when: new Date(t + 60_000 + RUN_GAP_MS) }),
      m({ when: new Date(t + 2 * 60_000 + RUN_GAP_MS + 60_000) }),
      m({ when: new Date(t + 2 * 60_000 + RUN_GAP_MS + 120_000), mine: true, author: 'You' }),
    ], now).filter((i) => i.kind === 'msg');
    expect(items.map((i) => (i.kind === 'msg' ? [i.first, i.last] : null))).toEqual([
      [true, false],
      [false, false], // exactly 5 minutes still joins
      [false, false],
      [false, true],
      [true, true], // a different author starts a new run
    ]);
  });

  it('a held or blocked message stands alone, because it carries its own status line', () => {
    const t = new Date(2026, 11, 14, 20, 0).getTime();
    const items = shapeThread([
      m({ when: new Date(t), mine: true, author: 'You' }),
      m({ when: new Date(t + 1000), mine: true, author: 'You', state: 'held' }),
    ], now).filter((i) => i.kind === 'msg');
    expect(items.every((i) => i.kind === 'msg' && i.first && i.last)).toBe(true);
  });

  it('older days use the locale, never a fixed pattern', () => {
    const iso = at(new Date(2026, 11, 9, 10, 0));
    expect(dayLabel(iso, now, 'en-GB')).toBe('Wednesday 9 Dec');
    expect(dayLabel(iso, now, 'en-US')).toBe('Wednesday, Dec 9');
  });
});

describe('Intl clock and short times', () => {
  it('the clock follows the locale hour cycle', () => {
    const iso = at(new Date(2026, 11, 14, 21, 5));
    expect(clock(iso, 'en-US')).toMatch(/^9:05\sPM$/);
    expect(clock(iso, 'de-DE')).toBe('21:05');
  });
  it('shortAgo says now under a minute, then narrow relative words', () => {
    const t = Date.parse('2026-12-14T12:00:00Z');
    expect(shortAgo('2026-12-14T11:59:30Z', t)).toBe('now');
    expect(shortAgo('2026-12-14T09:00:00Z', t, 'en')).toMatch(/^3\s?h(r\.?)? ago$/);
    expect(shortAgo('2026-12-12T12:00:00Z', t, 'en')).toMatch(/^2\s?d(ays?)? ago$/);
  });
});

describe('chat drafts', () => {
  it('keeps unsent text per chat and drops it when emptied', () => {
    const st = store();
    writeDraft('chat-a', 'half a question about relaxation', st);
    writeDraft('chat-b', 'other', st);
    expect(readDraft('chat-a', st)).toBe('half a question about relaxation');
    writeDraft('chat-a', '   ', st);
    expect(st.map.has(draftKey('chat-a'))).toBe(false);
    expect(readDraft('chat-b', st)).toBe('other');
  });
  it('the key is owned by Peerhall, so Delete account wipes it', () => {
    expect(draftKey('x').startsWith('peerhall-')).toBe(true);
  });
  it('sign-out clears every chat draft and leaves other keys', () => {
    const local = store({ [`${CHAT_DRAFT_PREFIX}a`]: 'one', [`${CHAT_DRAFT_PREFIX}b`]: 'two', theme: 'dark' });
    clearOnSignOut(local, store());
    expect([...local.map.keys()]).toEqual(['theme']);
  });
});
