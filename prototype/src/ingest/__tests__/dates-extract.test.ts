import { describe, expect, it } from 'vitest';
import { extractDatedRows, inferOrder, looksLikeCalendar, rowKind, ymdText, type DatedRow } from '../dates-extract';

// Synthetic calendars only: invented institutes, invented dates. No real college document is copied here.
const DMY = { dayFirst: true, refYear: 2026 };
const MDY = { dayFirst: false, refYear: 2026 };

const short = (r: DatedRow) => [r.label, ymdText(r.start), r.end ? ymdText(r.end) : undefined, r.kind];
const rowsOf = (text: string, opts = DMY) => extractDatedRows(text, opts).rows.map(short);

const TABLE_DOTTED = `Sample Institute of Technology (fictional)
ACADEMIC CALENDAR 2026-27 (ODD SEMESTER)
For all departments and all branches
Sl. No | Event | Date
1 | Commencement of classes | 16.07.2026
2 | Series test I | 24.08.2026 to 28.08.2026
3 | Holiday \u2013 Onam | 25.08.2026 - 29.08.2026
4 | Last working day | 20.11.2026
5 | End semester exams | 01.12.2026 to 18.12.2026
Page 1 of 2
Dated: 01.07.2026
Office: 0471-2345678, +91 98470 12345`;

const WORDS = `Calendar of events, even semester
Series test II \u2013 16th Dec 2026
Christmas vacation: 24 Dec 2026 to 1 Jan 2027
Classes resume on Jan 4
Republic Day holiday 26th January
Project review 16-20 Dec 2026
Lab exams Dec 21-23, 2026`;

const MONTH_TABLE = `Academic calendar
DECEMBER 2026
Date Day Event
1 Tue Commencement of classes
14-18 Mon-Fri Series test I
25 Fri Holiday \u2013 Christmas
JANUARY 2027
4 Mon Classes resume
22 Fri Last working day`;

const US = `Fall term schedule
12/16/2026 Final exams begin
1/5/2027 Spring term starts
3/9/2027 Spring break`;

const MIXED_FORMATS = `Academic calendar
Commencement of classes 03-08-2026
Series test I 14.09.26
Registration for supplementary exams 2026-09-21
Fee payment last date 30/09
Last working day: November 20, 2026`;

const NOISE = `Page 3/10
2026
Academic year 2026-27
Call 98765 43210 for queries
Helpline +91 98470-12345
Office hours 10.30 am to 4.30 pm
Ref. No. 12/2026
Dated 01.12.2026
Date of issue: 2.12.2026
Section 3.1 covers 4.2 and 5.10`;

