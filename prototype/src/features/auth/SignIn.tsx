import { useState } from 'react';
import type { AuthApi } from '../../data/api/auth';
import { explain } from '../../data/api/errors';
import { Centered } from './Centered';

const field = 'h-11 w-full rounded-full border border-rule bg-paper px-4 text-[14px] outline-none placeholder:text-[var(--ph)] focus:border-verdigris';

/** Email magic link or Google. Both go through Supabase Auth; there is no password to forget or leak. */
export function SignIn({ auth }: { auth: AuthApi }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState<'email' | 'google' | null>(null);
  const [error, setError] = useState('');

  const go = async (kind: 'email' | 'google') => {
    setBusy(kind);
    setError('');
    try {
      if (kind === 'google') await auth.signInWithGoogle();
      else {
        await auth.signInWithEmail(email);
        setSent(email.trim());
      }
    } catch (e) {
      setError(explain(e));
    } finally {
      // Google leaves the page on success, so this only matters when it failed.
      setBusy(null);
    }
  };

  return (
    <Centered>
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">Peerhall</h1>
      <p className="mt-1 text-[13px] text-ink-2">Notes your class already has, placed on the KTU syllabus.</p>
      <div className="mt-6 rounded-tile border border-rule bg-sheet p-5 text-left">
        {sent ? (
          <div role="status" className="anim-appear">
            <p className="text-[14px] font-semibold">Check your inbox</p>
            <p className="mt-1 text-[13px] text-ink-2">
              We sent a sign-in link to <b className="font-semibold text-ink">{sent}</b>. Open it on this phone and you are in. It works once.
            </p>
            <button onClick={() => setSent(null)} className="hit mt-3 text-[13px] font-semibold text-ink-2 hover:text-ink">
              Use a different email
            </button>
          </div>
        ) : (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void go('email');
              }}
            >
              <label htmlFor="si-email" className="label-caps text-ink-3">
                Email
              </label>
              <input id="si-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@college.ac.in" className={`${field} mt-2`} />
              <button type="submit" disabled={busy !== null || !email.trim()} className="btn btn-primary mt-3 w-full justify-center">
                {busy === 'email' ? 'Sending the link' : 'Email me a link'}
              </button>
            </form>
            <p className="my-3 text-center text-[12px] text-ink-3">or</p>
            <button onClick={() => void go('google')} disabled={busy !== null} className="btn btn-secondary w-full justify-center">
              {busy === 'google' ? 'Opening Google' : 'Continue with Google'}
            </button>
          </>
        )}
        {error && (
          <p role="alert" className="mt-3 text-[13px] text-copper-ink">
            {error}
          </p>
        )}
      </div>
      <p className="mt-4 text-[12px] text-ink-3">The terms and the privacy notice are open to read without an account.</p>
      <p className="mt-1 text-[12px]">
        <a href={`${import.meta.env.BASE_URL}terms`} className="hit text-ink-2 underline">Terms</a>
        {' · '}
        <a href={`${import.meta.env.BASE_URL}privacy`} className="hit text-ink-2 underline">Privacy</a>
      </p>
    </Centered>
  );
}
