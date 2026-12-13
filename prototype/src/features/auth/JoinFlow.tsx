import { Suspense, lazy, useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import type { AuthApi } from '../../data/api/auth';
import { explain } from '../../data/api/errors';
import { ClassCard } from './ClassCard';
import { Centered, field, Wordmark } from './Centered';
import { usePeek } from './InvitePreview';
import { ASK_MESSAGE, clearCode, isPlausibleCode, normalizeCode, pendingCode, rememberCode, whatsappLink } from './onboarding';

const StartClass = lazy(() => import('./StartClass').then((m) => ({ default: m.StartClass })));

type Step = 'name' | 'code' | 'confirm' | 'nocode' | 'start';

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
  const [step, setStep] = useState<Step>(needsName ? 'name' : code ? 'confirm' : 'code');

  useEffect(() => {
    if (fromUrl) rememberCode(code);
  }, [fromUrl, code]);

  // A join request still waiting for a classmate to say yes must survive a reload: go back to waiting, not to the code box.
  useEffect(() => {
    if (needsName || code) return;
    let live = true;
    auth.classes.myRequestStatus().then(
      (st) => live && st === 'pending' && setStep('start'),
      () => undefined,
    );
    return () => {
      live = false;
    };
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const afterName = () => {
    setNamed(true);
    setStep(code ? 'confirm' : 'code');
  };
  const signOut = () => void auth.signOut().then(onDone, onDone);

  return (
    <Centered left>
      <Wordmark />
      <div className="mt-6" key={step}>
        {step === 'name' && !named && <NameStep auth={auth} userId={userId} initial={suggestedName} onSaved={afterName} />}
        {step === 'code' && (
          <CodeStep
            initial={code}
            onCheck={(c) => {
              rememberCode(c);
              setCode(c);
              setStep('confirm');
            }}
            onNoCode={() => setStep('nocode')}
          />
        )}
        {step === 'confirm' && (
          <ConfirmStep
            auth={auth}
            code={code}
            onJoined={() => {
              clearCode();
              onDone();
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
            <StartClass auth={auth} onBack={() => setStep('nocode')} onDone={onDone} />
          </Suspense>
        )}
      </div>
      <p className="mt-8 text-[12px] text-ink-3">
        {email ? `Signed in as ${email}. ` : ''}
        <button onClick={signOut} className="hit font-semibold text-ink-2 underline hoverable:text-ink">
          Sign out
        </button>
      </p>
    </Centered>
  );
}

/** S7. One field, prefilled from Google when it gave a name. */
function NameStep({ auth, userId, initial, onSaved }: { auth: AuthApi; userId: string; initial: string; onSaved: () => void }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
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
      className="anim-appear"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em]">What should your class call you?</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">Your name is shown to the people in your class.</p>
      <label htmlFor="nm" className="label-caps mt-5 block text-ink-3">
        Name
      </label>
      <input id="nm" value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="name" maxLength={60} placeholder="Your first name, e.g. Asha" className={`${field} mt-2`} />
      {name.trim().length < 2 && <p className="mt-2 text-[12.5px] text-ink-3">At least 2 letters.</p>}
      <button type="submit" disabled={busy || name.trim().length < 2} className="btn btn-primary mt-3 w-full justify-center">
        {busy ? 'Saving' : 'Continue'}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">
          {error}
        </p>
      )}
    </form>
  );
}

/** S8. Type or paste a code, or say there is none. */
function CodeStep({ initial, onCheck, onNoCode }: { initial: string; onCheck: (c: string) => void; onNoCode: () => void }) {
  const [code, setCode] = useState(initial);
  const [error, setError] = useState('');
  return (
    <form
      className="anim-appear"
      onSubmit={(e) => {
        e.preventDefault();
        const c = normalizeCode(code);
        if (!isPlausibleCode(c)) return setError('Codes are 4 to 32 letters and numbers. Check it and try again.');
        onCheck(c);
      }}
    >
      <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em]">Join your class</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">Anyone in your class can share the code or the link. Paste either one.</p>
      <label htmlFor="jc-code" className="label-caps mt-5 block text-ink-3">
        Class code
      </label>
      <input
        id="jc-code"
        value={code}
        onChange={(e) => {
          setCode(e.target.value);
          setError('');
        }}
        autoFocus
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="off"
        maxLength={120}
        placeholder="Paste the code or link, e.g. a1b2c3d4"
        className={`${field} mt-2 font-mono`}
      />
      {error && (
        <p role="alert" className="mt-2 text-[13px] font-semibold text-ink">
          {error}
        </p>
      )}
      <button type="submit" disabled={code.trim().length < 4} className="btn btn-primary mt-3 w-full justify-center">
        Check this class
      </button>
      <button type="button" onClick={onNoCode} className="hit mt-3 text-[13px] font-semibold text-ink-2 hoverable:text-ink">
        I do not have a code
      </button>
    </form>
  );
}

