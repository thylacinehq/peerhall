import { describe, expect, it } from 'vitest';
import { IST_CTX, browserDateCtx, inZone, localeDayFirst, findDates as findDatesIn, formatWhen, resolvePhrase as resolvePhraseIn, type DateCtx, type ResolvedDate, type TimeInput } from '../dates.ts';

// Existing cases are the KTU class: Asia/Kolkata, day first.
const findDates = (text: string, received: TimeInput, ctx: DateCtx = IST_CTX) => findDatesIn(text, received, ctx);
const resolvePhrase = (text: string, received: TimeInput, ctx: DateCtx = IST_CTX) => resolvePhraseIn(text, received, ctx);

// The project has no node types, so reach the process object this way.
const proc = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process;

// Wednesday 9 December 2026, 10:00 IST. Fridays: 11, 18, 25 Dec. Monday: 14 Dec.
const R = '2026-12-09T10:00:00+05:30';

const brief = (r: ResolvedDate) => r.start.slice(0, 16) + (r.end ? '>' + r.end.slice(0, 16) : '') + (r.allDay ? ' D' : '');
const all = (text: string, received = R) => findDates(text, received).map(brief);
const one = (text: string, received = R) => {
  const r = findDates(text, received)[0];
  if (!r) throw new Error(`no date in: ${text}`);
  return r;
};

describe('numeric dates', () => {
  it.each([
    ['12/12', '2026-12-12T00:00 D'],
    ['12/12/26', '2026-12-12T00:00 D'],
    ['12-12-2026', '2026-12-12T00:00 D'],
    ['12.12.2026', '2026-12-12T00:00 D'],
    ['16/12', '2026-12-16T00:00 D'],
    ['on 16/12/2026', '2026-12-16T00:00 D'],
  ])('%s', (text, want) => expect(all(text)).toEqual([want]));

  it('flags 05/06 as ambiguous and offers both readings', () => {
    const r = one('submit by 05/06');
    expect(r.ambiguous).toBe('Is 05/06 the 5th of June or 6th of May?');
    expect(brief(r)).toBe('2027-06-05T00:00 D');
    expect(r.alternatives!.map(brief)).toEqual(['2027-05-06T00:00 D']);
    expect(r.alternatives![0].ambiguous).toBeNull();
  });

  it('does not flag equal parts', () => expect(one('on 10/10').ambiguous).toBeNull());

  it('a day name next to the date settles it', () => {
    expect(brief(one('Saturday 05/06'))).toBe('2027-06-05T00:00 D');
    expect(one('Saturday 05/06').ambiguous).toBeNull();
    expect(brief(one('Thursday, 05/06'))).toBe('2027-05-06T00:00 D');
    // the weekday is a hint, not a second date
    expect(findDates('Saturday 05/06', R)).toHaveLength(1);
  });

  it('a plain DD/MM date elsewhere in the notice settles the rest', () => {
    const r = findDates('Test on 16/12, record on 05/06', R);
    expect(r.map((x) => x.ambiguous)).toEqual([null, null]);
    expect(brief(r[1])).toBe('2027-06-05T00:00 D');
  });

  it('rolls a year-less date forward: a December notice saying 5/1 means January', () => {
    const r = one('Lab record submission on 5/1');
    expect(brief(r)).toBe('2027-01-05T00:00 D');
    expect(r.ambiguous).toContain('5th of January');
  });

  it('keeps the same year in January for 5/1', () => {
    expect(brief(one('on 5/1', '2027-01-02T09:00:00+05:30'))).toBe('2027-01-05T00:00 D');
  });

  it('flags a date that only just passed, and offers both years', () => {
    const r = one('5 Dec');
    expect(brief(r)).toBe('2027-12-05T00:00 D');
    expect(r.ambiguous).toContain('has just passed');
    expect(r.alternatives!.map(brief)).toEqual(['2026-12-05T00:00 D']);
  });

  it('does not flag a date that passed long ago', () => expect(one('2 Mar').ambiguous).toBeNull());

  it('leaves today as today', () => expect(brief(one('9 Dec'))).toBe('2026-12-09T00:00 D'));

  it('finds 29 Feb in the next leap year', () => expect(brief(one('29/2'))).toBe('2028-02-29T00:00 D'));

  it.each(['31/04', '45/12', '0/5', 'Module 3/4 notes', 'scored 8/10 marks', 'Q 3/5'])('ignores %s', (t) => expect(all(t)).toEqual([]));

  it('ignores times and plain numbers written with dots or dashes', () => {
    expect(all('class at 10.30 sharp')).toEqual([]);
    expect(all('pages 12-14 only')).toEqual([]);
  });
});

