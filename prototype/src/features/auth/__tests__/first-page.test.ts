import { beforeEach, describe, expect, it, vi } from 'vitest';
import source from '../../../../public/first.js?raw';
import { GONE_KEY, markSignedIn, markSignedOutByUser, rememberCode, takeReturn } from '../onboarding';
import { isOpenPage } from '../signedIn';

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
  it('someone new gets the landing page', () => {
    expect(go('/')).toBe('/about/');
    expect(sessionStorage.getItem('ph-front')).toBe('1');
    expect(go('/', '', '#questions')).toBe('/about/#questions');
  });
  it('a page inside the app gets the landing page too, and is where signing in goes', () => {
    for (const a of ['/notes', '/classroom', '/classroom/daa', '/me/data', '/no-such-page', '/termsx', '/takedown/other']) {
      expect(go(a)).toBe('/about/');
      expect(takeReturn()).toBe(a);
    }
    expect(go('/notes/r-1', '?page=4')).toBe('/about/');
    expect(takeReturn()).toBe('/notes/r-1?page=4');
    go('/');
    expect(takeReturn()).toBeNull();
  });
  it('"Sign in", a return from Google, invite links and the pages anyone may read open the app', () => {
    for (const a of [['/', '?start'], ['/', '?code=x'], ['/', '?error=access_denied'], ['/', '', '#access_token=x'], ['/notes', '?code=x'], ['/j/ABCD1234']] as const) expect(go(...(a as [string]))).toBeUndefined();
    for (const p of ['/terms', '/privacy', '/help', '/takedown', '/takedown/log', '/dev/states']) {
      expect(isOpenPage(p)).toBe(true);
      expect(go(p)).toBeUndefined();
      expect(go(`${p}/`)).toBeUndefined();
    }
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
