import { describe, expect, it } from 'vitest';
import { examCountdown, examPhrase, examsFromNotices, modulesOf, portionOf } from '../store';
import type { NoticeCard } from '../../ingest/notice';

const card = (o: Partial<NoticeCard>): NoticeCard => ({
  id: 'c1',
  kind: 'series-test',
  title: 'Series test on Monday',
  subjectIds: [],
  dateCandidates: [],
  confidence: 'sure',
  reasons: [],
  doubts: [],
  sourceText: '',
  receivedAt: '2026-12-01T09:00:00+05:30',
  seenVia: 1,
  manyDates: false,
  due: { start: '2026-12-20T00:00:00+05:30', allDay: true, phrase: '20/12', ambiguous: null, basis: 'explicit' } as NoticeCard['due'],
  ...o,
});

describe('exams from the class notices (signed in)', () => {
  it('turns a dated series-test notice into an exam named by its subject, covering its portion modules', () => {
    const [e] = examsFromNotices([card({ subjectIds: ['daa'] })], ['daa-m3', 'cn-m1']);
    expect(e).toMatchObject({ id: 'notice-c1', name: 'DAA Series test', starts: '2026-12-20T00:00:00+05:30', subjectIds: ['daa'], moduleIds: ['daa-m3'] });
    expect(portionOf(e)).toEqual(['daa-m3']);
  });

  it('falls back to every module of the subject when the syllabus has no portion', () => {
    const [e] = examsFromNotices([card({ kind: 'exam', subjectIds: ['daa'] })], []);
    expect(e.moduleIds).toEqual(modulesOf('daa').map((m) => m.id));
  });

  it('ignores other kinds, undated notices and unconfirmed ambiguous dates', () => {
    const amb = card({ id: 'c3' });
    amb.due = { ...amb.due!, ambiguous: 'day or month first' };
    expect(examsFromNotices([card({ kind: 'assignment' }), card({ id: 'c2', due: undefined }), amb], [])).toEqual([]);
    expect(examsFromNotices([{ ...amb, dueConfirmed: true }], [])).toHaveLength(1);
  });

  it('takes the exam name from the notice itself, whatever the college calls it', () => {
    const [e] = examsFromNotices([card({ kind: 'exam', title: 'Internal 1 starts on 20/12', sourceText: 'Internal 1 starts on 20/12 for all subjects' })], ['daa-m3']);
    expect(e).toMatchObject({ name: 'Internal 1', moduleIds: ['daa-m3'] });
    expect(examPhrase(e)).toBe('Internal 1');
    const [one] = examsFromNotices([card({ kind: 'exam', subjectIds: ['cn'], title: 'CN mid term exam on 20/12' })], []);
    expect(one.name).toBe('CN Mid-term exam');
  });

  it('reads the name from the full text when the title cut it off', () => {
    const [e] = examsFromNotices([card({ kind: 'exam', title: 'Timetable for the exams', sourceText: 'Timetable for the exams. CIA 2 begins 20/12.' })], []);
    expect(e.name).toBe('CIA 2');
  });

  it('leaves an unnamed whole-class exam unnamed, so screens say "your next exam", never a board-specific name', () => {
    const [e] = examsFromNotices([card({ kind: 'exam', title: 'Exam on 20/12' })], ['daa-m3']);
    expect(e).toMatchObject({ name: '', moduleIds: ['daa-m3'] });
    expect(examPhrase(e)).toBe('your next exam');
    expect(examPhrase(e, true)).toBe('Your next exam');
    expect(examPhrase(undefined)).toBe('your next exam');
  });

  it('names an unnamed single-subject exam by its subject', () => {
    expect(examsFromNotices([card({ kind: 'exam', title: 'Exam on 20/12', subjectIds: ['daa'] })], [])[0].name).toBe('DAA exam');
  });

  it('counts down in the exam name itself', () => {
    const inDays = (n: number) => {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return d.toISOString();
    };
    expect(examCountdown({ id: 'e', name: 'Internal 1', starts: inDays(3), subjectIds: [] })).toBe('Internal 1 in 3 days');
    expect(examCountdown({ id: 'e', name: '', starts: inDays(1), subjectIds: [] })).toBe('Your next exam tomorrow');
    expect(examCountdown({ id: 'e', name: 'CAT 2', starts: inDays(0), subjectIds: [] })).toBe('CAT 2 today');
  });
});
