import { describe, expect, it } from 'vitest';
import {
  accountWasDeleted, clearAccountGone, clearCode, digitsOnly, isPlausibleCode, markAccountGone, sharedFilesWereDeleted, markSignedIn, markSignedOutByUser,
  normalizeCode, oauthReturnError, otpFailure, pendingCode, remaining, rememberCode, rememberReturn, takeReturn, userGone, wasDropped, whatsappLink,
  type StorageLike,
} from '../onboarding';

const memory = (): StorageLike => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

describe('invite codes', () => {
  it('reads the code out of a pasted link', () => {
    expect(normalizeCode('  https://peerhall.app/j/a1b2c3d4?x=1 ')).toBe('a1b2c3d4');
    expect(normalizeCode('a1b2 c3d4')).toBe('a1b2c3d4');
  });
  it('accepts plausible codes only', () => {
    expect(isPlausibleCode('DEMO1234')).toBe(true);
    expect(isPlausibleCode('abc')).toBe(false);
    expect(isPlausibleCode('a b c d')).toBe(false);
    expect(isPlausibleCode('x'.repeat(33))).toBe(false);
  });
  it('carries a code through a redirect and forgets it once used', () => {
    const st = memory();
    expect(pendingCode(st)).toBeNull();
    rememberCode('https://x.test/j/a1b2c3d4', st);
    expect(pendingCode(st)).toBe('a1b2c3d4');
    clearCode(st);
    expect(pendingCode(st)).toBeNull();
  });
  it('does not store junk', () => {
    const st = memory();
    rememberCode('no', st);
    expect(pendingCode(st)).toBeNull();
  });
  it('survives storage that throws', () => {
    const bad: StorageLike = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } };
    expect(() => rememberCode('a1b2c3d4', bad)).not.toThrow();
    expect(pendingCode(bad)).toBeNull();
  });
});

describe('resend timer', () => {
  it('counts whole seconds down, rounding up, never below zero', () => {
    expect(remaining(60_000, 0)).toBe(60);
    expect(remaining(60_000, 59_001)).toBe(1);
    expect(remaining(60_000, 60_000)).toBe(0);
    expect(remaining(60_000, 90_000)).toBe(0);
  });
});

describe('naming a failed sign-in', () => {
  it.each([
    [{ message: 'Token has expired or is invalid', status: 403 }, 'wrong'],
    [{ code: 'otp_expired', message: 'x' }, 'wrong'],
    [{ status: 429, message: 'x' }, 'rate'],
    [{ code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' }, 'rate'],
    [{ message: 'Failed to fetch' }, 'network'],
    [{ message: 'boom' }, 'other'],
    [undefined, 'other'],
  ] as const)('%j is %s', (e, kind) => {
    expect(otpFailure(e as never)).toBe(kind);
  });
  it('keeps six digits and drops the rest', () => {
    expect(digitsOnly('12 34-56 78')).toBe('123456');
  });
  it('tells a cancelled Google sign-in from other errors', () => {
    expect(oauthReturnError('', '#error=access_denied&error_description=User+cancelled')).toBe('cancelled');
    expect(oauthReturnError('?error=access_denied', '')).toBe('cancelled');
    expect(oauthReturnError('', '#error=access_denied&error_code=otp_expired')).toBe('other');
    expect(oauthReturnError('?error=server_error', '')).toBe('other');
    expect(oauthReturnError('?x=1', '')).toBeNull();
  });
  it('recognises a deleted user', () => {
    expect(userGone({ code: 'user_not_found' })).toBe(true);
    expect(userGone({ message: 'User from sub claim in JWT does not exist' })).toBe(true);
    expect(userGone({ message: 'Failed to fetch' })).toBe(false);
    expect(userGone(null)).toBe(false);
  });
});

describe('dropped session versus chosen sign-out', () => {
  it('is dropped only when a session was seen and the person did not sign out', () => {
    const st = memory();
    expect(wasDropped(st)).toBe(false);
    markSignedIn(st);
    expect(wasDropped(st)).toBe(true);
    markSignedOutByUser(st);
    expect(wasDropped(st)).toBe(false);
  });
  it('keeps the page to return to, once, and only inside the app', () => {
    const st = memory();
    rememberReturn('/notes/r-daa?page=3', st);
    expect(takeReturn(st)).toBe('/notes/r-daa?page=3');
    expect(takeReturn(st)).toBeNull();
    rememberReturn('//evil.test', st);
    rememberReturn('https://evil.test', st);
    expect(takeReturn(st)).toBeNull();
  });
  it('remembers a deleted account until it is dismissed', () => {
    const st = memory();
    markAccountGone(st);
    expect(accountWasDeleted(st)).toBe(true);
    clearAccountGone(st);
    expect(accountWasDeleted(st)).toBe(false);
  });
  it('remembers whether the shared files went too', () => {
    const st = memory();
    markAccountGone(st);
    expect(sharedFilesWereDeleted(st)).toBe(false);
    markAccountGone(st, true);
    expect(accountWasDeleted(st)).toBe(true);
    expect(sharedFilesWereDeleted(st)).toBe(true);
  });
});

describe('asking a classmate', () => {
  it('builds a WhatsApp link with the message encoded', () => {
    expect(whatsappLink('a b')).toBe('https://wa.me/?text=a%20b');
  });
});
