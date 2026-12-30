import { describe, expect, it } from 'vitest';
import { afterShare } from '../../features/legal/share-copy';
import { confirmAll, counts, isUnsure, type PlacedPage } from '../review';

// Tester (2026-12): "So many steps for uploading a file? Can't it check the whole PDF in one go?" Every page is placed
// on upload; the student lands on the file, and the check screen is one quiet link, there only when pages are unsure.
const pg = (page: number, over: Partial<PlacedPage> = {}): PlacedPage => ({
  page, text: '', needsVision: false, module: 'M1', topic: 'Sorting', confidence: 'high', checked: false, ...over,
});

describe('after an upload', () => {
  it('lands on the file with no check link when every page is confident', () => {
    const pages = [pg(1), pg(2), pg(3, { topic: 'Hashing', confidence: 'medium' })];
    const out = afterShare({ id: 'local-abc', pages });
    expect(out.open).toBe('/notes/local-abc');
    expect(out.open).not.toMatch(/review/);
    expect(out.check).toBeNull();
    expect(out.unsure).toBe(0);
    expect(out.line).toBe('Placed on 2 topics.');
  });

  it('opens the shared copy, and links the check screen on the device copy, with the unsure count', () => {
    const pages = [pg(1), pg(2, { confidence: 'low' }), pg(3, { needsVision: true, module: null, topic: null, confidence: 'low' }), pg(4, { confidence: 'medium' })];
    const out = afterShare({ id: 'local-abc', serverId: 'srv-9', pages });
    expect(out.open).toBe('/notes/srv-9');
    expect(out.unsure).toBe(2);
    expect(out.check).toBe('/notes/local-abc/review');
    expect(out.line).toBe('Placed on 1 topic.');
  });

  it('a checked page is never unsure', () => {
    expect(isUnsure(pg(1, { confidence: 'low' }))).toBe(true);
    expect(isUnsure(pg(1, { confidence: 'low', checked: true }))).toBe(false);
    expect(isUnsure(pg(1, { confidence: 'medium' }))).toBe(false);
  });
});

describe('All correct', () => {
  it('confirms every placed page in one go, moves none, and leaves an unread page to be checked', () => {
    const pages = [pg(3, { confidence: 'low' }), pg(4, { checked: true }), pg(5, { needsVision: true, module: null, topic: null, confidence: 'low' }), pg(6, { confidence: 'medium' })];
    const out = confirmAll(pages);
    expect(counts(out).checked).toBe(3);
    expect(out.filter(isUnsure).map((p) => p.page)).toEqual([5]);
    expect(out.map((p) => [p.module, p.topic, p.confidence])).toEqual(pages.map((p) => [p.module, p.topic, p.confidence]));
  });

  it('works on pages that do not start at 1, and on an empty file', () => {
    expect(confirmAll([pg(7), pg(9)]).every((p) => p.checked)).toBe(true);
    expect(confirmAll([])).toEqual([]);
  });
});