describe('extractDatedRows: formats', () => {
  it('reads a dotted table with serial numbers and ranges, skipping the footer, issue date and phone numbers', () => {
    const x = extractDatedRows(TABLE_DOTTED, DMY);
    expect(x.order).toBe('dmy');
    expect(x.orderFrom).toBe('document');
    expect(x.rows.map(short)).toEqual([
      ['Commencement of classes', '2026-07-16', undefined, 'event'],
      ['Series test I', '2026-08-24', '2026-08-28', 'series-test'],
      ['Holiday \u2013 Onam', '2026-08-25', '2026-08-29', 'holiday'],
      ['Last working day', '2026-11-20', undefined, 'event'],
      ['End semester exams', '2026-12-01', '2026-12-18', 'exam'],
    ]);
  });

  it('reads month names, ordinals, a range across the new year, and a year carried over the wrap', () => {
    expect(rowsOf(WORDS)).toEqual([
      ['Series test II', '2026-12-16', undefined, 'series-test'],
      ['Christmas vacation', '2026-12-24', '2027-01-01', 'holiday'],
      ['Classes resume', '2027-01-04', undefined, 'event'],
      ['Republic Day holiday', '2027-01-26', undefined, 'holiday'],
      ['Project review', '2026-12-16', '2026-12-20', 'event'],
      ['Lab exams', '2026-12-21', '2026-12-23', 'exam'],
    ]);
  });

  it('reads a month-table layout: a month heading, then day rows', () => {
    const x = extractDatedRows(MONTH_TABLE, DMY);
    expect(x.rows.map(short)).toEqual([
      ['Commencement of classes', '2026-12-01', undefined, 'event'],
      ['Series test I', '2026-12-14', '2026-12-18', 'series-test'],
      ['Holiday \u2013 Christmas', '2026-12-25', undefined, 'holiday'],
      ['Classes resume', '2027-01-04', undefined, 'event'],
      ['Last working day', '2027-01-22', undefined, 'event'],
    ]);
    expect(x.rows.every((r) => r.yearGuessed)).toBe(true);
  });

  it('reads dd-mm-yyyy, dd.mm.yy, ISO, dd/mm without a year and "Month d, yyyy" in one document', () => {
    expect(rowsOf(MIXED_FORMATS)).toEqual([
      ['Commencement of classes', '2026-08-03', undefined, 'event'],
      ['Series test I', '2026-09-14', undefined, 'series-test'],
      ['Registration for supplementary exams', '2026-09-21', undefined, 'registration'],
      ['Fee payment last date', '2026-09-30', undefined, 'fee'],
      ['Last working day', '2026-11-20', undefined, 'event'],
    ]);
  });

  it('a 16.12.2026 to 20.12.2026 range and a 16-Dec-26 date', () => {
    expect(rowsOf('Practical exams 16.12.2026 to 20.12.2026\nViva voce 22-Dec-26')).toEqual([
      ['Practical exams', '2026-12-16', '2026-12-20', 'exam'],
      ['Viva voce', '2026-12-22', undefined, 'viva'],
    ]);
  });

  it('an exam timetable: rows that name only a paper are exams', () => {
    const t = 'University examination time table\n16.12.2026 FN CST301 Data Structures\n18.12.2026 AN CST303 Computer Networks';
    expect(rowsOf(t).map((r) => r[3])).toEqual(['exam', 'exam']);
  });
});

describe('extractDatedRows: the year when a date has none', () => {
  const at = (text: string, today?: { y: number; m: number; d: number }) => extractDatedRows(text, { dayFirst: true, refYear: 2026, today }).rows.map((r) => ymdText(r.start));
  const DEC = { y: 2026, m: 12, d: 30 };
  it('"2026-27" puts a first January in 2027 and a first July in 2026', () => {
    expect(at('Academic Calendar 2026-27\nClasses begin 5 Jan\nSeries test 10 Feb\nLast working day 20 Apr', DEC)).toEqual(['2027-01-05', '2027-02-10', '2027-04-20']);
    expect(at('Academic Calendar 2026-27\nClasses begin 1 July\nSeries test 5 Jan', DEC)).toEqual(['2026-07-01', '2027-01-05']);
  });
  it('no year anywhere: a date long past is the coming one, a recent one is not', () => {
    expect(at('Classes begin 5 Jan', DEC)).toEqual(['2027-01-05']);
    expect(at('Classes begin 5 Nov', DEC)).toEqual(['2026-11-05']);
  });
  it('a year that is written is kept', () => {
    expect(at('January 2026\n5 Mon Classes begin', DEC)).toEqual(['2026-01-05']);
    expect(at('Classes begin 5 Jan 2026', DEC)).toEqual(['2026-01-05']);
  });
});

