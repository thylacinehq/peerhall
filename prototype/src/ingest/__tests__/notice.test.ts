import { describe, expect, it, vi } from 'vitest';
import {
  applyExtraction,
  assess,
  classifyKind,
  dedupeCards,
  hashText,
  makeTitle,
  moduleNumbers,
  noticeToCard,
  readingsOf,
  subjectsFromNodes,
  withDue,
  withSubject,
  type DoubtCode,
  type NoticeCtx,
  type NoticeKind,
  type NoticeSubject,
} from '../notice.ts';
import { nodes } from '../../data/seed.ts';
import { IST_CTX } from '../dates.ts';

// Wednesday 9 December 2026, 10:00 IST. Fridays: 11, 18, 25 Dec. Monday: 14 Dec.
const R = '2026-12-09T10:00:00+05:30';

const mods = (id: string, n = 5) => Array.from({ length: n }, (_, i) => ({ id: `${id}-m${i + 1}`, number: i + 1 }));
const subjects: NoticeSubject[] = [
  { id: 'daa', code: 'DAA', name: 'Algorithm Analysis and Design', courseCode: 'CST306', modules: mods('daa') },
  { id: 'cn', code: 'CN', name: 'Computer Networks', courseCode: 'CST303', modules: mods('cn') },
  { id: 'ml', code: 'ML', name: 'Machine Learning', courseCode: 'CST312', modules: mods('ml') },
  { id: 'cd', code: 'CD', name: 'Compiler Design', courseCode: 'CST302', modules: mods('cd') },
  { id: 'flat', code: 'FLAT', name: 'Formal Languages and Automata Theory', courseCode: 'CST301', modules: mods('flat') },
  { id: 'os', code: 'OS', name: 'Operating Systems', courseCode: 'CST206', modules: mods('os') },
];
const ctx: NoticeCtx = { subjects, dates: IST_CTX };

interface Fixture {
  text: string;
  kind: NoticeKind;
  subject?: string;
  modules?: number[];
  /** First 16 chars of the ISO start, or undefined for no date. */
  due?: string;
  sure: boolean;
  doubts?: DoubtCode[];
}

