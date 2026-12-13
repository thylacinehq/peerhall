import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router';
import { auth as authApi } from '../../data/api';
import { useAuth, type AuthApi } from '../../data/api/auth';
import { LoadingBar } from '../../ui/QueryView';
import { StateView } from '../../ui/StateView';
import { Centered } from './Centered';
import { rememberReturn, takeReturn } from './onboarding';
import { SignedInContext } from './signedIn';

// First-run screens are their own chunks: a signed-in student never downloads them.
const InvitePreview = lazy(() => import('./InvitePreview').then((m) => ({ default: m.InvitePreview })));
const Landing = lazy(() => import('./Landing').then((m) => ({ default: m.Landing })));
const JoinFlow = lazy(() => import('./JoinFlow').then((m) => ({ default: m.JoinFlow })));
const SessionExpired = lazy(() => import('./SessionEnded').then((m) => ({ default: m.SessionExpired })));
const AccountDeleted = lazy(() => import('./SessionEnded').then((m) => ({ default: m.AccountDeleted })));

/** Pages anyone may open without an account: the legal pages, the takedown form (a rights holder has no account) and the states gallery. */
const OPEN = ['/terms', '/privacy', '/help', '/takedown', '/takedown/log', '/dev/states'];

/**
 * The app opens only for a signed-in person who belongs to a class. In demo the sign-in is pretend
 * (demo-auth.ts) but the screens are the real ones.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  return authApi ? <Gate auth={authApi}>{children}</Gate> : <>{children}</>;
}

/** The sign-in check is one round trip to the server. If it does not come back, say so and offer a retry. */
function Checking({ onRetry }: { onRetry: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 15_000);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <Centered>
      {slow ? (
        <StateView kind="offline" title="Peerhall is taking too long" body="We could not check your sign-in yet. Your connection may be slow or down. Nothing you saved is lost." onRetry={onRetry} />
      ) : (
        <LoadingBar done={0} total={0} label="Checking your sign-in" what="Checking your sign-in" />
      )}
    </Centered>
  );
}

function Gate({ auth, children }: { auth: AuthApi; children: ReactNode }) {
  const state = useAuth(auth);
  const { pathname, search } = useLocation();
  const navigate = useNavigate();

  // A dropped session: remember the page so signing back in lands there.
  useEffect(() => {
    if (state.status === 'expired' && !matchPath('/j/:code', pathname)) rememberReturn(pathname + search);
  }, [state.status, pathname, search]);
  useEffect(() => {
    if (state.status !== 'ready') return;
    const back = takeReturn();
    if (back && back !== pathname + search) navigate(back, { replace: true });
  }, [state.status, pathname, search, navigate]);

  if (OPEN.includes(pathname)) return <SignedInContext.Provider value={state.status === 'ready'}>{children}</SignedInContext.Provider>;
  return <Suspense fallback={null}>{screen()}</Suspense>;

  function screen(): ReactNode {
  switch (state.status) {
    case 'ready':
      return <>{children}</>;
    case 'loading':
      return <Checking onRetry={state.refresh} />;
    case 'error':
      return (
        <Centered>
          <p className="text-[14px] font-semibold">Sign-in could not be checked</p>
          <p className="mt-1 text-[13px] text-ink-2">{state.message}</p>
          <button onClick={state.refresh} className="btn btn-secondary mt-3">
            Try again
          </button>
        </Centered>
      );
    case 'needsClass':
      return <JoinFlow auth={auth} userId={state.userId} email={state.email} needsName={state.needsName} suggestedName={state.suggestedName} onDone={state.refresh} />;
    case 'expired':
      return <SessionExpired auth={auth} />;
    case 'deleted':
      return <AccountDeleted />;
    default:
      return matchPath('/j/:code', pathname) ? <InvitePreview auth={auth} home="/" /> : <Landing auth={auth} />;
  }
  }
}
