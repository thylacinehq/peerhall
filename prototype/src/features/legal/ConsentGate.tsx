import { isTopModal, openModal, tabStops } from '../../ui/modal-stack';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { useLocation } from 'react-router';
import { useLegal } from '../../data/legal';
import { hasCurrentConsent, type AgeAnswer } from '../../data/legal-rules';
import { api } from '../../data/api';

/** No curriculum is known before sign-in, so the gate names no university (landing-signin.md a.7). */
export const NOT_AFFILIATED_ANY = 'Peerhall is not affiliated with any university.';
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])';
/** The sheet's exit, --dur-release. */
const EXIT_MS = 160;

const LEGAL_PATHS = ['/terms', '/privacy', '/help', '/takedown'];
/** The welcome and invite pages are readable before the gate: it asks when someone taps to sign in or join. */
const PREVIEW_PATHS = ['/welcome', '/j/'];
const base = import.meta.env.BASE_URL;

/**
 * One-time first-run sheet. Accepting is the way past; when the caller gives `onExit` there is also a plain way out
 * ("Not now"), and Escape does the same. The scrim stays inert so a stray tap cannot dismiss it. Focus moves to the
 * title on open, Tab stays inside, the page behind is inert, and focus goes back to the opener on close.
 * It stays out of the way on the legal pages themselves so the text can be read first.
 */
