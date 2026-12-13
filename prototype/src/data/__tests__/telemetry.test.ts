import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERRORS_KEY, MAX_PER_DAY, browserFamily, enqueue, flush, queued, reportError, routePattern, scrubMessage, stackFrames, type ErrorReport } from '../telemetry-core';

const rep = (over: Partial<ErrorReport> = {}): ErrorReport => ({
  source: 'error', message: 'boom', frames: ['a.js:1'], route: '/today', app_version: '0.13.0', browser: 'chrome', occurred_at: '2026-12-14T10:00:00.000Z', seen: 1, ...over,
});
const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const NOW = Date.parse('2026-12-14T12:00:00Z');

describe('scrubMessage', () => {
  it('removes emails, numbers, query strings and tokens', () => {
    const m = scrubMessage('Failed for rishi@example.com id 9876543210 at https://x.supabase.co/rest/v1/files?select=*&user=abc#frag token eyJhbGciOiJIUzI1NiIsInR5cCI6IkpX');
    expect(m).not.toMatch(/example\.com|9876|select=|user=|frag|eyJ/);
    expect(m).toContain('<email>');
    expect(m).toContain('https://x.supabase.co/rest/v1/files');
  });
  it('caps length and never returns empty', () => {
    expect(scrubMessage('x '.repeat(500)).length).toBeLessThanOrEqual(300);
    expect(scrubMessage('')).toBe('Unknown error');
    expect(scrubMessage(new TypeError('bad 12345'))).toBe('TypeError: bad #');
  });
});

describe('stackFrames', () => {
  it('keeps file:line only, from V8 and Firefox stacks', () => {
    const v8 = 'Error: x\n    at f (https://h.io/peerhall/assets/index-AbC.js?v=1:10:20)\n    at https://h.io/peerhall/assets/Notes-Q.js:3:4';
    expect(stackFrames(v8)).toEqual(['index-AbC.js:10', 'Notes-Q.js:3']);
    expect(stackFrames('f@https://h.io/a/b.js:7:9\ng@https://h.io/a/c.js:1:1')).toEqual(['b.js:7', 'c.js:1']);
    expect(stackFrames(undefined)).toEqual([]);
  });
  it('keeps at most six', () => {
    expect(stackFrames(Array.from({ length: 20 }, (_, i) => `at f (a.js:${i + 1}:1)`).join('\n'))).toHaveLength(6);
  });
});

describe('routePattern', () => {
  it('turns ids into :id and never keeps the query', () => {
    expect(routePattern('/peerhall/notes/9f1c-2a/review', '/peerhall/')).toBe('/notes/:id/review');
    expect(routePattern('/classroom/timetable?x=1')).toBe('/classroom/timetable');
    expect(routePattern('/classroom/daa')).toBe('/classroom/:id');
    expect(routePattern('/peerhall/', '/peerhall/')).toBe('/');
    expect(routePattern('/j/ABC123')).toBe('/j/:id');
  });
});

describe('browserFamily', () => {
  it('sorts the usual agents', () => {
    expect(browserFamily('Mozilla/5.0 Chrome/120 Safari/537 Edg/120')).toBe('edge');
    expect(browserFamily('Mozilla/5.0 Chrome/120 Safari/537')).toBe('chrome');
    expect(browserFamily('Mozilla/5.0 Version/17 Safari/605')).toBe('safari');
    expect(browserFamily('Mozilla/5.0 Firefox/121')).toBe('firefox');
    expect(browserFamily('curl/8')).toBe('other');
  });
});

describe('queue', () => {
  it('merges repeats instead of storing them again', () => {
    const s = mem();
    enqueue(s, rep(), NOW);
    enqueue(s, rep(), NOW);
    enqueue(s, rep({ message: 'other' }), NOW);
    const items = queued(s, NOW);
    expect(items).toHaveLength(2);
    expect(items[0].seen).toBe(2);
  });
  it('stores at most 20 new reports a day, then starts again tomorrow', () => {
    const s = mem();
    for (let i = 0; i < MAX_PER_DAY + 5; i++) enqueue(s, rep({ message: `m${i}` }), NOW);
    expect(queued(s, NOW)).toHaveLength(MAX_PER_DAY);
    expect(enqueue(s, rep({ message: 'late' }), NOW)).toBe(false);
    expect(enqueue(s, rep({ message: 'tomorrow' }), NOW + 86400e3)).toBe(true);
  });
  it('survives corrupt storage', () => {
    const s = mem();
    s.setItem(ERRORS_KEY, '{not json');
    expect(queued(s, NOW)).toEqual([]);
    expect(enqueue(s, rep(), NOW)).toBe(true);
  });
});

describe('flush', () => {
  it('removes what was sent and keeps it when the server says no', async () => {
    const s = mem();
    enqueue(s, rep(), NOW);
    expect(await flush(async () => false, s, NOW)).toBe(false);
    expect(queued(s, NOW)).toHaveLength(1);
    expect(await flush(async () => { throw new Error('offline'); }, s, NOW)).toBe(false);
    expect(queued(s, NOW)).toHaveLength(1);
    const sink = vi.fn(async () => true);
    expect(await flush(sink, s, NOW)).toBe(true);
    expect(sink).toHaveBeenCalledWith([expect.objectContaining({ message: 'boom', route: '/today' })]);
    expect(queued(s, NOW)).toHaveLength(0);
  });
  it('sends nothing when the queue is empty', async () => {
    const sink = vi.fn(async () => true);
    await flush(sink, mem(), NOW);
    expect(sink).not.toHaveBeenCalled();
  });
});

describe('reportError in the browser', () => {
  // The project's tests run in node: stand in for the three browser globals reportError reads.
  beforeEach(() => {
    const store = mem();
    vi.stubGlobal('localStorage', store);
    vi.stubGlobal('location', { pathname: '/notes/abc123', search: '?token=secret' });
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 Chrome/120 Safari/537' });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('stores a scrubbed report with a route pattern and no query', () => {
    reportError('boundary', new Error('could not open a@b.co'));
    const [r] = queued();
    expect(r.source).toBe('boundary');
    expect(r.message).toBe('Error: could not open <email>');
    expect(r.route).toBe('/notes/:id');
    expect(r.browser).toBe('chrome');
    expect(JSON.stringify(r)).not.toMatch(/secret|abc123|a@b\.co/);
  });
  it('never throws, even when the error is odd', () => {
    expect(() => reportError('rejection', undefined)).not.toThrow();
    expect(() => reportError('error', { toString: () => { throw new Error('x'); } })).not.toThrow();
  });
});
