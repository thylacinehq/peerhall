import { describe, expect, it } from 'vitest';
import { fileCounts, lookAt, pagesWords } from '../look';
import type { NoteFile, PageTag } from '../data';
import type { LocalFile } from '../../../data/local-db';

const tag = (from: number, to: number, nodeId: string, topic: string, conf: number) => ({ from, to, nodeId, topic, conf }) as PageTag;
const file = (id: string, tags: PageTag[], pages = 12, nodeId = 's') => ({ file: { id, pages, nodeId, title: id }, tags }) as unknown as NoteFile;
const crc = file('f', [tag(1, 10, 'm2', 'CRC', 0.9), tag(11, 12, 'm3', 'Windows', 0.5)]);

describe('which files need a look', () => {
  it('names the unsure pages of a shared file and counts the ones that have a place', () => {
    expect(lookAt(crc, { asks: true, fixes: {} })).toEqual({ to: '/notes/f?page=11', short: 'Check pages 11-12', pages: '11 and 12', count: 2, placed: 10, total: 12, local: false });
  });
  it('asks nothing for an old shared file, a sure one, or one already fixed on this device', () => {
    expect(lookAt(crc, { asks: false, fixes: {} })).toBeUndefined();
    expect(lookAt(file('g', [tag(1, 12, 'm2', 'CRC', 0.7)]), { asks: true, fixes: {} })).toBeUndefined();
    expect(lookAt(crc, { asks: true, fixes: { 11: 'CRC' } })).toBeUndefined();
  });
  it('sends your own copy to the check screen, whatever its age', () => {
    const page = (confidence: string, needsVision = false) => ({ checked: false, needsVision, confidence });
    const local = { pages: [page('high'), page('low'), page('high', true)] } as unknown as LocalFile;
    expect(lookAt(file('local-1', [], 3), { local, asks: false, fixes: {} })).toMatchObject({ to: '/notes/local-1/review', short: 'Check 2 pages', pages: '2 and 3', placed: 1, total: 3, local: true });
  });
});

describe('page numbers in words', () => {
  it.each([
    [[3], '3'],
    [[3, 4], '3 and 4'],
    [[3, 4, 5, 6], '3 to 6'],
    [[3, 7, 12], '3, 7 and 12'],
    [[1, 3, 7, 12], ''],
  ])('%j reads "%s"', (pages, words) => expect(pagesWords(pages)).toBe(words));
});

describe('how many files a row lists', () => {
  const parent = (id: string) => ({ m2: 's', m3: 's' })[id];
  it('counts a file once per subject and module, and an unplaced one where it was filed', () => {
    const n = fileCounts([crc, file('x', [tag(1, 2, 'm2', 'CRC', 1), tag(3, 4, 'm2', 'Framing', 1)]), file('scan', [], 5, 's')], parent);
    expect([n.get('s'), n.get('m2'), n.get('m3'), n.get('m2|CRC'), n.get('m2|Framing')]).toEqual([3, 2, 1, 2, 1]);
  });
});