describe('extractDatedRows: order', () => {
  it('a day above 12 settles day-first for the whole document, whatever the locale says', () => {
    const x = extractDatedRows('Orientation 05/06/2026\nClasses begin 16/06/2026', MDY);
    expect(x.order).toBe('dmy');
    expect(x.orderFrom).toBe('document');
    expect(x.rows.map((r) => ymdText(r.start))).toEqual(['2026-06-05', '2026-06-16']);
  });

  it('a month-first document is read month-first', () => {
    const x = extractDatedRows(US, DMY);
    expect(x.order).toBe('mdy');
    expect(x.rows.map(short)).toEqual([
      ['Final exams begin', '2026-12-16', undefined, 'exam'],
      ['Spring term starts', '2027-01-05', undefined, 'event'],
      ['Spring break', '2027-03-09', undefined, 'holiday'],
    ]);
  });

  it('when nothing settles it, the locale decides and the result says so', () => {
    const t = 'Orientation 05/06/2026\nClasses begin 07/08/2026';
    const a = extractDatedRows(t, DMY);
    const b = extractDatedRows(t, MDY);
    expect(a.orderFrom).toBe('locale');
    expect(a.rows.map((r) => ymdText(r.start))).toEqual(['2026-06-05', '2026-08-07']);
    expect(b.rows.map((r) => ymdText(r.start))).toEqual(['2026-05-06', '2026-07-08']);
  });

  it('inferOrder takes the majority and gives up on a tie', () => {
    expect(inferOrder('13/01/2026 a\n14/02/2026 b\n02/15/2026 c')).toBe('dmy');
    expect(inferOrder('13/01/2026 a\n02/15/2026 c')).toBeNull();
    expect(inferOrder('no dates here')).toBeNull();
  });

  it('a month name is never order-dependent', () => {
    expect(rowsOf('Series test 3 Feb 2027', MDY)).toEqual([['Series test', '2027-02-03', undefined, 'series-test']]);
  });
});

describe('extractDatedRows: what it leaves alone', () => {
  it('page numbers, a year alone, phone numbers, times, references, issue dates and section numbers make no rows', () => {
    expect(rowsOf(NOISE)).toEqual([]);
  });

  it('a header row and a date with no words make no rows', () => {
    expect(rowsOf('Sl. No | Date | Day | Event\n16.12.2026\n16.12.2026 Monday')).toEqual([]);
  });

  it('impossible dates are dropped, not rolled over', () => {
    expect(rowsOf('Seminar 31.11.2026\nWorkshop 30.02.2026\nFest 29.02.2028')).toEqual([['Fest', '2028-02-29', undefined, 'event']]);
  });

  it('a repeated row is kept once', () => {
    expect(rowsOf('Last working day 20.11.2026\nLast working day 20.11.2026')).toHaveLength(1);
  });

  it('"may" and "march" inside words are not months', () => {
    expect(rowsOf('Students may 2 copies submit\nThe 3 marked papers are returned')).toEqual([]);
  });
});

describe('looksLikeCalendar and rowKind', () => {
  it('a calendar needs several rows, or a few rows and a calendar word', () => {
    const three = extractDatedRows('Seminar 1.12.2026\nWorkshop 2.12.2026\nFest 3.12.2026', DMY).rows;
    expect(looksLikeCalendar('Seminar\nWorkshop\nFest', three)).toBe(false);
    expect(looksLikeCalendar('Academic calendar\nSeminar', three)).toBe(true);
    expect(looksLikeCalendar(TABLE_DOTTED, extractDatedRows(TABLE_DOTTED, DMY).rows)).toBe(true);
    // A notice with one date is a notice.
    const one = 'Series test 2 for DAA on 16/12/2026 FN, portions mod 3 and 4';
    expect(looksLikeCalendar(one, extractDatedRows(one, DMY).rows)).toBe(false);
  });

  it('kinds come from the label', () => {
    expect(rowKind('Holiday \u2013 Diwali')).toBe('holiday');
    expect(rowKind('First internal test')).toBe('series-test');
    expect(rowKind('Commencement of classes')).toBe('event');
    expect(rowKind('Last date for fee payment')).toBe('fee');
  });
});

describe('accuracy on all fixtures', () => {
  it('finds every expected row and no extra one', () => {
    const expected = 5 + 6 + 5 + 3 + 5;
    const got = [TABLE_DOTTED, WORDS, MONTH_TABLE, MIXED_FORMATS].map((t) => extractDatedRows(t, DMY).rows.length).reduce((a, b) => a + b, 0) + extractDatedRows(US, DMY).rows.length;
    expect(got).toBe(expected);
    expect(extractDatedRows(NOISE, DMY).rows).toHaveLength(0);
  });
});
