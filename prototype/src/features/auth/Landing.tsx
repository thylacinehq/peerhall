import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { AuthApi } from '../../data/api/auth';
import { isDemoAuth } from '../../data/api/demo-auth';
import { explain } from '../../data/api/errors';
import { useRealData } from '../../data/real-boot';
import { ErrorLine } from '../../ui/Feedback';
import { screenReady } from './arrival';
import { field } from './Centered';
import { Door } from './Door';
import { SignInPanel, type Step } from './SignInPanel';
import { isPlausibleCode, normalizeCode } from './onboarding';
import { drawLine, intoHome, letIn, settled, writeName } from './paper';
import { cardGreeting, lastSignIn } from './signin';
import { loadMyName } from './useMyName';

/**
 * sign: nobody is signed in. check: they just signed in and the server is being asked who they are.
 * arrive: they are in, and the page waits for Home and then becomes its first card.
 */
export type Phase = 'sign' | 'check' | 'arrive';

interface Props {
  auth: AuthApi;
  phase?: Phase;
  note?: string;
  /** Where signing in goes: only Home has a card for the page to become. */
  home?: boolean;
  /** The class is read and Home's code is here: draw it, still unseen. */
  onOpen?: () => void;
  /** The page has given way to the screen. */
  onDone?: () => void;
  /** Ask the server again. */
  onRetry?: () => void;
}

/**
 * The step between the landing page and the app. One component from the first tap to Home, so the words and the page
 * are never taken down in between.
 */
export function Landing({ phase = 'sign', ...p }: Props) {
  // True from the moment the sign-in went through, while the server is still being asked who this is.
  const [through, setThrough] = useState(false);
  if (phase === 'sign' && !through) return <SignIn auth={p.auth} note={p.note} onThrough={() => setThrough(true)} />;
  return phase === 'sign' ? <Opening {...p} phase="check" onRetry={reload} /> : <Opening {...p} phase={phase} />;
}

const reload = () => window.location.reload();

/** One title and subtitle per step, so nothing talks about a step the student has left. */
export function heading(step: Step | 'invite', email: string, demo: boolean): [string, string] {
  switch (step) {
    case 'email':
      return ['Your email.', 'We send you a 6-digit code.'];
    case 'code':
      return ['Check your inbox.', demo ? 'This is the demo, so no email is sent. Type any 6 digits.' : `Sent to ${email.trim()}. The code works for 10 minutes. Not there? Look in spam.`];
    case 'invite':
      return ['Your invite code.', 'Anyone in your class can share it, or the link.'];
    case 'done':
      return ['You\u2019re in.', 'Opening your page.'];
    default:
      return ['Sign in to start it.', 'No password to make.'];
  }
}

function SignIn({ auth, note, onThrough }: { auth: AuthApi; note?: string; onThrough: () => void }) {
  const [step, setStep] = useState<Step>('choose');
  const [address, setAddress] = useState('');
  const [invite, setInvite] = useState(false);
  const moved = useRef(false);
  const through = useRef(onThrough);
  through.current = onThrough;
  const onStep = useCallback((s: Step, email: string) => {
    if (s === 'done') return through.current();
    if (s !== 'choose') moved.current = true;
    setStep(s);
    setAddress(email);
  }, []);
  // Read once: the line does not change under the student while they type.
  const [last] = useState(lastSignIn);
  const at = invite ? 'invite' : step;
  const [title, sub] = heading(at, address, isDemoAuth(auth));
  // The first words are already on screen when the app takes over (first.js), so they do not come in again.
  const enter = moved.current || invite ? 'door-in' : '';

  return (
    <Door kind="sign">
      <div key={at} className={enter} aria-live="polite">
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      <section aria-label="Get started" className="door-in">
        {note && <p className="mb-2 font-semibold text-ink-2">{note}</p>}
        {last && at === 'choose' && <p className="mb-3 text-ink-2">{cardGreeting(last, 'morning')}</p>}
        {invite ? <InviteCode /> : <SignInPanel auth={auth} onStep={onStep} last={last} />}
        {(invite || at === 'choose') && (
          <button
            type="button"
            className="door-link press mt-3"
            onClick={() => {
              moved.current = true;
              setInvite(!invite);
            }}
          >
            <span>{invite ? 'Back to signing in' : 'I have an invite code'}</span>
          </button>
        )}
        <p className="door-fin">
          <a href={`${import.meta.env.BASE_URL}terms`}>Terms</a>
          <a href={`${import.meta.env.BASE_URL}privacy`}>Privacy</a>
        </p>
      </section>
    </Door>
  );
}

