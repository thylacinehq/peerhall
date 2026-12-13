import { useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { useLocation } from 'react-router';
import { useLegal } from '../../data/legal';
import { hasCurrentConsent, type AgeAnswer } from '../../data/legal-rules';
import { NOT_AFFILIATED } from './LegalDoc';

const LEGAL_PATHS = ['/terms', '/privacy', '/help', '/takedown'];
/** The welcome and invite pages are readable before the gate: it asks when someone taps to sign in or join. */
const PREVIEW_PATHS = ['/welcome', '/j/'];
const base = import.meta.env.BASE_URL;

/**
 * One-time first-run sheet. Accepting is the way past; when the caller gives `onExit` there is also a plain way out
 * ("Not now"), so nobody is trapped behind it. Escape and the scrim stay inert so a stray tap cannot dismiss it.
 * It stays out of the way on the legal pages themselves so the text can be read first.
 */
export function ConsentGate({ force = false, onExit, exitLabel = 'Not now' }: { force?: boolean; onExit?: () => void; exitLabel?: string }) {
  const consent = useLegal((s) => s.consent);
  const accept = useLegal((s) => s.accept);
  const { pathname } = useLocation();
  const [age, setAge] = useState<AgeAnswer | 'under-18' | null>(null);
  const [agreed, setAgreed] = useState(false);

  if (hasCurrentConsent(consent) || LEGAL_PATHS.some((p) => pathname.startsWith(p))) return null;
  if (!force && PREVIEW_PATHS.some((p) => pathname.startsWith(p))) return null;
  const ok = age === 'adult' && agreed;
  const choice = (on: boolean) =>
    clsx('flex cursor-pointer items-start gap-2.5 rounded-card border bg-paper p-3 text-[14px]', on ? 'border-verdigris' : 'border-rule');

  // Portal to body: rendered inside the animated sign-in card, a "fixed" overlay is positioned against the card
  // (a transformed ancestor becomes its containing block) and spills off smaller screens.
  return createPortal(
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-labelledby="gate-title">
      <div className="absolute inset-0 bg-[oklch(0_0_0/0.75)] backdrop-blur-[4px]" />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) accept('adult');
        }}
        className="anim-sheet absolute inset-x-0 bottom-0 max-h-[calc(92dvh/var(--zoom))] overflow-y-auto rounded-t-[14px] bg-sheet p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] lg:inset-0 lg:m-auto lg:h-fit lg:max-h-[calc(100dvh/var(--zoom)-2rem)] lg:w-[480px] lg:rounded-tile lg:border lg:border-rule lg:p-6"
      >
        <h2 id="gate-title" className="text-[18px] font-semibold tracking-[-0.01em]">
          Before you start
        </h2>
        <p className="mt-1 text-[13.5px] text-ink-2">Two quick things. This shows once.</p>

        <fieldset className="mt-4">
          <legend className="text-[13px] font-semibold">Your age</legend>
          <div className="mt-2 grid gap-2">
            <label className={choice(age === 'adult')}>
              <input type="radio" name="age" checked={age === 'adult'} onChange={() => setAge('adult')} className="mt-0.5 accent-[var(--verdigris)]" />
              I am 18 or older.
            </label>
            <label className={choice(age === 'under-18')}>
              <input type="radio" name="age" checked={age === 'under-18'} onChange={() => setAge('under-18')} className="mt-0.5 accent-[var(--verdigris)]" />
              I am under 18.
            </label>
          </div>
          {age === 'under-18' && (
            <p role="status" className="anim-appear mt-2 rounded-card bg-sunk p-3 text-[13.5px] leading-relaxed text-ink-2">
              Peerhall is for people aged 18 and over for now. We are working on a safe way to include younger students. Nothing about you has been saved, and nothing will be.
            </p>
          )}
        </fieldset>

        <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-[14px]">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--verdigris)]" />
          <span>
            I accept the{' '}
            <a href={`${base}terms`} target="_blank" rel="noreferrer" className="hit text-verdigris-ink underline">
              terms of use
            </a>{' '}
            and the{' '}
            <a href={`${base}privacy`} target="_blank" rel="noreferrer" className="hit text-verdigris-ink underline">
              privacy notice
            </a>
            .
          </span>
        </label>

        <p className="mt-3 text-[12.5px] text-ink-3">{NOT_AFFILIATED}</p>
        {age === 'under-18' && onExit ? (
          <button type="button" onClick={onExit} className="btn btn-primary mt-4 h-11 w-full justify-center">
            OK, leave
          </button>
        ) : (
          <>
            <button type="submit" disabled={!ok} className="btn btn-primary mt-4 w-full">
              Accept and continue
            </button>
            {!ok && <p className="mt-2 text-[12.5px] text-ink-3">{age === null ? 'Choose your age and tick the box to continue.' : age === 'adult' ? 'Tick the box to continue.' : ''}</p>}
            {onExit && (
              <button type="button" onClick={onExit} className="hit mx-auto mt-2 flex min-h-11 items-center justify-center px-3 text-[13.5px] font-semibold text-ink-2 hoverable:text-ink">
                {exitLabel}
              </button>
            )}
          </>
        )}
      </form>
    </div>,
    document.body,
  );
}
