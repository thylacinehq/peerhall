/**
 * Demo class questions: fourteen of the class's own, and a few from other classes. What this person asks, answers and
 * votes on is kept on the device, so a reload shows it again. Same rules as the server
 * (supabase/migrations/20261230000100_class_questions.sql): no vote on your own answer, only a teacher checks, the
 * academic-only screen, and nobody is told why someone else was picked.
 */
import * as seed from '../seed';
import { askedYou } from '../seed-student';
import { files as seedFiles } from '../seed-notes';
import { peopleById } from '../store';
import type { ID } from '../types';
import { refusal } from './questions-screen';
import type { ClassQuestion, QuestionAnswer, QuestionReach, QuestionsApi } from './questions-types';

export const QUESTIONS_KEY = 'peerhall-questions';
/** An unanswered question waits this long before it is offered to people whose answers helped in its module. */
export const WAIT_MS = 24 * 3_600_000;
export const TITLE_MAX = 200;
export const BODY_MAX = 4000;
const LIST_MAX = 100;

const ME = seed.ME;
const MIN = 60_000;
const H = 60 * MIN;
const D = 24 * H;

interface Answer { id: ID; by: ID; body: string; at: string; helped: number; checked?: boolean; file?: { id: ID; page?: number } }
interface Question {
  id: ID; by: ID; nodeId?: ID; subjectId?: ID; title: string; body?: string; at: string; reach: QuestionReach; same: number;
  /** Who the asker picked by name. */
  asked?: ID;
  answers: Answer[];
}
/** What this person did, as kept on the device. */
interface Mine { asked: Question[]; answers: (Answer & { q: ID })[]; same: ID[]; helped: ID[]; removed: ID[] }

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const subjectOf = (nodeId?: ID) => {
  const n = seed.nodes.find((x) => x.id === nodeId);
  return n?.kind === 'subject' ? n.id : n?.parentId ?? undefined;
};

let an = 0;
const ans = (by: ID, agoMs: number, helped: number, body: string, o: Partial<Answer> = {}): Answer => ({ id: `qa-${++an}`, by, body, at: ago(agoMs), helped, ...o });
const q = (id: ID, by: ID, nodeId: ID, agoMs: number, same: number, title: string, answers: Answer[] = [], o: Partial<Question> = {}): Question => ({
  id, by, nodeId, title, at: ago(agoMs), reach: 'class', same, answers, ...o,
});