describe('month names', () => {
  it.each([
    ['12th Dec', '2026-12-12T00:00 D'],
    ['Dec 12', '2026-12-12T00:00 D'],
    ['12 December 2026', '2026-12-12T00:00 D'],
    ['December 12th, 2026', '2026-12-12T00:00 D'],
    ['3rd Jan', '2027-01-03T00:00 D'],
    ['1 of March', '2027-03-01T00:00 D'],
    ['Sept 4', '2027-09-04T00:00 D'],
  ])('%s', (text, want) => expect(all(text)).toEqual([want]));

  it('reads ranges as all-day, both days inclusive', () => {
    expect(all('12-14 Dec')).toEqual(['2026-12-12T00:00>2026-12-14T00:00 D']);
    expect(all('12 to 14 December 2026')).toEqual(['2026-12-12T00:00>2026-12-14T00:00 D']);
    expect(all('Dec 12-14')).toEqual(['2026-12-12T00:00>2026-12-14T00:00 D']);
    expect(all('28 Dec - 2 Jan')).toEqual(['2026-12-28T00:00>2027-01-02T00:00 D']);
    expect(all('from 12/12 to 14/12')).toEqual(['2026-12-12T00:00>2026-12-14T00:00 D']);
  });

  it('does not take a count for a date', () => {
    expect(all('Assignment 3 may be extended')).toEqual([]);
    expect(all('got 5 marks')).toEqual([]);
  });
});

describe('relative words', () => {
  it.each([
    ['today', '2026-12-09T00:00 D'],
    ['Tomorrow', '2026-12-10T00:00 D'],
    ['tmrw', '2026-12-10T00:00 D'],
    ['day after tomorrow', '2026-12-11T00:00 D'],
    ['tonight', '2026-12-09T20:00'],
    ['in 3 days', '2026-12-12T00:00 D'],
    ['in two weeks', '2026-12-23T00:00 D'],
    ['nale', '2026-12-10T00:00 D'],
    ['innu', '2026-12-09T00:00 D'],
  ])('%s', (text, want) => expect(all(text)).toEqual([want]));

  it('marks them relative, not explicit', () => expect(one('tomorrow').basis).toBe('relative'));
});

describe('weekdays', () => {
  it('this Friday is the nearest Friday', () => expect(brief(one('this Friday'))).toBe('2026-12-11T00:00 D'));
  it('on Monday is the next Monday', () => expect(brief(one('on Monday'))).toBe('2026-12-14T00:00 D'));
  it('coming Friday', () => expect(brief(one('coming Friday'))).toBe('2026-12-11T00:00 D'));
  it('before Friday keeps the day named', () => expect(brief(one('before Friday'))).toBe('2026-12-11T00:00 D'));
  it('short names need a lead word', () => {
    expect(brief(one('by Fri'))).toBe('2026-12-11T00:00 D');
    expect(all('we sat and wed')).toEqual([]);
  });
  it('every and last are not dates', () => {
    expect(all('every Friday')).toEqual([]);
    expect(all('last Friday')).toEqual([]);
  });
  it('is always basis weekday', () => expect(one('Friday').basis).toBe('weekday'));

  it('next Friday on a Wednesday is ambiguous: next week by default, this week as the other reading', () => {
    const r = one('next Friday');
    expect(brief(r)).toBe('2026-12-18T00:00 D');
    expect(r.ambiguous).toBe('Does "next Friday" mean Fri 11 Dec or Fri 18 Dec?');
    expect(r.alternatives!.map(brief)).toEqual(['2026-12-11T00:00 D']);
  });
  it('next Monday on a Wednesday can only be next week', () => {
    const r = one('next Monday');
    expect(brief(r)).toBe('2026-12-14T00:00 D');
    expect(r.ambiguous).toBeNull();
  });
  it('a day named on that same day is flagged', () => {
    const r = one('on Wednesday');
    expect(brief(r)).toBe('2026-12-16T00:00 D');
    expect(r.ambiguous).toContain('already Wednesday');
    expect(r.alternatives!.map(brief)).toEqual(['2026-12-09T00:00 D']);
    expect(brief(one('this Wednesday'))).toBe('2026-12-09T00:00 D');
  });
  it('next Friday said on a Friday is unambiguous', () => {
    const r = one('next Friday', '2026-12-11T10:00:00+05:30');
    expect(brief(r)).toBe('2026-12-18T00:00 D');
    expect(r.ambiguous).toBeNull();
  });
  it('a weekday beside an explicit date is a hint, not a second date', () => {
    const r = findDates('Monday 14/12', R);
    expect(r).toHaveLength(1);
    expect(r[0].basis).toBe('explicit');
  });
});

