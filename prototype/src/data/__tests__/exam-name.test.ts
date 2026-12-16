import { describe, expect, it } from 'vitest';
import { examNameOf } from '../exam-name';

describe('the exam name a notice gives', () => {
  it.each([
    ['Internal 1 for DAA on 20/12', 'Internal 1'],
    ['Second internal exam starts Monday', 'Internal exam 2'],
    ['Series 2 timetable is out. DAA on 20 Nov', 'Series 2'],
    ['Series test on Monday', 'Series test'],
    ['Midterm exam for CN next week', 'Mid-term exam'],
    ['Unit test 3 on Friday', 'Unit test 3'],
    ['Class test tomorrow, module 2', 'Class test'],
    ['CIA-2 for all subjects from 14/12', 'CIA 2'],
    ['Sessional examination II begins 10 Jan', 'Sessional exam 2'],
    ['Model exam on 3 March', 'Model exam'],
  ])('%s -> %s', (text, name) => {
    expect(examNameOf(text)).toBe(name);
  });

  it('does not read a date as the exam number', () => {
    expect(examNameOf('Series test 20/12 for DAA')).toBe('Series test');
  });

  it('names nothing when the notice names no test', () => {
    for (const t of ['Exam on 20/12', 'Internal marks are out', 'Unit 1 notes uploaded', 'Submit the record by Friday', '']) {
      expect(examNameOf(t), t).toBeUndefined();
    }
  });
});