const F: Fixture[] = [
  { text: 'Series test 2 for CST 306 DAA on 16/12 FN, portions mod 3 and 4', kind: 'series-test', subject: 'daa', modules: [3, 4], due: '2026-12-16T09:30', sure: true },
  { text: 'Submit the CN assignment before Friday', kind: 'assignment', subject: 'cn', due: '2026-12-11T00:00', sure: false, doubts: ['weekday'] },
  { text: 'Tomorrow is a holiday declared by the university', kind: 'holiday', due: '2026-12-10T00:00', sure: true },
  { text: 'Lab record submission on 5/1', kind: 'lab-record', due: '2027-01-05T00:00', sure: false, doubts: ['ambiguous', 'no-subject'] },
  { text: 'nale DAA assignment submit cheyyanam', kind: 'assignment', subject: 'daa', due: '2026-12-10T00:00', sure: true },
  { text: 'CN assignment 2 to be submitted by 14/12, module 3 and 4', kind: 'assignment', subject: 'cn', modules: [3, 4], due: '2026-12-14T00:00', sure: true },
  { text: 'Dear students, ML series test on 17/12 AN. Syllabus: modules 1 to 3.', kind: 'series-test', subject: 'ml', modules: [1, 2, 3], due: '2026-12-17T13:30', sure: true },
  { text: 'End semester exam registration opens on 12 Dec. Last date 20 Dec.', kind: 'registration', due: '2026-12-20T00:00', sure: true },
  { text: 'Semester fee last date is 18/12. Fine after that.', kind: 'fee', due: '2026-12-18T00:00', sure: true },
  { text: 'Viva for CD lab on Monday 14/12 at 10 am', kind: 'viva', subject: 'cd', due: '2026-12-14T10:00', sure: true },
  { text: 'Class test on FLAT next Friday', kind: 'series-test', subject: 'flat', due: '2026-12-18T00:00', sure: false, doubts: ['ambiguous'] },
  { text: 'OS assignment due 11/12', kind: 'assignment', subject: 'os', due: '2026-12-11T00:00', sure: false, doubts: ['ambiguous'] },
  { text: 'OS assignment due 11/12/2026, Friday', kind: 'assignment', subject: 'os', due: '2026-12-11T00:00', sure: true },
  { text: 'No class tomorrow, Onam celebration', kind: 'holiday', due: '2026-12-10T00:00', sure: true },
  { text: "Tomorrow's CN class is cancelled", kind: 'timetable-change', subject: 'cn', due: '2026-12-10T00:00', sure: true },
  { text: 'DAA class on Friday rescheduled to Saturday 10 am', kind: 'timetable-change', subject: 'daa', due: '2026-12-11T00:00', sure: false, doubts: ['weekday', 'multi-date'] },
  { text: 'Extra class for ML on 12/12 at 9 am', kind: 'timetable-change', subject: 'ml', due: '2026-12-12T09:00', sure: true },
  { text: 'Hackathon registration closes 20-12-2026', kind: 'registration', due: '2026-12-20T00:00', sure: true },
  { text: 'Technical workshop on 18 Dec, 2 pm to 4 pm in the seminar hall', kind: 'event', due: '2026-12-18T14:00', sure: true },
  { text: 'Internal exam for CST 303 on 21/12 AN, modules 1-3', kind: 'series-test', subject: 'cn', modules: [1, 2, 3], due: '2026-12-21T13:30', sure: true },
  { text: 'Please submit CD record on or before 15th December', kind: 'lab-record', subject: 'cd', due: '2026-12-15T00:00', sure: true },
  { text: 'ML assignment: first 2 modules, submit by 20 Dec 5 pm', kind: 'assignment', subject: 'ml', modules: [1, 2], due: '2026-12-20T17:00', sure: true },
  { text: 'Exam timetable is out. DAA 16/12 FN, CN 18/12 FN, ML 21/12 FN', kind: 'exam', subject: undefined, due: '2026-12-16T09:30', sure: false, doubts: ['multi-date'] },
  { text: 'Fee payment for S5 exam: pay at the college office before 17th Dec', kind: 'fee', due: '2026-12-17T00:00', sure: true },
  { text: 'Reminder: DAA assignment 3 submission on 14/12/2026', kind: 'assignment', subject: 'daa', due: '2026-12-14T00:00', sure: true },
  { text: 'Tomorrow 10 am CN lab viva, bring your record', kind: 'viva', subject: 'cn', due: '2026-12-10T10:00', sure: true },
  { text: 'In 3 days is the last date for ML mini project submission', kind: 'assignment', subject: 'ml', due: '2026-12-12T00:00', sure: true },
  { text: 'Mid semester break from 24-12-2026 to 1-1-2027', kind: 'other', due: '2026-12-24T00:00', sure: true },
  { text: 'Holiday on 25/12 for Christmas', kind: 'holiday', due: '2026-12-25T00:00', sure: true },
  { text: 'Classes suspended on 14/12 due to heavy rain', kind: 'holiday', due: '2026-12-14T00:00', sure: true },
  { text: 'Exam hall ticket distribution on Thursday', kind: 'registration', due: '2026-12-10T00:00', sure: false, doubts: ['weekday'] },
  { text: 'Please bring the CN observation book tomorrow', kind: 'lab-record', subject: 'cn', due: '2026-12-10T00:00', sure: true },
  { text: 'Project review on 23/12, all groups to be ready', kind: 'other', due: '2026-12-23T00:00', sure: true },
  { text: 'Submit assignment', kind: 'assignment', sure: false, doubts: ['no-date', 'no-subject'] },
  { text: 'ML Module 2 and 3 Series Test on 5/6', kind: 'series-test', subject: 'ml', modules: [2, 3], due: '2027-06-05T00:00', sure: false, doubts: ['ambiguous'] },
  { text: 'Series test for all subjects: portions modules 3 and 4', kind: 'series-test', sure: false, doubts: ['no-date', 'no-subject'] },
  { text: 'CN & DAA assignments due by 14/12', kind: 'assignment', subject: 'cn', due: '2026-12-14T00:00', sure: false, doubts: ['multi-subject'] },
  { text: 'COMPUTER NETWORKS assignment 2 before 15/12', kind: 'assignment', subject: 'cn', due: '2026-12-15T00:00', sure: true },
  { text: 'Fwd: Seminar on AI in education, 19 Dec 2026, 11 am, main auditorium', kind: 'event', due: '2026-12-19T11:00', sure: true },
  { text: 'Compiler Design series test postponed to 22/12', kind: 'timetable-change', subject: 'cd', due: '2026-12-22T00:00', sure: true },
  { text: 'Parents teacher meeting on Saturday 12th Dec at 10 am', kind: 'event', due: '2026-12-12T10:00', sure: true },
  { text: 'Lab exam for OS lab. 15 Dec AN', kind: 'exam', subject: 'os', due: '2026-12-15T13:30', sure: true },
  { text: 'Tonight 9 pm Google Meet for FLAT doubt clearing', kind: 'other', subject: 'flat', due: '2026-12-09T21:00', sure: true },
  { text: 'Submit CN record book by EOD', kind: 'lab-record', subject: 'cn', due: '2026-12-09T17:00', sure: true },
  { text: 'Registration for S6 supplementary exams till 19.12.2026', kind: 'registration', due: '2026-12-19T00:00', sure: true },
  { text: 'Assignment 1 and 2 of ML to be submitted before the series test', kind: 'assignment', subject: 'ml', sure: false, doubts: ['no-date'] },
  { text: 'Marks are out on the portal', kind: 'other', sure: false, doubts: ['no-date'] },
  { text: 'DAA module 5 notes uploaded', kind: 'other', subject: 'daa', modules: [5], sure: false, doubts: ['no-date'] },
  { text: 'Viva voce for CST 306 from 21 Dec to 23 Dec', kind: 'viva', subject: 'daa', due: '2026-12-21T00:00', sure: true },
  { text: 'ML exam on 5 Dec', kind: 'exam', subject: 'ml', due: '2027-12-05T00:00', sure: false, doubts: ['ambiguous'] },
  { text: 'nale CN test undu, mod 3 and 4 padikkanam', kind: 'series-test', subject: 'cn', modules: [3, 4], due: '2026-12-10T00:00', sure: true },
  { text: 'Innu DAA lab record sign cheyyanam', kind: 'lab-record', subject: 'daa', due: '2026-12-09T00:00', sure: true },
  { text: 'Day after tomorrow DAA exam anu, M1 M2 M3', kind: 'exam', subject: 'daa', modules: [1, 2, 3], due: '2026-12-11T00:00', sure: true },
  { text: 'ML pareeksha 17/12 FN, all modules', kind: 'exam', subject: 'ml', modules: [1, 2, 3, 4, 5], due: '2026-12-17T09:30', sure: true },
];

