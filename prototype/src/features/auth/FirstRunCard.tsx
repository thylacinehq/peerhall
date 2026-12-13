import { Suspense, lazy } from 'react';
import { useNavigate } from 'react-router';
import { subjects, useApp } from '../../data/store';
import { useQuery } from '../../data/api/hooks';
import { api } from '../../data/api';
import { REAL } from '../../data/mode';

const NoSyllabusCard = lazy(() => import('./NoSyllabusCard').then((m) => ({ default: m.NoSyllabusCard })));

/**
 * S11. Shown on Home only while the class has no files at all. One card, one action, no tour.
 * Gone for good as soon as anything is added. A class whose syllabus is not loaded has no subjects to put a file
 * on, so it gets the reason and the next useful step instead of a button that cannot work.
 */
export function FirstRunCard() {
  const navigate = useNavigate();
  const openSheet = useApp((s) => s.openSheet);
  const q = useQuery((report) => api.notes.list('class', report), [], ['files']);
  if (q.status !== 'ready' || q.data.files.length > 0) return null;
  if (REAL && subjects().length === 0) return <Suspense fallback={null}><NoSyllabusCard /></Suspense>;
  return (
    <section aria-labelledby="first-run" className="anim-appear mt-6 rounded-tile border border-rule bg-sheet p-5 lg:p-6">
      <h2 id="first-run" className="text-[17px] font-semibold tracking-[-0.01em]">
        Nobody has added notes yet. You can be first.
      </h2>
      <p className="mt-1 max-w-read text-[14px] text-ink-2">Add one PDF your class uses, and it lands on the right subject and module for everyone.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button onClick={() => openSheet({ kind: 'share' })} className="btn btn-primary">
          Add a PDF
        </button>
        <button onClick={() => navigate('/classroom')} className="hit text-[13px] font-semibold text-ink-2 hoverable:text-ink">
          Or paste a notice
        </button>
      </div>
    </section>
  );
}
