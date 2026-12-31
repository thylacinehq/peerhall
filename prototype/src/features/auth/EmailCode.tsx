import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { AuthApi } from '../../data/api/auth';
import { isDemoAuth } from '../../data/api/demo-auth';
import { explain } from '../../data/api/errors';
import { BusyLabel, ErrorLine } from '../../ui/Feedback';
import { otpFailure, otpMessage, remaining, RESEND_SECONDS, sendRateMessage } from './onboarding';
import { CODE_TITLE, codeIsClear, countdownLabel, emailLooksComplete, extractCode, mailShortcut, suggestEmail } from './signin';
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

/** The sending state stays up at least this long, so a fast API still shows that something happened. */
const MIN_SEND_MS = 400;
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

export type EmailStep = 'address' | 'code';

/**
 * Email address, then the six digits from the email. No password, no link to open on another device.
 * The card around it owns the title and subtitle for each step (`onStep`); `enter` is the step's entry animation.
 */
export function EmailCode({
  auth,
  onBack,
  email: initial = '',
  onEmail,
  onStep,
  onDone,
  enter = 'anim-step',
  headed = false,
}: {
  auth: AuthApi;
  onBack: () => void;
  email?: string;
  onEmail?: (e: string) => void;
  onStep?: (s: EmailStep) => void;
  onDone?: (email: string) => void;
  enter?: string;
  /** The card around it already says "Check your inbox" and the address, so the step leaves them out. */
  headed?: boolean;
}) {
  const [email, setEmailState] = useState(initial);
  const setEmail = (v: string) => {
    setEmailState(v);
    onEmail?.(v);
  };
  const [step, setStepState] = useState<EmailStep>('address');
  const [back, setBack] = useState(false);
  const setStep = (s: EmailStep) => {
    setBack(s === 'address');
    setStepState(s);
  };
  const [code, setCode] = useState('');
  const [until, setUntil] = useState(0);
  const [busy, setBusyState] = useState<'send' | 'verify' | null>(null);
  // The page-wide paste listener keeps the first render's take(); it reads busy here, never through a stale closure.
  const busyRef = useRef<'send' | 'verify' | null>(null);
  const setBusy = (b: 'send' | 'verify' | null) => {
    busyRef.current = b;
    setBusyState(b);
  };
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [suggest, setSuggest] = useState<string | null>(null);
  const asked = useRef('');
  const [failed, setFailed] = useState(false);
  // Six digits that came out of a messy paste: shown, but they wait for a press instead of signing in by themselves.
  const [held, setHeld] = useState(false);
  const left = useCountdown(until);
  const codeRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const errId = useId();

  useEffect(() => onStep?.(step), [step, onStep]);

  // Escape steps back: the code step to the address, the address step to the choice of Google or email.
  // Not from inside the email field: there Escape closes the browser's autofill list, and losing the step would hurt.
  const backRef = useRef(onBack);
  backRef.current = onBack;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (step === 'code') toAddress();
      else if (e.target !== emailRef.current) backRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // toAddress only calls state setters, which never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  const toAddress = () => {
    setStep('address');
    setError('');
    setNote('');
    setFailed(false);
  };

  // The code step: the tab says the code is on its way, coming back from the mail app lands in the code field,
  // and a paste anywhere on the page fills it.
  useEffect(() => {
    if (step !== 'code') return;
    codeRef.current?.focus();
    const title = document.title;
    document.title = CODE_TITLE;
    const refocus = () => {
      if (document.visibilityState === 'visible' && document.activeElement !== codeRef.current) codeRef.current?.focus();
    };
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t === codeRef.current || (t && /^(INPUT|TEXTAREA)$/.test(t.tagName))) return;
      const raw = e.clipboardData?.getData('text') ?? '';
      if (!extractCode(raw)) return;
      e.preventDefault();
      codeRef.current?.focus();
      take(raw);
    };
    document.addEventListener('visibilitychange', refocus);
    window.addEventListener('focus', refocus);
    document.addEventListener('paste', onPaste);
    return () => {
      document.title = title;
      document.removeEventListener('visibilitychange', refocus);
      window.removeEventListener('focus', refocus);
      document.removeEventListener('paste', onPaste);
    };
    // take() reads busy through state at call time; re-running on every render would reset the title.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // "New code sent" goes away on its own after 6s.
  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(''), 6000);
    return () => window.clearTimeout(t);
  }, [note]);

  const send = async () => {
    setBusy('send');
    setError('');
    setNote('');
    try {
      const resend = step === 'code';
      await Promise.all([auth.sendEmailCode(email.trim()), wait(MIN_SEND_MS)]);
      setCode('');
      setFailed(false);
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

  const submitAddress = () => {
    const t = email.trim();
    if (!emailLooksComplete(t)) {
      setError('That email looks incomplete. Check for the @ and the part after it.');
      emailRef.current?.focus();
      return;
    }
    // A likely typo stops the first send once: a wrong address costs a full minute's wait.
    const s = suggestEmail(t);
    if (s && asked.current !== t) {
      asked.current = t;
      setSuggest(s);
      return;
    }
    void send();
  };

  const verify = async (token: string) => {
    setBusy('verify');
    setHeld(false);
    setError('');
    try {
      await auth.verifyEmailCode(email.trim(), token);
      onDone?.(email.trim());
      // The session arrives through onChange and the gate moves on; the card shows "You're in." meanwhile.
    } catch (e) {
      const kind = otpFailure(e as Error);
      setError(kind === 'wrong' ? 'That code did not match. Check the newest email.' : otpMessage[kind]);
      // A wrong code is cleared, so the next try starts empty instead of making the student delete six digits.
      if (kind === 'wrong') {
        setCode('');
        codeRef.current?.focus();
      } else setFailed(true);
      setBusy(null);
    }
  };

  const take = (raw: string) => {
    // A second paste while the first code is being checked would spend the single-use code twice.
    if (busyRef.current === 'verify') return;
    const v = extractCode(raw);
    setCode(v);
    setError('');
    const clear = codeIsClear(raw);
    setHeld(v.length === 6 && !clear);
    if (v.length === 6 && clear) void verify(v);
  };

  if (step === 'address') {
    return (
      <form
        key="address"
        noValidate
        className={back ? 'anim-step-back' : enter}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) submitAddress();
        }}
      >
        <BackButton onClick={onBack}>Back</BackButton>
        <label htmlFor="ec-email" className={headed ? 'sr-only' : 'label-caps text-ink-3'}>
          Email
        </label>
        <input
          id="ec-email"
          ref={emailRef}
          type="email"
          autoFocus
          autoComplete="email"
          enterKeyHint="send"
          readOnly={busy === 'send'}
          aria-invalid={!!error || undefined}
          aria-describedby={errId}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setError('');
            setSuggest(null);
          }}
          onBlur={() => setSuggest(suggestEmail(email))}
          placeholder="you@example.com"
          className={`${field} mt-2 ${busy === 'send' ? 'opacity-70' : ''}`}
        />
        {suggest && (
          <p className="anim-appear mt-1 text-[13px] text-ink-2">
            Did you mean{' '}
            <button
              type="button"
              onClick={() => {
                setEmail(suggest);
                setSuggest(null);
                emailRef.current?.focus();
              }}
              className="hit min-h-11 font-semibold text-ink underline"
            >
              {suggest}
            </button>
            ?
          </p>
        )}
        <ErrorLine id={errId} message={error} className="mt-2" />
        <p className="mt-2 text-[12.5px] text-ink-3">Any email you read works.</p>
        <button type="submit" disabled={!email.trim()} aria-disabled={busy !== null || undefined} className="btn btn-primary mt-3 w-full justify-center">
          <BusyLabel state={busy === 'send' ? 'busy' : 'rest'} rest="Send the code" busy="Sending the code" />
        </button>
      </form>
    );
  }

  const mail = mailShortcut(email);
  const demo = isDemoAuth(auth);
  return (
    <form
      key="code"
      className={enter}
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === 6 && !busyRef.current) void verify(code);
      }}
    >
      <BackButton onClick={toAddress}>Back to email</BackButton>
      {headed ? null : demo ? (
        <p className="text-[13px] text-ink-2">This is the demo, so no email is sent. Type any 6 digits.</p>
      ) : (
        (
          <>
            <p className="text-[14px] font-semibold">Check your inbox</p>
            <p className="mt-1 text-[13px] text-ink-2">
              We sent a 6-digit code to <b className="break-all font-semibold text-ink">{email.trim()}</b>. It works for 10 minutes. If it is not there, look in spam.
            </p>
          </>
        )
      )}
      <CodeSlots
        inputRef={codeRef}
        value={code}
        busy={busy === 'verify'}
        describedBy={errId}
        invalid={!!error}
        onChange={take}
      />
      {code.length === 6 && (failed || held) ? (
        <button type="submit" aria-disabled={busy !== null || undefined} className="btn btn-primary mt-3 w-full justify-center">
          <BusyLabel state={busy === 'verify' ? 'busy' : 'rest'} rest={failed ? 'Try again' : 'Sign in'} busy="Checking" />
        </button>
      ) : (
        // Enter still submits; the code signs in by itself at the sixth digit.
        <button type="submit" tabIndex={-1} aria-hidden="true" className="sr-only">
          Sign in
        </button>
      )}
      <ErrorLine id={errId} message={error} className="mt-3" />
      {note && (
        <p role="status" className="anim-appear mt-3 text-[13px] text-ink-2">
          {note}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 text-[13px]">
        <button
          type="button"
          onClick={() => void send()}
          disabled={left > 0 || busy !== null}
          className="hit relative min-h-11 font-semibold text-ink-2 hoverable:text-ink disabled:cursor-not-allowed disabled:text-ink-3"
        >
          {busy === 'send' ? 'Sending' : left > 0 ? `New code in ${countdownLabel(left)}` : 'Send a new code'}
          {left > 0 && <ResendDrain key={until} until={until} />}
        </button>
        {mail && !demo && (
          <a href={mail.href} target="_blank" rel="noreferrer" className="hit inline-flex min-h-11 items-center font-semibold text-ink-2 underline decoration-1 hoverable:text-ink hoverable:decoration-2">
            {mail.label}
          </a>
        )}
      </div>
    </form>
  );
}

