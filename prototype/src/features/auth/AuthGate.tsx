import { Fragment, Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router';
import { api, auth as authApi } from '../../data/api';
import { useLegal } from '../../data/legal';
import { syncConsent } from './consent-sync';
import { useAuth, type AuthApi } from '../../data/api/auth';
import { LoadingBar } from '../../ui/QueryView';
import { StateView } from '../../ui/StateView';
import { Centered } from './Centered';
import { rememberReturn, takeReturn } from './onboarding';
import { SignedInContext, isOpenPage } from './signedIn';
import { ConsentWhenNeeded } from '../legal/ConsentWhenNeeded';

// First-run screens are their own chunks: a signed-in student never downloads them.
const InvitePreview = lazy(() => import('./InvitePreview').then((m) => ({ default: m.InvitePreview })));
const Landing = lazy(() => import('./Landing').then((m) => ({ default: m.Landing })));
const JoinFlow = lazy(() => import('./JoinFlow').then((m) => ({ default: m.JoinFlow })));
const SessionExpired = lazy(() => import('./SessionEnded').then((m) => ({ default: m.SessionExpired })));
const AccountDeleted = lazy(() => import('./SessionEnded').then((m) => ({ default: m.AccountDeleted })));

// Staging only: the site is for the team (admin, developer); anyone else signed in gets a notice. The constant folds at
// build time, so production drops the import, the chunk and the note below, exactly like WhatsNewTour in App.tsx.
const STAGING = import.meta.env.VITE_STAGING_TOUR === '1';
const StagingGate = STAGING ? lazy(() => import('../staging/StagingGate').then((m) => ({ default: m.StagingGate }))) : null;

// The site opens on the landing page for anyone signed out (public/first.js). That runs when a page loads, so a
// sign-out made inside the app has to go there itself.
const LANDING_FIRST = import.meta.env.VITE_LANDING_FIRST === '1';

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

  // Signed in: make this device and the server agree about the 18+/terms answer (see consent-sync.ts).
  const consent = useLegal((s) => s.consent);
  const serverChecked = useLegal((s) => s.serverChecked);
  const signedInId = state.status === 'needsClass' || state.status === 'ready' ? state.userId : null;
  const synced = useRef('');
  useEffect(() => {
    if (!signedInId) {
      synced.current = '';
      useLegal.getState().setServerChecked(false);
      return;
    }
    const key = `${signedInId}:${consent?.version ?? ''}`;
    if (synced.current === key) return;
    synced.current = key;
    void syncConsent(api.consent, consent, (c) => useLegal.getState().adopt(c)).then((r) => {
      if (r === 'failed') synced.current = '';
      useLegal.getState().setServerChecked(true);
    });
  }, [signedInId, consent]);

  // A dropped session: remember the page so signing back in lands there.
  useEffect(() => {
    if (state.status === 'expired' && !matchPath('/j/:code', pathname)) rememberReturn(pathname + search);
  }, [state.status, pathname, search]);
  useEffect(() => {
    if (state.status !== 'ready') return;
    const back = takeReturn();
    if (back && back !== pathname + search) navigate(back, { replace: true });
  }, [state.status, pathname, search, navigate]);

  // The shell reads who is signed in once, when it mounts. If that person changes while an open page is up (a sign-in in
  // another tab), the shell is built again, so it never carries one person's name or saved places over to the next.
  const open = isOpenPage(pathname);
  const person = state.status === 'loading' || state.status === 'error' ? null : (signedInId ?? '');
  const [seat, setSeat] = useState({ person, n: 0 });
  if (person !== null && person !== seat.person) setSeat({ person, n: open && seat.person !== null ? seat.n + 1 : seat.n });

  // Signing out ends on the landing page. Open pages (terms, help) and invite links stay where they are.
  const wasIn = useRef(false);
  if (signedInId) wasIn.current = true;
  const leaving = LANDING_FIRST && state.status === 'signedOut' && wasIn.current && !open && !matchPath('/j/:code', pathname);
  useEffect(() => {
    if (leaving) window.location.replace('/');
  }, [leaving]);

  // "You're in.": a sign-in made on this screen holds the signed-out screen 400ms (250 under reduced motion) so its
  // check mark is seen. Derived during render, so the next screen never flashes in first.
  const [beat, setBeat] = useState({ from: state.status, on: false });
  const signedIn = state.status === 'needsClass' || state.status === 'ready';
  if (beat.from !== state.status) setBeat({ from: state.status, on: beat.from === 'signedOut' && signedIn });
  useEffect(() => {
    if (!beat.on) return;
    const t = window.setTimeout(() => setBeat((b) => ({ ...b, on: false })), matchMedia('(prefers-reduced-motion: reduce)').matches ? 250 : 400);
    return () => window.clearTimeout(t);
  }, [beat.on]);

  // One tree for open and signed-in pages, so going between them keeps the shell instead of building it again.
  // #main stays too, so it is put back at its top here.
  useLayoutEffect(() => {
    // Braces on purpose: scrollTo can return a promise, and React would take it for a cleanup function.
    document.getElementById('main')?.scrollTo(0, 0);
  }, [open]);
  return (
    <SignedInContext.Provider value={!open || state.status === 'ready'}>
      <Suspense fallback={null}>{open ? <Fragment key={seat.n}>{children}</Fragment> : screen()}</Suspense>
    </SignedInContext.Provider>
  );

  function screen(): ReactNode {
  if (leaving) return null;
  if (beat.on) return signedOut();
  switch (state.status) {
    case 'ready':
      return team(<Fragment key={seat.n}>{children}</Fragment>);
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
      // join_class and create_class refuse without the server's consent rows: wait until they are read or written.
      if (!serverChecked) return <Checking onRetry={state.refresh} />;
      return team(
        <>
          <JoinFlow auth={auth} userId={state.userId} email={state.email} needsName={state.needsName} suggestedName={state.suggestedName} onDone={state.refresh} />
          {/* Signed in with no consent anywhere: joining would fail with PH001, so ask here, with a way out. */}
          <ConsentWhenNeeded />
        </>,
      );
    case 'expired':
      return <SessionExpired auth={auth} />;
    case 'deleted':
      return <AccountDeleted />;
    default:
      return signedOut();
  }
  }
  function signedOut(): ReactNode {
    return matchPath('/j/:code', pathname) ? <InvitePreview auth={auth} home="/" /> : <Landing auth={auth} note={STAGING ? 'This test site is for the Peerhall team.' : undefined} />;
  }
  /** Signed in on staging: only the team gets past this. Elsewhere it returns the screen untouched. */
  function team(node: ReactNode): ReactNode {
    return StagingGate && signedInId ? <StagingGate auth={auth} userId={signedInId}>{node}</StagingGate> : node;
  }
}
