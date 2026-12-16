import { describe, expect, it } from 'vitest';
import { activeRegion, formatBytes, fromAccount, identityLine, ME_REGIONS, NAME_MAX, nameProblem } from '../me-logic';

describe('formatBytes', () => {
  it('names the size in the locale, one decimal under ten', () => {
    expect(formatBytes(24_300, 'en')).toBe('24 kB');
    expect(formatBytes(4_800_000, 'en')).toBe('4.8 MB');
    expect(formatBytes(48_000_000, 'en')).toBe('48 MB');
    expect(formatBytes(512, 'en')).toBe('512 byte');
    expect(formatBytes(4_800_000, 'de')).toBe('4,8 MB');
  });
});

describe('identityLine', () => {
  it('uses the name the student typed, not the sample name', () => {
    expect(identityLine({ typed: 'Meera', fallback: 'Aditi Nair', college: 'PCE', group: 'S5 CSE B' })).toBe('Meera · PCE · S5 CSE B');
  });
  it('falls back to the sample name only when nothing was typed, and skips missing parts', () => {
    expect(identityLine({ typed: '  ', fallback: 'Aditi Nair', college: 'PCE' })).toBe('Aditi Nair · PCE');
  });
});

describe('activeRegion', () => {
  it('lights the last region whose top has passed the line', () => {
    const tops = ME_REGIONS.map((r, i) => ({ id: r.id, top: i * 500 - 300 }));
    expect(activeRegion(tops, 60)).toBe('notebook');
    expect(activeRegion(tops, 250)).toBe('people');
    expect(activeRegion(tops.map((t) => ({ ...t, top: t.top - 2000 })), 60)).toBe('account');
  });
  it('the regions are the four the spec names, in page order', () => {
    expect(ME_REGIONS.map((r) => r.id)).toEqual(['notebook', 'people', 'settings', 'account']);
  });
});

describe('fromAccount (optional consents follow the account both ways)', () => {
  const off = { personalise: false, class_stats: false };
  it('turns a switch on and off to match the account', () => {
    expect(fromAccount(off, { personalise: true, class_stats: false })).toEqual([['personalise', true]]);
    expect(fromAccount({ personalise: true, class_stats: true }, off)).toEqual([
      ['personalise', false],
      ['class_stats', false],
    ]);
  });
  it('changes nothing when the account could not be read or already agrees', () => {
    expect(fromAccount(off, null)).toEqual([]);
    expect(fromAccount(off, off)).toEqual([]);
  });
  it('leaves a switch the student flipped here since the read began', () => {
    expect(fromAccount({ personalise: true, class_stats: false }, off, new Set<'personalise' | 'class_stats'>(['personalise']))).toEqual([]);
  });
});

describe('nameProblem (the inline name edit on the Notebook page)', () => {
  it('takes 2 to 60 letters, after trimming', () => {
    expect(nameProblem('  Asha ')).toBeNull();
    expect(nameProblem('Al')).toBeNull();
    expect(nameProblem('x'.repeat(NAME_MAX))).toBeNull();
  });
  it('says why a name cannot be saved', () => {
    expect(nameProblem(' A ')).toBe('Use at least 2 letters.');
    expect(nameProblem('   ')).toBe('Use at least 2 letters.');
    expect(nameProblem('x'.repeat(NAME_MAX + 1))).toBe('Use 60 letters or fewer.');
  });
});
