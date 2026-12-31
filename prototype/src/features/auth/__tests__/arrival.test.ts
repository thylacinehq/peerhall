import { describe, expect, it } from 'vitest';
import { screenNow } from '../arrival';
import { goesHome } from '../signedIn';
import { pageTitle } from '../paper';
import { canWrite, HALF, ABOVE, middle, place, ruled, split, layClass } from '../page-hand';
import { WAITING, heading, sentence } from '../Landing';

/** A stand-in page: which selectors find something. */
const page = (found: Record<string, unknown>) => ({ querySelector: (s: string) => (found[s] as never) ?? null }) as Pick<Document, 'querySelector'>;
const node = (home: string, card: unknown = null) => ({ dataset: { home }, querySelector: () => card });

describe('waiting for the screen behind the page', () => {
  it('waits while Home reads its files, then gives its lead card', () => {
    const card = {};
    expect(screenNow(page({ '[data-home]': node('loading', card) }))).toBeUndefined();
    expect(screenNow(page({ '[data-home]': node('ready', card) }))).toEqual({ card });
    // A failed read is Home's to show: the page does not stand in front of it.
    expect(screenNow(page({ '[data-home]': node('error') }))).toEqual({ card: null });
  });
  it('gives way to the staging notice and to other pages once they have something to read', () => {
    expect(screenNow(page({}))).toBeUndefined();
    expect(screenNow(page({ '.centered button': {} }))).toEqual({ card: null });
    const main = (busy: boolean, h: boolean) => ({ querySelector: (s: string) => (s.includes('aria-busy') ? (busy ? {} : null) : h ? {} : null) });
    expect(screenNow(page({ '#main': main(true, true) }))).toBeUndefined();
    expect(screenNow(page({ '#main': main(false, false) }))).toBeUndefined();
    expect(screenNow(page({ '#main': main(false, true) }))).toEqual({ card: null });
  });
  it('knows which addresses end on Home', () => {
    for (const p of ['/', '/today', '/j/ABCD1234']) expect(goesHome(p)).toBe(true);
    for (const p of ['/notes', '/classroom/daa', '/jam']) expect(goesHome(p)).toBe(false);
  });
});

describe('the words', () => {
  it('writes the first name, and long names smaller', () => {
    expect(pageTitle(' Asha Menon ')).toBe('Asha\u2019s notes');
    expect(pageTitle('')).toBe('');
    // Long names are written smaller and stay on the page (720 wide).
    const long = place(pageTitle('Thiruvenkatanathan'));
    expect(long.size).toBeLessThan(place(pageTitle('Asha')).size);
    expect(long.at.at(-1)!.x).toBeLessThan(640);
    // The words stand on a ruled line, never more than half a line from the middle of what shows.
    for (const shown of [290, 519, 602, 716]) expect(Math.abs(ruled(middle(shown), 360) - HALF - ABOVE - shown / 2), String(shown)).toBeLessThan(19.5);
    // Accents are written, or left off when the pen has no such letter. Other scripts use the reader's own font.
    for (const n of ['Zo\u00eb', 'Jos\u00e9', 'Ł\u00f3\u015b', "D'Souza", 'Anne-Marie']) expect(canWrite(pageTitle(n)), n).toBe(true);
    expect(canWrite(pageTitle('\u0d05\u0d28\u0d41'))).toBe(false);
    // Typing one more letter keeps the ones before it and moves the ending.
    const keys = (n: string) => place(pageTitle(n)).at.map((p) => p.key);
    expect(keys('Asha').filter((k) => !keys('Ash').includes(k))).toEqual(['3a']);
  });
  it('every step has its own, and the demo says it is one', () => {
    expect(heading('choose', '', false)).toEqual(['Sign in to start it.', 'No password to make.']);
    expect(heading('code', ' a@b.co ', false)[1]).toContain('Sent to a@b.co.');
    expect(heading('code', 'a@b.co', true)[1]).toMatch(/demo/);
    expect(sentence('upstream timeout')).toBe('Upstream timeout.');
    expect(sentence('Try again.')).toBe('Try again.');
    for (const w of Object.values(WAITING)) expect(w).toMatch(/^Still .+\.$/);
  });
});

describe('the class written on the page', () => {
  const COLLEGE = 'Example Institute of Technology and Science, Northtown';
  const row = (id: string, text: string | null) => ({ id, label: id, text });
  it('a long answer takes more lines, and nothing is lost', () => {
    expect(split(COLLEGE)).toHaveLength(2);
    expect(split(COLLEGE).join(' ')).toBe(COLLEGE);
    expect(split('Semester 6')).toEqual(['Semester 6']);
  });
  it('has a row with a "-" for every question from the start, and the "-" stays when it is answered', () => {
    const { at, spots } = layClass([row('college', COLLEGE), row('stage', null)], 4);
    expect(spots.map((s) => [s.id, s.lines])).toEqual([['college', 2], ['stage', 1]]);
    for (const id of ['college', 'stage']) expect(at.some((p) => p.key === `dash-${id}|-|0`), id).toBe(true);
    expect(Math.max(...at.map((p) => p.x))).toBeLessThan(660);
  });
  it('writes every label the same size, however long', () => {
    const { at } = layClass([row('College', null), row('Year or term', null)], 4);
    expect(new Set(at.filter((p) => p.key.startsWith('label-')).map((p) => p.size)).size).toBe(1);
  });
  it('an answer in another script is still shown', () => {
    expect(layClass([row('college', '\u0d15\u0d4b\u0d33')], 4).typed.map((t) => t.text)).toEqual(['\u0d15\u0d4b\u0d33']);
  });
});
