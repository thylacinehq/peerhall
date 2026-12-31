import { Link } from 'react-router';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import type { ClassQuestion } from '../../data/api/questions-types';
import { nodesById, subjectOf } from '../../data/store';
import { QueryView } from '../../ui/QueryView';
import { ago } from '../../ui/time';
import { useQuestionsRev } from './class-feed';

const SHOWN = 4;

/** Questions nobody has answered first, then the newest others, each once. */
export function unansweredFirst(needs: ClassQuestion[], recent: ClassQuestion[], n: number): ClassQuestion[] {
  const ids = new Set(needs.map((q) => q.id));
  return [...needs, ...recent.filter((q) => q.answers > 0 && !ids.has(q.id))].slice(0, n);
}

/** "DAA M3", or the subject alone when the question names no module. */
export function placeOf(q: Pick<ClassQuestion, 'nodeId' | 'subjectId'>): string {
  const node = q.nodeId ? nodesById.get(q.nodeId) : undefined;
  const subject = node ? subjectOf(node.id) : q.subjectId ? nodesById.get(q.subjectId) : undefined;
  return [subject?.code, node && node.id !== subject?.id ? node.code : ''].filter(Boolean).join(' ');
}

/** The class's questions beside its notices. The page draws this half only when the server has questions. */
export function ClassQuestions() {
  const rev = useQuestionsRev((s) => s.rev);
  const q = useQuery(async () => {
    const [needs, recent] = await Promise.all([api.questions!.list({ reach: 'class', needs: true, limit: SHOWN }), api.questions!.list({ reach: 'class', limit: SHOWN * 2 })]);
    return unansweredFirst(needs, recent, SHOWN);
  }, [rev]);
  return (
    <section aria-labelledby="cq-h">
      <div className="mb-3.5 flex items-baseline justify-between gap-3">
        <h2 id="cq-h" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">Questions</h2>
        <span className="text-[13px] text-ink-2">Unanswered first</span>
      </div>
      <QueryView q={q} what="Your class's questions" loading="Reading your class's questions">
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-[13.5px] text-ink-2">Nobody has asked anything yet. The first question can be yours.</p>
          ) : (
            <ul className="feed-list">
              {rows.map((x) => (
                <li key={x.id} className="anim-appear">
                  <Link to={`/classroom/questions/${encodeURIComponent(x.id)}`} className="feed-row feed-q">
                    <span className="feed-count" data-zero={x.answers === 0 || undefined} role="img" aria-label={x.answers === 1 ? '1 answer' : `${x.answers || 'No'} answers`}>
                      {x.answers}
                    </span>
                    <span className="min-w-0">
                      <span className="feed-title block">{x.title}</span>
                      <span className="feed-meta">
                        {placeOf(x) && <span className="font-mono text-[12px]">{placeOf(x)}</span>}
                        <span>
                          {x.mine ? 'Your question' : x.askedBy?.name.split(' ')[0] ?? 'A student'} · {ago(x.at)}
                        </span>
                      </span>
                      {x.checked && <span className="mt-1 block text-[13px] font-semibold">Checked by a teacher</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
      {/* A phone has no sidebar, so the way to the whole list is here. */}
      <Link to="/classroom/questions" className="hit mt-3 inline-block text-[13px] font-semibold text-ink-2 hoverable:text-ink lg:hidden">
        All questions
      </Link>
    </section>
  );
}
