import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import type { AuthApi } from '../../data/api/auth';
import { explain } from '../../data/api/errors';
import { useLegal } from '../../data/legal';
import { hasCurrentConsent } from '../../data/legal-rules';
import { ConsentGate } from '../legal/ConsentGate';
import { EmailCode } from './EmailCode';
import { NO_PORTAL } from './Centered';
import { oauthReturnError } from './onboarding';
import { beginGoogle, loadGis, type GoogleSession } from './google-identity';

type Want = 'google' | 'email' | null;

/** Instagram, Facebook, Snapchat and similar in-app browsers: Google refuses to sign in from inside them. */
export const inAppBrowser = (ua: string) => /Instagram|FBAN|FBAV|FB_IAB|Snapchat|Line\/|MicroMessenger|; wv\)/i.test(ua);

/**
 * Google first, email code second. Age and terms are asked here, on the first tap, before any provider
 * is opened: so the order is preview, age and terms, sign in.
 */
export function SignInPanel({ auth }: { auth: AuthApi }) {
  const consented = hasCurrentConsent(useLegal((s) => s.consent));
  const { search, hash } = useLocation();
  const [mode, setMode] = useState<'choose' | 'email'>('choose');
  const [want, setWant] = useState<Want>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Real builds sign in through Google Identity Services; the demo and a failed script load use the old path.
  const real = !(auth as { demo?: boolean }).demo;
  const session = useRef<GoogleSession | null>(null);
  const slot = useRef<HTMLDivElement>(null);
  const [email, setEmail] = useState('');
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
          },
          onSignedIn: () => undefined,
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
    const redirect = () =>
      auth.signInWithGoogle().catch((e) => {
        setError(explain(e));
        setBusy(false);
      });
    // Real builds: Google's own button (rendered above once consent is in) does the sign-in. Only a script that
    // never loaded falls back to the redirect.
    if (!real || gis === 'failed') return void redirect();
    setBusy(false);
    // On success the session arrives through onChange (or the page leaves for Google), so `busy` is only cleared on failure.
  }, [want, consented, auth, real, gis]);

  return (
    <div>
      {want && !consented && <ConsentGate force onExit={() => setWant(null)} />}
      {mode === 'email' ? (
        <EmailCode auth={auth} email={email} onEmail={setEmail} onBack={() => setMode('choose')} />
      ) : (
        <div className="grid gap-2.5">
          {real && consented && gis === 'ready' ? (
            <div className="grid justify-items-center">
              <div ref={slot} aria-busy={busy} className="flex min-h-11 w-full max-w-[400px] justify-center [color-scheme:light]" />
              {busy && <p role="status" className="mt-1.5 text-[12.5px] text-ink-3">Signing you in</p>}
            </div>
          ) : (
            <button onClick={() => setWant('google')} disabled={busy || (real && consented && gis === 'idle')} className="btn btn-primary h-11 w-full justify-center text-[14px]">
              {busy ? 'Opening Google' : real && consented && gis === 'idle' ? 'Loading Google' : 'Continue with Google'}
            </button>
          )}
          <button onClick={() => setWant('email')} disabled={busy} className="btn btn-secondary h-11 w-full justify-center text-[14px]">
            Use email
          </button>
          {real && inAppBrowser(navigator.userAgent) && (
            <p role="note" className="text-[12.5px] text-ink-2">You seem to be inside another app. Google may refuse to sign in here. Use email, or open this page in your browser.</p>
          )}
          {error && (
            <p role="alert" className="anim-appear text-[13px] font-semibold text-ink">
              {error}
            </p>
          )}
          <p className="text-[12.5px] text-ink-3">{NO_PORTAL}</p>
        </div>
      )}
    </div>
  );
}
