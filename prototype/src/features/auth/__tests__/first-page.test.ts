import { beforeEach, describe, expect, it, vi } from 'vitest';
import source from '../../../../public/first.js?raw';
import { GONE_KEY, markSignedIn, markSignedOutByUser, rememberCode } from '../onboarding';

// The unit tests run without a page: a stand-in for this tab's storage.
const tab = new Map<string, string>();
vi.stubGlobal('sessionStorage', {
  getItem: (k: string) => tab.get(k) ?? null,
  setItem: (k: string, v: string) => void tab.set(k, v),
  removeItem: (k: string) => void tab.delete(k),
  clear: () => tab.clear(),
});

const go = (pathname: string, search = '', hash = '') => {
  const replace = vi.fn();
  new Function('location', source)({ pathname, search, hash, replace });
  return replace.mock.calls[0]?.[0];
};

describe('the first page (public/first.js)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  it('someone new gets the landing page', () => expect(go('/')).toBe('/about/'));
  it('"Sign in", a return from Google, and every other address open the app', () => {
    for (const a of [['/', '?start'], ['/', '?code=x'], ['/', '?error=access_denied'], ['/', '', '#access_token=x'], ['/j/ABCD1234'], ['/notes'], ['/terms']] as const) expect(go(...(a as [string]))).toBeUndefined();
  });
  it('signed in, a dropped session, a half-finished join and a deleted account stay in the app', () => {
    localStorage.setItem('sb-abc-auth-token', '{}');
    expect(go('/')).toBeUndefined();
    localStorage.clear();
    markSignedIn();
    expect(go('/')).toBeUndefined();
    markSignedOutByUser();
    expect(go('/')).toBe('/about/');
    rememberCode('ABCD1234');
    expect(go('/')).toBeUndefined();
    sessionStorage.clear();
    sessionStorage.setItem(GONE_KEY, '1');
    expect(go('/')).toBeUndefined();
  });
});
