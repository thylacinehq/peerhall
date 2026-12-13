import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import type { AuthApi } from '../../data/api/auth';
import { explain } from '../../data/api/errors';
import { useLegal } from '../../data/legal';
import { hasCurrentConsent } from '../../data/legal-rules';
import { ConsentGate } from '../legal/ConsentGate';
import { BusyLabel, SuccessCheck } from '../../ui/Feedback';
import { Icon } from '../../ui/Icon';
import { EmailCode, type EmailStep } from './EmailCode';
import { NO_PORTAL } from './Centered';
import { lastSignIn, rememberSignIn, type LastSignIn } from './signin';
import { oauthReturnError } from './onboarding';
import { beginGoogle, loadGis, type GoogleSession } from './google-identity';

type Want = 'google' | 'email' | null;
/** Where the card is: the choice, the address, the code, or the "You're in." beat. */
export type Step = 'choose' | 'email' | 'code' | 'done';
const ORDER: Step[] = ['choose', 'email', 'code', 'done'];

/** Instagram, Facebook, Snapchat and similar in-app browsers: Google refuses to sign in from inside them. */
export const inAppBrowser = (ua: string) => /Instagram|FBAN|FBAV|FB_IAB|Snapchat|Line\/|MicroMessenger|; wv\)/i.test(ua);

/**
 * Google first, email code second. Age and terms are asked here, on the first tap, before any provider
 * is opened: so the order is preview, age and terms, sign in.
 */
