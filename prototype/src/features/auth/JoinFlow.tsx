import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import type { AuthApi } from '../../data/api/auth';
import { explain } from '../../data/api/errors';
import { Avatar } from '../../ui/Avatar';
import { BusyLabel, ErrorLine, FieldHelper, SUCCESS_HOLD_MS, visibleError, type Busy } from '../../ui/Feedback';
import { SkeletonSwap } from '../../ui/Skeleton';
import { ClassCard, ClassCardSkeleton } from './ClassCard';
import { field } from './Centered';
import { loadDraft } from './joinSteps';
import { Door } from './Door';
import { AskButton, CodeField, StepSwap } from './Doorway';
import { writeName } from './paper';
import { loadMyName } from './useMyName';
import { usePeek } from './InvitePreview';
import { clearCode, forgetConfirmed, normalizeCode, pendingCode, rememberCode, wasConfirmed } from './onboarding';

const StartClass = lazy(() => import('./StartClass').then((m) => ({ default: m.StartClass })));

type Step = 'name' | 'code' | 'confirm' | 'nocode' | 'start';
/** How far along each step is, so a move to a lower one slides back. */
const ORDER: Record<Step, number> = { name: 0, code: 1, nocode: 2, confirm: 2, start: 3 };

interface Props {
  auth: AuthApi;
  userId: string;
  email?: string;
  needsName: boolean;
  suggestedName: string;
  /** Called after the name is saved or the class is joined, so the gate re-reads who this person is. */
  onDone: () => void;
}

