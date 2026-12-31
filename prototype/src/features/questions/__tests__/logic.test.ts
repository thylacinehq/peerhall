import { describe, expect, it, vi } from 'vitest';
import type { ClassQuestion, QuestionAnswer, QuestionsApi } from '../../../data/api/questions-types';
import { attempt, readQuestions } from '../data';
import { askerOf, helpable, heroWords, placeOf, rankAnswers, reachOptions, rowNote, whenOf, withAnswers } from '../logic';

const q = (o: Partial<ClassQuestion> = {}): ClassQuestion => ({ id: 'q', title: 'Why?', mine: false, at: '2026-12-30T00:00:00Z', reach: 'class', answers: 0, sameDoubt: 0, iHaveIt: false, helped: 0, checked: false, askedBy: { id: 'u', name: 'Nikhil Varghese' }, ...o });
const a = (o: Partial<QuestionAnswer> = {}): QuestionAnswer => ({ id: 'a', body: 'x', mine: false, at: '2026-12-30T00:00:00Z', helped: 0, helpedMe: false, checked: false, ...o });

describe('question words', () => {
  it('names the asker only when the data does', () => {
    expect(askerOf(q())).toBe('Nikhil');
    expect(askerOf(q({ askedBy: undefined }))).toBe('A student');
    expect(askerOf(q({ mine: true }))).toBe('Your question');
  });
  it('places a question on its module, or its subject alone', () => {
    expect(placeOf(q({ nodeId: 'daa-m3' })).code).toBe('DAA M3');
    expect(placeOf(q({ subjectId: 'daa' })).code).toBe('DAA');
    expect(placeOf(q({ nodeId: 'gone' })).code).toBe('');
  });
  it('says who shares an unanswered doubt, and what an answer did', () => {
    expect(rowNote(q({ sameDoubt: 1 }))).toBe('1 has this doubt too');
    expect(rowNote(q({ sameDoubt: 2 }))).toBe('2 have this doubt too');
    expect(rowNote(q({ sameDoubt: 1, iHaveIt: true }))).toBe('You have this doubt too');
    expect(rowNote(q({ sameDoubt: 3, iHaveIt: true }))).toBe('You and 2 more have this doubt');
    expect(rowNote(q({ answers: 1, helped: 3, sameDoubt: 2 }))).toBe('Helped 3');
  });
  it('takes the widest name from the data, never a built-in one', () => {
    expect(reachOptions('XYZ')[2].label).toBe('All XYZ');
    expect(reachOptions(null)[2].label).toBe('Your syllabus');
  });
  it('just now, not "0 seconds ago"', () => {
    expect(whenOf('2026-12-30T00:00:00Z', Date.parse('2026-12-30T00:00:30Z'))).toBe('just now');
  });
});

describe('the top card', () => {
  it('own list first, then waiting ones, each once, never your own or a held one', () => {
    const got = helpable([q({ id: '1', why: 'asked' })], [q({ id: '1' }), q({ id: '2' }), q({ id: '3', mine: true }), q({ id: '4', held: true })]);
    expect(got.map((x) => x.id)).toEqual(['1', '2']);
    expect(got[0].why).toBe('asked');
  });
  it('says an earlier answer helped only when the server said so, and never claims a strength', () => {
    expect(heroWords(q({ why: 'answered', nodeId: 'cn-m2' })).reason).toBe('Your answer on CN Module 2 helped someone before. Nobody has answered Nikhil yet.');
    expect(heroWords(q({ why: 'answered' })).reason).toBe('Your answer helped someone before. Nobody has answered Nikhil yet.');
    expect(heroWords(q({ nodeId: 'cn-m2' })).reason).toBe('Nobody has answered Nikhil yet.');
    expect(heroWords(q({ why: 'asked', answers: 1 })).reason).toBe('Nikhil asked you by name. No answer has helped yet.');
  });
});

it('ranks checked, then helped, then oldest, and the question follows its best answer', () => {
  const list = [a({ id: 'new', at: '2026-12-30T02:00:00Z', helped: 2 }), a({ id: 'old', helped: 2 }), a({ id: 'top', checked: true })];
  expect(rankAnswers(list).map((x) => x.id)).toEqual(['top', 'old', 'new']);
  expect(withAnswers(q(), list).question).toMatchObject({ answers: 3, checked: true, helped: 0 });
  expect(withAnswers(q({ answers: 1, helped: 4 }), []).question).toMatchObject({ answers: 0, helped: 0 });
});

it('reads past the server page of 100, but "helped" is one page', async () => {
  const rows = Array.from({ length: 130 }, (_, i) => q({ id: `${i}`, at: new Date(1e12 - i * 1000).toISOString() }));
  const list = vi.fn(async (o: { limit?: number; before?: string } = {}) => rows.filter((r) => !o.before || r.at < o.before).slice(0, o.limit));
  const api = { list } as unknown as QuestionsApi;
  expect((await readQuestions(api, {}, 120)).length).toBe(120);
  expect((await readQuestions(api, {}, 200)).length).toBe(130);
  list.mockClear();
  await readQuestions(api, { sort: 'helped' }, 150);
  expect(list).toHaveBeenCalledTimes(1);
});

describe('a change shown before the server answers', () => {
  it('stays when it went through, and is taken back with the reason when refused', async () => {
    let n = 4;
    const busy = new Set<string>();
    const go = (send: () => Promise<unknown>) => attempt(busy, 'a', () => { n++; }, () => { n--; }, send);
    expect(await go(async () => {})).toBeNull();
    expect(n).toBe(5);
    expect(await go(() => Promise.reject(new Error('Not yours to change.')))).toEqual(expect.any(String));
    expect(n).toBe(5);
    expect(busy.size).toBe(0);
  });
  it('a double tap sends once', async () => {
    const busy = new Set<string>();
    const send = vi.fn(async () => {});
    const first = attempt(busy, 'a', () => {}, () => {}, send);
    expect(await attempt(busy, 'a', () => {}, () => {}, send)).toBeUndefined();
    await first;
    expect(send).toHaveBeenCalledTimes(1);
  });
});