/** Most students arrive by an invite link, so typing a code is the quiet way in. It shows the class before any sign-in. */
function InviteCode() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const errId = useId();
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const c = normalizeCode(code);
        if (!isPlausibleCode(c)) return setError('Codes are 4 to 32 letters and numbers. Check it and try again.');
        navigate(`/j/${encodeURIComponent(c)}`);
      }}
    >
      <input
        autoFocus
        aria-label="Invite code or link"
        aria-invalid={!!error || undefined}
        aria-describedby={errId}
        value={code}
        onChange={(e) => {
          setCode(e.target.value);
          setError('');
        }}
        onPaste={(e) => {
          // A whole invite link becomes its code, ready to look up.
          const c = normalizeCode(e.clipboardData.getData('text'));
          if (!isPlausibleCode(c)) return;
          e.preventDefault();
          setCode(c);
          setError('');
        }}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="off"
        maxLength={120}
        placeholder="Paste a code or link"
        className={field}
      />
      <ErrorLine id={errId} message={error} className="mt-2" />
      <button type="submit" disabled={!code.trim()} className="btn btn-primary mt-3 w-full justify-center">
        Look up
      </button>
    </form>
  );
}

// ---------- signed in: the page is the loading screen ----------

/** After this long the wait is explained; after the second, there is a way to try again. */
const SLOW_MS = 3000;
const STUCK_MS = 15_000;
/** How far the line is once each part is done. The parts are real: the server's answer, the class and Home's code, Home's own files. */
const LINE = { in: 0.2, known: 0.45, read: 0.75, shown: 1 };

/** A server's own words can come through without an end or a capital. */
export const sentence = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`.replace(/([^.?!])$/, '$1.');

type Wait = 'sign-in' | 'class' | 'home';
export const WAITING: Record<Wait, string> = {
  'sign-in': 'Still checking your sign-in.',
  class: 'Still getting your class.',
  home: 'Still loading Home.',
};

/** Reads the class once the person is known to have one; the shell underneath shares the same read. */
function ClassRead({ onRead }: { onRead: (d: ReturnType<typeof useRealData>) => void }) {
  const data = useRealData();
  const told = useRef(onRead);
  told.current = onRead;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => told.current(data), [data.status, data.error]);
  return null;
}

function Opening({ phase, home = true, onOpen, onDone, onRetry = reload }: Props) {
  const [data, setData] = useState<Pick<ReturnType<typeof useRealData>, 'status' | 'error' | 'retry'>>({ status: 'loading', retry: onRetry });
  const [code, setCode] = useState<'wait' | 'ready' | Error>('wait');
  const [open, setOpen] = useState(false);
  const [late, setLate] = useState(0);
  const calls = useRef({ onOpen, onDone });
  calls.current = { onOpen, onDone };

  useEffect(() => {
    const gone = performance.now() - letIn();
    const timers = [SLOW_MS, STUCK_MS].map((ms, i) => window.setTimeout(() => setLate(i + 1), Math.max(0, ms - gone)));
    drawLine(LINE.in, LINE.known);
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  // The name goes on the page as soon as the server says it. Without one (someone new) the page waits for the name step.
  useEffect(() => {
    let live = true;
    loadMyName(() => undefined).then((n) => live && n && writeName(n), () => undefined);
    return () => {
      live = false;
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'arrive') return;
    drawLine(LINE.known, LINE.read);
    let live = true;
    (home ? import('../home/HomePage') : Promise.resolve()).then(
      () => live && setCode('ready'),
      (e: Error) => live && setCode(e),
    );
    return () => {
      live = false;
    };
  }, [phase, home]);

  const ready = phase === 'arrive' && data.status === 'ready' && code === 'ready';
  useEffect(() => {
    if (!ready) return;
    const stop = new AbortController();
    drawLine(LINE.read, LINE.shown);
    setOpen(true);
    calls.current.onOpen?.();
    void screenReady(stop.signal).then(async (s) => {
      drawLine(LINE.shown);
      await settled();
      if (stop.signal.aborted) return;
      await intoHome(s.card);
      if (!stop.signal.aborted) calls.current.onDone?.();
    });
    return () => stop.abort();
  }, [ready]);

  const read = phase === 'arrive' && <ClassRead onRead={setData} />;
  const failed = data.status === 'error' ? data.error : code instanceof Error ? code : undefined;
  if (failed)
    return (
      <Door kind="in">
        {read}
        <div role="alert">
          <h1>{data.status === 'error' ? 'Your class did not load.' : 'Home did not load.'}</h1>
          <p>{sentence(explain(failed))} You are signed in, and nothing you saved is lost.</p>
        </div>
        {/* A piece of the app that failed to download is not asked for twice by the browser: that one needs a reload. */}
        <button type="button" className="btn btn-primary w-full" onClick={data.status === 'error' ? data.retry : reload}>
          Try again
        </button>
      </Door>
    );
  const [title, sub] = heading('done', '', false);
  const wait: Wait = phase === 'check' ? 'sign-in' : open ? 'home' : 'class';
  return (
    <Door kind="in" under={open}>
      {read}
      <div role="status">
        <h1 className="door-in">{title}</h1>
        <p className="door-in">{sub}</p>
        {late > 0 && <p className="door-in door-wait">{WAITING[wait]}</p>}
      </div>
      {late > 1 && !open && (
        <div className="door-in mt-3">
          <p className="mb-4 text-ink-2">Your connection may be slow or down. Nothing you saved is lost.</p>
          <button type="button" className="btn btn-secondary w-full" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
    </Door>
  );
}