describe(`notice fixtures (${F.length})`, () => {
  it('has at least 40 fixtures', () => expect(F.length).toBeGreaterThanOrEqual(40));

  for (const f of F) {
    it(f.text, () => {
      const c = noticeToCard(f.text, R, ctx);
      expect(c.kind).toBe(f.kind);
      expect(c.subjectId).toBe(f.subject);
      expect(c.moduleIds).toEqual(f.modules?.map((n) => `${f.subject}-m${n}`));
      expect(c.due?.start.slice(0, 16)).toBe(f.due);
      expect(c.confidence).toBe(f.sure ? 'sure' : 'not-sure');
      expect(c.doubts.map((d) => d.code).sort()).toEqual([...(f.doubts ?? [])].sort());
      expect(c.sourceText).toBe(f.text);
      expect(c.title.length).toBeGreaterThan(0);
      expect(c.title.length).toBeLessThanOrEqual(75);
    });
  }
});

describe('card details', () => {
  it('keeps the exact-date numbers of the headline example', () => {
    const c = noticeToCard('Series test 2 for CST 306 DAA on 16/12 FN, portions mod 3 and 4', R, ctx);
    expect(c.due).toMatchObject({ start: '2026-12-16T09:30:00+05:30', end: '2026-12-16T12:30:00+05:30', allDay: false, ambiguous: null });
    expect(c.title).toBe('Series test 2 for CST 306 DAA on 16/12 FN, portions mod 3 and 4');
    expect(c.reasons.join(' ')).toContain('course code CST 306');
  });

  it('offers both readings of an ambiguous date', () => {
    const c = noticeToCard('Series test 3 on 05/06 for ML', R, ctx);
    expect(c.confidence).toBe('not-sure');
    expect(c.doubts[0].text).toBe('Is 05/06 the 5th of June or 6th of May?');
    expect(readingsOf(c).map((r) => r.start.slice(0, 10))).toEqual(['2027-06-05', '2027-05-06']);
  });

  it('matches a course code written PCCST-style and by its tail', () => {
    const s: NoticeCtx = { subjects: [{ ...subjects[0], courseCode: 'PCCST306' }], dates: IST_CTX };
    expect(noticeToCard('Test for CST306 on 16/12', R, s).subjectId).toBe('daa');
    expect(noticeToCard('Test for PCCST 306 on 16/12', R, s).subjectId).toBe('daa');
  });

  it('builds an acronym from the subject name', () => {
    const c = noticeToCard('Formal Languages and Automata Theory assignment before 15/12', R, ctx);
    expect(c.subjectId).toBe('flat');
    expect(noticeToCard('FLAT assignment before 15/12', R, ctx).subjectId).toBe('flat');
  });

  it('says why a date is read as it is', () => {
    const c = noticeToCard('Assignment for CN, given 5/12/2026, submit by 14/12', R, ctx);
    expect(c.due?.start.slice(0, 10)).toBe('2026-12-14');
    expect(c.confidence).toBe('sure');
    expect(c.dateCandidates).toHaveLength(2);
  });

  it('does not call the AI hook', () => {
    const extractWithModel = vi.fn();
    noticeToCard('Series test on 16/12', R, { subjects, extractWithModel, dates: IST_CTX });
    expect(extractWithModel).not.toHaveBeenCalled();
  });

  it('is not sure about a date before the notice arrived', () => {
    const c = noticeToCard('CN assignment due 1/12/2026', R, ctx);
    expect(c.doubts.map((d) => d.code)).toContain('passed');
  });

  it('gives the same card for the same notice on a machine in any timezone', () => {
    const proc = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process;
    const was = proc.env.TZ;
    const out: string[] = [];
    try {
      for (const tz of ['UTC', 'America/New_York']) {
        proc.env.TZ = tz;
        out.push(JSON.stringify(noticeToCard('DAA series test tomorrow 10 am', '2026-12-09T19:00:00Z', ctx)));
      }
    } finally {
      if (was === undefined) delete proc.env.TZ;
      else proc.env.TZ = was;
    }
    expect(out[0]).toBe(out[1]);
    expect(JSON.parse(out[0]).due.start).toBe('2026-12-11T10:00:00+05:30');
  });
});

