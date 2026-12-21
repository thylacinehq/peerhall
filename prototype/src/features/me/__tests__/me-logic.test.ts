import { describe, expect, it } from 'vitest';
import { formatBytes, fromAccount, identityLine, isMeScreen, ME_SCREENS, NAME_MAX, nameProblem, reportsLine, screenForAnchor, settingsLine } from '../me-logic';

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

describe('Me screens (one row, one screen)', () => {
  it('lists the screens in page order, Account last', () => {
    expect(ME_SCREENS.map((r) => r.id)).toEqual(['people', 'settings', 'help', 'account']);
  });
  it('knows its own screens and nothing else', () => {
    expect(isMeScreen('help')).toBe(true);
    // Your data folded into Account and data.
    expect(isMeScreen('data')).toBe(false);
    expect(isMeScreen('notebook')).toBe(false);
    expect(isMeScreen(undefined)).toBe(false);
  });
  it('sends old /me#region links to the new screens, and leaves notebook anchors alone', () => {
    expect(screenForAnchor('#account')).toBe('account');
    expect(screenForAnchor('#settings')).toBe('settings');
    expect(screenForAnchor('#people')).toBe('people');
    expect(screenForAnchor('#activity')).toBeNull();
    expect(screenForAnchor('')).toBeNull();
  });
  it('says how many reports are open, or what the screen holds when the list was not read', () => {
    expect(reportsLine(2)).toBe('2 reports open.');
    expect(reportsLine(1)).toBe('1 report open.');
    expect(reportsLine(0)).toMatch(/^No reports open/);
    expect(reportsLine(null)).toMatch(/^Get help/);
  });
  it('counts the optional uses that are on', () => {
    expect(settingsLine(0, 2)).toBe('Optional uses of your data are off.');
    expect(settingsLine(1, 2)).toBe('1 of 2 optional uses of your data on.');
    expect(settingsLine(2, 2)).toBe('Both optional uses of your data are on.');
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
