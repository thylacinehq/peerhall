import { describe, expect, it } from 'vitest';
import { dedupeCards } from '../notice-dedupe';
import { CALENDAR_ROW, type NoticeCard } from '../notice';

const due = { start: '2026-12-16T00:00:00+05:30', allDay: true, phrase: '', ambiguous: null, basis: 'explicit' as const, pos: 0 };
const c = (id: string, title: string, o: Partial<NoticeCard> = {}): NoticeCard => ({
  id, title, kind: 'exam', subjectIds: [], due, dateCandidates: [], confidence: 'sure', reasons: [], doubts: [], sourceText: '', receivedAt: 'x', seenVia: 1, manyDates: false, ...o,
});
const uuid = (n: number) => `99999999-9999-4999-8999-99999999999${n}`;
const row = { reasons: [CALENDAR_ROW] };

describe('dedupeCards: calendars, circles and the server', () => {
  it('two papers on one day in a timetable are two exams; the same row twice is one', () => {
    expect(dedupeCards([c('a', 'FN Data Structures', row), c('b', 'AN Networks', row)])).toHaveLength(2);
    expect(dedupeCards([c('a', 'FN Data Structures', row), c('b', 'fn data structures ', row)])).toHaveLength(1);
  });
  it('two pasted notices about one exam still join', () => {
    expect(dedupeCards([c('a', 'Exam on 16 Dec'), c('b', 'The exam is on the 16th')])).toHaveLength(1);
  });
  it('a college post never joins the class notice, nor a college post with other words', () => {
    expect(dedupeCards([c('a', 'Exam', { layer: 'college' }), c('b', 'Exam')])).toHaveLength(2);
    expect(dedupeCards([c('a', 'Exam', { layer: 'college' }), c('b', 'Exam day', { layer: 'college' })])).toHaveLength(2);
  });
  it('two notices the server keeps apart stay apart, also when a new card fits both', () => {
    const two = [c(uuid(1), 'FN Data Structures'), c(uuid(2), 'AN Networks')];
    expect(dedupeCards(two)).toHaveLength(2);
    expect(dedupeCards([c('new', 'Exam on 16 Dec'), ...two])).toHaveLength(2);
  });
});
