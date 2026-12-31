import { describe, expect, it } from 'vitest';
import { reasonFor, refusal } from '../questions-screen';
import CASES from '../../../../../supabase/tests/question-screen-cases.json?raw';
import { createSupabaseQuestions, NOT_ON } from '../supabase-questions';
import { createSupabaseApi } from '../supabase';
import { EXPORT_TABLES } from '../export-data';
import { fakeClient } from './fake-client';

const row = {
  id: 'q1', title: 'Why?', body: null, subject_id: 's1', node_id: null, asked_by: { id: 'u2', name: 'Asha', teacher: false }, mine: false,
  at: '2026-12-30T10:00:00.123456+00:00', reach: 'class', answers: 1, same_doubt: 2, i_have_it: true, helped: 3, checked: false, held: false,
};
const ans = { id: 'a1', body: 'So.', by: null, mine: false, at: row.at, helped: 3, helped_me: false, checked: true, held: false, file: { id: 'f1', title: 'Notes', page: null } };

function make(rpc: (fn: string, args: unknown) => { data: unknown; error: { message: string; code?: string } | null }, codes: string[] = []) {
  const f = fakeClient({}, { rpc });
  return { ...f, q: createSupabaseQuestions(f.client, async () => ({ classId: 'c1' }), async () => codes) };
}
const ok = (data: unknown) => () => ({ data, error: null });
const err = (code: string, message = 'raw') => () => ({ data: null, error: { code, message } });

describe('supabase questions', () => {
  it('lists with the class and every filter, and maps a row', async () => {
    const { q, rpcCalls } = make(ok([row]));
    expect(await q.list({ reach: 'college', subjectId: 's1', needs: true, sort: 'helped', limit: 5, before: row.at })).toEqual([
      { id: 'q1', title: 'Why?', subjectId: 's1', askedBy: { id: 'u2', name: 'Asha' }, mine: false, at: row.at, reach: 'class', answers: 1, sameDoubt: 2, iHaveIt: true, helped: 3, checked: false },
    ]);
    expect(rpcCalls[0]).toEqual({ fn: 'list_questions', args: { p_class: 'c1', p_reach: 'college', p_subject: 's1', p_node: null, p_needs: true, p_sort: 'helped', p_limit: 5, p_before: row.at } });
  });

  it('reads one question, or null', async () => {
    const got = await make(ok({ question: { ...row, held: true }, answers: [ans] })).q.get('q1');
    expect(got!.question.held).toBe(true);
    expect(got!.answers).toEqual([{ id: 'a1', body: 'So.', mine: false, at: row.at, helped: 3, helpedMe: false, checked: true, file: { id: 'f1', title: 'Notes' } }]);
    expect(await make(ok(null)).q.get('q1')).toBeNull();
  });

  it('forMe carries why, and asks about nobody', async () => {
    const { q, rpcCalls } = make(ok([{ ...row, why: 'answered' }]));
    expect((await q.forMe())[0].why).toBe('answered');
    expect(rpcCalls[0].args).toBeUndefined();
  });

  it('refuses a clear hit before it leaves the browser, and shows the server\'s refusal in the same words', async () => {
    const { q, rpcCalls } = make(ok({ blocked: 'link' }));
    await expect(q.ask({ title: 'Text me on 98470 12345' })).rejects.toThrow('Questions stay academic. Contact details are not allowed.');
    expect(rpcCalls).toEqual([]);
    await expect(q.ask({ title: 'A fine question' })).rejects.toThrow('Links are not allowed in questions and answers.');
    await expect(q.answer('q1', { body: 'A fine answer' })).rejects.toThrow(/Links are not allowed/);
  });

  it('agrees with the server on the shared table: a refusal is the same, a hold is left to the server', () => {
    const cases = JSON.parse(CASES) as { text: string; expect: string; codes?: string[] }[];
    const want = (e: string) => (e === 'ok' || e === 'hold' ? undefined : reasonFor(e));
    expect(cases.map((c) => [c.text, refusal(c.text, c.codes)])).toEqual(cases.map((c) => [c.text, want(c.expect)]));
  });

  it('is not "the same thing over and over" when a question lists many addresses', () => {
    expect(refusal(Array.from({ length: 12 }, (_, i) => `192.168.100.${i}`).join(' '))).toBeUndefined();
  });

  it('sends an answer with its page only when there is a file', async () => {
    const { q, rpcCalls } = make(ok(ans));
    await q.answer('q1', { body: 'So.', page: 3 });
    await q.answer('q1', { body: 'So.', fileId: 'f1', page: 3 });
    expect(rpcCalls.map((c) => c.args)).toEqual([
      { p_question: 'q1', p_body: 'So.', p_file: null, p_page: null },
      { p_question: 'q1', p_body: 'So.', p_file: 'f1', p_page: 3 },
    ]);
  });

  it('says the refusals in plain words', async () => {
    await expect(make(err('PH223')).q.check('a1', true)).rejects.toThrow('Only a verified teacher can check an answer.');
    await expect(make(err('PH222')).q.helped('a1', true)).rejects.toThrow(/your own answer/);
    await expect(make(err('PH220')).q.answer('q1', { body: 'Here.', fileId: 'f1' })).rejects.toThrow(/can open that file/);
    await expect(make(err('54000')).q.sameDoubt('q1', true)).rejects.toThrow(/Try again later/);
    await expect(make(err('XX000', 'down')).q.list()).rejects.toThrow('down');
  });

  it('a server without the migration has no questions, and says so on a write', async () => {
    const { q } = make(err('PGRST202'));
    expect(await q.list()).toEqual([]);
    expect(await q.counts()).toEqual({ all: 0, needs: 0 });
    expect(await q.get('q1')).toBeNull();
    expect(await q.forMe()).toEqual([]);
    await expect(q.ask({ title: 'A fine question' })).rejects.toThrow(NOT_ON);
    await expect(q.report({ questionId: 'q1' }, 'spam')).rejects.toThrow(NOT_ON);
  });

  it('is on the supabase api, and in the data export', async () => {
    const { client, rpcCalls } = fakeClient({}, { rpc: () => ({ data: [], error: null }) });
    expect(await createSupabaseApi(client).questions!.forMe()).toEqual([]);
    expect(rpcCalls.map((c) => c.fn)).toEqual(['questions_for_me']);
    const tables = EXPORT_TABLES.map(([t]) => t);
    for (const t of ['class_questions', 'question_answers', 'question_same_doubt', 'question_helped', 'question_checks', 'question_picks', 'question_reports']) expect(tables).toContain(t);
  });
});
