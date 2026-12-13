import { useState } from 'react';
import { auth } from '../../data/api';
import { explain } from '../../data/api/errors';
import { InviteClassmates, useMyClass } from '../classroom/InviteClassmates';
import { loadNewClass } from './classStart';

/** Home, first run, in a class whose syllabus is not loaded: the reason, and the next useful step. */
export function NoSyllabusCard() {
  const { cls } = useMyClass();
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState('');
  const tell = async () => {
    if (!cls || !auth) return;
    setState('busy');
    setError('');
    try {
      await auth.classes.requestSyllabus({ collegeId: cls.collegeId, programId: cls.programId, stage: cls.stage, classId: cls.classId });
      setState('sent');
    } catch (e) {
      setError(explain(e));
      setState('idle');
    }
  };
  return (
    <>
      <section aria-labelledby="no-syllabus" className="anim-appear mt-6 rounded-tile border border-rule bg-sheet p-5 lg:p-6" data-testid="no-syllabus">
        <h2 id="no-syllabus" className="text-[17px] font-semibold tracking-[-0.01em]">
          Your syllabus isn't on Peerhall yet
        </h2>
        <p className="mt-1 max-w-read text-[14px] text-ink-2">
          Files and notices are placed on subjects, and your class has none until its syllabus is loaded. Nothing is wrong with your account. The best thing to do now is bring your classmates, so the class is ready when the syllabus arrives.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button onClick={() => void tell()} disabled={!cls || state !== 'idle'} className="btn btn-secondary">
            {state === 'sent' ? 'Thanks, we have your request' : state === 'busy' ? 'Sending' : 'Tell Peerhall I need this syllabus'}
          </button>
        </div>
        {error && <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">{error}</p>}
      </section>
      {/* The first-days card already carries the link; showing it twice would be noise. */}
      {!loadNewClass() && <InviteClassmates className="anim-appear mt-4" />}
    </>
  );
}