describe('the student corrects a card', () => {
  it('picking a reading confirms the date', () => {
    const c = noticeToCard('Series test 3 on 05/06 for ML', R, ctx);
    const picked = withDue(c, readingsOf(c)[1], ctx);
    expect(picked.due?.start.slice(0, 10)).toBe('2027-05-06');
    expect(picked.dueConfirmed).toBe(true);
    expect(picked.confidence).toBe('sure');
  });

  it('confirming a weekday guess makes it sure', () => {
    const c = noticeToCard('Submit the CN assignment before Friday', R, ctx);
    expect(c.confidence).toBe('not-sure');
    expect(withDue(c, readingsOf(c)[0], ctx).confidence).toBe('sure');
  });

  it('choosing a subject clears the subject doubt and places the modules', () => {
    const c = noticeToCard('Assignment on modules 2 and 3 before 15/12', R, ctx);
    expect(c.doubts.map((d) => d.code)).toEqual(['no-subject']);
    expect(c.moduleIds).toBeUndefined();
    const d = withSubject(c, 'ml', ctx);
    expect(d.subjectId).toBe('ml');
    expect(d.moduleIds).toEqual(['ml-m2', 'ml-m3']);
    expect(d.confidence).toBe('sure');
  });

  it('dropping the date leaves a no-date doubt', () => {
    const c = noticeToCard('DAA assignment before 15/12', R, ctx);
    expect(assess({ ...c, due: undefined }).map((d) => d.code)).toEqual(['no-date']);
  });
});

describe('the AI step is ready, not run', () => {
  it('lets code resolve the date phrase a model points at', () => {
    const c = noticeToCard('DAA - kindly note the schedule: sixteenth is the day', R, ctx);
    expect(c.due).toBeUndefined();
    const next = applyExtraction(c, { kind: 'series-test', datePhrase: '16/12 FN' }, ctx);
    expect(next.kind).toBe('series-test');
    expect(next.due?.start).toBe('2026-12-16T09:30:00+05:30');
  });
  it('ignores a phrase that holds no date', () => {
    const c = noticeToCard('Something happened', R, ctx);
    expect(applyExtraction(c, { kind: 'other', datePhrase: 'soon' }, ctx).due).toBeUndefined();
  });
});

