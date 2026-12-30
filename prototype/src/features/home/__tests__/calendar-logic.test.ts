import { describe, expect, it } from 'vitest';
import { addDays, byDay, calendarItems, dateNotice, dayAria, dayOfIso, homeLead, markOf, monthGrid, nextDays, upcoming, weekStart, weekdayNames, type CalItem } from '../calendar-logic';
import type { NoticeCard } from '../../../ingest/notice';

const card = (id: string, kind: NoticeCard['kind'], start: string | undefined, extra: Partial<NoticeCard> = {}): NoticeCard => ({
  id,
  kind,
  title: `${kind} ${id}`,
  subjectIds: [],
  due: start ? { start, allDay: true, phrase: '', ambiguous: null, basis: 'explicit', pos: 0 } : undefined,
  dateCandidates: [],
  confidence: 'sure',
  reasons: [],
  doubts: [],
  sourceText: `the notice ${id}`,
  receivedAt: '2026-12-01T10:00:00+05:30',
  seenVia: 1,
  manyDates: false,
  ...extra,
});
const codes: Record<string, string> = { daa: 'DAA', cn: 'CN' };
const codeOf = (id: string) => codes[id];

describe('calendar items come only from what the class posted', () => {
  const cards = [
    card('a', 'series-test', '2026-12-16T09:30:00+05:30', { subjectIds: ['daa'] }),
    card('b', 'holiday', '2026-12-25T00:00:00+05:30'),
    card('c', 'assignment', '2026-12-18T00:00:00+05:30', { subjectId: 'cn' }),
    card('d', 'other', undefined),
  ];
  const items = calendarItems(cards, [], codeOf);

  it('every dated notice is an item; an undated one is not', () => {
    expect(items.map((i) => i.id)).toEqual(['n-a', 'n-c', 'n-b']);
    expect(items.map((i) => i.kind)).toEqual(['exam', 'due', 'other']);
    expect(items[0]).toMatchObject({ subject: 'DAA', label: 'Series test', day: '2026-12-16', body: 'the notice a' });
    expect(items[1].subject).toBe('CN');
  });

  it("a notice's day is the class's wall-clock day, wherever the phone is", () => {
    // 00:30 in India is still the previous evening in UTC: the class meant the 16th.
    expect(dayOfIso('2026-12-16T00:30:00+05:30')).toBe('2026-12-16');
    expect(dayOfIso('2026-12-16T23:30:00-08:00')).toBe('2026-12-16');
  });

  it('marks the days that have something, the most pressing kind first', () => {
    const days = byDay(items);
    expect([...days.keys()]).toEqual(['2026-12-16', '2026-12-18', '2026-12-25']);
    expect(markOf(days.get('2026-12-16'))).toBe('exam');
    expect(markOf(days.get('2026-12-25'))).toBe('other');
    expect(markOf(days.get('2026-12-17'))).toBeUndefined();
    const both: CalItem[] = [...days.get('2026-12-25')!, { ...items[0], id: 'x', day: '2026-12-25' }];
    expect(markOf(both)).toBe('exam');
  });

  it('every marked day is a day in the month grid', () => {
    const cells = monthGrid(2026, 11, 1).flat();
    for (const d of byDay(items).keys()) expect(cells).toContain(d);
  });

  it('a date nobody confirmed is flagged not sure', () => {
    const amb = card('e', 'exam', '2027-01-05T00:00:00+05:30');
    amb.due!.ambiguous = '5/1 or 1/5';
    expect(calendarItems([amb], [], codeOf)[0].unsure).toBe(true);
    expect(calendarItems([{ ...amb, dueConfirmed: true }], [], codeOf)[0].unsure).toBe(false);
  });

  it('the same item twice is shown once', () => {
    expect(calendarItems([cards[0], cards[0]], [], codeOf)).toHaveLength(1);
  });
});

