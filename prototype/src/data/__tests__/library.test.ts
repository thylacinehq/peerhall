import { describe, expect, it } from 'vitest';
import {
  DAY_MS, closeTerm, emptyPrefs, formatBytes, hide, inMyView, markOpened, meter, parsePrefs, reopenTerm, toggleSaved, unhide, type LibraryPrefs,
} from '../library';
import { cleanupList, reclaimable, type CleanupFile } from '../library-cleanup';

const NOW = new Date('2026-12-14T10:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY_MS).toISOString();
const hashes = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `h${from + i}`);
const f = (id: string, over: Partial<CleanupFile> = {}): CleanupFile => ({ id, name: `${id}.pdf`, bytes: 1_000_000, at: daysAgo(10), hashes: hashes(1, 10), mine: true, ...over });

describe('my view', () => {
  it('hiding and showing again change only the list the student sees', () => {
    const items = [{ id: 'a', at: daysAgo(1) }, { id: 'b', at: daysAgo(2) }];
    let p = hide(emptyPrefs(), 'a', NOW);
    expect(inMyView(items, p).map((x) => x.id)).toEqual(['b']);
    expect(items).toHaveLength(2); // nothing was removed from the list itself
    p = unhide(p, 'a');
    expect(inMyView(items, p).map((x) => x.id)).toEqual(['a', 'b']);
    expect(unhide(p, 'zzz')).toBe(p);
  });
  it('closing the term archives what came in before now, and reopening brings it back', () => {
    const old = { id: 'old', at: daysAgo(100) };
    const fresh = { id: 'fresh', at: daysAgo(-1) };
    const p = closeTerm(emptyPrefs(), NOW);
    expect(inMyView([old, fresh], p).map((x) => x.id)).toEqual(['fresh']);
    expect(inMyView([old, fresh], p, { archived: true }).map((x) => x.id)).toEqual(['old', 'fresh']);
    expect(inMyView([old, fresh], reopenTerm(p)).map((x) => x.id)).toEqual(['old', 'fresh']);
    expect(reopenTerm(emptyPrefs())).toEqual(emptyPrefs());
  });
  it('saving toggles', () => {
    const p = toggleSaved(emptyPrefs(), 'a', NOW);
    expect(Object.keys(p.saved)).toEqual(['a']);
    expect(Object.keys(toggleSaved(p, 'a', NOW).saved)).toEqual([]);
  });
  it('opened remembers the latest time per key', () => {
    const p = markOpened(emptyPrefs(), ['f1', 'node:daa-m3'], NOW);
    expect(p.opened['node:daa-m3']).toBe(NOW.toISOString());
  });
  it('a hand-edited or old value in storage cannot break it', () => {
    for (const raw of [null, '', '{', 'null', '[]', '{"v":2}', '{"v":1,"hidden":[1,2],"saved":"x"}']) {
      expect(parsePrefs(raw)).toMatchObject({ v: 1, hidden: {}, saved: {} });
    }
    const p = parsePrefs(JSON.stringify({ v: 1, hidden: { a: NOW.toISOString(), b: 'not a date', c: 5 }, saved: {}, opened: {}, archivedBefore: 'nope' }));
    expect(Object.keys(p.hidden)).toEqual(['a']);
    expect(p.archivedBefore).toBeUndefined();
  });
});

