import type { SupabaseClient } from '@supabase/supabase-js';
import type { ClassQuestion, QuestionAnswer, QuestionReach, QuestionsApi } from './questions-types';
import { reasonFor, refusal } from './questions-screen';

/**
 * Class questions against supabase/migrations/20261230000100_class_questions.sql. Every read and write is a function
 * there, which checks who may see what; the tables themselves answer a person only their own rows. On a server without
 * that migration the reads are empty and a write says questions are not switched on.
 */
interface PersonJson { id: string; name: string; teacher: boolean }
interface QuestionJson {
  id: string; title: string; body: string | null; subject_id: string | null; node_id: string | null; asked_by: PersonJson | null; mine: boolean;
  at: string; reach: QuestionReach; answers: number; same_doubt: number; i_have_it: boolean; helped: number; checked: boolean; held: boolean; why?: 'asked' | 'answered';
}
interface AnswerJson {
  id: string; body: string; by: PersonJson | null; mine: boolean; at: string; helped: number; helped_me: boolean; checked: boolean; held: boolean;
  file: { id: string; title: string; page: number | null } | null;
}

export const NOT_ON = 'Questions are not switched on yet. Try again later.';
const PLAIN: Record<string, string> = {
  PH203: 'Posting is paused for a day after repeated messages that were not allowed.',
  PH220: 'Not everyone who reads this question can open that file. Pick one shared with them.',
  PH221: 'This is your own question.',
  PH222: 'You cannot do this on your own answer.',
  PH223: 'Only a verified teacher can check an answer.',
  '54000': 'You have done that a lot in a short time. Try again later.',
  P0002: 'This is not here any more.',
};

type Answer = { data: unknown; error: { message: string; code?: string; status?: number } | null };
const missing = (e: Answer['error']) => e?.code === 'PGRST202' || e?.code === '42883';
const fail = (e: NonNullable<Answer['error']>): never => {
  throw Object.assign(new Error(missing(e) ? NOT_ON : PLAIN[e.code ?? ''] ?? e.message), { code: e.code });
};
/** A read. A server without the function has no questions yet. */
const read = <T>(r: Answer, none: T): T => (r.error ? (missing(r.error) ? none : fail(r.error)) : ((r.data as T | null) ?? none));
/** A write that answers with the row, or with why the academic-only check refused it. */
const posted = <T>(r: Answer): T => {
  if (r.error) return fail(r.error);
  const no = (r.data as { blocked?: string } | null)?.blocked;
  if (no) throw new Error(reasonFor(no));
  return r.data as T;
};
const done = (r: Answer) => {
  if (r.error) fail(r.error);
};

export const toQuestion = (q: QuestionJson): ClassQuestion => ({
  id: q.id, title: q.title, ...(q.body ? { body: q.body } : {}), ...(q.subject_id ? { subjectId: q.subject_id } : {}), ...(q.node_id ? { nodeId: q.node_id } : {}),
  ...(q.asked_by ? { askedBy: { id: q.asked_by.id, name: q.asked_by.name } } : {}), mine: q.mine, at: q.at, reach: q.reach, answers: q.answers,
  sameDoubt: q.same_doubt, iHaveIt: q.i_have_it, helped: q.helped, checked: q.checked, ...(q.held ? { held: true as const } : {}), ...(q.why ? { why: q.why } : {}),
});
export const toAnswer = (a: AnswerJson): QuestionAnswer => ({
  id: a.id, body: a.body, ...(a.by ? { by: a.by } : {}), mine: a.mine, at: a.at, helped: a.helped, helpedMe: a.helped_me, checked: a.checked,
  ...(a.file ? { file: { id: a.file.id, title: a.file.title, ...(a.file.page ? { page: a.file.page } : {}) } } : {}), ...(a.held ? { held: true as const } : {}),
});

export function createSupabaseQuestions(client: SupabaseClient, me: () => Promise<{ classId: string }>, subjectCodes: () => Promise<string[]> = async () => []): QuestionsApi {
  /** Refused in the browser first, as chat does, so a clear hit is not a strike. The server checks again. */
  const screen = async (text: string) => {
    const no = refusal(text, await subjectCodes().catch(() => []));
    if (no) throw new Error(no);
  };
  // The sidebar and the page ask for the same numbers together: they share one read. A write here starts a new one.
  const counting = new Map<string, Promise<{ all: number; needs: number }>>();
  return {
    async list(o = {}) {
      const { classId } = await me();
      const rows = read<QuestionJson[]>(await client.rpc('list_questions', {
        p_class: classId, p_reach: o.reach ?? 'class', p_subject: o.subjectId ?? null, p_node: o.nodeId ?? null, p_needs: !!o.needs,
        p_sort: o.sort ?? 'new', p_limit: o.limit ?? 50, p_before: o.before ?? null,
      }), []);
      return rows.map(toQuestion);
    },
    async counts(o = {}) {
      const { classId } = await me();
      const key = `${classId}:${o.reach ?? 'class'}`;
      const have = counting.get(key);
      if (have) return have;
      const answer = (async () => read(await client.rpc('question_counts', { p_class: classId, p_reach: o.reach ?? 'class' }), { all: 0, needs: 0 }))();
      counting.set(key, answer);
      const drop = () => void (counting.get(key) === answer && counting.delete(key));
      answer.then(drop, drop);
      return answer;
    },
    async get(id) {
      const r = read<{ question: QuestionJson; answers: AnswerJson[] } | null>(await client.rpc('get_question', { p_question: id }), null);
      return r && { question: toQuestion(r.question), answers: r.answers.map(toAnswer) };
    },
    async forMe() {
      return read<QuestionJson[]>(await client.rpc('questions_for_me'), []).map(toQuestion);
    },
    async ask(o) {
      const { classId } = await me();
      await screen(`${o.title}\n${o.body ?? ''}`);
      const made = posted<QuestionJson>(await client.rpc('ask_question', {
        p_class: classId, p_title: o.title, p_body: o.body?.trim() || null, p_subject: o.subjectId ?? null, p_node: o.nodeId ?? null,
        p_reach: o.reach ?? 'class', p_ask_user: o.askUserId ?? null,
      }));
      counting.clear();
      return toQuestion(made);
    },
    async answer(questionId, a) {
      await screen(a.body);
      const made = posted<AnswerJson>(await client.rpc('answer_question', { p_question: questionId, p_body: a.body, p_file: a.fileId ?? null, p_page: a.fileId ? a.page ?? null : null }));
      counting.clear();
      return toAnswer(made);
    },
    sameDoubt: async (id, on) => done(await client.rpc('set_same_doubt', { p_question: id, p_on: on })),
    helped: async (id, on) => done(await client.rpc('set_answer_helped', { p_answer: id, p_on: on })),
    check: async (id, on) => done(await client.rpc('check_answer', { p_answer: id, p_on: on })),
    removeQuestion: async (id) => (done(await client.rpc('remove_question', { p_question: id })), counting.clear()),
    removeAnswer: async (id) => (done(await client.rpc('remove_answer', { p_answer: id })), counting.clear()),
    report: async (t, reason) => done(await client.rpc('report_question', { p_question: t.questionId ?? null, p_answer: t.answerId ?? null, p_reason: reason })),
  };
}
