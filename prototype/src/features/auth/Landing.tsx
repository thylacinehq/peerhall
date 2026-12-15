import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { AuthApi } from '../../data/api/auth';
import { isDemoAuth } from '../../data/api/demo-auth';
import { ErrorLine } from '../../ui/Feedback';
import { Icon } from '../../ui/Icon';
import { field, NO_PORTAL, Wordmark } from './Centered';
import { HeroDemo } from './HeroDemo';
import { SignInPanel, type Step } from './SignInPanel';
import { isPlausibleCode, normalizeCode } from './onboarding';
import { cardGreeting, lastSignIn, timeOfDay } from './signin';

/** One title and subtitle per step, so nothing on the card talks about a step the student has left. */
function heading(step: Step, email: string, demo: boolean): [string, string] {
  switch (step) {
    case 'email':
      return ['Your email', 'We send you a 6-digit code.'];
    case 'code':
      return ['Check your inbox', demo ? 'This is the demo, so no email is sent. Type any 6 digits.' : `Sent to ${email.trim()}. It works for 10 minutes. Not there? Look in spam.`];
    case 'done':
      return ['Signed in', 'Taking you in now.'];
    default:
      return ['Sign in to join your class', 'No password to make.'];
  }
}

/**
 * S1. What Peerhall is, a way into the syllabus, sign-in, and an invite code field.
 * With `auth` it is the signed-out home. Without it (demo) it is /welcome and the sign-in buttons give way
 * to a door into the demo class, since there is no account to make.
 */
