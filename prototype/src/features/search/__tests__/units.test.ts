import { describe, expect, it } from 'vitest';
import { countOnly, inFiles, pagesMatch, scopeCount, widerThan } from '../state';

describe('search counts carry their unit (#13)', () => {
  it('a signed-in class counts pages', () => {
    expect(scopeCount(25, false, true)).toBe('25 pages');
    expect(scopeCount(1, false, true)).toBe('1 page');
    expect(scopeCount(5, true, true)).toBe('5 more pages');
  });
  it('a server answer at its limit is not shown as a total', () => {
    expect(scopeCount(59, false, true)).toBe('59 pages');
    expect(scopeCount(60, false, true)).toBe('60+ pages');
  });
  it('the demo mixes kinds, so it counts matches', () => {
    expect(scopeCount(25, false, false)).toBe('25 matches');
    expect(scopeCount(1, false, false)).toBe('1 match');
    expect(scopeCount(3, true, false)).toBe('3 more matches');
  });
  it('the sidebar column shows bare numbers under a heading with the unit, and still says 60+', () => {
    expect(countOnly(23, true)).toBe('23');
    expect(countOnly(60, true)).toBe('60+');
    expect(countOnly(60, false)).toBe('60');
  });
  it('the file line only shows where every match is a page', () => {
    expect(inFiles(2, true)).toBe('in 2 files');
    expect(inFiles(1, true)).toBe('in 1 file');
    expect(inFiles(0, true)).toBe('');
    expect(inFiles(2, false)).toBe('');
  });
  it('a file with 21 page hits says "21 pages match"', () => {
    expect(pagesMatch(21)).toBe('21 pages match');
    expect(pagesMatch(1)).toBe('1 page matches');
  });
  it('no scope count is a bare number', () => {
    for (const real of [true, false]) for (const n of [0, 1, 2, 25]) expect(scopeCount(n, false, real)).toMatch(/^\d+ [a-z]+$/);
  });
});

describe('where a wider look sends the student', () => {
  it('pages from their own college are never called another college', () => {
    expect(widerThan('class', { class: 14, college: 20, ktu: 20 })).toEqual({ next: 'college', more: 6, where: 'your college' });
    expect(widerThan('class', { class: 14, college: 18, ktu: 20 })).toEqual({ next: 'ktu', more: 6, where: 'your college and others' });
    expect(widerThan('class', { class: 14, college: 14, ktu: 20 })?.where).toBe('other colleges');
    expect(widerThan('college', { class: 14, college: 18, ktu: 20 })).toEqual({ next: 'ktu', more: 2, where: 'other colleges' });
  });
  it('says nothing when a wider look finds no more', () => {
    expect(widerThan('class', { class: 5, college: 5, ktu: 5 })).toBeNull();
    expect(widerThan('college', { class: 1, college: 5, ktu: 5 })).toBeNull();
    expect(widerThan('ktu', { class: 1, college: 5, ktu: 9 })).toBeNull();
  });
});