export function ConsentGate({ force = false, onExit, exitLabel = 'Not now' }: { force?: boolean; onExit?: () => void | Promise<unknown>; exitLabel?: string }) {
  const consent = useLegal((s) => s.consent);
  const accept = useLegal((s) => s.accept);
  const { pathname } = useLocation();
  const [age, setAge] = useState<AgeAnswer | 'under-18' | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // "I am under 18" is counted once per sheet: one number a day on the server, nothing about the person.
  const refusalCounted = useRef(false);
  const pickAge = (a: AgeAnswer | 'under-18') => {
    setAge(a);
    if (a === 'under-18' && !refusalCounted.current) {
      refusalCounted.current = true;
      void api.consent.noteAgeRefusal().catch(() => {});
    }
  };
  const shown = !hasCurrentConsent(consent) && !LEGAL_PATHS.some((p) => pathname.startsWith(p)) && (force || !PREVIEW_PATHS.some((p) => pathname.startsWith(p)));
  const exit = useRef(onExit);
  exit.current = onExit;
  const left = useRef(false);
  // Exits run the sheet's own leave first (--dur-release), then the owner's action.
  // If the action fails (a sign-out that cannot reach the server), the sheet comes back instead of freezing faded out
  // with the page still inert behind it.
  const leave = (then: () => void | Promise<unknown>) => {
    if (left.current) return;
    left.current = true;
    setLeaving(true);
    const back = () => {
      left.current = false;
      setLeaving(false);
    };
    window.setTimeout(() => {
      try {
        void Promise.resolve(then()).catch(back);
      } catch {
        back();
      }
    }, EXIT_MS);
  };
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  const panel = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!shown) return;
    const before = document.activeElement as HTMLElement | null;
    const p = panel.current;
    p?.querySelector<HTMLElement>('#gate-title')?.focus();
    const modal = openModal();
    const onKey = (e: KeyboardEvent) => {
      if (!isTopModal(modal.id) || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        // Nothing has been saved yet, so Escape costs nothing: it is "Not now" when there is one.
        const out = exit.current;
        if (out) (e.preventDefault(), leaveRef.current(out));
        return;
      }
      if (e.key !== 'Tab' || !p) return;
      const items = tabStops([...p.querySelectorAll<HTMLElement>(FOCUSABLE)]);
      if (items.length === 0) return e.preventDefault();
      const head = items[0], last = items[items.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === head || !p.contains(at))) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && (at === last || !p.contains(at))) (e.preventDefault(), head.focus());
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      modal.close();
      if (before?.isConnected) before.focus();
    };
  }, [shown]);

  if (!shown) return null;
  const ok = age === 'adult' && agreed;
  const choice = (on: boolean) =>
    clsx(
      'press flex min-h-[52px] cursor-pointer items-start gap-3 rounded-card border bg-paper p-3 text-[14px] leading-5 [--press-scale:0.99] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink',
      on ? 'border-ink-3' : 'border-rule hoverable:border-ink-3',
    );

  // Portal to body: rendered inside the animated sign-in card, a "fixed" overlay is positioned against the card
  // (a transformed ancestor becomes its containing block) and spills off smaller screens.
  return createPortal(
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-labelledby="gate-title">
      <div className={`${leaving ? 'anim-exit' : 'anim-fade'} absolute inset-0 bg-[oklch(0_0_0/0.75)] backdrop-blur-[4px]`} />
      <form
        ref={panel}
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) leave(() => accept('adult'));
        }}
        // Anchored to the top on laptop, so the under-18 note grows the sheet downward instead of moving it.
        className={`${leaving ? 'anim-modal-out' : 'anim-modal'} absolute inset-x-0 bottom-0 max-h-[calc(92dvh/var(--zoom))] overflow-y-auto rounded-t-[14px] bg-sheet p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] lg:bottom-auto lg:top-[calc(15dvh/var(--zoom))] lg:mx-auto lg:max-h-[calc(85dvh/var(--zoom)-1rem)] lg:w-[480px] lg:rounded-tile lg:border lg:border-rule lg:p-6`}
      >
        <h2 id="gate-title" tabIndex={-1} className="text-[18px] font-semibold tracking-[-0.01em] outline-none">
          Before you start
        </h2>
        <p className="mt-1 text-[13.5px] text-ink-2">Two quick things. This shows once.</p>

        <fieldset className="mt-4">
          <legend className="text-[13px] font-semibold">Your age</legend>
          <div className="mt-2 grid gap-2">
            <label className={choice(age === 'adult')}>
              <input type="radio" name="age" checked={age === 'adult'} onChange={() => pickAge('adult')} className="ring-radio outline-none" />
              I am 18 or older.
            </label>
            <label className={choice(age === 'under-18')}>
              <input type="radio" name="age" checked={age === 'under-18'} onChange={() => pickAge('under-18')} className="ring-radio outline-none" />
              I am under 18.
            </label>
          </div>
          {age === 'under-18' && (
            <div role="status" className="anim-appear mt-2 rounded-card bg-sunk p-3 text-[13.5px] leading-relaxed text-ink-2">
              <p>Peerhall is for people aged 18 and over for now. We are working on a safe way to include younger students. Nothing about you has been saved, and nothing will be.</p>
              <a href={`${base}help`} target="_blank" rel="noreferrer" className="hit mt-1 inline-flex min-h-11 items-center font-semibold text-ink underline">
                Read how we plan to include younger students
              </a>
            </div>
          )}
        </fieldset>

        <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3 text-[14px] leading-5">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="tick-box" />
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

        <p className="mt-3 text-[12.5px] text-ink-3">{NOT_AFFILIATED_ANY}</p>
        {age === 'under-18' && onExit ? (
          <button type="button" onClick={() => leave(onExit)} className="btn btn-primary mt-4 h-11 w-full justify-center">
            OK, leave
          </button>
        ) : (
          <>
            <button type="submit" disabled={!ok} className="btn btn-primary mt-4 h-11 w-full">
              Accept and continue
            </button>
            {!ok && <p className="mt-2 text-[12.5px] text-ink-3">{age === null ? 'Choose your age and tick the box to continue.' : age === 'adult' ? 'Tick the box to continue.' : ''}</p>}
            {onExit && (
              <button type="button" onClick={() => leave(onExit)} className="hit mx-auto mt-2 flex min-h-11 items-center justify-center px-3 text-[13.5px] font-semibold text-ink-2 hoverable:text-ink">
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
