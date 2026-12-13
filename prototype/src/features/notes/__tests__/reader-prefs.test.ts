import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, PREFS_KEY, loadPrefs, savePrefs } from '../reader-prefs';

const fake = (seed?: string) => {
  const m = new Map<string, string>();
  if (seed !== undefined) m.set(PREFS_KEY, seed);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe('reader preferences', () => {
  it('starts on auto zoom and continuous scroll', () => {
    expect(loadPrefs(fake())).toEqual({ zoom: 'auto', view: 'continuous' });
  });
  it('round-trips a fit mode, a percent and the view', () => {
    for (const zoom of ['page', 'width', 1.5] as const) {
      const s = fake();
      savePrefs({ zoom, view: 'single' }, s);
      expect(loadPrefs(s)).toEqual({ zoom, view: 'single' });
    }
  });
  it('ignores damaged or out-of-range values', () => {
    expect(loadPrefs(fake('{not json'))).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(fake('null'))).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(fake(JSON.stringify({ zoom: 99, view: 'spread' })))).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(fake(JSON.stringify({ zoom: 'huge', view: 'single' })))).toEqual({ zoom: 'auto', view: 'single' });
  });
  it('does not throw when storage is blocked or missing', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(loadPrefs(broken)).toEqual(DEFAULT_PREFS);
    expect(() => savePrefs(DEFAULT_PREFS, broken)).not.toThrow();
    expect(loadPrefs(null)).toEqual(DEFAULT_PREFS);
  });
  it('a saved choice carries to the next file', () => {
    const s = fake();
    savePrefs({ zoom: 'page', view: 'continuous' }, s);
    // A new reader (the next PDF) reads the same store.
    expect(loadPrefs(s).zoom).toBe('page');
  });
});