describe('cleanup list', () => {
  const none: LibraryPrefs = emptyPrefs();

  it('an exact duplicate is suggested, the earlier copy keeps its place', () => {
    const a = f('a', { at: daysAgo(20), sha256: 'x' });
    const b = f('b', { at: daysAgo(5), sha256: 'x', name: 'DAA copy.pdf' });
    const list = cleanupList([a, b], none, NOW);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ fileId: 'b', kind: 'duplicate', keepId: 'a' });
    expect(list[0].reason).toContain('a');
  });
  it('a re-saved copy whose pages are all in an earlier file is a duplicate too', () => {
    const a = f('a', { at: daysAgo(20), hashes: hashes(1, 10) });
    const b = f('b', { at: daysAgo(5), hashes: hashes(1, 10).map((h, i) => (i === 9 ? 'other' : h)) });
    expect(cleanupList([a, b], none, NOW)[0]).toMatchObject({ fileId: 'b', kind: 'duplicate' });
  });
  it('an older version that a newer, bigger file contains is superseded', () => {
    const v1 = f('v1', { at: daysAgo(30), hashes: hashes(1, 10), name: 'Module 3 v1.pdf' });
    const v2 = f('v2', { at: daysAgo(3), hashes: hashes(1, 14), name: 'Module 3 v2.pdf' });
    const list = cleanupList([v1, v2], none, NOW);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ fileId: 'v1', kind: 'superseded', keepId: 'v2' });
    expect(list[0].reason).toContain('4 more');
  });
  it('two different files are left alone, and so are files with too few comparable pages', () => {
    expect(cleanupList([f('a', { hashes: hashes(1, 10) }), f('b', { hashes: hashes(20, 30) })], none, NOW)).toEqual([]);
    expect(cleanupList([f('a', { hashes: ['h1', 'h2', null] }), f('b', { hashes: ['h1', 'h2', null], at: daysAgo(1) })], none, NOW)).toEqual([]);
  });
  it('a file added by someone else is never suggested', () => {
    const a = f('a', { at: daysAgo(20), sha256: 'x', mine: false });
    const b = f('b', { sha256: 'x' });
    expect(cleanupList([a, b], none, NOW)).toEqual([]);
  });
  it('old-term: added five months ago and not opened for three; opening it lately saves it', () => {
    const old = f('old', { at: daysAgo(200), hashes: hashes(100, 110) });
    expect(cleanupList([old], none, NOW)[0]).toMatchObject({ fileId: 'old', kind: 'old-term' });
    expect(cleanupList([old], markOpened(none, ['old'], new Date(NOW.getTime() - 20 * DAY_MS)), NOW)).toEqual([]);
    expect(cleanupList([f('young', { at: daysAgo(60) })], none, NOW)).toEqual([]);
  });
  it('a file shows once, hidden files are skipped, and the biggest saving is first', () => {
    const a = f('a', { at: daysAgo(300), sha256: 'x', bytes: 5_000_000 });
    const b = f('b', { at: daysAgo(250), sha256: 'x', bytes: 9_000_000 }); // duplicate AND old: shown once, as a duplicate
    const c = f('c', { at: daysAgo(200), hashes: hashes(200, 210), bytes: 2_000_000 });
    const list = cleanupList([a, b, c], none, NOW);
    expect(list.map((i) => [i.fileId, i.kind])).toEqual([['b', 'duplicate'], ['a', 'old-term'], ['c', 'old-term']]);
    expect(reclaimable(list)).toBe(16_000_000);
    expect(cleanupList([a, b, c], hide(none, 'b', NOW), NOW).map((i) => i.fileId)).not.toContain('b');
  });
  it('the copy being kept is never itself suggested', () => {
    const a = f('a', { at: daysAgo(30), sha256: 'x' });
    const b = f('b', { at: daysAgo(20), sha256: 'x' });
    const c = f('c', { at: daysAgo(10), sha256: 'x' });
    const list = cleanupList([a, b, c], none, NOW);
    expect(list.map((i) => i.fileId).sort()).toEqual(['b', 'c']);
    expect(list.every((i) => i.keepId === 'a')).toBe(true);
  });
});

describe('meters and sizes', () => {
  it('fills, caps and warns at 80%', () => {
    expect(meter(412 * 1024 ** 2, 2 * 1024 ** 3)).toMatchObject({ warn: false });
    expect(meter(1.7 * 1024 ** 3, 2 * 1024 ** 3).warn).toBe(true);
    expect(meter(5, 0).frac).toBe(0);
    expect(meter(10 * 1024 ** 3, 2 * 1024 ** 3).frac).toBe(1);
  });
  it('formats bytes plainly', () => {
    expect(formatBytes(0)).toBe('1 KB');
    expect(formatBytes(412 * 1024 ** 2)).toBe('412 MB');
    expect(formatBytes(3.5 * 1024 ** 2)).toBe('3.5 MB');
    expect(formatBytes(2 * 1024 ** 3)).toBe('2.0 GB');
    expect(formatBytes(NaN)).toBe('0 KB');
  });
});
