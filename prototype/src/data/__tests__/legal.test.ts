import { describe, expect, it } from 'vitest';
import { ACK_HOURS, CONSENT_VERSION, RESOLVE_DAYS, dueDates, hasCurrentConsent, nextDue, statusOf, type Takedown } from '../legal-rules';

const base: Takedown = {
  id: 'TD-1',
  target: 'DAA notes',
  reason: 'copyright',
  details: '',
  contact: 'a@example.com',
  receivedAt: new Date(2026, 11, 10, 9, 0).toISOString(),
};

describe('takedown due dates', () => {
  it('acknowledge is 24 hours after receipt, resolve is 7 days (IT Rules as amended Feb 2026)', () => {
    expect(ACK_HOURS).toBe(24);
    expect(RESOLVE_DAYS).toBe(7);
    const d = dueDates(base.receivedAt);
    expect(new Date(d.acknowledgeBy).getTime() - new Date(base.receivedAt).getTime()).toBe(24 * 3600 * 1000);
    expect(new Date(d.resolveBy)).toEqual(new Date(2026, 11, 17, 9, 0));
  });

  it('counts 7 days across a month end', () => {
    const d = dueDates(new Date(2026, 11, 28, 18, 30).toISOString());
    expect(new Date(d.resolveBy)).toEqual(new Date(2027, 0, 4, 18, 30));
  });

  it('status follows the timestamps', () => {
    expect(statusOf(base)).toBe('received');
    expect(statusOf({ ...base, acknowledgedAt: base.receivedAt })).toBe('acknowledged');
    expect(statusOf({ ...base, acknowledgedAt: base.receivedAt, resolvedAt: base.receivedAt })).toBe('resolved');
  });

  it('next due is acknowledge first, then resolve, then nothing', () => {
    const t0 = new Date(2026, 11, 10, 12, 0);
    expect(nextDue(base, t0)).toMatchObject({ step: 'acknowledge', overdue: false });
    expect(nextDue(base, new Date(2026, 11, 11, 9, 1))).toMatchObject({ step: 'acknowledge', overdue: true });
    const ack = { ...base, acknowledgedAt: base.receivedAt };
    expect(nextDue(ack, new Date(2026, 11, 16))).toMatchObject({ step: 'resolve', overdue: false });
    expect(nextDue(ack, new Date(2026, 11, 18))).toMatchObject({ step: 'resolve', overdue: true });
    expect(nextDue({ ...ack, resolvedAt: base.receivedAt }, t0)).toBeNull();
  });
});

describe('consent versioning', () => {
  const c = { version: CONSENT_VERSION, acceptedAt: '2026-12-10T09:00:00.000Z', age: 'adult' as const };

  it('is current only for the same version', () => {
    expect(hasCurrentConsent(c)).toBe(true);
    expect(hasCurrentConsent(null)).toBe(false);
    expect(hasCurrentConsent({ ...c, version: 'older' })).toBe(false);
  });

  it('asks again when the terms version is bumped', () => {
    expect(hasCurrentConsent(c, 'next-version')).toBe(false);
  });

  it('needs a date as well as a version', () => {
    expect(hasCurrentConsent({ ...c, acceptedAt: '' })).toBe(false);
  });
});
