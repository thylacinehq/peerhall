import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearOnSignOut } from '../../../data/signout-clear';

// Issue #10: the staging tour replayed on every sign-in and every refresh. It must play once per new step.
const SEEN = 'peerhall-whatsnew-seen';
const load = async () => {
  vi.resetModules(); // a fresh import is a fresh page load
  return import('../WhatsNewTour');
};

const mem = (): Storage => {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
};
beforeEach(() => {
  vi.stubGlobal('localStorage', mem());
  vi.stubGlobal('sessionStorage', mem());
});
afterEach(() => vi.unstubAllGlobals());

describe('WhatsNewTour seen list (#10)', () => {
  it('autoplay marks every step in its queue seen the moment it starts', async () => {
    const t = await load();
    const q = t.beginAutoplay();
    expect(q.map((s) => s.id)).toEqual(t.STEPS.map((s) => s.id));
    expect(JSON.parse(localStorage.getItem(SEEN)!)).toEqual(t.STEPS.map((s) => s.id));
    expect(t.freshSteps()).toEqual([]);
  });

  it('Skip on the first step marks the whole queue seen', async () => {
    const t = await load();
    const q = t.STEPS.slice(0, 3);
    t.endRun(q);
    expect(JSON.parse(localStorage.getItem(SEEN)!)).toEqual(q.map((s) => s.id));
  });

  it('a reload mid-tour does not start it again: the run is dropped and nothing is fresh', async () => {
    let t = await load();
    const q = t.beginAutoplay();
    t.saveRun(q, 1);
    t = await load();
    expect(t.loadRun()).toBeNull();
    expect(t.freshSteps()).toEqual([]);
  });

  it('a reload with every step seen does not autoplay; only a new step id plays', async () => {
    let t = await load();
    localStorage.setItem(SEEN, JSON.stringify(t.STEPS.slice(1).map((s) => s.id)));
    t = await load();
    expect(t.freshSteps().map((s) => s.id)).toEqual([t.STEPS[0].id]);
    t.beginAutoplay();
    t = await load();
    expect(t.freshSteps()).toEqual([]);
  });

  it('sign-out keeps the seen list, so signing back in does not replay the tour', async () => {
    const t = await load();
    t.beginAutoplay();
    const before = localStorage.getItem(SEEN);
    clearOnSignOut();
    expect(localStorage.getItem(SEEN)).toBe(before);
    expect((await load()).freshSteps()).toEqual([]);
  });
});
