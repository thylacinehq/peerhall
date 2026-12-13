import { useEffect, useState, type ReactNode } from 'react';

/**
 * Small shared feedback pieces (docs/specs/apple/00-system.md section 2): the loading ring, the drawn
 * success check, the error line and the helper line. Screens use these instead of their own variants.
 */

/** 14px ring, currentColor. Under reduced motion it pulses instead of turning (see index.css). */
export function Spinner({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`spinner ${className}`} />;
}

/** A check drawn over --dur-slow. Ink, never teal: teal is for the next thing to press. */
export function SuccessCheck({ size = 14, className = '' }: { size?: number; className?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 16 16" fill="none" className={`flex-none ${className}`}>
      <path className="check-draw" pathLength={1} d="M3 8.5l3.2 3L13 4.5" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** How long the drawn check holds before the route changes. */
export const SUCCESS_HOLD_MS = 240;

export type Busy = 'rest' | 'busy' | 'done';

/**
 * A button's inside while it works: ring and a verb ("Joining"), then the check. Both labels sit in the same grid
 * cell, so the button is always as wide as its longer label and never resizes mid-press.
 */
export function BusyLabel({ state, rest, busy }: { state: Busy; rest: ReactNode; busy: ReactNode }) {
  const on = state !== 'rest';
  return (
    <span className="inline-grid items-center">
      <span className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5 ${on ? 'invisible' : ''}`}>{rest}</span>
      <span aria-hidden={!on} className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5 ${on ? '' : 'invisible'}`}>
        {state === 'done' ? <SuccessCheck /> : <Spinner />}
        {busy}
      </span>
    </span>
  );
}

/**
 * The error under a field: "!" glyph, bad-ink, role alert. Give the field aria-invalid and point its
 * aria-describedby at `id`. Leaves with a short fade instead of vanishing.
 */
export function ErrorLine({ id, message, className = '' }: { id: string; message?: string | null; className?: string }) {
  const [shown, setShown] = useState(message || '');
  const leaving = !message && !!shown;
  useEffect(() => {
    if (message) return setShown(message);
    const t = window.setTimeout(() => setShown(''), 120);
    return () => window.clearTimeout(t);
  }, [message]);
  if (!shown) return <span id={id} role="alert" className="sr-only" />;
  return (
    <p id={id} role="alert" className={`flex items-start gap-1.5 text-[13px] font-medium text-bad-ink ${leaving ? 'anim-exit' : 'anim-error'} ${className}`}>
      <span aria-hidden="true" className="mt-[2px] grid h-[14px] w-[14px] flex-none place-items-center rounded-full bg-bad-soft font-mono text-[10.5px] font-bold leading-none">!</span>
      <span>{leaving ? shown : message}</span>
    </p>
  );
}

/** A helper line that grows into place, so what sits below slides instead of jumping. */
export function FieldHelper({ id, open, children, className = '' }: { id?: string; open: boolean; children: ReactNode; className?: string }) {
  return (
    <div className="reveal-rows" data-open={open} aria-hidden={!open}>
      <div>
        <p id={id} className={`pt-1 text-[12.5px] text-ink-3 ${className}`}>{children}</p>
      </div>
    </div>
  );
}

/**
 * "Too short" style errors wait for the first blur or submit, so nobody is told off mid-word.
 * Returns the error to show now, or null.
 */
export function visibleError(error: string | null | undefined, seen: { blurred: boolean; submitted: boolean }): string | null {
  if (!error) return null;
  return seen.blurred || seen.submitted ? error : null;
}
