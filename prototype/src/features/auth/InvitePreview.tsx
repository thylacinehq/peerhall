import { useCallback, useEffect, useState } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router';
import { api } from '../../data/api';
import type { AuthApi } from '../../data/api/auth';
import { explain } from '../../data/api/errors';
import type { ClassPreview } from '../../data/api/types';
import { SkeletonSwap } from '../../ui/Skeleton';
import { ClassCard, ClassCardSkeleton } from './ClassCard';
import { AskButton, CodeField, Doorway, StepSwap } from './Doorway';
import { SignInPanel } from './SignInPanel';
import { clearCode, isPlausibleCode, normalizeCode, rememberCode, rememberConfirmed } from './onboarding';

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

  const bad = view.s === 'bad';
  return (
    <Doorway>
      <StepSwap k={bad ? 'bad' : view.s === 'error' ? 'error' : 'card'}>
        {bad && (
          <div>
            <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em]">This link doesn't open a class</h1>
            <p className="mt-2 text-[14px] text-ink-2">The code may have been changed, or a character got lost when it was copied. Paste a fresh one here, or ask your class to send it again.</p>
            <div className="mt-5">
              <CodeField cta="Check this code" onCheck={(c) => navigate(`/j/${encodeURIComponent(c)}`)} />
            </div>
            <div className="mt-2.5">
              <AskButton label="Ask my class for the link" />
            </div>
          </div>
        )}

        {view.s === 'error' && (
          <div>
            <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em]">Could not look up this class</h1>
            <p role="alert" className="mt-2 text-[14px] text-ink-2">{view.message}</p>
            <button onClick={retry} className="btn btn-secondary mt-4 h-11">
              Try again
            </button>
          </div>
        )}

        {(view.s === 'loading' || view.s === 'ready') && (
          <div>
            <p className="label-caps text-ink-3">Invite to a class</p>
            <h1 className="mt-1 text-[24px] font-semibold leading-tight tracking-[-0.02em]">Is this your class?</h1>
            <SkeletonSwap className="mt-5" ready={view.s === 'ready'} label="Looking up the class" skeleton={<ClassCardSkeleton />}>
              {view.s === 'ready' && <ClassCard c={view.c} code={code} />}
            </SkeletonSwap>
            {view.s === 'ready' &&
              (joining && auth ? (
                <div className="anim-fade mt-5 rounded-tile border border-rule bg-sheet p-5">
                  <h2 className="text-[15px] font-semibold">Sign in to join</h2>
                  <p className="mb-4 mt-1 text-[13px] text-ink-2">Your invite is saved.</p>
                  <SignInPanel auth={auth} />
                </div>
              ) : (
                <div className="anim-fade mt-5 grid gap-2.5">
                  <button onClick={() => {
                      if (!auth) return navigate('/today');
                      rememberConfirmed(code);
                      setJoining(true);
                    }} className="btn btn-primary h-11 w-full justify-center text-[14px]">
                    {auth ? 'Join this class' : 'Open the demo class'}
                  </button>
                  <button onClick={notMine} className="btn btn-tertiary h-11 w-full justify-center text-[14px]">
                    Not my class
                  </button>
                </div>
              ))}
          </div>
        )}
      </StepSwap>
    </Doorway>
  );
}
