import { describe, expect, it } from 'vitest';
import { examsFromNotices, modulesOf, portionOf } from '../store';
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
    expect(e).toMatchObject({ id: 'notice-c1', name: 'DAA series test', starts: '2026-12-20T00:00:00+05:30', subjectIds: ['daa'], moduleIds: ['daa-m3'] });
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

  it('names a notice for the whole class plainly', () => {
    expect(examsFromNotices([card({ kind: 'exam' })], ['daa-m3'])[0]).toMatchObject({ name: 'Exam', moduleIds: ['daa-m3'] });
  });
});
