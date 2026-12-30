import { describe, expect, it } from 'vitest';
import { inFiles, pagesMatch, scopeCount } from '../state';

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