describe('next 14 days', () => {
  const mk = (id: string, day: string, hh = '09:00'): CalItem => ({ id, day, at: `${day}T${hh}:00+05:30`, title: id, kind: 'due', label: 'Assignment' });
  const items = [mk('late', '2027-01-04'), mk('past', '2026-12-20'), mk('pm', '2026-12-22', '14:00'), mk('am', '2026-12-22', '08:00'), mk('today', '2026-12-21'), mk('edge', '2027-01-03')];

  it('today through 13 days on, soonest first, same day by time', () => {
    expect(nextDays(items, '2026-12-21').map((i) => i.id)).toEqual(['today', 'am', 'pm', 'edge']);
  });
  it('day arithmetic crosses months and years', () => {
    expect(addDays('2026-12-21', 13)).toBe('2027-01-03');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
});

describe('month grid follows the locale', () => {
  it('en-US weeks start on Sunday, en-GB on Monday', () => {
    expect(weekStart('en-US')).toBe(0);
    expect(weekStart('en-GB')).toBe(1);
  });

  it('December 2026 begins on a Tuesday: 2 blanks from Sunday, 1 from Monday', () => {
    const us = monthGrid(2026, 11, weekStart('en-US'));
    const gb = monthGrid(2026, 11, weekStart('en-GB'));
    expect(us[0].slice(0, 3)).toEqual([null, null, '2026-12-01']);
    expect(gb[0].slice(0, 2)).toEqual([null, '2026-12-01']);
    for (const g of [us, gb]) {
      expect(g.every((w) => w.length === 7)).toBe(true);
      expect(g.flat().filter(Boolean)).toHaveLength(31);
    }
  });

  it('weekday names are the locale\'s, in its order', () => {
    expect(weekdayNames(0, 'en-US').map((d) => d.short)).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
    expect(weekdayNames(1, 'en-GB')[0].long).toBe('Monday');
    expect(weekdayNames(1, 'de-DE')[0].long).toBe('Montag');
  });

  it('a day cell names its full date and what is on it', () => {
    const it1: CalItem = { id: 'a', day: '2026-12-16', at: '2026-12-16T09:30:00+05:30', title: 't', kind: 'exam', label: 'Exam' };
    expect(dayAria('2026-12-16', [it1, { ...it1, id: 'b', kind: 'due' }, { ...it1, id: 'c', kind: 'due' }], 'en-GB')).toMatch(/^Wednesday,? 16 December 2026, 1 exam, 2 dues$/);
    expect(dayAria('2026-12-17', undefined, 'en-US')).toBe('Thursday, December 17, 2026');
  });
});

describe('home layout', () => {
  it('leads with the composer until the class has a notice, then with the calendar', () => {
    expect(homeLead(0)).toBe('paste');
    expect(homeLead(1)).toBe('calendar');
  });
});

describe('add a date nobody posted', () => {
  it('is a notice with that date, confirmed, on the calendar like any other', () => {
    for (const dayFirst of [true, false]) {
      const ctx = { subjects: [], dates: { timeZone: 'America/New_York', dayFirst } };
      const c = dateNotice('Holiday', '2027-01-04', ctx, new Date(2026, 11, 21));
      expect(c.kind).toBe('holiday');
      expect(c.dueConfirmed).toBe(true);
      expect(c.due?.start).toBe('2027-01-04T00:00:00-05:00');
      expect(c.title).toBe('Holiday on 4 January 2027');
      expect(calendarItems([c], [], () => undefined)[0]).toMatchObject({ day: '2027-01-04', kind: 'other', label: 'Holiday', unsure: false });
    }
  });
  it('two people adding the same thing make the same notice, so it merges', () => {
    const ctx = { subjects: [], dates: { timeZone: 'Asia/Kolkata', dayFirst: true } };
    expect(dateNotice('College fest', '2027-02-10', ctx).id).toBe(dateNotice(' College fest ', '2027-02-10', ctx).id);
    expect(dateNotice('College fest', '2027-02-10', ctx).id).not.toBe(dateNotice('College fest', '2027-02-11', ctx).id);
  });
});

describe('the list beside the month', () => {
  const it0 = (id: string, day: string, kind: 'due' | 'exam' | 'other') => ({ id, day, at: `${day}T09:00:00`, title: id, kind, label: '' });
  const items = [it0('missed', '2026-12-20', 'due'), it0('past exam', '2026-12-20', 'exam'), it0('old', '2026-12-18', 'due'), it0('next', '2026-12-22', 'due')];
  it('leads with what was due yesterday until it is ticked, and nothing older', () => {
    expect(upcoming(items, '2026-12-21', () => false).map((i) => i.id)).toEqual(['missed', 'next']);
    expect(upcoming(items, '2026-12-21', (id) => id === 'missed').map((i) => i.id)).toEqual(['next']);
  });
});
