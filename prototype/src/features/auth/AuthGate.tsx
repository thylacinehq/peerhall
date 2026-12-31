import { Fragment, Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router';
import { api, auth as authApi } from '../../data/api';
import { useLegal } from '../../data/legal';
import { syncConsent } from './consent-sync';
import { useAuth, type AuthApi } from '../../data/api/auth';
import { StateView } from '../../ui/StateView';
import { Centered } from './Centered';
import { rememberReturn, takeReturn, wasDropped } from './onboarding';
import { SignedInContext, clearPaper, goesHome, isOpenPage } from './signedIn';
import { HomeSkeleton } from '../home/HomeSkeleton';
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

/** Back from Google's own page: a sign-in is being finished. Read now, before the client library cleans the address. */
const BACK = typeof location !== 'undefined' && /[?&#](code|access_token)=/.test(location.search + location.hash);

/**
 * The sign-in check is one round trip to the server. Someone who was signed in sees the app they left, still empty:
 * the rail's and the sidebar's room and the page's own skeleton. If the answer does not come, say so and offer a retry.
 */
function Checking({ pathname, onRetry }: { pathname: string; onRetry: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 15_000);
    return () => window.clearTimeout(t);
  }, []);
  if (slow)
    return (
      <Centered>
        <StateView kind="offline" title="Peerhall is taking too long" body="We could not check your sign-in yet. Your connection may be slow or down. Nothing you saved is lost." onRetry={onRetry} />
      </Centered>
    );
  // Nobody was signed in here: the answer is on this device and comes at once.
  if (!wasDropped()) return null;
  const home = goesHome(pathname);
  return (
    <div className="flex h-full bg-paper">
      <div className={`hidden shrink-0 lg:block ${home ? 'w-[408px] xl:w-[424px]' : 'w-[68px] xl:w-[84px]'}`} />
      <main className="min-w-0 flex-1 overflow-hidden">{home ? <HomeSkeleton /> : <StateView kind="loading" variant="page" label="Checking your sign-in" />}</main>
    </div>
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

  // `door`: this visit has been at the sign-in screens, so being let in is an arrival: the notebook page waits for the
  // class (`wait`), the app is drawn unseen under it (`open`), then the page becomes Home's first card. Someone who was
  // signed in already never sees it. Worked out during render, so no other screen flashes in first.
  const { status } = state;
  const invite = !!matchPath('/j/:code', pathname);
  const [door, setDoor] = useState(BACK);
  const [arrive, setArrive] = useState<'no' | 'wait' | 'open'>('no');
  if (!door && (status === 'signedOut' || status === 'expired' || status === 'needsClass')) setDoor(true);
  if (door && status === 'ready') {
    setDoor(false);
    if (!open) setArrive('wait');
  }
  if (arrive !== 'no' && (open || status !== 'ready')) setArrive('no');
  const phase =
    open || leaving ? undefined
    : arrive !== 'no' ? 'arrive'
    : door && (status === 'loading' || (status === 'needsClass' && !serverChecked)) ? 'check'
    : status === 'signedOut' && !invite ? 'sign'
    : undefined;
  const app = open || (arrive === 'no' && (status === 'ready' || (status === 'loading' && !door)));
  useLayoutEffect(() => {
    // Not while first.js's picture waits for the answer to "is anyone signed in here?".
    if (app && (open || status === 'ready' || wasDropped())) clearPaper();
  }, [app, open, status]);

  // One tree for open and signed-in pages, so going between them keeps the shell instead of building it again.
  // #main stays too, so it is put back at its top here.
  useLayoutEffect(() => {
    // Braces on purpose: scrollTo can return a promise, and React would take it for a cleanup function.
    document.getElementById('main')?.scrollTo(0, 0);
  }, [open]);
  return (
    <SignedInContext.Provider value={!open || state.status === 'ready'}>
      <Suspense fallback={null}>
        {phase && (
          <Landing auth={auth} phase={phase} note={STAGING ? 'This test site is for the Peerhall team.' : undefined} home={goesHome(pathname)} onOpen={() => setArrive('open')} onDone={() => setArrive('no')} onRetry={state.refresh} />
        )}
      </Suspense>
      <Suspense fallback={null}>{open ? <Fragment key={seat.n}>{children}</Fragment> : screen()}</Suspense>
    </SignedInContext.Provider>
  );

  function screen(): ReactNode {
  if (leaving || phase === 'sign' || phase === 'check' || arrive === 'wait') return null;
  switch (state.status) {
    case 'ready':
      return team(<Fragment key={seat.n}>{children}</Fragment>);
    case 'loading':
      return <Checking pathname={pathname} onRetry={state.refresh} />;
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
      // join_class and create_class refuse without the server's consent rows: `phase` waits until they are read or written.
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
      return <InvitePreview auth={auth} home="/" />;
  }
  }
  /** Signed in on staging: only the team gets past this. Elsewhere it returns the screen untouched. */
  function team(node: ReactNode): ReactNode {
    return StagingGate && signedInId ? <StagingGate auth={auth} userId={signedInId}>{node}</StagingGate> : node;
  }
}
