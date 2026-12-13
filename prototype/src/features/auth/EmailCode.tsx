import { useEffect, useRef, useState } from 'react';
import type { AuthApi } from '../../data/api/auth';
import { isDemoAuth } from '../../data/api/demo-auth';
import { explain } from '../../data/api/errors';
import { digitsOnly, otpFailure, otpMessage, remaining, RESEND_SECONDS, sendRateMessage } from './onboarding';
import { field } from './Centered';

/** Seconds left on a countdown that ends at `until` (ms). Ticks once a second and stops at 0. */
export function useCountdown(until: number): number {
  const [left, setLeft] = useState(() => remaining(until, Date.now()));
  useEffect(() => {
    setLeft(remaining(until, Date.now()));
    const id = window.setInterval(() => {
      const n = remaining(until, Date.now());
      setLeft(n);
      if (n === 0) window.clearInterval(id);
    }, 500);
    return () => window.clearInterval(id);
  }, [until]);
  return left;
}

/** Email address, then the six digits from the email. No password, no link to open on another device. */
export function EmailCode({ auth, onBack, email: initial = '', onEmail }: { auth: AuthApi; onBack: () => void; email?: string; onEmail?: (e: string) => void }) {
  const [email, setEmailState] = useState(initial);
  const setEmail = (v: string) => {
    setEmailState(v);
    onEmail?.(v);
  };
  const [step, setStep] = useState<'address' | 'code'>('address');
  const [code, setCode] = useState('');
  const [until, setUntil] = useState(0);
  const [busy, setBusy] = useState<'send' | 'verify' | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const left = useCountdown(until);
  const codeRef = useRef<HTMLInputElement>(null);

  // Escape steps back: the code step to the address, the address step to the choice of Google or email.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (step === 'code') toAddress();
      else onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const toAddress = () => {
    setStep('address');
    setError('');
    setNote('');
  };

  useEffect(() => {
    if (step === 'code') codeRef.current?.focus();
  }, [step]);

  const send = async () => {
    setBusy('send');
    setError('');
    setNote('');
    try {
      const resend = step === 'code';
      await auth.sendEmailCode(email);
      setCode('');
      if (resend) setNote('New code sent. Use the newest email.');
      setUntil(Date.now() + RESEND_SECONDS * 1000);
      setStep('code');
    } catch (e) {
      const kind = otpFailure(e as Error);
      // A 429 on SENDING is not "a code was sent": say what it really is, and stay where the person is.
      setError(kind === 'rate' ? sendRateMessage(e as Error) : kind === 'other' ? explain(e) : otpMessage[kind]);
    } finally {
      setBusy(null);
    }
  };

  const verify = async (token: string) => {
    setBusy('verify');
    setError('');
    try {
      await auth.verifyEmailCode(email, token);
      // The session arrives through onChange and the gate moves on; keep the button busy until it does.
    } catch (e) {
      setError(otpMessage[otpFailure(e as Error)]);
      // A wrong code is cleared, so the next try starts empty instead of making the student delete six digits.
      if (otpFailure(e as Error) === 'wrong') {
        setCode('');
        codeRef.current?.focus();
      }
      setBusy(null);
    }
  };

  if (step === 'address') {
    return (
      <form
        className="anim-appear"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <button type="button" onClick={onBack} className="hit -ml-1 mb-2 flex min-h-11 w-fit items-center gap-1 rounded-card px-2 text-[14px] font-semibold text-ink-2 hoverable:text-ink">
          <span aria-hidden="true">&lsaquo;</span> Back
        </button>
        <label htmlFor="ec-email" className="label-caps text-ink-3">
          Email
        </label>
        <input id="ec-email" type="email" required autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={`${field} mt-2`} />
        <p className="mt-2 text-[12.5px] text-ink-3">Any email you read works. We send a 6-digit code.</p>
        <button type="submit" disabled={busy !== null || !email.trim()} className="btn btn-primary mt-3 w-full justify-center">
          {busy === 'send' ? 'Sending the code' : 'Email me a code'}
        </button>
        {error && <Problem>{error}</Problem>}
      </form>
    );
  }

  const gmail = /@(gmail|googlemail)\.com$/i.test(email.trim());
  return (
    <form
      className="anim-appear"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === 6 && !busy) void verify(code);
      }}
    >
      <button type="button" onClick={toAddress} className="hit -ml-1 mb-2 flex min-h-11 w-fit items-center gap-1 rounded-card px-2 text-[14px] font-semibold text-ink-2 hoverable:text-ink">
        <span aria-hidden="true">&lsaquo;</span> Back to email
      </button>
      <p className="text-[14px] font-semibold">Check your inbox</p>
      <p className="mt-1 text-[13px] text-ink-2">
        {isDemoAuth(auth) ? (
          <>This is the demo, so no email is sent. Type any 6 digits.</>
        ) : (
          <>
            We sent a 6-digit code to <b className="break-all font-semibold text-ink">{email.trim()}</b>. It works for 10 minutes. If it is not there, look in spam.
          </>
        )}
      </p>
      <label htmlFor="ec-code" className="label-caps mt-4 block text-ink-3">
        Code
      </label>
      <input
        id="ec-code"
        ref={codeRef}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        value={code}
        onChange={(e) => {
          const v = digitsOnly(e.target.value);
          setCode(v);
          setError('');
          if (v.length === 6 && !busy) void verify(v);
        }}
        placeholder="000000"
        aria-label="6-digit code"
        className={`${field} mt-2 text-center font-mono text-[20px] tracking-[0.4em]`}
      />
      <button type="submit" disabled={busy !== null || code.length !== 6} className="btn btn-primary mt-3 w-full justify-center">
        {busy === 'verify' ? 'Checking' : 'Sign in'}
      </button>
      {note && <p role="status" className="mt-3 text-[13px] text-ink-2">{note}</p>}
      {error && <Problem>{error}</Problem>}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
        <button type="button" onClick={() => void send()} disabled={left > 0 || busy !== null} className="hit font-semibold text-ink-2 hoverable:text-ink disabled:cursor-not-allowed disabled:text-ink-3 disabled:hoverable:text-ink-3">
          {left > 0 ? `Send a new code in ${left}s` : 'Send a new code'}
        </button>
        {gmail && (
          <a href="https://mail.google.com/" target="_blank" rel="noreferrer" className="hit font-semibold text-ink-2 underline hoverable:text-ink">
            Open Gmail
          </a>
        )}
      </div>
    </form>
  );
}

function Problem({ children }: { children: string }) {
  return (
    <p role="alert" className="anim-appear mt-3 text-[13px] font-semibold text-ink">
      {children}
    </p>
  );
}
