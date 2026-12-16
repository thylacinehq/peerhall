import { describe, expect, it } from 'vitest';
import {
  answerHint,
  arc,
  countAt,
  COUNT_KEY,
  daysRing,
  dueThisWeek,
  examStat,
  firstVisitToday,
  gridPlan,
  heroEyebrow,
  homeGreeting,
  isExamEve,
  periodProgress,
  pickResume,
  somethingElseLine,
  sortComingUp,
  studiedStat,
} from '../home-logic';
import { formatClock, formatDate, localDay, timeOfDay } from '../../../ui/intl';
import { pencilNote } from '../../../data/store';

describe('greeting', () => {
  it('follows the device clock, with one late window 23:00 to 04:59', () => {
    expect(homeGreeting(9, 'Aditi')).toEqual({ title: 'Good morning, Aditi', late: false });
    expect(homeGreeting(13, 'Aditi').title).toBe('Good afternoon, Aditi');
    expect(homeGreeting(18, 'Aditi').title).toBe('Good evening, Aditi');
    expect(homeGreeting(23, 'Aditi')).toEqual({ title: 'Still up, Aditi?', late: true });
    expect(homeGreeting(0, 'Aditi').late).toBe(true);
    expect(homeGreeting(4, 'Aditi').late).toBe(true);
    expect(homeGreeting(5, 'Aditi').late).toBe(false);
  });
  it('works without a name', () => {
    expect(homeGreeting(2).title).toBe('Still up?');
    expect(homeGreeting(10).title).toBe('Good morning');
  });
  it('shares its windows with the sign-in card', () => {
    for (let h = 0; h < 24; h++) expect(homeGreeting(h).late).toBe(timeOfDay(h) === 'late');
  });
});

describe('stat strip', () => {
  it('says Tomorrow and Today instead of 1 days and 0 days', () => {
    expect(examStat(1, 'Series 2', 'Sat 19 Dec')).toEqual({ value: 'Tomorrow', sub: 'Series 2 starts' });
    expect(examStat(0, 'Series 2', 'x').value).toBe('Today');
    expect(examStat(6, 'Series 2', 'Sat 19 Dec')).toEqual({ value: '6 days', sub: 'from Sat 19 Dec', n: 6 });
  });
  it('studied: a Monday zero is a new week, not a failure', () => {
    const mon = new Date(2026, 11, 14, 9);
    const thu = new Date(2026, 11, 17, 9);
    expect(mon.getDay()).toBe(1);
    expect(studiedStat(0, 'ready', mon)).toEqual({ value: '-', sub: 'New week' });
    expect(studiedStat(0, 'ready', thu)).toEqual({ value: '-', sub: 'Nothing yet this week' });
    expect(studiedStat(135, 'ready', thu)).toEqual({ value: '2h 15m', sub: 'this week' });
    expect(studiedStat(undefined, 'loading', thu).value).toBe('');
    expect(studiedStat(undefined, 'error', thu)).toEqual({ value: '-', sub: 'could not load' });
  });
  it('counts up once per local day', () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const day = new Date(2026, 11, 14, 23, 30);
    expect(firstVisitToday(store, day)).toBe(true);
    expect(mem.get(COUNT_KEY)).toBe('2026-12-14');
    expect(firstVisitToday(store, day)).toBe(false);
    expect(firstVisitToday(store, new Date(2026, 11, 15, 0, 5))).toBe(true);
    expect(firstVisitToday(null, day)).toBe(false);
    expect(mem.size).toBe(1);
  });
  it('count-up steps are whole numbers and land on the target', () => {
    expect(countAt(6, 0)).toBe(0);
    expect(countAt(6, 1)).toBe(6);
    expect(countAt(6, 2)).toBe(6);
    expect(Number.isInteger(countAt(7, 0.37))).toBe(true);
    expect(countAt(7, 0.5)).toBeLessThanOrEqual(7);
  });
});

