import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { BusyLabel, ErrorLine, FieldHelper } from '../../ui/Feedback';
import { field, Wordmark } from './Centered';
import { codeFromMessage, foundInMessage, groupCode, WIZARD_STEPS } from './joinSteps';
import { ASK_MESSAGE, isPlausibleCode, whatsappLink } from './onboarding';

/**
 * The shell for the invite, join and start-class screens (join-start-class.md section a). Top-anchored, so only
 * the step body changes between steps and the wordmark, progress and Back never move. `wide` makes room for the
 * class slip beside the question on laptop.
 */
export function Doorway({ account, wide = false, children }: { account?: { email?: string; onSignOut: () => void }; wide?: boolean; children: ReactNode }) {
  const [out, setOut] = useState(false);
  return (
    <main className="min-h-[calc(100dvh/var(--zoom))] bg-paper px-4 pb-10 text-ink">
      <div className={`mx-auto w-full ${wide ? 'max-w-[26rem] lg:max-w-[calc(26rem+48px+20rem)] min-[1600px]:max-w-[calc(28rem+48px+22rem)]' : 'max-w-[26rem] min-[1600px]:max-w-[28rem]'}`}>
        <div className="flex min-h-11 items-center justify-between gap-3 pt-[clamp(24px,calc(6dvh/var(--zoom)),48px)] lg:pt-[clamp(40px,calc(12dvh/var(--zoom)),120px)] min-[1600px]:pt-[clamp(80px,calc(14dvh/var(--zoom)),160px)]">
          <Wordmark />
          {account && (
            <p className="flex min-w-0 items-center text-[12px] text-ink-3">
              {account.email && <span className="min-w-0 truncate max-sm:hidden">{account.email}&nbsp;·&nbsp;</span>}
              {/* min-h-11 and no clipping parent: the old truncating <p> cut the .hit layer down to the text. */}
              <button
                type="button"
                onClick={() => {
                  setOut(true);
                  account.onSignOut();
                }}
                className="hit min-h-11 shrink-0 font-semibold text-ink-2 hoverable:text-ink hoverable:underline"
              >
                {out ? 'Signing out' : 'Sign out'}
              </button>
            </p>
          )}
        </div>
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}

/**
 * One step at a time, keyed by `k`. The new step slides 12px in the direction of travel; the old one fades out
 * on top of it, absolutely placed so the layout never doubles, and inert so a late tap cannot land on it.
 * Focus goes to the new step's heading unless the step put it in a field itself.
 */
export function StepSwap({ k, back = false, children }: { k: string; back?: boolean; children: ReactNode }) {
  const [gone, setGone] = useState<{ k: string; node: ReactNode } | null>(null);
  const shown = useRef({ k, node: children });
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  if (shown.current.k !== k) {
    // Render-time swap: the outgoing subtree keeps its key, so it stays mounted with its state for the fade.
    const old = shown.current;
    shown.current = { k, node: children };
    if (gone?.k !== old.k) setGone(old);
  } else shown.current.node = children;

  useEffect(() => {
    if (!gone) return;
    const t = window.setTimeout(() => setGone(null), 120);
    return () => window.clearTimeout(t);
  }, [gone]);

  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const now = box.current?.querySelector<HTMLElement>(`[data-step="${CSS.escape(k)}"]`);
    if (!now || now.contains(document.activeElement)) return;
    const h = now.querySelector<HTMLElement>('h1');
    if (!h) return;
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }, [k]);

  return (
    <div ref={box} className="relative">
      {gone && gone.k !== k && (
        <div key={gone.k} data-step={gone.k} aria-hidden="true" ref={(el) => el && (el.inert = true)} className="anim-exit pointer-events-none absolute inset-x-0 top-0">
          {gone.node}
        </div>
      )}
      <div key={k} data-step={k} className={back ? 'anim-step-back' : 'anim-step'}>
        {children}
      </div>
    </div>
  );
}

