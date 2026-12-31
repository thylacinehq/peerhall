import type { ID } from '../types';

/**
 * Class questions. A question lives once, on its module; Class, All questions, the Subject margin and "Asked you" on
 * Home all read it from here (docs/FLOW-LOG.md). Never made from private chats.
 */
export type QuestionReach = 'class' | 'college' | 'syllabus';

export interface ClassQuestion {
  id: ID;
  title: string;
  body?: string;
  subjectId?: ID;
  /** The module or topic it sits on. */
  nodeId?: ID;
  /** Absent when the asker is outside this person's class, or their account is gone: say "a student". */
  askedBy?: { id: ID; name: string };
  mine: boolean;
  at: string;
  reach: QuestionReach;
  answers: number;
  /** How many others have the same doubt, and whether this person said so. */
  sameDoubt: number;
  iHaveIt: boolean;
  /** Votes on the best answer from accounts old enough to count. */
  helped: number;
  /** A verified teacher checked the best answer. */
  checked: boolean;
  /** Only this person sees it for now: the academic-only check is holding it. Absent once it is out. */
  held?: true;
  /**
   * Only on rows from forMe(), and only ever told to this person. 'asked': picked by name. 'answered': nobody answered for a
   * day, and this person's answer to another question in the same module helped someone.
   */
  why?: 'asked' | 'answered';
}

export interface QuestionAnswer {
  id: ID;
  body: string;
  /** Absent on the same terms as askedBy. */
  by?: { id: ID; name: string; teacher: boolean };
  mine: boolean;
  at: string;
  helped: number;
  helpedMe: boolean;
  checked: boolean;
  /** A page it points at. */
  file?: { id: ID; page?: number; title: string };
  /** Only this person sees it for now, as on ClassQuestion. */
  held?: true;
}

export interface QuestionsApi {
  /**
   * Newest first within the filter. `needs`: no answer yet. `reach` picks the circle: 'class' (the default) is every
   * question asked in this class, 'college' and 'syllabus' the ones opened that far. `before` is the last row's `at`,
   * for the next page of 'new'; 'helped' is one page, so raise `limit` (100 at most, 50 when absent).
   */
  list(q?: { reach?: QuestionReach; subjectId?: ID; nodeId?: ID; needs?: boolean; sort?: 'new' | 'helped'; limit?: number; before?: string }): Promise<ClassQuestion[]>;
  /** Counts for the chips and the Class sidebar. */
  counts(q?: { reach?: QuestionReach }): Promise<{ all: number; needs: number }>;
  /** The question and its answers, best first: checked by a teacher, then most helped, then oldest. */
  get(id: ID): Promise<{ question: ClassQuestion; answers: QuestionAnswer[] } | null>;
  /** Questions this person was picked for, or could answer. Why they were picked is shown to nobody else. */
  forMe(): Promise<ClassQuestion[]>;
  ask(q: { title: string; body?: string; subjectId?: ID; nodeId?: ID; reach?: QuestionReach; askUserId?: ID }): Promise<ClassQuestion>;
  answer(questionId: ID, a: { body: string; fileId?: ID; page?: number }): Promise<QuestionAnswer>;
  sameDoubt(questionId: ID, on: boolean): Promise<void>;
  helped(answerId: ID, on: boolean): Promise<void>;
  /** Only a verified teacher; the server refuses anyone else. */
  check(answerId: ID, on: boolean): Promise<void>;
  removeQuestion(id: ID): Promise<void>;
  removeAnswer(id: ID): Promise<void>;
  report(target: { questionId?: ID; answerId?: ID }, reason: string): Promise<void>;
}