function seedQuestions(): Question[] {
  an = 0;
  /** The two on Home, asked of this person by name. Each has one answer that has not helped anyone yet. */
  const asked = (id: string, answer: Answer): Question[] =>
    askedYou.filter((a) => a.id === id).map((a) => {
      // The seed gives a time today, which may still be ahead: then it was yesterday. The answer came halfway since.
      const t = Date.parse(a.at);
      const asked = t < Date.now() ? t : t - D;
      return { id: a.id, by: a.fromId, nodeId: a.nodeId, title: a.text, at: new Date(asked).toISOString(), reach: 'class', same: 1, asked: ME, answers: [{ ...answer, at: ago((Date.now() - asked) / 2) }] };
    });
  return [
    // Nobody has answered these three.
    q('q-subnet', 'u-nikhil', 'cn-m2', 40 * MIN, 0, 'Why does a /26 subnet have 64 addresses?', [], { asked: ME }),
    q('q-kernel', 'u-sneha', 'ml-m3', 2 * H, 2, 'Why does the kernel trick avoid computing the mapping itself?'),
    q('q-knapsack', ME, 'daa-m3', D, 1, 'Does 0/1 knapsack need the full table in the exam?'),

    q('q-pivot', 'u-rahul', 'daa-m2', 6 * H, 0, 'How do I choose the pivot in quicksort for the worst case?', [
      ans('u-fathima', 5 * H, 3, 'To show the worst case, pick the first element and give it a sorted list. Every split is then 0 and n minus 1, so the work adds up to n squared.'),
    ]),
    q('q-dijkstra', 'u-arjun', 'daa-m3', 2 * D, 3, 'Why does Dijkstra fail with a negative edge?', [
      ans('u-fathima', 2 * D - 2 * H, 12, 'Dijkstra finalises the closest unvisited vertex and never revisits it. That is safe only when no later path can be shorter, so one negative edge can make a finished answer wrong.', { checked: true, file: { id: 'r-daa-greedy', page: 4 } }),
      ans('u-nikhil', 2 * D - 5 * H, 4, 'Use Bellman-Ford when an edge can be negative. It relaxes every edge V minus 1 times.'),
    ], { body: 'The algorithm still finishes, so what goes wrong?', reach: 'college' }),
    ...asked('ay1', ans('u-sneha', 0, 0, 'Because the saving repeats at every level of the recursion, I think. I am not sure how to show it.')),
    ...asked('ay2', ans('u-rahul', 0, 0, 'Our book says TLS does part of that job, but I could not find a page for it.')),
    q('q-aloha', 'u-sneha', 'cn-m3', 3 * D, 2, 'Why is slotted ALOHA twice as good as pure ALOHA?', [
      ans('u-arjun', 3 * D - 3 * H, 6, 'In pure ALOHA a frame can clash with one sent just before or just after it, so the risky time is two frames long. Slots cut that to one frame, so the best use goes from about 18% to 37%.'),
    ]),
    q('q-gbn', 'u-fathima', 'cn-m2', 4 * D, 1, 'Can the window in Go-back-N be as large as the sequence numbers?', [
      ans('u-nikhil', 4 * D - H, 5, 'No, it must be one less. If every acknowledgement is lost, the receiver cannot tell the old frames from the new ones.'),
    ], { reach: 'syllabus' }),
    q('q-bayes', 'u-arjun', 'ml-m2', 5 * D, 0, 'What do I do when a word never appears in training for Naive Bayes?', [
      ans('u-sneha', 5 * D - 4 * H, 7, 'Add one to every count (Laplace smoothing). Without it one zero makes the whole product zero.'),
    ]),
    q('q-astar', 'u-rahul', 'ai-m2', 6 * D, 1, 'Is A* still correct if the heuristic guesses too high?', [
      ans('u-fathima', 6 * D - 2 * H, 4, 'It still finds a path, but it may not be the cheapest one. The guess must never be more than the real cost.'),
      ans('u-arjun', 6 * D - 6 * H, 1, 'If the guess is always 0 it becomes uniform cost search, which is correct but slow.'),
    ]),
    q('q-chain', 'u-nikhil', 'ai-m3', 8 * D, 0, 'When should I use backward chaining and not forward?', [
      ans(ME, 8 * D - 3 * H, 3, 'Backward when you have one goal to prove, because it only looks at rules that lead to it. Forward when new facts keep coming in.'),
    ]),
    q('q-spi', 'u-fathima', 'mc-m3', 9 * D, 0, 'Why does SPI need more wires than I2C?', [
      ans('u-rahul', 9 * D - 5 * H, 2, 'SPI has separate lines for each direction and one select line per device. I2C puts an address in the message, so two wires are enough.'),
    ]),
    q('q-timer', 'u-sneha', 'mc-m2', 11 * D, 1, 'How do I work out the prescaler for a 1 ms timer interrupt?', [
      ans('u-nikhil', 11 * D - 2 * H, 3, 'Divide the clock by the count rate you want. With a 16 MHz clock, a prescaler of 16 gives one count each microsecond, then set the reload value to 999.'),
    ]),

    // Other classes, opened to the college or to everyone on the syllabus.
    q('q-w1', 'x-pce-1', 'daa-m4', 7 * H, 4, 'How do I prove a problem is NP-complete in ten marks?', [
      ans('x-pce-2', 5 * H, 8, 'Show it is in NP first. Then reduce a known NP-complete problem to it and say why the reduction takes polynomial time.'),
    ], { reach: 'college' }),
    q('q-w2', 'u-ameen', 'cn-m2', D + 3 * H, 6, 'Why does TCP slow start grow so fast if it is called slow?', [
      ans('u-sanjay', D, 15, 'It starts from one segment, which is slow next to sending a full window at once. After that it doubles every round trip until it reaches the threshold.', { checked: true }),
    ], { reach: 'syllabus' }),
    q('q-w3', 'u-devika', 'ml-m4', 2 * D + 4 * H, 3, 'How do I pick k in k-means without guessing?', [], { reach: 'syllabus' }),
  ];
}

const EMPTY: Mine = { asked: [], answers: [], same: [], helped: [], removed: [] };

export interface StoreLike { getItem(k: string): string | null; setItem(k: string, v: string): void }

function deviceStore(): StoreLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Refuses what the chat screen blocks, in the words of questions-screen. A borderline text goes out: the demo has no moderators. */
function screened(text: string) {
  const no = refusal(text, seed.nodes.filter((n) => n.kind === 'subject').map((n) => n.code ?? ''));
  if (no) throw new Error(no);
}