describe('next step', () => {
  it('exam eve is today or tomorrow, not after', () => {
    expect(isExamEve(0)).toBe(true);
    expect(isExamEve(1)).toBe(true);
    expect(isExamEve(2)).toBe(false);
    expect(isExamEve(undefined)).toBe(false);
    expect(isExamEve(-1)).toBe(false);
  });
  it('eyebrow', () => {
    expect(heroEyebrow('exam-eve', 1)).toBe('Exam tomorrow');
    expect(heroEyebrow('exam-eve', 0)).toBe('Exam today');
    expect(heroEyebrow('guide', 6)).toBe('For today');
    expect(heroEyebrow('guide', 6, true)).toBe('Done for today');
    expect(heroEyebrow('rest', 6)).toBe('Done for today');
  });
  it('"Something else" always says what it did', () => {
    expect(somethingElseLine(0)).toBeUndefined();
    expect(somethingElseLine(1)).toBe('Here is something lighter.');
    expect(somethingElseLine(2)).toBe('Rest counts too. Back tomorrow.');
  });
});

describe('pencilNote', () => {
  const base = { progress: {}, notes: [], tone: 'gentle' as const };
  it('the first "Something else" swaps the module and shortens the session', () => {
    const a = pencilNote({ ...base, notToday: 0 });
    const b = pencilNote({ ...base, notToday: 1 });
    expect(a.nodeId).toBeDefined();
    expect(b.nodeId).toBeDefined();
    expect(b.nodeId).not.toBe(a.nodeId);
    expect(a.minutes).toBe(15);
    expect(b.minutes).toBe(10);
  });
  it('the second folds the guide', () => {
    expect(pencilNote({ ...base, notToday: 2 }).state).toBe('folded');
  });
});

describe('resume', () => {
  const now = new Date('2026-12-14T21:00:00Z');
  const files = [
    { id: 'f1', title: 'Greedy.pdf', pages: 20 },
    { id: 'f2', title: 'Subnetting', pages: 10 },
  ];
  it('picks the newest file from the last 24 hours that is not finished', () => {
    const r = pickResume(
      {
        daa: { fileId: 'f1', page: 6, at: '2026-12-14T10:00:00Z' },
        cn: { fileId: 'f2', page: 3, at: '2026-12-14T20:00:00Z' },
      },
      files,
      now,
    );
    expect(r).toEqual({ fileId: 'f2', page: 3, title: 'Subnetting' });
  });
  it('skips a finished file and anything older than a day, and strips .pdf', () => {
    expect(pickResume({ cn: { fileId: 'f2', page: 10, at: '2026-12-14T20:00:00Z' }, daa: { fileId: 'f1', page: 6, at: '2026-12-14T10:00:00Z' } }, files, now)?.title).toBe('Greedy');
    expect(pickResume({ daa: { fileId: 'f1', page: 6, at: '2026-12-13T20:00:00Z' } }, files, now)).toBeUndefined();
    expect(pickResume({ x: { fileId: 'gone', page: 2, at: '2026-12-14T20:00:00Z' } }, files, now)).toBeUndefined();
  });
});

describe('arcs', () => {
  it('a 0% ring draws nothing (no round-cap dot)', () => {
    expect(arc(0, 100)).toEqual({ draw: false, dash: '0 100', cap: 'butt' });
    expect(arc(-1, 100).draw).toBe(false);
    expect(arc(0.5, 100)).toEqual({ draw: true, dash: '50 100', cap: 'round' });
    expect(arc(2, 100).cap).toBe('butt');
  });
  it('deadline ring: done is full, today and late say so', () => {
    expect(daysRing(3, true)).toEqual({ pct: 1, label: '', late: false });
    expect(daysRing(0, false)).toEqual({ pct: 1, label: 'today', late: false });
    expect(daysRing(-1, false)).toEqual({ pct: 1, label: 'late', late: true });
    expect(daysRing(7, false).pct).toBeCloseTo(0.08);
    expect(daysRing(2, false).label).toBe('2');
  });
});

