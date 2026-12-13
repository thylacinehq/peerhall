import { useCallback, useEffect, useState } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router';
import { api } from '../../data/api';
import type { AuthApi } from '../../data/api/auth';
import { explain } from '../../data/api/errors';
import type { ClassPreview } from '../../data/api/types';
import { ClassCard } from './ClassCard';
import { Centered, NO_PORTAL, Wordmark } from './Centered';
import { SignInPanel } from './SignInPanel';
import { clearCode, isPlausibleCode, normalizeCode, rememberCode } from './onboarding';

type View = { s: 'loading' } | { s: 'ready'; c: ClassPreview } | { s: 'bad' } | { s: 'error'; message: string };

/** The look-up shared by the preview and the confirm step: null means no class has this code. */
export function usePeek(code: string): { view: View; retry: () => void } {
  const [view, setView] = useState<View>({ s: 'loading' });
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setView({ s: 'loading' });
    if (!isPlausibleCode(code)) {
      setView({ s: 'bad' });
      return;
    }
    // No answer in 20 seconds is an error with a retry, not a line of text that never changes.
    const timer = window.setTimeout(() => live && setView((v) => (v.s === 'loading' ? { s: 'error', message: 'Could not reach the server. Check your connection and try again.' } : v)), 20_000);
    api.peekClass(code).then(
      (c) => live && setView(c ? { s: 'ready', c } : { s: 'bad' }),
      (e) => live && setView({ s: 'error', message: explain(e) }),
    ).finally(() => window.clearTimeout(timer));
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [code, n]);
  return { view, retry: () => setN((x) => x + 1) };
}

/**
 * S2. /j/:code. Shows the class before anyone gives an email. The code is kept in sessionStorage so it
 * survives the trip to Google and back. `auth` is null in demo, where joining just opens the demo class.
 */
export function InvitePreview({ auth, home }: { auth: AuthApi | null; home: string }) {
  // Not useParams: the signed-out gate renders this outside any <Route>.
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const code = normalizeCode(decodeURIComponent(matchPath('/j/:code', pathname)?.params.code ?? ''));
  const { view, retry } = usePeek(code);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (view.s === 'ready') rememberCode(code);
  }, [view.s, code]);

  const notMine = useCallback(() => {
    clearCode();
    navigate(home);
  }, [navigate, home]);

  return (
    <Centered left>
      <Wordmark />
      {view.s === 'loading' && (
        // TODO(states): StateView loading
        <p role="status" className="anim-appear mt-8 text-[14px] text-ink-2">
          Looking up the class
        </p>
      )}

      {view.s === 'bad' && (
        // TODO(states): StateView error
        <div role="alert" className="anim-appear mt-8">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">This link is not valid</h1>
          <p className="mt-2 text-[14px] text-ink-2">The code may have been changed, or a character got lost when it was copied. Ask anyone in your class to send it again.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button onClick={() => navigate(home)} className="btn btn-secondary">
              Enter a different code
            </button>
          </div>
        </div>
      )}

      {view.s === 'error' && (
        // TODO(states): StateView error
        <div role="alert" className="anim-appear mt-8">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Could not look up this class</h1>
          <p className="mt-2 text-[14px] text-ink-2">{view.message}</p>
          <button onClick={retry} className="btn btn-secondary mt-4">
            Try again
          </button>
        </div>
      )}

      {view.s === 'ready' && (
        <div className="mt-8">
          <h1 className="anim-appear text-[24px] font-semibold leading-tight tracking-[-0.02em]">You are invited to join a class</h1>
          <div className="mt-5">
            <ClassCard c={view.c} />
          </div>
          {joining && auth ? (
            <div className="anim-appear mt-5 rounded-tile border border-rule bg-sheet p-5">
              <h2 className="text-[15px] font-semibold">Sign in to join</h2>
              <p className="mb-4 mt-1 text-[13px] text-ink-2">Your invite is saved. {NO_PORTAL}</p>
              <SignInPanel auth={auth} />
            </div>
          ) : (
            <div className="mt-5 grid gap-2.5">
              <button onClick={() => (auth ? setJoining(true) : navigate('/today'))} className="btn btn-primary h-11 w-full justify-center text-[14px]">
                {auth ? 'Join this class' : 'Open the demo class'}
              </button>
              <button onClick={notMine} className="btn btn-tertiary h-11 w-full justify-center text-[14px]">
                Not my class
              </button>
            </div>
          )}
        </div>
      )}
    </Centered>
  );
}
