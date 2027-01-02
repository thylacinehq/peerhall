import { describe, expect, it } from 'vitest';
import { callsTo, fakeClient, ops } from '../../../data/api/__tests__/fake-client';
import { createGradesServer } from '../grades-server';
import { asGrade } from '../study-days';
import { GRADES_KEY, gradesNow, newestMark, useTargets, withMark, type TypedMark } from '../targets';

const mark = (subjectId: string, examName: string, got = 20, target?: number): TypedMark => ({ subjectId, examName, got, max: 40, target });

describe('typed marks', () => {
  it('a grade shows the decimals it was typed with', () => {
    expect([8, 8.5, 8.25, 10, 8.5 - 7.9].map(asGrade)).toEqual(['8.0', '8.5', '8.25', '10.0', '0.6']);
  });
  it('the same test again replaces its mark; another test becomes the newest', () => {
    const list = withMark(withMark([], mark('a', 'T1')), mark('a', 'T1', 25));
    expect(list).toEqual([mark('a', 'T1', 25)]);
    expect(newestMark(withMark(list, mark('a', 'T2', 30)), 'a')?.examName).toBe('T2');
    expect(newestMark(list, 'b')).toBeUndefined();
  });
  it('correcting a mark keeps its place, renames it, and never leaves two of one test', () => {
    const list = [mark('a', 'T1'), mark('a', 'T2')];
    expect(withMark(list, mark('a', 'Tst 1', 9), list[0])).toEqual([mark('a', 'Tst 1', 9), mark('a', 'T2')]);
    expect(withMark(list, mark('a', 'T2', 9), list[0])).toEqual([mark('a', 'T2', 9)]);
  });
  it('after the class moves on, last term and this term are asked again and the overall grade stays', () => {
    const g = { scale: 10, last: 7, target: 8, overall: 7.5, stage: 5 };
    expect(gradesNow(g, 5)).toBe(g);
    expect(gradesNow(g, undefined)).toBe(g);
    expect(gradesNow(g, 6)).toMatchObject({ last: undefined, target: undefined, overall: 7.5 });
  });
  it('the demo keeps what was typed in this browser, and sign-out puts the sample back', async () => {
    const s = useTargets.getState();
    await s.saveGrades({ scale: 4, overall: 3.5 });
    await s.saveMark(mark('daa', 'T9', 11));
    const kept = JSON.parse(localStorage.getItem(GRADES_KEY)!);
    expect(kept.grades).toEqual({ scale: 4, overall: 3.5 });
    expect(kept.marks.at(-1)).toMatchObject({ examName: 'T9', got: 11 });
    s.clear();
    expect(useTargets.getState().grades?.scale).toBe(10);
  });
});

describe('grades on the account', () => {
  it('reads only this person, and an empty account is empty, not an error', async () => {
    const { client, calls } = fakeClient({});
    expect(await createGradesServer(client).load()).toEqual({ grades: null, marks: [] });
    for (const t of ['student_grades', 'student_marks']) expect(ops(callsTo(calls, t)[0])).toContain('eq("user_id","u1")');
  });
  it('maps rows both ways, empty numbers included', async () => {
    const { client, calls } = fakeClient({
      student_grades: [{ scale: 10, last: null, target: 8.5, overall: 7.25, overall_target: null, stage: 5 }],
      student_marks: [{ course_id: 'c1', exam: 'T1', got: 20, max: 40, target: null }],
    });
    const server = createGradesServer(client);
    expect(await server.load()).toEqual({
      grades: { scale: 10, last: undefined, target: 8.5, overall: 7.25, overallTarget: undefined, stage: 5 },
      marks: [{ subjectId: 'c1', examName: 'T1', got: 20, max: 40, target: undefined }],
    });
    await server.saveGrades({ scale: 10, overall: 7 });
    const sent = callsTo(calls, 'student_grades').at(-1)!.ops.find(([n]) => n === 'upsert')![1];
    expect(sent).toMatchObject({ user_id: 'u1', scale: 10, last: null, target: null, overall: 7, overall_target: null });
  });
  it('a server without the tables answers null; any other failure is thrown, and a failed save throws', async () => {
    const answer = (code: string) => fakeClient({}, { respond: () => ({ data: null, error: { message: 'no', code } }) }).client;
    expect(await createGradesServer(answer('PGRST205')).load()).toBeNull();
    await expect(createGradesServer(answer('XX000')).load()).rejects.toThrow('no');
    await expect(createGradesServer(answer('XX000')).saveMark(mark('a', 'T'))).rejects.toThrow('no');
    await expect(createGradesServer(fakeClient({}, { userId: null }).client).load()).rejects.toThrow(/signed out/);
  });
});