describe('times', () => {
  it.each([
    ['16/12 FN', '2026-12-16T09:30>2026-12-16T12:30'],
    ['16/12 AN', '2026-12-16T13:30>2026-12-16T16:30'],
    ['16/12 (forenoon)', '2026-12-16T09:30>2026-12-16T12:30'],
    ['16/12 at 10 am', '2026-12-16T10:00'],
    ['16/12 10:30', '2026-12-16T10:30'],
    ['16/12, 2pm', '2026-12-16T14:00'],
    ['16/12 5:30', '2026-12-16T17:30'],
    ['16/12 12 noon', '2026-12-16T12:00'],
    ['tomorrow 10 am', '2026-12-10T10:00'],
    ['Friday 2pm', '2026-12-11T14:00'],
    ['10 am on 14/12', '2026-12-14T10:00'],
    ['10 am to 12 pm on 14/12', '2026-12-14T10:00>2026-12-14T12:00'],
    ['14/12 10-12 am', '2026-12-14T10:00>2026-12-14T12:00'],
    ['14/12 11-1 pm', '2026-12-14T11:00>2026-12-14T13:00'],
    ['14/12 9:30-12:30', '2026-12-14T09:30>2026-12-14T12:30'],
    ['tomorrow before 5 pm', '2026-12-10T17:00'],
  ])('%s', (text, want) => expect(all(text)).toEqual([want]));

  it('a deadline time with no date is today, or tomorrow once that time has gone', () => {
    expect(all('before 5 pm')).toEqual(['2026-12-09T17:00']);
    expect(all('by 9 am')).toEqual(['2026-12-10T09:00']);
    expect(all('by EOD')).toEqual(['2026-12-09T17:00']);
    expect(all('by EOD', '2026-12-09T18:00:00+05:30')).toEqual(['2026-12-09T17:00']);
  });
  it('a loose time with no date and no deadline word is not a due date', () => {
    expect(all('class at 10:30')).toEqual([]);
    expect(all('Good afternoon everyone')).toEqual([]);
  });
  it('keeps the whole phrase', () => expect(one('Series test on 16/12 FN, portions mod 3').phrase).toBe('16/12 FN'));
});

describe('IST regardless of the machine', () => {
  const cases: [string, string, string][] = [
    // received (UTC instant), phrase, expected start
    ['2026-12-09T19:00:00Z', 'today', '2026-12-10T00:00'], // 00:30 IST on the 10th
    ['2026-12-09T19:00:00Z', 'tomorrow', '2026-12-11T00:00'],
    ['2026-12-09T22:30:00Z', 'this Friday', '2026-12-11T00:00'], // 04:00 IST Thursday
    ['2026-12-09T04:30:00Z', 'tomorrow 10 am', '2026-12-10T10:00'],
    ['2026-12-31T19:00:00Z', '5/1', '2027-01-05T00:00'], // already 1 Jan IST
  ];
  for (const tz of ['UTC', 'America/New_York', 'Asia/Kolkata', 'Pacific/Auckland']) {
    it(`gives IST answers with TZ=${tz}`, () => {
      const was = proc.env.TZ;
      proc.env.TZ = tz;
      try {
        for (const [recv, phrase, want] of cases) expect(findDates(phrase, recv)[0].start.slice(0, 16), `${phrase} @ ${recv}`).toBe(want);
      } finally {
        if (was === undefined) delete proc.env.TZ;
        else proc.env.TZ = was;
      }
    });
  }
  it('accepts a Date or a number as the received time', () => {
    const t = new Date('2026-12-09T04:30:00Z');
    expect(brief(findDates('tomorrow', t)[0])).toBe(brief(findDates('tomorrow', t.getTime())[0]));
  });
});

describe('formatWhen and resolvePhrase', () => {
  it('formats in IST wall clock', () => {
    expect(formatWhen(one('16/12 FN'))).toBe('Wed 16 Dec, 9:30 am to 12:30 pm');
    expect(formatWhen(one('16/12'))).toBe('Wed 16 Dec');
    expect(formatWhen(one('12-14 Dec'))).toBe('Sat 12 Dec to Mon 14 Dec');
    expect(formatWhen(one('5/1'), 2026)).toBe('Tue 5 Jan 2027');
    expect(formatWhen(one('tomorrow 2:05 pm'))).toBe('Thu 10 Dec, 2:05 pm');
  });
  it('resolves one phrase', () => {
    expect(resolvePhrase('16/12 FN', R)?.start).toBe('2026-12-16T09:30:00+05:30');
    expect(resolvePhrase('nothing here', R)).toBeUndefined();
  });
});