export function createDemoQuestions(store: StoreLike | null = deviceStore()): QuestionsApi {
  const seeds = seedQuestions();
  let mine: Mine = { ...EMPTY };
  try {
    const raw = JSON.parse(store?.getItem(QUESTIONS_KEY) ?? 'null') as Partial<Mine> | null;
    const list = <K extends keyof Mine>(k: K) => (Array.isArray(raw?.[k]) ? raw[k] : EMPTY[k]) as Mine[K];
    mine = { asked: list('asked'), answers: list('answers'), same: list('same'), helped: list('helped'), removed: list('removed') };
  } catch {
    /* unreadable: start from the seed */
  }
  const change = (next: Partial<Mine>) => {
    mine = { ...mine, ...next };
    try {
      store?.setItem(QUESTIONS_KEY, JSON.stringify(mine));
    } catch {
      /* full or private: it still works for this visit */
    }
  };
  const newId = (p: string) => `${p}-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;

  const all = (): Question[] =>
    [...mine.asked, ...seeds]
      .filter((x) => !mine.removed.includes(x.id))
      .map((x) => ({ ...x, answers: [...x.answers, ...mine.answers.filter((a) => a.q === x.id)].filter((a) => !mine.removed.includes(a.id)) }));
  const find = (id: ID) => {
    const hit = all().find((x) => x.id === id);
    if (!hit) throw new Error('That question is not here any more.');
    return hit;
  };
  const findAnswer = (id: ID) => {
    const hit = all().flatMap((x) => x.answers).find((a) => a.id === id);
    if (!hit) throw new Error('That answer is not here any more.');
    return hit;
  };
  const cohort = peopleById.get(ME)?.cohort;
  const inClass = (id: ID) => !!cohort && peopleById.get(id)?.cohort === cohort && peopleById.get(id)?.institutionId === peopleById.get(ME)?.institutionId;
  const votes = (a: Answer) => a.helped + (mine.helped.includes(a.id) ? 1 : 0);
  /** Checked by a teacher, then most helped, then oldest. */
  const ranked = (x: Question) => [...x.answers].sort((a, b) => Number(!!b.checked) - Number(!!a.checked) || votes(b) - votes(a) || a.at.localeCompare(b.at));
  /** A name only for this person's own class, as everywhere else in the app. */
  const named = (id: ID) => (inClass(id) ? { id, name: peopleById.get(id)!.name } : undefined);

  const toQuestion = (x: Question): ClassQuestion => {
    const best = ranked(x)[0];
    const iHaveIt = mine.same.includes(x.id);
    const askedBy = named(x.by);
    return {
      id: x.id, title: x.title, ...(x.body ? { body: x.body } : {}), subjectId: x.subjectId ?? subjectOf(x.nodeId), ...(x.nodeId ? { nodeId: x.nodeId } : {}),
      ...(askedBy ? { askedBy } : {}), mine: x.by === ME, at: x.at, reach: x.reach, answers: x.answers.length, sameDoubt: x.same + (iHaveIt ? 1 : 0), iHaveIt,
      helped: best ? votes(best) : 0, checked: !!best?.checked,
    };
  };
  const toAnswer = (a: Answer): QuestionAnswer => {
    const by = named(a.by);
    const file = a.file && seedFiles.find((f) => f.id === a.file!.id);
    return {
      id: a.id, body: a.body, ...(by ? { by: { ...by, teacher: peopleById.get(a.by)?.role === 'faculty' } } : {}), mine: a.by === ME, at: a.at,
      helped: votes(a), helpedMe: mine.helped.includes(a.id), checked: !!a.checked,
      ...(file ? { file: { id: file.id, title: file.title, ...(a.file?.page ? { page: a.file.page } : {}) } } : {}),
    };
  };
  const circle = (reach: QuestionReach = 'class') =>
    all().filter((x) => (reach === 'class' ? inClass(x.by) : reach === 'college' ? x.reach !== 'class' && (inClass(x.by) || x.by.startsWith('x-pce')) : x.reach === 'syllabus'));
  const newest = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);

  return {
    async list(o = {}) {
      const rows = circle(o.reach)
        .filter((x) => (!o.nodeId || x.nodeId === o.nodeId) && (!o.subjectId || (x.subjectId ?? subjectOf(x.nodeId)) === o.subjectId) && (!o.needs || !x.answers.length))
        .sort(newest)
        .map(toQuestion);
      if (o.sort === 'helped') rows.sort((a, b) => b.helped - a.helped || newest(a, b));
      const from = o.before && o.sort !== 'helped' ? rows.filter((x) => x.at < o.before!) : rows;
      return from.slice(0, Math.min(LIST_MAX, Math.max(1, o.limit ?? 50)));
    },
    async counts(o = {}) {
      const rows = circle(o.reach);
      return { all: rows.length, needs: rows.filter((x) => !x.answers.length).length };
    },
    async get(id) {
      const hit = all().find((x) => x.id === id);
      return hit ? { question: toQuestion(hit), answers: ranked(hit).map(toAnswer) } : null;
    },
    async forMe() {
      const module = (id?: ID) => { const n = seed.nodes.find((x) => x.id === id); return n?.kind === 'subject' ? undefined : n?.id; };
      const helpedIn = new Set(all().filter((x) => x.answers.some((a) => a.by === ME && votes(a) > 0)).map((x) => module(x.nodeId)).filter(Boolean));
      const rows: ClassQuestion[] = [];
      for (const x of all().sort((a, b) => Number(!!a.answers.length) - Number(!!b.answers.length) || newest(a, b))) {
        if (x.by === ME || !inClass(x.by) || x.answers.some((a) => a.by === ME)) continue;
        // Asked by name: it stays until an answer has helped someone. Otherwise only once nobody has answered for a day.
        if (x.asked === ME && !x.answers.some((a) => votes(a) > 0)) rows.push({ ...toQuestion(x), why: 'asked' });
        else if (!x.answers.length && helpedIn.has(module(x.nodeId)) && Date.now() - Date.parse(x.at) >= WAIT_MS) rows.push({ ...toQuestion(x), why: 'answered' });
      }
      return rows;
    },
    async ask(o) {
      const title = o.title.trim();
      const body = o.body?.trim();
      if (title.length < 5) throw new Error('Write the question in a few words first.');
      if (title.length > TITLE_MAX) throw new Error(`Keep the question under ${TITLE_MAX} characters. Put the rest in the details.`);
      if (body && body.length > BODY_MAX) throw new Error(`Keep the details under ${BODY_MAX} characters.`);
      if (o.askUserId && (o.askUserId === ME || !inClass(o.askUserId))) throw new Error('You can ask someone in your class by name.');
      screened(`${title}\n${body ?? ''}`);
      const x: Question = {
        id: newId('q'), by: ME, title, ...(body ? { body } : {}), nodeId: o.nodeId, subjectId: o.subjectId ?? subjectOf(o.nodeId), at: ago(0), reach: o.reach ?? 'class', same: 0,
        ...(o.askUserId ? { asked: o.askUserId } : {}), answers: [],
      };
      change({ asked: [x, ...mine.asked] });
      return toQuestion(x);
    },
    async answer(questionId, o) {
      find(questionId);
      const body = o.body.trim();
      if (!body) throw new Error('Write an answer first.');
      if (body.length > BODY_MAX) throw new Error(`Keep the answer under ${BODY_MAX} characters.`);
      if (o.fileId && !seedFiles.some((f) => f.id === o.fileId)) throw new Error('That file is not one this question\'s readers can open.');
      screened(body);
      const a = { id: newId('qa'), q: questionId, by: ME, body, at: ago(0), helped: 0, ...(o.fileId ? { file: { id: o.fileId, page: o.page } } : {}) };
      change({ answers: [...mine.answers, a] });
      return toAnswer(a);
    },
    async sameDoubt(id, on) {
      if (find(id).by === ME) throw new Error('This is your own question.');
      change({ same: on ? [...new Set([...mine.same, id])] : mine.same.filter((x) => x !== id) });
    },
    async helped(id, on) {
      if (findAnswer(id).by === ME) throw new Error('You cannot vote for your own answer.');
      change({ helped: on ? [...new Set([...mine.helped, id])] : mine.helped.filter((x) => x !== id) });
    },
    async check() {
      // The demo's student is not a teacher.
      throw new Error('Only a verified teacher can check an answer.');
    },
    async removeQuestion(id) {
      if (find(id).by !== ME) throw new Error('You can remove only your own question.');
      change({ removed: [...mine.removed, id] });
    },
    async removeAnswer(id) {
      if (findAnswer(id).by !== ME) throw new Error('You can remove only your own answer.');
      change({ removed: [...mine.removed, id] });
    },
    async report(target, reason) {
      // No moderators in the demo: the report is thanked for and goes nowhere.
      if (target.questionId) find(target.questionId);
      else if (target.answerId) findAnswer(target.answerId);
      else throw new Error('Pick what to report.');
      if (!reason.trim()) throw new Error('Say what is wrong with it.');
    },
  };
}

export const demoQuestions = createDemoQuestions();