describe('dedupe', () => {
  const card = (t: string) => noticeToCard(t, R, ctx);

  it('merges the same text, whatever the spacing, case and punctuation', () => {
    const out = dedupeCards([card('Series test 2 for DAA on 16/12 FN'), card('series test 2 for DAA on 16/12 FN!!'), card('  Series  test 2 for DAA\non 16/12 FN ')]);
    expect(out).toHaveLength(1);
    expect(out[0].seenVia).toBe(3);
  });

  it('merges different wording with the same kind, subject and due day', () => {
    const out = dedupeCards([card('DAA series test on 16/12 FN'), card('Series test DAA 16/12 forenoon, mod 3 and 4'), card('hey DAA test 16/12 am')]);
    expect(out).toHaveLength(1);
    expect(out[0].seenVia).toBe(3);
  });

  it('keeps different subjects, kinds and days apart', () => {
    const out = dedupeCards([card('DAA series test on 16/12'), card('CN series test on 16/12'), card('DAA assignment before 16/12'), card('DAA series test on 17/12')]);
    expect(out).toHaveLength(4);
    expect(out.every((c) => c.seenVia === 1)).toBe(true);
  });

  it('merges class-wide notices by day: two people forwarding the holiday', () => {
    const out = dedupeCards([card('Tomorrow is a holiday declared by the university'), card('No class tomorrow, holiday')]);
    expect(out).toHaveLength(1);
    expect(out[0].seenVia).toBe(2);
  });

  it('does not merge plain notices just because both have no kind', () => {
    const out = dedupeCards([card('Marks are out on the portal, 12/12'), card('Project review on 12/12')]);
    expect(out).toHaveLength(2);
  });

  it('adds up the people already counted, and keeps the surest card', () => {
    const a = { ...card('DAA series test 16/12'), seenVia: 2 };
    const b = card('DAA series test on 16/12 FN');
    const unsure = card('Series test DAA on 05/06');
    const out = dedupeCards([unsure, a, b]);
    expect(out).toHaveLength(2);
    const merged = out.find((c) => c.subjectId === 'daa' && c.due?.start.startsWith('2026-12-16'))!;
    expect(merged.seenVia).toBe(3);
    expect(merged.confidence).toBe('sure');
  });

  it('hashes by normalised text', () => {
    expect(hashText('A  b!')).toBe(hashText('a B'));
    expect(hashText('a b')).not.toBe(hashText('a c'));
  });
});

describe('helpers', () => {
  it('classifies the first-named academic kind', () => {
    expect(classifyKind('Assignment before the series test').kind).toBe('assignment');
    expect(classifyKind('Series test, then assignment').kind).toBe('series-test');
    expect(classifyKind('Exam timetable').kind).toBe('exam');
  });

  it('reads module lists', () => {
    expect(moduleNumbers('mod 3 & 4')).toEqual([3, 4]);
    expect(moduleNumbers('Modules 1, 2 and 5')).toEqual([1, 2, 5]);
    expect(moduleNumbers('modules 2 to 4')).toEqual([2, 3, 4]);
    expect(moduleNumbers('M3, M4')).toEqual([3, 4]);
    expect(moduleNumbers('first two modules')).toEqual([1, 2]);
    expect(moduleNumbers('last 2 modules', 5)).toEqual([4, 5]);
    expect(moduleNumbers('full syllabus')).toBe('all');
    expect(moduleNumbers('Series 2 on 16/12')).toBeUndefined();
  });

  it('makes short titles from the text', () => {
    expect(makeTitle('Dear students, the DAA assignment is due on Monday.')).toBe('The DAA assignment is due on Monday');
    expect(makeTitle('*Important*: Holiday tomorrow. Classes resume Monday.')).toBe('Holiday tomorrow. Classes resume Monday');
    const long = makeTitle('Series test for the third semester students will be conducted in the main seminar hall, please carry your ID cards and arrive early');
    expect(long.length).toBeLessThanOrEqual(75);
    expect(long.endsWith('...')).toBe(true);
  });

  it('builds the matching context from the app syllabus', () => {
    const subs = nodes.filter((n) => n.kind === 'subject');
    const ctxFromData = subjectsFromNodes(subs, (id) => nodes.filter((n) => n.kind === 'module' && n.parentId === id));
    const daa = ctxFromData.find((s) => s.id === 'daa')!;
    expect(daa.courseCode).toBe('PCCST502');
    expect(daa.modules.map((m) => m.number)).toEqual([1, 2, 3, 4]);
    const c = noticeToCard('DAA assignment on module 3 before 14/12', R, { subjects: ctxFromData, dates: IST_CTX });
    expect(c.subjectId).toBe('daa');
    expect(c.moduleIds).toEqual(['daa-m3']);
    expect(noticeToCard('Series test for PCCST501 on 16/12', R, { subjects: ctxFromData, dates: IST_CTX }).subjectId).toBe('cn');
  });
});
