import { describe, expect, it } from 'vitest';
import { pickFallback } from '../home-logic';
import { HOME_VISIT_PREFIX, lastVisit } from '../../../data/device-memory';

const since = '2026-12-10T09:00:00Z';
const file = (id: string, at: string, uploaderId = 'other') => ({ id, title: `File ${id}`, at, uploaderId });
const notice = (id: string, receivedAt: string, postedByMe = false) => ({ id, title: `Notice ${id}`, receivedAt, postedByMe });

describe('Home fallback hero (signed in, day 8 and on)', () => {
  it('shows the newest classmate upload since the last visit', () => {
    const f = pickFallback({ since, me: 'me', files: [file('a', '2026-12-11T00:00:00Z'), file('b', '2026-12-12T00:00:00Z'), file('c', '2026-12-13T00:00:00Z', 'me')], notices: [notice('n', '2026-12-11T12:00:00Z')] });
    expect(f).toMatchObject({ kind: 'file', title: 'File b', cta: { to: '/notes/b' } });
  });

  it('a newer notice wins over an older upload; the student\'s own notice never counts', () => {
    expect(pickFallback({ since, files: [file('a', '2026-12-11T00:00:00Z')], notices: [notice('n', '2026-12-12T00:00:00Z')] }).kind).toBe('notice');
    expect(pickFallback({ since, files: [], notices: [notice('n', '2026-12-12T00:00:00Z', true)] }).kind).toBe('calm');
  });

  it('nothing new: the next class today, then a calm line', () => {
    const old = { since, files: [file('a', '2026-12-01T00:00:00Z')], notices: [] };
    expect(pickFallback({ ...old, next: { code: 'DAA', name: 'Algorithms', clock: '10:00', now: false } })).toMatchObject({ kind: 'period', eyebrow: 'Next class', title: 'DAA at 10:00' });
    expect(pickFallback({ ...old, next: { code: 'DAA', name: 'Algorithms', clock: '10:50', now: true } })).toMatchObject({ eyebrow: 'Now', title: 'DAA, until 10:50' });
    expect(pickFallback(old)).toMatchObject({ kind: 'calm', title: 'All caught up.' });
  });

  it('a first visit has no "new since" item', () => {
    expect(pickFallback({ files: [file('a', '2026-12-11T00:00:00Z')], notices: [] }).kind).toBe('calm');
  });

  it('lastVisit reads the previous visit once per load and moves the key to now', () => {
    const m = new Map<string, string>([[`${HOME_VISIT_PREFIX}u1`, since]]);
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const now = new Date('2026-12-16T08:00:00Z');
    expect(lastVisit('u1', st, now)).toBe(since);
    expect(m.get(`${HOME_VISIT_PREFIX}u1`)).toBe(now.toISOString());
    expect(lastVisit('u1', st, new Date())).toBe(since);
  });
});