describe('coming up order', () => {
  const rows = [
    { id: 'a', due: '2026-12-15' },
    { id: 'b', due: '2026-12-16' },
    { id: 'c', due: '2026-12-17' },
  ];
  it('done rows sink to the bottom, still by date', () => {
    expect(sortComingUp(rows, { a: true }).map((r) => r.id)).toEqual(['b', 'c', 'a']);
    expect(sortComingUp(rows, { a: true, b: true }).map((r) => r.id)).toEqual(['c', 'a', 'b']);
  });
  it('a row in its settle beat stays where it was; undo puts it back in date order', () => {
    expect(sortComingUp(rows, { a: true }, new Set(['a'])).map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(sortComingUp(rows, {}).map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('grid: no empty cells', () => {
  const cells = (plan: { span: boolean }[]) => plan.reduce((a, p) => a + (p.span ? 2 : 1), 0);
  it('every combination fills whole rows', () => {
    const all = ['shelf', 'comingUp', 'ready', 'subjects', 'today'] as const;
    for (let mask = 0; mask < 32; mask++) {
      const present = all.filter((_, i) => mask & (1 << i));
      const plan = gridPlan([...present]);
      expect(plan).toHaveLength(present.length);
      expect(cells(plan) % 2).toBe(0);
    }
  });
  it('the calm week: subjects takes the top row, coming up and today pair', () => {
    expect(gridPlan(['comingUp', 'subjects', 'today'])).toEqual([
      { tile: 'subjects', span: true },
      { tile: 'comingUp', span: false },
      { tile: 'today', span: false },
    ]);
  });
  it('everything on: read next beside coming up, readiness beside today', () => {
    expect(gridPlan(['today', 'ready', 'comingUp', 'shelf']).map((p) => p.tile)).toEqual(['shelf', 'comingUp', 'ready', 'today']);
  });
  it('a wide tile always takes the wide column of its pair', () => {
    expect(gridPlan(['comingUp', 'ready']).map((p) => p.tile)).toEqual(['ready', 'comingUp']);
  });
});

describe('class progress line', () => {
  it('is the share of the period gone', () => {
    expect(periodProgress('09:00', '10:00', 9 * 60 + 15)).toBe(0.25);
    expect(periodProgress('09:00', '10:00', 8 * 60)).toBe(0);
    expect(periodProgress('09:00', '10:00', 11 * 60)).toBe(1);
    expect(periodProgress('10:00', '10:00', 600)).toBe(0);
  });
});

describe('answers', () => {
  it('a too-short answer gets a hint, not a silent no-op', () => {
    expect(answerHint('ok')).toBe('A bit more, so it helps.');
    expect(answerHint('   abc  ')).toBe('A bit more, so it helps.');
    expect(answerHint('Use the cut property')).toBeUndefined();
  });
});

describe('intl', () => {
  it('uses the locale for dates: order and names follow it', () => {
    const d = new Date(2026, 11, 14);
    expect(formatDate(d, undefined, 'en-GB')).toBe('Monday 14 December');
    expect(formatDate(d, undefined, 'en-US')).toBe('Monday, December 14');
    expect(formatDate(d, undefined, 'de-DE')).toBe('Montag, 14. Dezember');
  });
  it('uses the locale clock, never a hard-coded am/pm', () => {
    expect(formatClock('13:05', 'en-GB')).toBe('13:05');
    expect(formatClock('13:05', 'en-US').replace(/\s/g, ' ')).toBe('1:05 PM');
    expect(formatClock('21:30', 'de-DE')).toBe('21:30');
  });
  it('local day key is the device date, not UTC', () => {
    expect(localDay(new Date(2026, 0, 3, 23, 59))).toBe('2026-01-03');
  });
});

describe('"Due this week" counts the Coming up rows', () => {
  const now = new Date(2026, 11, 16, 10, 0);
  const at = (days: number) => new Date(2026, 11, 16 + days, 9, 0).toISOString();
  it('counts rows due from today through the next 7 days that are not done', () => {
    const rows = [
      { id: 'late', due: at(-1) },
      { id: 'today', due: at(0) },
      { id: 'week', due: at(7) },
      { id: 'later', due: at(8) },
      { id: 'done', due: at(2) },
    ];
    expect(dueThisWeek(rows, { done: true }, now)).toBe(2);
    expect(dueThisWeek([], {}, now)).toBe(0);
  });
});