/** Signed in, no class yet: name (S7), then the code (S8), the class to confirm (S9), or "no code" (S9b). */
export function JoinFlow({ auth, userId, email, needsName, suggestedName, onDone }: Props) {
  const { pathname } = useLocation();
  // A link opened while signed in (/j/CODE) counts as a carried code.
  const fromUrl = /^\/j\/([^/]+)/.exec(pathname)?.[1];
  const [code, setCode] = useState(() => (fromUrl ? normalizeCode(decodeURIComponent(fromUrl)) : (pendingCode() ?? '')));
  const [named, setNamed] = useState(!needsName);
  // A half-finished "start your class" in this tab picks up where it was, after a trip to WhatsApp and back.
  const [step, setStepRaw] = useState<Step>(needsName ? 'name' : code ? 'confirm' : loadDraft() ? 'start' : 'code');
  const [back, setBack] = useState(false);
  const setStep = (s: Step) => {
    setBack(ORDER[s] < ORDER[step]);
    setStepRaw(s);
  };

  useEffect(() => {
    if (fromUrl) rememberCode(code);
  }, [fromUrl, code]);

  // A join request still waiting for a classmate to say yes must survive a reload: go back to waiting, not to the code box.
  useEffect(() => {
    if (needsName || code) return;
    let live = true;
    auth.classes.myRequestStatus().then(
      (st) => live && st === 'pending' && setStepRaw('start'),
      () => undefined,
    );
    return () => {
      live = false;
    };
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The page says whose it is. Someone new sees their name appear on it as they type it (NameStep).
  useEffect(() => {
    void import('./Landing'); // the next screen, after joining
    if (!needsName) loadMyName(() => undefined).then((n) => n && writeName(n), () => undefined);
  }, [needsName]);

  const afterName = () => {
    setNamed(true);
    setStep(code ? 'confirm' : 'code');
  };
  const signOut = () => void auth.signOut().then(onDone, onDone);
  const toCode = (c: string) => {
    rememberCode(c);
    setCode(c);
    setStep('confirm');
  };

  return (
    <Door account={{ email, onSignOut: signOut }}>
      <StepSwap k={step} back={back}>
        {step === 'name' && !named && <NameStep auth={auth} userId={userId} initial={suggestedName} onSaved={afterName} />}
        {step === 'code' && <CodeStep initial={code} onCheck={toCode} onNoCode={() => setStep('nocode')} />}
        {step === 'confirm' && (
          <ConfirmStep
            auth={auth}
            code={code}
            onJoined={() => {
              clearCode();
              onDone();
            }}
            onCode={(c) => {
              rememberCode(c);
              setCode(c);
            }}
            onNotMine={() => {
              clearCode();
              setCode('');
              setStep('code');
            }}
          />
        )}
        {step === 'nocode' && <NoCodeStep onStart={() => setStep('start')} onBack={() => setStep('code')} />}
        {step === 'start' && (
          <Suspense fallback={<p role="status" className="text-[14px] text-ink-2">Loading</p>}>
            <StartClass auth={auth} email={email} onBack={() => setStep('nocode')} onHaveCode={() => setStep('code')} onDone={onDone} />
          </Suspense>
        )}
      </StepSwap>
    </Door>
  );
}

const h1 = 'text-[24px] font-semibold leading-tight tracking-[-0.02em]';

/** S7. One field, prefilled from Google when it gave a name, with a preview of how the class will see it. */
function NameStep({ auth, userId, initial, onSaved }: { auth: AuthApi; userId: string; initial: string; onSaved: () => void }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [seen, setSeen] = useState({ blurred: false, submitted: false });
  const clean = name.trim();
  useEffect(() => writeName(clean), [clean]);
  const short = visibleError(clean.length < 2 ? 'Use at least 2 letters.' : null, seen);
  const shown = short ?? (error || null);
  const save = async () => {
    setSeen((s) => ({ ...s, submitted: true }));
    if (clean.length < 2) return;
    setBusy(true);
    setError('');
    try {
      await auth.setName(userId, name);
      onSaved();
    } catch (e) {
      setError(explain(e));
      setBusy(false);
    }
  };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h1 className={h1}>What should your class call you?</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">This is the name your classmates see.</p>
      <label htmlFor="nm" className="label-caps mt-5 block text-ink-3">
        Name
      </label>
      <input
        id="nm"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setError('');
        }}
        onBlur={() => setSeen((s) => ({ ...s, blurred: true }))}
        autoFocus
        autoComplete="name"
        enterKeyHint="next"
        maxLength={60}
        aria-invalid={!!shown || undefined}
        aria-describedby="nm-err"
        placeholder="Your first name, e.g. Asha"
        className={`${field} mt-2 ${shown ? 'border-bad' : ''}`}
      />
      <ErrorLine id="nm-err" message={shown} className="mt-2" />
      <FieldHelper open={clean.length > 0}>
        <span className="flex items-center gap-2 pt-1">
          Your class sees:
          <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-sunk py-0.5 pl-0.5 pr-2.5 text-[13px] text-ink">
            <Avatar id={userId} name={clean || '?'} size={24} />
            <span className="truncate">{clean}</span>
          </span>
        </span>
      </FieldHelper>
      <button type="submit" disabled={busy} className="btn btn-primary mt-4 h-11 w-full justify-center text-[14px]">
        <BusyLabel state={busy ? 'busy' : 'rest'} rest="Continue" busy="Saving" />
      </button>
    </form>
  );
}

/** S8. Type or paste a code (or a whole message with one in it), or say there is none. */
function CodeStep({ initial, onCheck, onNoCode }: { initial: string; onCheck: (c: string) => void; onNoCode: () => void }) {
  return (
    <div>
      <h1 className={h1}>Join your class</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">Anyone in your class can share the code or the link. Paste either one, or the whole message.</p>
      <div className="mt-5">
        <CodeField initial={initial} cta="Check this class" onCheck={onCheck} autoFocus />
      </div>
      <button type="button" onClick={onNoCode} className="btn btn-tertiary mt-1 h-11 w-full justify-center text-[14px]">
        I don't have a code
      </button>
    </div>
  );
}