/**
 * The line under "New code in 0:42". Its negative delay is worked out once, at mount: recomputing it on each
 * countdown tick kept pushing the animation forward, so the line ran out at about half time.
 */
function ResendDrain({ until }: { until: number }) {
  const [delay] = useState(() => (until - RESEND_SECONDS * 1000 - Date.now()) / 1000);
  return (
    <span
      aria-hidden="true"
      className="resend-drain absolute inset-x-0 bottom-2 h-[2px] rounded-full bg-ink-3"
      style={{ animationDelay: `${Math.min(0, delay)}s` }}
    />
  );
}

function BackButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="hit group -ml-1 mb-2 flex min-h-11 w-fit items-center gap-1 rounded-card px-2 text-[14px] font-semibold text-ink-2 hoverable:text-ink">
      <span aria-hidden="true" className="transition-[translate] duration-[var(--dur-fast)] group-hover:-translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0">
        &lsaquo;
      </span>{' '}
      {children}
    </button>
  );
}

/**
 * One real input (what OTP autofill needs) laid transparently over six slot boxes. Paste anything: the digits are
 * read out of it. The slot at the caret is lit while the field has focus.
 */
function CodeSlots({
  inputRef,
  value,
  busy,
  invalid,
  describedBy,
  onChange,
}: {
  inputRef: RefObject<HTMLInputElement>;
  value: string;
  busy: boolean;
  invalid: boolean;
  describedBy: string;
  onChange: (v: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <div className="relative mt-3 w-fit">
      <div aria-hidden="true" className="flex gap-2 lg:gap-2.5">
        {Array.from({ length: 6 }, (_, i) => {
          const d = value[i];
          const at = focused && !busy && i === Math.min(value.length, 5);
          return (
            <span
              key={i}
              style={busy ? { animationDelay: `${i * 30}ms` } : undefined}
              className={`relative grid h-[52px] w-11 place-items-center rounded-card border bg-sunk font-mono text-[22px] font-medium text-ink transition-colors duration-[var(--dur-fast)] lg:w-[clamp(44px,calc(var(--p-r,16px)*3.4),64px)] ${
                busy ? 'slot-sweep border-rule opacity-70' : at ? 'border-verdigris' : 'border-rule'
              }`}
            >
              {d && <span key={`${i}${d}`} className="anim-digit">{d}</span>}
              {at && !d && <span className="hero-caret h-6 w-[2px] bg-ink" />}
            </span>
          );
        })}
      </div>
      <input
        id="ec-code"
        ref={inputRef}
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label="6-digit code"
        // Read by screen readers as a hint; drawn transparent, the empty slots are the visible hint.
        placeholder="6 digits"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        readOnly={busy}
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value)}
        onPaste={(e) => {
          const raw = e.clipboardData.getData('text');
          if (!extractCode(raw)) return;
          e.preventDefault();
          onChange(raw);
        }}
        // Transparent text and caret: the slots draw the digits. 16px stops iOS zooming in.
        className="code-input absolute inset-0 h-full w-full cursor-text rounded-card border-0 bg-transparent text-[16px] text-transparent caret-transparent outline-none placeholder:text-transparent selection:bg-transparent"
      />
    </div>
  );
}