/** Five segments and "Step 2 of 5". Detours keep their segment and add a note instead of hiding the counter. */
export function Progress({ at, note, lit = false }: { at: number; note?: string; lit?: boolean }) {
  return (
    <div data-testid="start-step">
      <div aria-hidden="true" className="grid grid-cols-5 gap-1">
        {Array.from({ length: WIZARD_STEPS }, (_, i) => (
          <span key={i} className="h-1 overflow-hidden rounded-full bg-rule">
            <span
              key={i + 1 === at ? `on-${at}` : 'x'}
              className={`block h-full origin-left rounded-full transition-colors duration-200 ${i + 1 === at ? 'anim-fill' : ''} ${lit ? 'bg-ink' : i + 1 < at ? 'bg-ink-2' : i + 1 === at ? 'bg-ink' : 'bg-transparent'}`}
            />
          </span>
        ))}
      </div>
      {/* Not a live region: focus moves to each new step's heading, and a second announcement doubled it. */}
      <p className="mt-2 flex flex-wrap gap-x-2 text-[12.5px] text-ink-3">
        <span>
          Step {at} of {WIZARD_STEPS}
        </span>
        {note && <span className="text-ink-2">{note}</span>}
      </p>
    </div>
  );
}

/**
 * Share sheet on a phone, WhatsApp's own link elsewhere. After a share that went through, the label says what to
 * do next for a few seconds; a cancelled share changes nothing.
 */
export function AskButton({ label, message = ASK_MESSAGE }: { label: string; message?: string }) {
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (!sent) return;
    const t = window.setTimeout(() => setSent(false), 4000);
    return () => window.clearTimeout(t);
  }, [sent]);
  const ask = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: message });
        setSent(true);
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    window.open(whatsappLink(message), '_blank', 'noopener');
    setSent(true);
  };
  return (
    <button type="button" onClick={() => void ask()} className="btn btn-secondary h-11 w-full justify-center text-[14px]">
      <span key={String(sent)} className="anim-fade">
        {sent ? 'Sent? Paste the code when it arrives' : label}
      </span>
    </button>
  );
}

/**
 * The class code box (S8, and the bad-link screen). A paste of anything (a link, a whole WhatsApp message) is cut
 * down to the code, read back in fours, and checked straight away.
 */
export function CodeField({ initial = '', cta, onCheck, autoFocus = false }: { initial?: string; cta: string; onCheck: (code: string) => void; autoFocus?: boolean }) {
  const uid = useId();
  const [code, setCode] = useState(initial);
  const [found, setFound] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hold = useRef(0);
  useEffect(() => () => window.clearTimeout(hold.current), []);
  const check = (raw: string) => {
    const c = codeFromMessage(raw);
    if (!isPlausibleCode(c)) {
      setError(raw.trim() ? 'That does not look like a class code. Codes are 4 to 32 letters and numbers.' : 'Paste the code or link first.');
      return;
    }
    onCheck(c);
  };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        check(code);
      }}
    >
      <label htmlFor={`${uid}-code`} className="label-caps block text-ink-3">
        Class code or link
      </label>
      <input
        id={`${uid}-code`}
        value={code}
        onChange={(e) => {
          setCode(e.target.value);
          setError('');
          setFound('');
        }}
        onPaste={(e) => {
          const raw = e.clipboardData.getData('text');
          const c = codeFromMessage(raw);
          if (!isPlausibleCode(c)) return;
          e.preventDefault();
          setCode(c);
          setError('');
          setFound(foundInMessage(raw, c) ? c : '');
          setBusy(true);
          // A short beat so "Found the code" is read before the screen moves on.
          hold.current = window.setTimeout(() => onCheck(c), 350);
        }}
        autoFocus={autoFocus}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="off"
        enterKeyHint="go"
        maxLength={400}
        aria-invalid={!!error || undefined}
        aria-describedby={`${uid}-err ${uid}-found`}
        placeholder="Paste the code or link"
        className={`${field} mt-2 font-mono ${error ? 'border-bad' : ''}`}
      />
      <FieldHelper id={`${uid}-found`} open={!!found}>
        Found the code: <span className="font-mono text-ink">{groupCode(found)}</span>
      </FieldHelper>
      <ErrorLine id={`${uid}-err`} message={error} className="mt-2" />
      {/* Like "Email me a code": the dashed resting look until there is something to check. */}
      <button type="submit" disabled={busy || !code.trim()} className="btn btn-primary mt-3 h-11 w-full justify-center text-[14px]">
        <BusyLabel state={busy ? 'busy' : 'rest'} rest={cta} busy="Checking" />
      </button>
    </form>
  );
}
