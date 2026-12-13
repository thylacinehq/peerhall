import { Suspense, lazy, useState } from 'react';
import { useNavigate } from 'react-router';
import { subjects, useApp } from '../../data/store';
import { REAL } from '../../data/mode';
import { Icon } from '../../ui/Icon';
import { inviteLink } from '../auth/classStart';
import { useMyClass } from '../classroom/InviteClassmates';

const NoSyllabusCard = lazy(() => import('../auth/NoSyllabusCard').then((m) => ({ default: m.NoSyllabusCard })));

/**
 * Today in a class that has just been joined and holds no notes yet. Instead of empty tiles, one card with the two
 * things that make the class useful: add a file, and bring classmates in. Gone for good once anything is added.
 * A class whose syllabus is not loaded has no subject to put a file on, so it gets the reason and the next step.
 */
export function FirstRunToday({ quiet }: { quiet: boolean }) {
  const navigate = useNavigate();
  const openSheet = useApp((s) => s.openSheet);
  const { cls } = useMyClass();
  const [copied, setCopied] = useState(false);
  if (REAL && subjects().length === 0) {
    return (
      <Suspense fallback={null}>
        <NoSyllabusCard />
      </Suspense>
    );
  }
  const link = cls?.code ? inviteLink(cls.code, window.location.origin, import.meta.env.BASE_URL) : undefined;
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copy this link', link);
    }
  };
  return (
    <section aria-labelledby="first-run" className="anim-appear mt-6 rounded-tile border border-rule bg-sheet p-5 lg:p-6" data-testid="first-run-today">
      <p className="text-[13px] font-semibold text-ink-2">Your class is here</p>
      <h2 id="first-run" className="mt-1 text-[19px] font-semibold leading-snug tracking-[-0.01em] lg:text-[22px]">
        Nothing in it yet. Two things get it going.
      </h2>
      <ol className="mt-4 grid gap-3 lg:grid-cols-2">
        <li className="flex flex-col rounded-card border border-rule bg-paper p-4">
          <p className="flex items-center gap-2 text-[15px] font-semibold">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-sunk font-mono text-[12px]">1</span>
            Add one file your class uses
          </p>
          <p className="mt-1 text-[13.5px] text-ink-2">Notes, slides or a past paper. It lands on the right subject and module for everyone in the class.</p>
          <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-3">
            <button onClick={() => openSheet({ kind: 'share' })} className={quiet ? 'btn btn-secondary' : 'btn btn-primary'}>
              Add a file
            </button>
            <button onClick={() => navigate('/classroom')} className="hit text-[13px] font-semibold text-ink-2 hoverable:text-ink">
              Or paste a notice
            </button>
          </div>
        </li>
        <li className="flex flex-col rounded-card border border-rule bg-paper p-4">
          <p className="flex items-center gap-2 text-[15px] font-semibold">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-sunk font-mono text-[12px]">2</span>
            Bring your classmates in
          </p>
          <p className="mt-1 text-[13.5px] text-ink-2">
            {link ? 'Peerhall gets useful once a few of you are here. Send the link to your class group.' : 'Peerhall gets useful once a few of you are here. Ask whoever sent you the link to share it with the rest of the class.'}
          </p>
          {link && (
            <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-3">
              <button onClick={() => void copy()} className="btn btn-secondary" aria-live="polite">
                {copied ? (
                  <>
                    <Icon name="check" size={14} /> Copied
                  </>
                ) : (
                  'Copy invite link'
                )}
              </button>
            </div>
          )}
        </li>
      </ol>
    </section>
  );
}