export function SignInPanel({
  auth,
  onStep,
  last: lastProp,
}: {
  auth: AuthApi;
  /** The card's title follows the step. Given only by a card that shows its own per-step heading. */
  onStep?: (s: Step, email: string) => void;
  last?: LastSignIn | null;
}) {
  const consented = hasCurrentConsent(useLegal((s) => s.consent));
  const { search, hash } = useLocation();
  const [mode, setMode] = useState<'choose' | 'email'>('choose');
  const [emailStep, setEmailStep] = useState<EmailStep>('address');
  const [done, setDone] = useState(false);
  const [last] = useState(() => (lastProp === undefined ? lastSignIn() : lastProp));
  const [want, setWant] = useState<Want>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Real builds sign in through Google Identity Services; the demo and a failed script load use the old path.
  const real = !(auth as { demo?: boolean }).demo;
  const session = useRef<GoogleSession | null>(null);
  const slot = useRef<HTMLDivElement>(null);
  const [email, setEmail] = useState(() => (last?.method === 'email' ? last.email ?? '' : ''));
  const exchanging = useRef(false);
  const busyRef = useRef(false);
  busyRef.current = busy;

  // Back from Google's own screen restores this page from the back/forward cache with the button still busy (the
  // redirect path), and closing Google's popup or prompt may say nothing at all. Whenever the person is back on
  // the page and the sign-in did not complete, the button works again: no refresh needed.
  useEffect(() => {
    const reset = () => {
      if (busyRef.current && !exchanging.current) setBusy(false);
    };
    const onShow = (e: PageTransitionEvent) => e.persisted && reset();
    const onVisible = () => document.visibilityState === 'visible' && reset();
    window.addEventListener('pageshow', onShow);
    window.addEventListener('focus', reset);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('focus', reset);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Warm the script while the panel is on screen; a failure here is handled when the person taps.
  useEffect(() => {
    if (real) loadGis().catch(() => undefined);
  }, [real]);

  // Real builds: once age and terms are answered, Google's own button takes the place of ours. Its click always opens
  // the account popup. (The One Tap prompt is not used for the button: browsers hold it back for hours after a
  // dismissal or when third-party cookies are blocked, and then the tap did nothing.) A fresh nonce per attempt.
  const [gis, setGis] = useState<'idle' | 'ready' | 'failed'>('idle');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!real || !consented || mode !== 'choose') return;
    let live = true;
    loadGis().then(
      (g) =>
        beginGoogle(g, auth, {
          onCredential: () => {
            exchanging.current = true;
            setBusy(true);
            rememberSignIn({ method: 'google' });
          },
          onSignedIn: () => setDone(true),
          onError: (e) => {
            exchanging.current = false;
            setBusy(false);
            setError(explain(e));
            if (live) setAttempt((n) => n + 1); // new nonce for the next try
          },
          onDismissed: () => setBusy(false),
          onNeedButton: () => undefined,
        }).then((sess) => {
          if (!live) return;
          session.current = sess;
          setGis('ready');
        }),
      () => live && setGis('failed'),
    );
    return () => {
      live = false;
    };
  }, [real, consented, mode, attempt, auth]);
  useEffect(() => {
    if (gis !== 'ready' || !slot.current) return;
    const el = slot.current;
    el.replaceChildren();
    session.current?.renderButton(el);
    // Google draws nothing (a 0x0 frame) when it refuses this address or its frame is blocked. Never leave an empty
    // space: if no visible button has appeared in time, bring ours back, which signs in through the redirect.
    const t = setTimeout(() => {
      const f = el.querySelector('iframe');
      if (!f || f.getBoundingClientRect().height < 20) setGis('failed');
    }, 4000);
    return () => clearTimeout(t);
  }, [gis, attempt, mode]);

  // Coming back from Google after Cancel: say so instead of showing a silent landing page.
  useEffect(() => {
    const back = oauthReturnError(search, hash);
    if (back === 'cancelled') setError('Sign-in was cancelled. You can try again.');
    else if (back === 'other') setError('Google sign-in did not finish. Try again, or use email.');
    if (back) window.history.replaceState(null, '', window.location.pathname);
  }, [search, hash]);

  useEffect(() => {
    if (!want || !consented) return;
    const w = want;
    setWant(null);
    if (w === 'email') return setMode('email');
    setBusy(true);
    exchanging.current = false;
    setError('');
    const redirect = () => {
      rememberSignIn({ method: 'google' });
      // The demo signs in on the spot; a real build leaves for Google's page, so no beat there.
      return auth.signInWithGoogle().then(
        () => !real && setDone(true),
        (e) => {
          setError(explain(e));
          setBusy(false);
        },
      );
    };
    // Real builds: Google's own button (rendered above once consent is in) does the sign-in. Only a script that
    // never loaded falls back to the redirect.
    if (!real || gis === 'failed') return void redirect();
    setBusy(false);
    // On success the session arrives through onChange (or the page leaves for Google), so `busy` is only cleared on failure.
  }, [want, consented, auth, real, gis]);

  const step: Step = done ? 'done' : mode === 'email' ? (emailStep === 'code' ? 'code' : 'email') : 'choose';
  const prev = useRef(step);
  const backward = ORDER.indexOf(step) < ORDER.indexOf(prev.current);
  useEffect(() => {
    prev.current = step;
  }, [step]);
  useEffect(() => onStep?.(step, email), [step, email, onStep]);
  const enter = backward ? 'anim-step-back' : 'anim-step';
  const onEmailStep = useCallback((s: EmailStep) => setEmailStep(s), []);
  const ring = 'ring-1 ring-ink-3 ring-offset-2 ring-offset-sheet';

  return (
    <div>
      {want && !consented && <ConsentGate force onExit={() => setWant(null)} />}
      <Morph>
        {done ? (
          <div key="done" role="status" className="anim-fade flex min-h-[92px] items-center gap-3 text-ink">
            <SuccessCheck size={28} />
            <p className="anim-appear text-[15px] font-semibold [animation-delay:120ms]">You&rsquo;re in.</p>
          </div>
        ) : mode === 'email' ? (
          <EmailCode
            auth={auth}
            email={email}
            onEmail={setEmail}
            onStep={onEmailStep}
            enter={enter}
            headed={!!onStep}
            onBack={() => {
              setEmailStep('address');
              setMode('choose');
            }}
            onDone={(address) => {
              rememberSignIn({ method: 'email', email: address });
              setDone(true);
            }}
          />
        ) : (
          <div key="choose" className={`grid gap-2.5 ${prev.current === 'choose' ? '' : enter}`}>
            {real && consented && gis === 'ready' ? (
              <div className="grid justify-items-center">
                <div ref={slot} aria-busy={busy} className="flex min-h-11 w-full max-w-[400px] justify-center [color-scheme:light]" />
                {busy && (
                  <p role="status" className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-ink-3">
                    <span aria-hidden="true" className="spinner" />
                    Signing you in
                  </p>
                )}
              </div>
            ) : (
              <button
                onClick={() => !busy && setWant('google')}
                disabled={real && consented && gis === 'idle'}
                aria-disabled={busy || undefined}
                className={`btn btn-primary h-11 w-full justify-center text-[14px] ${last?.method === 'google' ? ring : ''}`}
              >
                {real && consented && gis === 'idle' && !busy ? 'Loading Google' : <BusyLabel state={busy ? 'busy' : 'rest'} rest="Continue with Google" busy="Opening Google" />}
              </button>
            )}
            <button
              onClick={() => !busy && setWant('email')}
              aria-disabled={busy || undefined}
              className={`btn btn-secondary h-11 w-full justify-center gap-2 text-[14px] ${last?.method === 'email' ? ring : ''}`}
            >
              <Icon name="at" size={16} aria-hidden="true" />
              Use email
            </button>
            {real && inAppBrowser(navigator.userAgent) && (
              <p role="note" className="flex gap-1.5 text-[12.5px] text-ink-2">
                <Icon name="alert" size={14} aria-hidden="true" className="mt-[2px] flex-none" />
                You seem to be inside another app. Google may refuse to sign in here. Use email, or open this page in your browser.
              </p>
            )}
            {error && (
              <p role="alert" className="anim-error flex items-start gap-1.5 text-[13px] font-medium text-bad-ink">
                <Icon name="alert" size={14} aria-hidden="true" className="mt-[2px] flex-none" />
                {error}
              </p>
            )}
          </div>
        )}
      </Morph>
      {/* Shown on every step, most of all while the student is typing their details. */}
      <p className="mt-4 flex items-center gap-1.5 text-[12.5px] text-ink-3">
        <Icon name="lock" size={13} aria-hidden="true" className="flex-none" />
        {NO_PORTAL}
      </p>
    </div>
  );
}

/**
 * The step viewport: its height follows the step inside (--dur-slow), so the card grows and shrinks instead of
 * jumping. The 6px of padding inside the clip keeps focus rings and field halos visible.
 */
function Morph({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number | undefined>();
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setH(el.offsetHeight + 12));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="morph -m-1.5 p-1.5" style={{ height: h }}>
      <div ref={inner}>{children}</div>
    </div>
  );
}
