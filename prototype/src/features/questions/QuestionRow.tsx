import { Link } from 'react-router';
import clsx from 'clsx';
import type { ClassQuestion } from '../../data/api/questions-types';
import { answersLine, askerOf, placeOf, rowNote, whenOf } from './logic';
import './questions.css';

/**
 * One question as a card: how many answers in the ring (dashed while there are none), the question, where it sits and
 * who asked. `narrow` is the Subject margin, where the module is already the heading.
 */
export function QuestionRow({ q, narrow }: { q: ClassQuestion; narrow?: boolean }) {
  const code = placeOf(q).code;
  const note = q.held ? 'Being checked. Only you see it.' : rowNote(q);
  const by = askerOf(q);
  return (
    <li>
      <Link to={`/classroom/questions/${q.id}`} className="q-row press press-wide" data-narrow={narrow || undefined}>
        <span className="q-count" data-none={!q.answers || undefined}>
          <span aria-hidden="true">{q.answers}</span>
          <span className="sr-only">{answersLine(q.answers)}. </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold leading-snug">{q.title}</span>
          <span className="mt-1 block text-[13px] text-ink-2">
            {!narrow && code && <><span className="font-mono text-[12px]">{code}</span> · </>}
            {by} · {narrow && !q.answers ? 'no answer yet' : whenOf(q.at)}
          </span>
        </span>
        {(q.checked || note) && (
          <span className={clsx('q-note text-[13px] text-ink-2')}>
            {q.checked && <span className="block font-semibold text-ink">Checked by a teacher</span>}
            {note && !(narrow && q.checked) && <span className="block">{note}</span>}
          </span>
        )}
      </Link>
    </li>
  );
}