/** S9. The class the code points at, shown before the join so a typo cannot quietly put someone in the wrong one. */
function ConfirmStep({ auth, code, onJoined, onNotMine }: { auth: AuthApi; code: string; onJoined: () => void; onNotMine: () => void }) {
  const { view, retry } = usePeek(code);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const join = async () => {
    setBusy(true);
    setError('');
    try {
      await auth.joinClass(code);
      onJoined();
    } catch (e) {
      setError(explain(e));
      setBusy(false);
    }
  };

  // TODO(states): StateView for loading, bad code and lookup failure.
  if (view.s === 'loading') return <p role="status" className="anim-appear text-[14px] text-ink-2">Looking up the class</p>;
  if (view.s === 'bad')
    return (
      <div role="alert" className="anim-appear">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">That code does not match a class</h1>
        <p className="mt-2 text-[14px] text-ink-2">Check it, or ask anyone in your class to send it again.</p>
        <button onClick={onNotMine} className="btn btn-secondary mt-4">
          Enter a different code
        </button>
      </div>
    );
  if (view.s === 'error')
    return (
      <div role="alert" className="anim-appear">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Could not look up this class</h1>
        <p className="mt-2 text-[14px] text-ink-2">{view.message}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={retry} className="btn btn-secondary">
            Try again
          </button>
          {/* The preview call can be missing on a server that still accepts the join. */}
          <button onClick={() => void join()} disabled={busy} className="btn btn-secondary">
            Join without a preview
          </button>
        </div>
        {error && <p className="mt-3 text-[13px] font-semibold text-ink">{error}</p>}
      </div>
    );
  return (
    <div>
      <h1 className="anim-appear text-[24px] font-semibold leading-tight tracking-[-0.02em]">Is this your class?</h1>
      <div className="mt-4">
        <ClassCard c={view.c} />
      </div>
      <div className="mt-5 grid gap-2.5">
        <button onClick={() => void join()} disabled={busy} className="btn btn-primary h-11 w-full justify-center text-[14px]">
          {busy ? 'Joining' : 'Yes, this is my class'}
        </button>
        <button onClick={onNotMine} disabled={busy} className="btn btn-tertiary h-11 w-full justify-center text-[14px]">
          Not mine
        </button>
      </div>
      {error && (
        <p role="alert" className="anim-appear mt-3 text-[13px] font-semibold text-ink">
          {error}
        </p>
      )}
    </div>
  );
}

/** S9b. No code yet: start the class, or ask a classmate on WhatsApp. */
function NoCodeStep({ onStart, onBack }: { onStart: () => void; onBack: () => void }) {
  const ask = async () => {
    const message = ASK_MESSAGE;
    // On a phone the share sheet lists WhatsApp; elsewhere open WhatsApp's own link.
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: message });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    window.open(whatsappLink(message), '_blank', 'noopener');
  };
  return (
    <div className="anim-appear">
      <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em]">No code yet</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">Someone in your class has it. Ask in the class group and paste what they send.</p>
      <div className="mt-5 grid gap-2.5">
        <button onClick={onStart} className="btn btn-primary h-11 w-full justify-center text-[14px]">
          Start your class
        </button>
        <p className="-mt-1 text-[13px] text-ink-3">If your class is already here, we will tell you and help you ask to join.</p>
        <button onClick={() => void ask()} className="btn btn-secondary h-11 w-full justify-center text-[14px]">
          Ask my classmates on WhatsApp
        </button>
        <button onClick={onBack} className="btn btn-tertiary h-11 w-full justify-center text-[14px]">
          I have a code
        </button>
      </div>
    </div>
  );
}
