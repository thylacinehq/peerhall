import { describe, expect, it } from 'vitest';
import { garbageRatio, isUnreadable } from '../garbage';
import { joinItems, judgePages, pdfDate, readMeta, stripBoilerplate, type Item } from '../pdf-text';

const GOOD_EN = 'Dijkstra finds the shortest path from a source vertex to every other vertex in a weighted graph with non-negative edges.';
const GOOD_ML = 'ഒരു ഗ്രാഫിലെ ഏറ്റവും ചെറിയ പാത കണ്ടെത്താൻ ഡിജ്ക്സ്ട്ര അൽഗോരിതം ഉപയോഗിക്കുന്നു. ഓരോ ശീർഷകവും പരിശോധിക്കുന്നു.';
// What a legacy-font (ML-TT style) Malayalam page looks like once pdf.js maps glyphs to code points.
const LEGACY = 'þÂÀ¡ÌÝ ¸ÊÕ ÀÊÁ¡ÌÞ Ïß¨ÝÕ ÂÊÕÊ ÞÝÀ ßÀÊÕ ÀÊÁÊ ÏÝÀÝ ÀÀÊ ÂÂÊÕ';
const PUA = '   ';

describe('garbage ratio', () => {
  it('good English is clean', () => {
    expect(garbageRatio(GOOD_EN)).toBeLessThan(0.02);
    expect(isUnreadable(GOOD_EN)).toBe(false);
  });
  it('good Malayalam Unicode is clean', () => {
    expect(garbageRatio(GOOD_ML)).toBe(0);
    expect(isUnreadable(GOOD_ML)).toBe(false);
  });
  it('maths and Greek letters, with a little French, are clean', () => {
    expect(isUnreadable('Let α, β ∈ R with α² + β² = 1; the café problem is O(n log n) when n ≥ 2 and f(x) = ∑ xi.')).toBe(false);
  });
  it('legacy-font junk is unreadable', () => {
    expect(garbageRatio(LEGACY)).toBeGreaterThan(0.5);
    expect(isUnreadable(LEGACY)).toBe(true);
  });
  it('private-use glyphs and replacement characters are unreadable', () => {
    expect(isUnreadable(PUA)).toBe(true);
    expect(isUnreadable('������ text �����')).toBe(true);
  });
  it('an implausibly long "word" counts as junk', () => {
    expect(isUnreadable('x'.repeat(200))).toBe(true);
  });
  it('a page with almost no characters is not judged (the scanned check owns it)', () => {
    expect(isUnreadable('�')).toBe(false);
  });
});

const it_ = (str: string, x: number, y: number, width: number, size = 10, hasEOL = false): Item => ({ str, transform: [size, 0, 0, size, x, y], width, height: size, hasEOL });

describe('gap-based joining', () => {
  it('puts a space only where there is a gap', () => {
    // "Hel" "lo" touch (one word); "world" starts 4 units later (a space).
    expect(joinItems([it_('Hel', 0, 100, 15), it_('lo', 15, 100, 10), it_('world', 29, 100, 25)])).toBe('Hello world');
  });
  it('keeps Malayalam letters split across items together', () => {
    expect(joinItems([it_('ഗ്ര', 0, 50, 12), it_('ാഫ്', 12, 50, 9), it_('പാത', 25, 50, 15)])).toBe('ഗ്രാഫ് പാത');
  });
  it('starts a new line when the baseline moves, and not for a small drift', () => {
    expect(joinItems([it_('first', 0, 100, 25), it_('second', 0, 85, 30)])).toBe('first\nsecond');
    expect(joinItems([it_('a', 0, 100, 6), it_('b', 9, 99.2, 6)])).toBe('a b');
  });
  it('does not double a space the text already has, and honours hasEOL', () => {
    expect(joinItems([it_('end ', 0, 100, 20), it_('go', 30, 100, 10)])).toBe('end go');
    expect(joinItems([it_('line', 0, 100, 20, 10, true), it_('next', 0, 100, 20)])).toBe('line\nnext');
  });
  it('tolerates an overlapping glyph (negative gap)', () => {
    expect(joinItems([it_('A', 0, 10, 8), it_('V', 7, 10, 8)])).toBe('AV');
  });
});

const page = (body: string, n: number) => `${body}\nDownloaded from StudyHub.example\nPage ${n} of 8`;

describe('boilerplate and the scanned-page check', () => {
  const body = (i: number) => `Topic ${i}: ${GOOD_EN} Distinct fact number ${i * 31} about the algorithm.`;
  it('strips a footer and a page number that repeat on most pages', () => {
    const out = stripBoilerplate(Array.from({ length: 8 }, (_, i) => page(body(i), i + 1)));
    expect(out[0]).toContain('Topic 0');
    expect(out.join('\n')).not.toMatch(/Downloaded from|Page \d of/);
  });
  it('leaves short documents alone (too few pages to know what repeats)', () => {
    const two = [page(body(1), 1), page(body(2), 2)];
    expect(stripBoilerplate(two)).toEqual(two);
  });
  it('a scan whose only text is a footer comes out as no-text, not as text', () => {
    const pages = Array.from({ length: 8 }, (_, i) => `Downloaded from StudyHub.example\nPage ${i + 1} of 8`);
    expect(judgePages(pages).every((p) => p.state === 'no-text')).toBe(true);
  });
  it('without stripping, that footer would have fooled the 20-character check', () => {
    expect(('Downloaded from StudyHub.example Page 1 of 8').length).toBeGreaterThan(20);
  });
  it('flags a legacy-font page as unreadable while its neighbours stay ok', () => {
    const pages = Array.from({ length: 6 }, (_, i) => body(i));
    pages[2] = `${LEGACY}\n${LEGACY}`;
    const j = judgePages(pages);
    expect(j.map((p) => p.state)).toEqual(['ok', 'ok', 'unreadable', 'ok', 'ok', 'ok']);
  });
});

describe('PDF metadata', () => {
  it('reads Info, falls back to XMP, trims and parses dates', () => {
    const m = readMeta({
      info: { Title: ' DAA module 3\u0000 ', Author: '', CreationDate: "D:20261201093000+05'30'" },
      metadata: { get: (k: string) => ({ 'dc:creator': ['Arjun', 'Meera'] })[k] },
    });
    expect(m.title).toBe('DAA module 3');
    expect(m.author).toBe('Arjun, Meera');
    expect(m.created).toBe('2026-12-01T04:00:00.000Z');
    expect('producer' in m).toBe(false);
  });
  it('survives nothing at all and junk dates', () => {
    expect(readMeta(null)).toEqual({});
    expect(pdfDate('yesterday')).toBeUndefined();
  });
});
