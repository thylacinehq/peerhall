import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import type { AuthApi } from '../../data/api/auth';
import { explain } from '../../data/api/errors';
import { useLegal } from '../../data/legal';
import { hasCurrentConsent } from '../../data/legal-rules';
import { ConsentGate } from '../legal/ConsentGate';
import { EmailCode } from './EmailCode';
import { NO_PORTAL } from './Centered';
import { oauthReturnError } from './onboarding';

type Want = 'google' | 'email' | null;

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
    setError('');
    auth
      .signInWithGoogle()
      .catch((e) => {
        setError(explain(e));
        setBusy(false);
      });
    // Google leaves the page on success, so `busy` only needs clearing when it failed.
  }, [want, consented, auth]);

  return (
    <div>
      {want && !consented && <ConsentGate force />}
      {mode === 'email' ? (
        <EmailCode auth={auth} onBack={() => setMode('choose')} />
      ) : (
        <div className="grid gap-2.5">
          <button onClick={() => setWant('google')} disabled={busy} className="btn btn-primary h-11 w-full justify-center text-[14px]">
            {busy ? 'Opening Google' : 'Continue with Google'}
          </button>
          <button onClick={() => setWant('email')} disabled={busy} className="btn btn-secondary h-11 w-full justify-center text-[14px]">
            Use email
          </button>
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