export function Landing({ auth, note }: { auth: AuthApi | null; note?: string }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [open, setOpen] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const invite = useRef<HTMLDivElement>(null);
  // Folded away, the invite field is out of the Tab order and hidden from screen readers.
  useEffect(() => {
    if (invite.current) invite.current.inert = !open;
  }, [open]);
  const codeErrId = useId();
  const [step, setStep] = useState<Step>('choose');
  const [address, setAddress] = useState('');
  const onStep = useCallback((s: Step, email: string) => {
    setStep(s);
    setAddress(email);
  }, []);
  // Read once: the greeting does not change under the student while they type.
  const [last] = useState(lastSignIn);
  const [greeting] = useState(() => cardGreeting(last, timeOfDay(new Date().getHours())));
  const [title, sub] = heading(step, address, !!auth && isDemoAuth(auth));

  const look = () => {
    const c = normalizeCode(code);
    if (!isPlausibleCode(c)) return setCodeError('Codes are 4 to 32 letters and numbers. Check it and try again.');
    navigate(`/j/${encodeURIComponent(c)}`);
  };
  // Only the demo build (no accounts) can search signed out; with accounts the box would be a dead end.
  const search = () => {
    const t = q.trim();
    if (t) navigate(`/search?q=${encodeURIComponent(t)}`);
  };

  return (
    <main className="min-h-[calc(100dvh/var(--zoom))] bg-paper text-ink">
      {/* Aligned to the top, never centred: a centred card moves its top edge every time a step changes height. */}
      <div className="mx-auto grid w-full grid-cols-[minmax(0,1fr)] max-w-[1120px] items-start gap-10 px-5 py-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:px-8 lg:py-10 lg:pt-[calc(10dvh/var(--zoom))] min-[1600px]:max-w-[1200px] min-[1600px]:pt-[calc(18dvh/var(--zoom))] max-lg:gap-6">
        {/* On a phone the sign-in card sits right under the headline, inside the first screen; the explanation follows it. */}
        <section className="anim-appear max-lg:contents">
          <div className="max-lg:order-1">
          <Wordmark />
          <h1 className="mt-5 max-w-[16ch] text-[clamp(2.1rem,6vw,3.6rem)] font-semibold leading-[1.04] tracking-[-0.03em]">Everything students know, one search away.</h1>
          </div>
          <div className="max-lg:order-3">
          <p className="mt-4 max-w-[44ch] text-[15px] leading-relaxed text-ink-2">
            Notes, notices and past papers from your class, your college and everyone studying the same syllabus, each page placed on the topic it covers. The night before the exam, open a topic and it is all there.
          </p>
          <HeroDemo />
          {!auth && (
            <form
              role="search"
              className="mt-5 flex max-w-[30rem] gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                search();
              }}
            >
              <div className="relative min-w-0 flex-1">
                <Icon name="search" size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" />
                <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the syllabus" placeholder="Search the syllabus" className={`${field} pl-10`} />
              </div>
              <button type="submit" className="btn btn-secondary h-11 px-5">
                Search
              </button>
            </form>
          )}
          </div>
        </section>

        <section
          data-hold-demo
          className="anim-appear [animation-delay:60ms] max-lg:order-2 rounded-tile border border-rule bg-sheet p-5 transition-[border-color] duration-[var(--dur-fast)] focus-within:border-ink-3 lg:sticky lg:top-10 lg:max-w-[480px] lg:p-6"
          aria-label="Get started"
        >
          {auth ? (
            <>
              {note && <p className="mb-2 text-[12.5px] font-semibold text-ink-2">{note}</p>}
              <p className="text-[12.5px] text-ink-3">{greeting}</p>
              <div key={step} className="anim-appear" aria-live="polite">
                <h2 className="mt-1 text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
                <p className="mb-4 mt-1 break-words text-[13px] text-ink-2">{sub}</p>
              </div>
              <SignInPanel auth={auth} onStep={onStep} last={last} />
            </>
          ) : (
            <>
              <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Look around first</h2>
              <p className="mb-4 mt-1 text-[13px] text-ink-2">This is a demo with a made-up class. Nothing here is saved to an account.</p>
              <button onClick={() => navigate('/today')} className="btn btn-primary h-11 w-full justify-center text-[14px]">
                Open the demo class
              </button>
              <p className="mt-3 text-[12.5px] text-ink-3">{NO_PORTAL}</p>
            </>
          )}
          {/* Most students arrive by an invite link, so the code box is a fallback: one row until it is wanted. */}
          <div className="mt-5 border-t border-rule pt-1">
            <button
              type="button"
              aria-expanded={open}
              aria-controls="ld-invite"
              onClick={() => {
                const next = !open;
                setOpen(next);
                if (next) window.setTimeout(() => codeRef.current?.focus(), 60);
              }}
              className="hit group flex min-h-11 w-full items-center justify-between text-[13px] font-semibold text-ink-2 hoverable:text-ink"
            >
              Have an invite code?
              <Icon
                name="chevron"
                size={16}
                aria-hidden="true"
                className={`transition-[rotate,translate] duration-[var(--dur-fast)] motion-reduce:transition-none ${open ? 'rotate-90' : 'group-hover:translate-x-0.5'}`}
              />
            </button>
            <div id="ld-invite" ref={invite} className="reveal-rows" data-open={open}>
              <div>
                <form
                  noValidate
                  className="px-1 pb-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    look();
                  }}
                >
                  <p className="text-[12.5px] text-ink-3">Anyone in your class can share it, or the link.</p>
                  <div className="mt-2 flex gap-2">
                    <input
                      id="ld-code"
                      ref={codeRef}
                      aria-label="Invite code or link"
                      aria-invalid={!!codeError || undefined}
                      aria-describedby={codeErrId}
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value);
                        setCodeError('');
                      }}
                      onPaste={(e) => {
                        // A whole invite link becomes its code, ready to look up.
                        const c = normalizeCode(e.clipboardData.getData('text'));
                        if (!isPlausibleCode(c)) return;
                        e.preventDefault();
                        setCode(c);
                        setCodeError('');
                      }}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="off"
                      maxLength={120}
                      placeholder="Paste a code or link"
                      className={`${field} min-w-0 font-mono`}
                    />
                    <button type="submit" disabled={!code.trim()} className="btn btn-secondary h-11 px-5">
                      Look up
                    </button>
                  </div>
                  <ErrorLine id={codeErrId} message={codeError} className="mt-2" />
                </form>
              </div>
            </div>
          </div>
          <p className="mt-2 text-[12px] text-ink-3">
            <a href={`${import.meta.env.BASE_URL}terms`} className="hit inline-flex min-h-11 items-center text-ink-2 underline">Terms</a>
            {' · '}
            <a href={`${import.meta.env.BASE_URL}privacy`} className="hit inline-flex min-h-11 items-center text-ink-2 underline">Privacy</a>
          </p>
        </section>
      </div>
    </main>
  );
}
