import { describe, expect, it } from 'vitest';
import { ACK_HOURS, COUNT_MIN, K_CLASS, aggregateShown, deadlineRule, sanitizeLegal, CONSENT_VERSION, RESOLVE_DAYS, dueDates, hasCurrentConsent, nextDue, statusOf, type Takedown } from '../legal-rules';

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

describe('optional consents', () => {
  it('are off unless the stored value is exactly true', () => {
    expect(sanitizeLegal({ optional: { personalise: 'yes', class_stats: 1 } }).optional).toEqual({ personalise: false, class_stats: false });
    expect(sanitizeLegal({ optional: { personalise: true } }).optional).toEqual({ personalise: true, class_stats: false });
    expect(sanitizeLegal({ optional: 'on' }).optional).toEqual({ personalise: false, class_stats: false });
  });
  it('a class count shows only at 5 or more, in a class of at least 8', () => {
    expect(aggregateShown(5, 8)).toBe(true);
    expect(aggregateShown(4, 60)).toBe(false);
    expect(aggregateShown(6, 7)).toBe(false);
    expect([COUNT_MIN, K_CLASS]).toEqual([5, 8]);
  });
  it('a class of 6 never shows a count, even when all 6 are in it (the group is who said yes, not who joined)', () => {
    expect(aggregateShown(6, 6)).toBe(false);
  });
});

describe('sanitizeLegal (what comes back from localStorage)', () => {
  const consent = { version: CONSENT_VERSION, acceptedAt: new Date(2026, 11, 1).toISOString(), age: 'adult' };
  it('returns empty state for junk of any shape', () => {
    for (const junk of [null, undefined, 5, 'x', [], {}, { takedowns: null, shares: 'x', consent: 'yes' }]) {
      expect(sanitizeLegal(junk)).toEqual({ consent: null, takedowns: [], shares: [], optional: { personalise: false, class_stats: false }, removals: [] });
    }
  });
  it('drops takedown records that would crash the log and fills in missing fields', () => {
    const r = sanitizeLegal({
      consent,
      takedowns: [null, { id: 'a' }, { id: 'b', receivedAt: 'not a date' }, { id: 'c', receivedAt: base.receivedAt, reason: 'weird', resolvedAt: 'nope' }],
      shares: [{ id: 's1', at: 'bad' }, { id: 's2', at: base.receivedAt, name: 'n', ccBy: 'yes' }],
    });
    expect(r.consent).toEqual(consent);
    expect(r.takedowns).toEqual([
      { id: 'c', target: '', link: undefined, reason: 'other', details: '', contact: '', receivedAt: base.receivedAt, acknowledgedAt: undefined, hiddenAt: undefined, resolvedAt: undefined },
    ]);
    expect(r.shares).toEqual([{ id: 's2', name: 'n', ccBy: false, at: base.receivedAt }]);
  });
  it('keeps a good record exactly', () => {
    const good = { ...base, acknowledgedAt: base.receivedAt, link: '/notes/x' };
    expect(sanitizeLegal({ consent, takedowns: [good], shares: [] }).takedowns).toEqual([{ ...good, hiddenAt: undefined, resolvedAt: undefined }]);
  });
});

describe('takedown copy', () => {
  it('quotes the rule from the constants (it once still said 15 days)', () => {
    expect(deadlineRule()).toBe(
      '24 hour and 7 day rule: 2 hours for a report about you, 3 hours for a government or court order, and 36 hours to hide a file named in a copyright report',
    );
  });
});
