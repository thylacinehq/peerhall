// Where each past question sits on the syllabus: the module the paper names, when it names one, and the topic BM25
// finds for the question's words (the same index and keywords the page placement uses). No AI.
import keywords from '../../scripts/placement/keywords.json';
import { buildIndex, scoreAll, type Keywords } from '../placement/bm25';
import type { Subjects } from '../placement/syllabus';
import type { ParsedQuestion } from './past-paper';

export interface QuestionPlace {
  /** The module's number on the syllabus (1 for "M1"), or null when neither the paper nor the words say. */
  module: number | null;
  /** The topic's name as the syllabus has it, or null. */
  topic: string | null;
}

const ordinal = (code: string) => {
  const n = Number(code.replace(/^M/i, ''));
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function placeQuestions(questions: ParsedQuestion[], subjects: Subjects, subjectId: string, kw: Keywords = keywords): QuestionPlace[] {
  if (!subjects[subjectId]) return questions.map(() => ({ module: null, topic: null }));
  const index = buildIndex(subjects, subjectId, kw);
  const known = new Set(subjects[subjectId].modules.map((m) => ordinal(m.code)));
  return questions.map((q) => {
    const said = q.module !== null && known.has(q.module) ? q.module : null;
    const scores = scoreAll(index, q.body);
    let best = -1;
    for (let i = 0; i < index.N; i++) {
      if (scores[i] <= 0) continue;
      if (said !== null && ordinal(index.cands[i].module) !== said) continue;
      if (best < 0 || scores[i] > scores[best]) best = i;
    }
    if (best < 0) return { module: said, topic: null };
    return { module: said ?? ordinal(index.cands[best].module), topic: index.cands[best].topic };
  });
}