/** S9. The class the code points at, shown before the join so a typo cannot quietly put someone in the wrong one. */
function ConfirmStep({ auth, code, onJoined, onCode, onNotMine }: { auth: AuthApi; code: string; onJoined: () => void; onCode: (c: string) => void; onNotMine: () => void }) {
  const { view, retry } = usePeek(code);
  const [state, setState] = useState<Busy>('rest');
  const [error, setError] = useState('');
  const hold = useRef(0);
  useEffect(() => () => window.clearTimeout(hold.current), []);
  const join = async () => {
    setState('busy');
    setError('');
    try {
      await auth.joinClass(code);
      // The check holds a beat so the student sees it worked before the screen changes.
      setState('done');
      hold.current = window.setTimeout(onJoined, SUCCESS_HOLD_MS);
    } catch (e) {
      setError(explain(e));
      setState('rest');
    }
  };
  const busy = state !== 'rest';
  // Already confirmed on the invite page before sign-in: join straight away, once. Any error shows the card.
  const auto = useRef(wasConfirmed(code));
  useEffect(() => {
    if (!auto.current || view.s !== 'ready') return;
    auto.current = false;
    forgetConfirmed();
    void join();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.s]);

  if (view.s === 'bad')
    return (
      <div>
        <h1 className={h1}>That code doesn't match a class</h1>
        <p className="mt-2 text-[14px] text-ink-2">Check it, or paste a fresh one from your class group.</p>
        <div className="mt-5">
          <CodeField key={code} cta="Check this code" onCheck={onCode} />
        </div>
        <button type="button" onClick={onNotMine} className="btn btn-tertiary mt-1 h-11 w-full justify-center text-[14px]">
          I don't have a code
        </button>
      </div>
    );
  if (view.s === 'error')
    return (
      <div>
        <h1 className={h1}>Could not look up this class</h1>
        <p role="alert" className="mt-2 text-[14px] text-ink-2">
          {view.message}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={retry} className="btn btn-secondary h-11">
            Try again
          </button>
          {/* The preview call can be missing on a server that still accepts the join. */}
          <button onClick={() => void join()} disabled={busy} className="btn btn-secondary h-11">
            <BusyLabel state={state} rest="Join without a preview" busy="Joining" />
          </button>
        </div>
        <ErrorLine id="jc-join-err" message={error} className="mt-3" />
      </div>
    );
  return (
    <div>
      <p className="label-caps text-ink-3">Invite to a class</p>
      <h1 className={`mt-1 ${h1}`}>Is this your class?</h1>
      <SkeletonSwap className="mt-5" ready={view.s === 'ready'} label="Looking up the class" skeleton={<ClassCardSkeleton />}>
        {view.s === 'ready' && <ClassCard c={view.c} code={code} dim={state === 'busy'} />}
      </SkeletonSwap>
      <div className="mt-5 grid gap-2.5">
        <button onClick={() => void join()} disabled={busy || view.s !== 'ready'} aria-describedby="jc-join-err" className="btn btn-primary h-11 w-full justify-center text-[14px]">
          <BusyLabel state={state} rest="Yes, this is my class" busy={state === 'done' ? 'Joined' : 'Joining'} />
        </button>
        <button onClick={onNotMine} disabled={busy} className="btn btn-tertiary h-11 w-full justify-center text-[14px]">
          Not mine
        </button>
      </div>
      <ErrorLine id="jc-join-err" message={error} className="mt-3" />
    </div>
  );
}

/** S9b. No code yet: start the class, or ask a classmate on WhatsApp. The copy follows the button order. */
function NoCodeStep({ onStart, onBack }: { onStart: () => void; onBack: () => void }) {
  return (
    <div>
      <h1 className={h1}>No code yet</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">Someone in your class may already have started it. Ask them, or start it yourself. We'll check first.</p>
      <div className="mt-5 grid gap-2.5">
        <button onClick={onStart} className="btn btn-primary h-11 w-full justify-center text-[14px]">
          Start your class
        </button>
        <AskButton label="Ask my classmates on WhatsApp" />
        <button onClick={onBack} className="btn btn-tertiary h-11 w-full justify-center text-[14px]">
          I have a code
        </button>
      </div>
    </div>
  );
}
