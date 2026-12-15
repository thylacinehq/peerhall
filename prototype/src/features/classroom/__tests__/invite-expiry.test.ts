import { describe, expect, it } from 'vitest';
import { autoRenew, expiryLine, inviteFreshness } from '../invite-expiry';

const now = new Date('2026-12-15T12:00:00Z');
const inDays = (d: number) => new Date(now.getTime() + d * 86400000).toISOString();

describe('invite link expiry', () => {
  it('is replaced when it has ended or ends within two days, kept otherwise', () => {
    expect(inviteFreshness(inDays(20), now)).toBe('fresh');
    expect(inviteFreshness(inDays(2.5), now)).toBe('fresh');
    expect(inviteFreshness(inDays(2), now)).toBe('renew');
    expect(inviteFreshness(inDays(0.1), now)).toBe('renew');
    expect(inviteFreshness(inDays(0), now)).toBe('expired');
    expect(inviteFreshness(inDays(-3), now)).toBe('expired');
  });
  it('no date (the demo) or a broken one never triggers a new link', () => {
    expect(inviteFreshness(undefined, now)).toBe('unknown');
    expect(inviteFreshness('not a date', now)).toBe('unknown');
    expect(expiryLine(undefined, now)).toBe('');
  });
  it('says the day in the college date order when there is one', () => {
    expect(expiryLine('2027-01-14T10:00:00Z', now, 'dmy', 'UTC', 'en-GB')).toBe('Works until 14/01/2027.');
    expect(expiryLine('2027-01-14T10:00:00Z', now, 'mdy', 'UTC', 'en-GB')).toBe('Works until 01/14/2027.');
    expect(expiryLine('2027-01-14T10:00:00Z', now, 'ymd', 'UTC', 'en-GB')).toBe('Works until 2027-01-14.');
  });
  it('otherwise says how many days are left', () => {
    expect(expiryLine(inDays(12), now)).toBe('Works for 12 more days.');
    expect(expiryLine(inDays(1.5), now)).toBe('Works for 2 more days.');
    expect(expiryLine(inDays(0.5), now)).toBe('Works for less than a day more.');
    expect(expiryLine(inDays(-1), now)).toBe('This link has stopped working.');
  });
  it('a zone this browser does not know falls back to days left', () => {
    expect(expiryLine(inDays(12), now, 'dmy', 'Not/AZone')).toBe('Works for 12 more days.');
  });
});

describe('autoRenew', () => {
  it('replaces only a dead link by itself; one still working is offered, not killed', () => {
    expect(autoRenew('expired')).toBe(true);
    expect(autoRenew('renew')).toBe(false);
    expect(autoRenew('fresh')).toBe(false);
    expect(autoRenew('unknown')).toBe(false);
  });
});
