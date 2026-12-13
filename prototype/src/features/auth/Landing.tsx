import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { AuthApi } from '../../data/api/auth';
import { Icon } from '../../ui/Icon';
import { field, NO_PORTAL, Wordmark } from './Centered';
import { HeroDemo } from './HeroDemo';
import { SignInPanel } from './SignInPanel';
import { isPlausibleCode, normalizeCode } from './onboarding';

/**
 * S1. What Peerhall is, a way into the syllabus, sign-in, and an invite code field.
 * With `auth` it is the signed-out home. Without it (demo) it is /welcome and the sign-in buttons give way
 * to a door into the demo class, since there is no account to make.
 */
export function Landing({ auth }: { auth: AuthApi | null }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [searchNote, setSearchNote] = useState('');

  const look = () => {
    const c = normalizeCode(code);
    if (!isPlausibleCode(c)) return setCodeError('Codes are 4 to 32 letters and numbers. Check it and try again.');
    navigate(`/j/${encodeURIComponent(c)}`);
  };
  const search = () => {
    const t = q.trim();
    if (!t) return;
    if (auth) setSearchNote('Sign in to search your class syllabus.');
    else navigate(`/search?q=${encodeURIComponent(t)}`);
  };

  return (
    <main className="grid min-h-[calc(100dvh/var(--zoom))] place-items-center bg-paper text-ink">
      <div className="mx-auto grid w-full grid-cols-[minmax(0,1fr)] max-w-[1120px] items-center gap-10 min-h-[calc(100dvh/var(--zoom))] min-[1920px]:min-h-0 px-5 py-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:px-8 lg:py-10 max-lg:gap-6">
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
          {searchNote && (
            <p role="status" className="anim-appear mt-2 text-[13px] text-ink-2">
              {searchNote}
            </p>
          )}
          </div>
        </section>

        <section className="anim-appear max-lg:order-2 rounded-tile border border-rule bg-sheet p-5 lg:p-6" aria-label="Get started">
          {auth ? (
            <>
              <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Sign in to join your class</h2>
              <p className="mb-4 mt-1 text-[13px] text-ink-2">No password to make. We email a code, or you use Google.</p>
              <SignInPanel auth={auth} />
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
          <form
            className="mt-5 border-t border-rule pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              look();
            }}
          >
            <label htmlFor="ld-code" className="text-[13px] font-semibold">
              Have an invite code?
            </label>
            <p className="mt-0.5 text-[12.5px] text-ink-3">Anyone in your class can share it, or the link.</p>
            <div className="mt-2 flex gap-2">
              <input
                id="ld-code"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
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
            {codeError && (
              <p role="alert" className="mt-2 text-[13px] font-semibold text-ink">
                {codeError}
              </p>
            )}
          </form>
          <p className="mt-4 text-[12px] text-ink-3">
            <a href={`${import.meta.env.BASE_URL}terms`} className="hit inline-flex min-h-11 items-center text-ink-2 underline">Terms</a>
            {' · '}
            <a href={`${import.meta.env.BASE_URL}privacy`} className="hit inline-flex min-h-11 items-center text-ink-2 underline">Privacy</a>
          </p>
        </section>
      </div>
    </main>
  );
}
