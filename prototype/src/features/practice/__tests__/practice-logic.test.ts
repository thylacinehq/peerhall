import { describe, expect, it } from 'vitest';
import { comesBackLine, lastTimeLine, practiceKey, practiceReturn, returnDay, summaryLine, summaryNote } from '../practice-logic';

// Monday 14 Dec 2026, noon local.
const NOW = new Date(2026, 11, 14, 12);

describe('returnDay', () => {
  it('names the weekday within six days, in the given locale', () => {
    expect(returnDay(2, NOW, 'en-GB')).toBe('Wednesday');
    expect(returnDay(5, NOW, 'en-GB')).toBe('Saturday');
    expect(returnDay(2, NOW, 'de-DE')).toBe('Mittwoch');
  });
  it('switches to month and day past six days, in the locale order', () => {
    expect(returnDay(9, NOW, 'en-GB')).toBe('23 Dec');
    expect(returnDay(9, NOW, 'en-US')).toBe('Dec 23');
  });
});

describe('summaryLine', () => {
  it('says each outcome, and 0 right plainly', () => {
    expect(summaryLine(['right', 'missed', 'skipped'])).toBe('3 done · 1 right · 1 missed · 1 skipped');
    expect(summaryLine(['missed', 'missed'])).toBe('2 done · 0 right · 2 missed');
    expect(summaryLine(['right'])).toBe('1 done · 1 right');
  });
});

describe('comesBackLine', () => {
  it('groups by return day, soonest first', () => {
    expect(comesBackLine(['right', 'missed', 'skipped'], NOW, 'en-GB')).toBe('Two come back Wednesday, one Saturday.');
    expect(comesBackLine(['right'], NOW, 'en-GB')).toBe('One comes back Saturday.');
  });
  it('is empty with no cards', () => {
    expect(comesBackLine([], NOW)).toBe('');
  });
});

describe('lastTimeLine', () => {
  const ago = () => '2 days ago';
  it('counts what the record held before the session', () => {
    expect(lastTimeLine({ nodeId: 'm', state: 'shaky', right: 3, wrong: 4, lastPractised: '2026-12-12T10:00:00Z' }, ago)).toBe('So far: 3 of 7 right, last 2 days ago');
  });
  it('is silent for a module never practised', () => {
    expect(lastTimeLine(undefined, ago)).toBeUndefined();
    expect(lastTimeLine({ nodeId: 'm', state: 'untouched', right: 0, wrong: 0 }, ago)).toBeUndefined();
  });
});

describe('summaryNote', () => {
  it('is generated from the outcome', () => {
    expect(summaryNote(['right', 'right'], 'Module 3')).toMatch(/^All right today/);
    expect(summaryNote(['right', 'missed'], 'Module 3')).toMatch(/^Module 3 stays shaky/);
  });
});

describe('practiceKey', () => {
  it('maps numbers to options and G/F/S to how sure', () => {
    expect(practiceKey('2', 3)).toEqual({ pick: 1 });
    expect(practiceKey('4', 3)).toBeUndefined();
    expect(practiceKey('0', 3)).toBeUndefined();
    expect(practiceKey('g', 3)).toEqual({ sure: 0 });
    expect(practiceKey('S', 3)).toEqual({ sure: 2 });
    expect(practiceKey('x', 3)).toBeUndefined();
  });
});

describe('practiceReturn', () => {
  it('goes back where the student came from', () => {
    expect(practiceReturn({ from: '/search?q=dijkstra' }, 'daa', 'daa-m3')).toBe('/search?q=dijkstra');
  });
  it('ignores a missing, foreign or looping origin', () => {
    expect(practiceReturn(null, 'daa', 'daa-m3')).toBe('/classroom/daa#daa-m3');
    expect(practiceReturn({ from: 'https://evil.example' }, 'daa', 'daa-m3')).toBe('/classroom/daa#daa-m3');
    expect(practiceReturn({ from: '//evil.example' }, 'daa', 'daa-m3')).toBe('/classroom/daa#daa-m3');
    expect(practiceReturn({ from: '/practice/daa-m3' }, undefined, 'x')).toBe('/today');
  });
});
