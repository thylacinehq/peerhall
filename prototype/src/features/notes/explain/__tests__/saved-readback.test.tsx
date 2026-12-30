import { beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { SavedSheetRow, SavedSheetsTile } from '../SavedSheets';
import { SAVED_KEY, removeSheet, saveSheet, sheetEntry, sheetFor } from '../saved';
import { DEMO_EXPLANATION } from '../demo-script';
import { marginPrims } from '../player';
import { clearOnSignOut } from '../../../../data/signout-clear';
import { isUserKey } from '../../../../data/device-keys';

// "Save to my notes" is only honest if the saved sheet comes back: under its page in the reader, and in Notes > Saved.
const ex = DEMO_EXPLANATION;
const FILE = 'f-sheet';
const blocks = [0, 1].map((s) => ({ step: s, prim: marginPrims(ex, s)[0] }));
const entry = (page: number) => sheetEntry(ex, blocks, FILE, page, new Date('2026-12-15T10:00:00Z'));
const row = (page: number) => renderToStaticMarkup(<SavedSheetRow fileId={FILE} page={page} />);

beforeEach(() => localStorage.removeItem(SAVED_KEY));

describe('a saved explanation, read back', () => {
  it('saving then reopening the page shows the sheet: summary and numbered steps, on this device only', () => {
    expect(row(4)).toBe('');
    expect(saveSheet(entry(4))).toBe(true);
    // Reopening: a fresh render reads it from storage.
    const html = row(4);
    expect(html).toContain('Your saved explanation');
    expect(html).toContain('On this device only');
    expect(html).toContain(ex.explanation.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;'));
    expect([...html.matchAll(/<li /g)].length).toBe(2);
    expect(html).toContain('Delete from this device');
    // Only that page: the next page has none.
    expect(row(5)).toBe('');
  });

  it('deleting removes it from the page and from the list', () => {
    saveSheet(entry(4));
    saveSheet(entry(7));
    const list = () => renderToStaticMarkup(<MemoryRouter><SavedSheetsTile titleOf={(id) => (id === FILE ? 'Greedy notes' : undefined)} /></MemoryRouter>);
    expect(list()).toContain('Greedy notes · p 7');
    expect(list()).toContain(`href="/notes/${FILE}?page=4"`);
    expect(removeSheet(`${FILE}#4`)).toBe(true);
    expect(sheetFor(FILE, 4)).toBeUndefined();
    expect(row(4)).toBe('');
    expect(list()).not.toContain('p 4');
    expect(list()).toContain('p 7');
    removeSheet(`${FILE}#7`);
    expect(list()).toBe('');
  });

  it('a damaged entry is skipped, and nothing saved is dropped to make room', () => {
    localStorage.setItem(SAVED_KEY, JSON.stringify([{ id: `${FILE}#4` }]));
    expect(row(4)).toBe('');
    for (let p = 1; p <= 60; p++) expect(saveSheet(entry(p))).toBe(true);
    expect(sheetFor(FILE, 1)).toBeDefined();
  });

  it('is one person\'s data: sign-out clears it', () => {
    expect(isUserKey(SAVED_KEY, 'local')).toBe(true);
    saveSheet(entry(4));
    expect(localStorage.getItem(SAVED_KEY)).not.toBeNull();
    clearOnSignOut(localStorage, null);
    expect(localStorage.getItem(SAVED_KEY)).toBeNull();
    expect(row(4)).toBe('');
  });
});
