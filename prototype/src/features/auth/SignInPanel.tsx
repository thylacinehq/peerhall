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
  const [showButton, setShowButton] = useState(false);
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

  useEffect(() => {
    if (showButton && slot.current) session.current?.renderButton(slot.current);
  }, [showButton]);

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
    if (!real) return void redirect();
    loadGis().then(
      (gis) =>
        beginGoogle(gis, auth, {
          onCredential: () => void (exchanging.current = true),
          onError: (e) => {
            exchanging.current = false;
            setError(explain(e));
            setBusy(false);
          },
          onDismissed: () => setBusy(false),
          onNeedButton: () => {
            setBusy(false);
            setShowButton(true);
          },
        }).then((g) => {
          session.current = g;
          g.prompt();
        }),
      // The script never arrived (blocked, offline, too slow): the Supabase redirect still signs them in.
      () => void redirect(),
    ).catch((e) => {
      setError(explain(e));
      setBusy(false);
    });
    // On success the session arrives through onChange (or the page leaves for Google), so `busy` is only cleared on failure.
  }, [want, consented, auth]);

  return (
    <div>
      {want && !consented && <ConsentGate force onExit={() => setWant(null)} />}
      {mode === 'email' ? (
        <EmailCode auth={auth} email={email} onEmail={setEmail} onBack={() => setMode('choose')} />
      ) : (
        <div className="grid gap-2.5">
          <button onClick={() => setWant('google')} disabled={busy} className="btn btn-primary h-11 w-full justify-center text-[14px]">
            {busy ? 'Opening Google' : 'Continue with Google'}
          </button>
          <button onClick={() => setWant('email')} disabled={busy} className="btn btn-secondary h-11 w-full justify-center text-[14px]">
            Use email
          </button>
          {showButton && (
            <div className="grid justify-items-center gap-1.5">
              <p className="text-[12.5px] text-ink-3">Your browser held back the quick prompt. Use Google's button:</p>
              <div ref={slot} className="min-h-10 w-full max-w-[400px]" />
            </div>
          )}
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
