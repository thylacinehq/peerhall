import { describe, expect, it } from 'vitest';
import {
  classLabelOf, inviteLink, inviteText, loadNewClass, matches, normalizeDivision, rolloutFirst, saveNewClass, stageName, stageOptions, stageWord, termWordOf, whatsappShare,
} from '../classStart';
import { dateSample, regionLine, zoneName } from '../joinSteps';
import type { StorageLike } from '../onboarding';

const mem = (): StorageLike => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

describe('normalizeDivision', () => {
  it.each([
    ['b', 'B'],
    [' Division b ', 'B'],
    ['DIV. c', 'C'],
    ['Section  a 1', 'A 1'],
    ['', ''],
    ['b!!', 'B'],
  ])('%j becomes %j', (raw, want) => expect(normalizeDivision(raw)).toBe(want));
  it('does not cut a long one: the screen refuses it instead', () => expect(normalizeDivision('way too long')).toBe('WAY TOO LONG'));
});

describe('stage wording comes from the label pack, never from code', () => {
  it('uses the curriculum word', () => {
    expect(stageName(stageWord({ stage: 'Semester' }), 5)).toBe('Semester 5');
    expect(stageName(stageWord({ stage: 'Term' }), 2)).toBe('Term 2');
    expect(stageName(stageWord({ stage: ' Year ' }), 1)).toBe('Year 1');
  });
  it('falls back to a neutral word when the pack has none', () => {
    for (const bad of [undefined, null, {}, { stage: '' }, { stage: 4 }, 'x']) expect(stageWord(bad)).toBe('Stage');
  });
  it('lists the stages with that word', () => {
    expect(stageOptions({ label: 'Term', count: 3 })).toEqual([
      { n: 1, label: 'Term 1' }, { n: 2, label: 'Term 2' }, { n: 3, label: 'Term 3' },
    ]);
  });
});

describe('matches', () => {
  it('is case, accent and order blind', () => {
    expect(matches('Muthoot Institute of Technology and Science', 'science muthoot')).toBe(true);
    expect(matches('Cafe College', 'café')).toBe(true);
    expect(matches('Periyar College', 'mits')).toBe(false);
    expect(matches('APJ Abdul Kalam Technological University', 'kerala', ['Kerala Technological University'])).toBe(true);
    expect(matches('x', '')).toBe(true);
  });
});

describe('regionLine', () => {
  const at = new Date('2026-12-14T09:00:00Z');
  it('names the zone and shows a sample date, never the IANA id', () => {
    const line = regionLine({ timezone: 'Asia/Kolkata', dateOrder: 'dmy' }, at, 'en');
    expect(line).toBe('Times in India Standard Time, dates written like 14/12/2026.');
    expect(line).not.toMatch(/Asia|Kolkata|_/);
  });
  it('follows the college date order and says only what the college gave', () => {
    expect(regionLine({ dateOrder: 'mdy' }, at, 'en')).toBe('Dates written like 12/14/2026.');
    expect(regionLine({ dateOrder: 'ymd' }, at, 'en')).toBe('Dates written like 2026-12-14.');
    expect(regionLine({}, at, 'en')).toBe('');
  });
  it('drops a zone it cannot name instead of printing it', () => {
    expect(regionLine({ timezone: 'Not/AZone', dateOrder: 'dmy' }, at, 'en')).toBe('Dates written like 14/12/2026.');
  });
  it('writes the sample date in the reader language digits', () => {
    expect(dateSample('dmy', at, 'ar-EG')).not.toMatch(/[0-9]/);
    expect(zoneName('America/New_York', at, 'en')).toBe('Eastern Standard Time');
  });
});

describe('the invite', () => {
  it('builds the link under the site base and shares text only', () => {
    expect(inviteLink('ab12cd34ef', 'https://peerhall.app', '/')).toBe('https://peerhall.app/j/ab12cd34ef');
    expect(inviteLink('ab12', 'https://x.github.io', '/peerhall')).toBe('https://x.github.io/peerhall/j/ab12');
    const link = inviteLink('ab12cd34ef', 'https://peerhall.app');
    const url = whatsappShare(inviteText(link));
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(url.split('text=')[1])).toContain(link);
  });
  it('rolls KTU out first', () => {
    expect(rolloutFirst([{ short: 'ESU' }, { short: 'KTU' }, { short: 'AAA' }]).map((x) => x.short)).toEqual(['KTU', 'ESU', 'AAA']);
  });
});

describe('the first-days record', () => {
  it('is kept for a week and then dropped', () => {
    const st = mem();
    const at = '2026-12-14T09:00:00.000Z';
    saveNewClass({ classId: 'c', code: 'abc12345', at }, st);
    expect(loadNewClass(Date.parse(at) + 6 * 86_400_000, st)?.code).toBe('abc12345');
    expect(loadNewClass(Date.parse(at) + 8 * 86_400_000, st)).toBeNull();
    expect(loadNewClass(Date.parse(at), st)).toBeNull();
  });
  it('survives garbage in storage', () => {
    const st = mem();
    st.setItem('peerhall-new-class', '{nope');
    expect(loadNewClass(Date.now(), st)).toBeNull();
  });
});

describe('moveActive', () => {
  it('wraps both ways and starts from nothing', async () => {
    const { moveActive } = await import('../classStart');
    expect(moveActive('ArrowDown', -1, 3)).toBe(0);
    expect(moveActive('ArrowDown', 2, 3)).toBe(0);
    expect(moveActive('ArrowUp', -1, 3)).toBe(2);
    expect(moveActive('ArrowUp', 0, 3)).toBe(2);
    expect(moveActive('ArrowUp', 2, 3)).toBe(1);
    expect(moveActive('ArrowDown', 0, 0)).toBe(-1);
  });
});

describe('class label from data', () => {
  it('names the stage with the curriculum word', () => {
    expect(classLabelOf({ word: termWordOf({ stage: 'Semester' }), stage: 5, programme: 'CSE', division: 'B' })).toBe('Semester 5 CSE B');
    expect(classLabelOf({ word: 'Year', stage: 2, programme: 'BSc', division: '' })).toBe('Year 2 BSc');
  });
  it('drops the stage when no word is known, never a code', () => {
    expect(termWordOf({})).toBeUndefined();
    expect(classLabelOf({ word: termWordOf(null), stage: 5, programme: 'CSE', division: 'B' })).toBe('CSE B');
    expect(classLabelOf({ word: undefined, stage: 5, programme: 'CSE' })).not.toMatch(/S5/);
  });
});
