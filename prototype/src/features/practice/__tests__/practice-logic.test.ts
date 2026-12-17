import { describe, expect, it } from 'vitest';
import { parseISO } from '../../../ui/datefmt';
import { LADDER, comesBackLine, dueCount, dueWords, isDue, lastTimeLine, orderDeck, practiceKey, practiceReturn, scheduleCard, summaryLine, summaryNote, type CardDue, type Result } from '../practice-logic';

// Monday 14 Dec 2026, noon local.
const NOW = new Date(2026, 11, 14, 12);

describe('scheduleCard: the interval ladder', () => {
  it('sends a miss or "I don\'t know" back tomorrow, at step 0', () => {
    expect(scheduleCard(undefined, 'missed', null, NOW)).toEqual({ due: '2026-12-15', step: 0 });
    expect(scheduleCard({ due: '2026-12-01', step: 3 }, 'skipped', 1, NOW)).toEqual({ due: '2026-12-15', step: 0 });
  });
  it('marks a miss the student was sure about', () => {
    expect(scheduleCard(undefined, 'missed', 2, NOW)).toEqual({ due: '2026-12-15', step: 0, sureMiss: true });
    expect(scheduleCard(undefined, 'skipped', 2, NOW).sureMiss).toBeUndefined();
  });
  it('climbs 3, 7, 16, 35 days on right answers given when due, and stops at the top', () => {
    const days: number[] = [];
    let d: CardDue | undefined;
    let now = NOW;
    for (let i = 0; i < 6; i++) {
      d = scheduleCard(d, 'right', 2, now);
      now = parseISO(d.due);
      days.push(d.step);
    }
    expect(days).toEqual([1, 2, 3, 4, 4, 4]);
    expect(LADDER).toEqual([1, 3, 7, 16, 35]);
    expect(scheduleCard({ due: '2026-12-14', step: 2 }, 'right', 1, NOW)).toEqual({ due: '2026-12-30', step: 3 });
  });
  it('treats a right guess as shaky: 3 days, never higher', () => {
    expect(scheduleCard({ due: '2026-12-14', step: 3 }, 'right', 0, NOW)).toEqual({ due: '2026-12-17', step: 1 });
  });
  it('leaves a card alone when it is answered right before it was due', () => {
    expect(scheduleCard({ due: '2026-12-20', step: 2 }, 'right', 2, NOW)).toEqual({ due: '2026-12-20', step: 2 });
  });
  it('counts calendar days, not 24-hour blocks, late at night', () => {
    expect(scheduleCard(undefined, 'missed', null, new Date(2026, 11, 14, 23, 59)).due).toBe('2026-12-15');
  });
});

describe('orderDeck', () => {
  const cards = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
  it('puts due cards first (confident misses at the front), then new, then later ones', () => {
    const due: Record<string, CardDue> = {
      a: { due: '2026-12-20', step: 2 },
      b: { due: '2026-12-10', step: 1 },
      d: { due: '2026-12-14', step: 0, sureMiss: true },
    };
    expect(orderDeck(cards, due, NOW).map((c) => c.id)).toEqual(['d', 'b', 'c', 'e', 'a']);
    expect(dueCount(cards, due, NOW)).toBe(2);
  });
  it('keeps the deck order when nothing is scheduled', () => {
    expect(orderDeck(cards, {}, NOW).map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(dueCount(cards, {}, NOW)).toBe(0);
    expect(isDue(undefined, NOW)).toBe(false);
  });
});

describe('dueWords', () => {
  it('says today and tomorrow, then the weekday within six days, in the given locale', () => {
    expect(dueWords('2026-12-14', NOW)).toBe('today');
    expect(dueWords('2026-12-15', NOW)).toBe('tomorrow');
    expect(dueWords('2026-12-16', NOW, 'en-GB')).toBe('on Wednesday');
    expect(dueWords('2026-12-16', NOW, 'de-DE')).toBe('on Mittwoch');
  });
  it('switches to month and day past six days, in the locale order', () => {
    expect(dueWords('2026-12-23', NOW, 'en-GB')).toBe('on 23 Dec');
    expect(dueWords('2026-12-23', NOW, 'en-US')).toBe('on Dec 23');
  });
});

describe('comesBackLine: read from the schedule', () => {
  it('says when the earliest missed card is due', () => {
    const r = (result: Result, sure: number | null = null) => ({ result, due: scheduleCard(undefined, result, sure, NOW) });
    expect(comesBackLine([r('right'), r('missed')], NOW)).toBe('The one you missed comes back tomorrow.');
    expect(comesBackLine([r('missed'), r('skipped')], NOW)).toBe('The ones you missed or skipped come back tomorrow.');
    expect(comesBackLine([r('skipped'), r('skipped'), r('skipped')], NOW)).toBe('The ones you skipped come back tomorrow.');
  });
  it('with all right, says when the first of them is checked', () => {
    expect(comesBackLine([{ result: 'right', due: { due: '2026-12-17', step: 1 } }, { result: 'right', due: { due: '2026-12-21', step: 2 } }], NOW, 'en-GB')).toBe(
      'These come back on Thursday to check they stuck.',
    );
  });
  it('says nothing about returning when nothing is scheduled', () => {
    expect(comesBackLine([], NOW)).toBe('');
    expect(comesBackLine([{ result: 'missed' }], NOW)).toBe('');
  });
});

describe('summaryLine', () => {
  it('says each outcome, and 0 right plainly', () => {
    expect(summaryLine(['right', 'missed', 'skipped'])).toBe('3 done · 1 right · 1 missed · 1 skipped');
    expect(summaryLine(['missed', 'missed'])).toBe('2 done · 0 right · 2 missed');
    expect(summaryLine(['right'])).toBe('1 done · 1 right');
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
    expect(summaryNote(['right', 'missed'], 'Module 3')).toMatch(/^Go back over the ones you missed in Module 3/);
  });
  it('makes no return promise of its own: only comesBackLine, from the schedule, says when', () => {
    for (const r of [['right'], ['missed'], ['right', 'skipped']] as const) expect(summaryNote([...r], 'Module 3')).not.toMatch(/come back|solid|later day/i);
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
