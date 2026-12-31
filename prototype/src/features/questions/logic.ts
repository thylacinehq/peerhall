/**
 * The words and small decisions of class questions, kept pure so tests can pin them. No college, country or syllabus
 * is named here: those come from the data.
 */
import type { ClassQuestion, QuestionAnswer, QuestionReach } from '../../data/api/questions-types';
import { nodePath, nodesById } from '../../data/store';
import type { ID, KNode } from '../../data/types';
import { plural } from '../../ui/plural';
import { formatDistanceToNowStrict } from '../../ui/datefmt';

export const TITLE_MIN = 5;
export const TITLE_MAX = 200;
export const BODY_MAX = 4000;

/** First name, or the full name when it starts with a title ("Prof. Rao"). */
export const firstOf = (name: string) => (/^(Prof|Dr)\.?\s/.test(name) ? name : name.split(/\s+/)[0]);
/** "Your question", "Arjun", or "A student" when the asker is not in this person's class. */
export const askerOf = (q: ClassQuestion) => (q.mine ? 'Your question' : q.askedBy ? firstOf(q.askedBy.name) : 'A student');

/** "40 minutes ago", and "just now" for the first minute. */
export const whenOf = (iso: string, now = Date.now()) => (now - Date.parse(iso) < 60_000 ? 'just now' : `${formatDistanceToNowStrict(new Date(iso))} ago`);

/** "Module 3", or the module's own name when its code is not a number. */
export const moduleName = (m: Pick<KNode, 'code' | 'name'>) => (/^M\d+$/.test(m.code ?? '') ? `Module ${m.code!.slice(1)}` : m.name);

/** The subject and module a question sits on. A node the syllabus does not know leaves its part out. */
export function placeOf(q: Pick<ClassQuestion, 'nodeId' | 'subjectId'>): { subject?: KNode; module?: KNode; code: string } {
  const path = nodePath(q.nodeId);
  const subject = path.find((n) => n.kind === 'subject') ?? (q.subjectId ? nodesById.get(q.subjectId) : undefined);
  const module = path.find((n) => n.kind === 'module');
  return { subject, module, code: [subject?.code, module?.code].filter(Boolean).join(' ') };
}

/** What the right side of a row says. A question with no answer shows who shares it; an answered one shows its best answer. */
export function rowNote(q: ClassQuestion): string {
  if (q.held) return '';
  if (q.answers > 0) return q.helped > 0 ? `Helped ${q.helped}` : '';
  if (q.iHaveIt) return q.sameDoubt > 1 ? `You and ${q.sameDoubt - 1} more have this doubt` : 'You have this doubt too';
  return q.sameDoubt > 0 ? `${q.sameDoubt} ${q.sameDoubt === 1 ? 'has' : 'have'} this doubt too` : '';
}

export const answersLine = (n: number) => (n ? plural(n, 'answer') : 'No answer yet');

/** Who a question was asked to, for "asked your class, 2 days ago". */
export const reachWhere = (r: QuestionReach, board: string | null) =>
  r === 'class' ? 'your class' : r === 'college' ? 'your college' : board ? `all ${board}` : 'everyone on your syllabus';

/** The reach switch. The widest circle carries the syllabus's own name, which can be missing. */
export const reachOptions = (board: string | null): { id: QuestionReach; label: string }[] => [
  { id: 'class', label: 'Your class' },
  { id: 'college', label: 'Your college' },
  { id: 'syllabus', label: board ? `All ${board}` : 'Your syllabus' },
];

/** What asking this wide means, said before it is sent. */
export const reachHint = (r: QuestionReach) =>
  r === 'class' ? 'Only your class sees it.' : `Students outside your class see it ${r === 'college' ? 'in your college' : 'in every college on your syllabus'}, without your name.`;

/** Questions this person can help with, first the ones picked for them, then what still waits for an answer. */
export function helpable(forMe: ClassQuestion[], waiting: ClassQuestion[]): ClassQuestion[] {
  const seen = new Set<ID>();
  return [...forMe, ...waiting.filter((q) => !q.mine && !q.held && q.answers === 0)].filter((q) => !seen.has(q.id) && !!seen.add(q.id));
}

/** Why the top card shows this one. Said only to the person themselves, and only from their own row. */
export function heroWords(q: ClassQuestion): { eyebrow: string; reason: string } {
  const who = q.askedBy ? firstOf(q.askedBy.name) : undefined;
  const nobody = q.answers === 0;
  if (q.why === 'answered') {
    const { subject, module } = placeOf(q);
    const where = [subject?.code, module && moduleName(module)].filter(Boolean).join(' ');
    return { eyebrow: 'You can help with this', reason: `Your answer ${where ? `on ${where} ` : ''}helped someone before. ${nobody ? `Nobody has answered ${who ?? 'this'} yet` : 'This one still needs help'}.` };
  }
  if (q.why === 'asked') return { eyebrow: 'Asked you', reason: `${who ?? 'A classmate'} asked you by name${nobody ? ', and nobody has answered yet' : '. No answer has helped yet'}.` };
  return { eyebrow: 'Needs an answer', reason: `Nobody has answered ${who ?? 'this'} yet.` };
}

/** Best first, the server's own order: checked by a teacher, then most helped, then oldest. */
export const rankAnswers = (a: QuestionAnswer[]) =>
  [...a].sort((x, y) => Number(y.checked) - Number(x.checked) || y.helped - x.helped || x.at.localeCompare(y.at));

/** The question's own line follows its best answer. */
export function withAnswers(q: ClassQuestion, answers: QuestionAnswer[]): { question: ClassQuestion; answers: QuestionAnswer[] } {
  const best = rankAnswers(answers)[0];
  return { question: { ...q, answers: answers.length, helped: best?.helped ?? 0, checked: !!best?.checked }, answers };
}