describe('other countries', () => {
  const NY: DateCtx = { timeZone: 'America/New_York', dayFirst: false };
  const LON: DateCtx = { timeZone: 'Europe/London', dayFirst: true };
  // Wednesday 9 Dec 2026, 10:00 in New York (15:00 UTC).
  const RNY = '2026-12-09T10:00:00-05:00';

  it('reads 05/06 month first in a month-first class, with the other reading offered', () => {
    const r = findDates('Test on 05/06', RNY, NY)[0];
    expect(r.start).toBe('2027-05-06T00:00:00-04:00'); // May 6, EDT
    expect(r.alternatives?.[0].start).toBe('2027-06-05T00:00:00-04:00');
    expect(r.ambiguous).toContain('6th of May');
  });
  it('is not ambiguous when a part over 12 settles the order', () => {
    expect(findDates('Test on 12/16', RNY, NY)[0].start).toBe('2026-12-16T00:00:00-05:00');
    expect(findDates('Test on 12/16', RNY, NY)[0].ambiguous).toBeNull();
    // a month-first writer's other date settles 05/06 as well
    const [a] = findDates('Quiz 12/16, lab 05/06', RNY, NY).slice(1);
    expect(a.ambiguous).toBeNull();
    expect(a.start.slice(0, 10)).toBe('2027-05-06');
  });
  it('a day-first writer in a month-first class still resolves with the other order', () => {
    const r = findDates('Quiz 16/12, lab 05/06', RNY, NY);
    expect(r[1].ambiguous).toBeNull();
    expect(r[1].start.slice(0, 10)).toBe('2027-06-05');
  });
  it('a day with a clock change has both offsets, whichever half is read first', () => {
    // New York goes from -05:00 to -04:00 at 07:00 UTC on 14 March 2027.
    for (let i = 0; i < 2; i++) {
      expect(inZone('2027-03-14T06:59:00Z', 'America/New_York')).toBe('2027-03-14T01:59:00-05:00');
      expect(inZone('2027-03-14T07:00:00Z', 'America/New_York')).toBe('2027-03-14T03:00:00-04:00');
    }
  });
  it('uses the zone for today, tomorrow and clock times', () => {
    // 23:30 in New York on 9 Dec is 04:30 UTC on 10 Dec: still the 9th for this class.
    expect(findDates('tomorrow 10 am', '2026-12-10T04:30:00Z', NY)[0].start).toBe('2026-12-10T10:00:00-05:00');
    expect(findDates('tomorrow 10 am', '2026-12-10T04:30:00Z', IST_CTX)[0].start).toBe('2026-12-11T10:00:00+05:30');
  });
  it('follows daylight saving', () => {
    expect(findDates('exam 15 Jun 10 am', '2026-06-01T12:00:00Z', NY)[0].start).toBe('2026-06-15T10:00:00-04:00');
    expect(findDates('exam 15 Jun 10 am', '2026-06-01T12:00:00Z', LON)[0].start).toBe('2026-06-15T10:00:00+01:00');
    expect(findDates('exam 15 Dec 10 am', '2026-12-01T12:00:00Z', LON)[0].start).toBe('2026-12-15T10:00:00+00:00');
  });
  it('London is day first', () => {
    const r = findDates('Test on 16/12 at 2 pm', '2026-12-09T10:00:00Z', LON)[0];
    expect(r.start).toBe('2026-12-16T14:00:00+00:00');
    expect(findDates('Test on 05/06', '2026-12-09T10:00:00Z', LON)[0].start.slice(0, 10)).toBe('2027-06-05');
  });
  it('browser defaults come from Intl', () => {
    const d = browserDateCtx();
    expect(typeof d.timeZone).toBe('string');
    expect(typeof d.dayFirst).toBe('boolean');
    expect(localeDayFirst('en-US')).toBe(false);
    expect(localeDayFirst('en-GB')).toBe(true);
    expect(localeDayFirst('en-IN')).toBe(true);
  });
});

describe('a number after "assignment" can be the day', () => {
  const now = '2026-12-30T09:00:00+05:30';
  const start = (t: string) => findDates(t, now)[0]?.start.slice(0, 10);
  it('reads "ml assignment 5 jan"', () => {
    expect(start('ml assignment 5 jan')).toBe('2027-01-05');
    expect(start('ml assignment 5.1.2027')).toBe('2027-01-05');
  });
  it('still counts "assignment 2 dec 31" and "module 3 may"', () => {
    expect(start('assignment 2 dec 31')).toBe('2026-12-31');
    expect(start('module 3 may be hard')).toBeUndefined();
  });
});
