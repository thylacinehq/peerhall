// report-public's handler with fake deps. The database side (report_public, limits, no hide) is in who-sees-what.test.js.
import { describe, it, expect } from 'vitest';
import { handle, callerIp, REASON_IDS } from '../functions/report-public/logic.ts';
import { sha256Hex } from '../functions/_shared/sigv4.ts';

const FILE = '33333333-3333-4333-8333-000000000001';
const good = { name: 'Rights Holder', email: 'Owner@Example.test', target: 'DAA slides, page 4', reason: 'copyright', details: 'my book', link: `/notes/${FILE}?page=4` };

function deps({ fail, turnstile } = {}) {
  const calls = [];
  return {
    calls,
    insert: async (a) => {
      calls.push(a);
      if (fail) throw fail;
      return 'td-1';
    },
    verifyTurnstile: turnstile ?? null,
    sha256: sha256Hex,
  };
}

describe('report-public handler', () => {
  it('stores the report with the file id from the link, a lower-cased email, and reason + details packed', async () => {
    const d = deps();
    const r = await handle(good, '203.0.113.9', d, 'salt');
    expect(r).toEqual({ status: 200, body: { id: 'td-1' } });
    expect(d.calls[0]).toMatchObject({ name: 'Rights Holder', email: 'owner@example.test', target: 'DAA slides, page 4', reason: 'copyright\nmy book', fileId: FILE });
  });

  it('never passes the address itself, only a salted hash', async () => {
    const d = deps();
    await handle(good, '203.0.113.9', d, 'salt');
    expect(d.calls[0].key).toBe(await sha256Hex('salt|203.0.113.9'));
    expect(d.calls[0].key).not.toContain('203.0.113.9');
  });

  it('refuses missing or bad fields before touching the database', async () => {
    for (const patch of [{ name: '' }, { email: 'nope' }, { target: 'x' }, { reason: 'because' }, { details: 'x'.repeat(4001) }]) {
      const d = deps();
      expect((await handle({ ...good, ...patch }, 'ip', d)).status).toBe(400);
      expect(d.calls).toHaveLength(0);
    }
  });

  it('accepts every reason the app offers, the urgent and government ones included', async () => {
    expect([...REASON_IDS]).toEqual(['intimate', 'impersonation', 'personal', 'copyright', 'government', 'offensive', 'other']);
    for (const reason of REASON_IDS) expect((await handle({ ...good, reason }, 'ip', deps())).status).toBe(200);
  });

  it('a link that is not a file leaves the file empty', async () => {
    const d = deps();
    await handle({ ...good, link: '/classroom' }, 'ip', d);
    expect(d.calls[0].fileId).toBeNull();
  });

  it('the rate limit is a 429 in plain words; other errors are 500 without the database message', async () => {
    expect(await handle(good, 'ip', deps({ fail: Object.assign(new Error('too many attempts'), { code: '54000' }) })))
      .toMatchObject({ status: 429 });
    const r = await handle(good, 'ip', deps({ fail: Object.assign(new Error('relation x does not exist'), { code: '42P01' }) }));
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toContain('relation');
  });

  it('Turnstile is skipped with no secret, and enforced with one', async () => {
    expect((await handle(good, 'ip', deps())).status).toBe(200);
    const seen = [];
    const strict = deps({ turnstile: async (t) => (seen.push(t), t === 'ok') });
    expect((await handle(good, 'ip', strict)).status).toBe(403);
    expect((await handle({ ...good, turnstileToken: 'bad' }, 'ip', strict)).status).toBe(403);
    expect((await handle({ ...good, turnstileToken: 'ok' }, 'ip', strict)).status).toBe(200);
    expect(strict.calls).toHaveLength(1);
  });

  it('reads the caller address from Cloudflare first, then the first forwarded-for entry', () => {
    const h = (o) => ({ get: (k) => o[k] ?? null });
    expect(callerIp(h({ 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }))).toBe('1.1.1.1');
    expect(callerIp(h({ 'x-forwarded-for': '2.2.2.2, 3.3.3.3' }))).toBe('2.2.2.2');
    expect(callerIp(h({}))).toBe('unknown');
  });
});
