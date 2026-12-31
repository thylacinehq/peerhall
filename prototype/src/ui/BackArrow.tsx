import type { MouseEvent } from 'react';
import clsx from 'clsx';
import { Link, useNavigate } from 'react-router';
import { Icon } from './Icon';

/**
 * Where "back" goes. A page opened from inside Peerhall goes back to the one before it, with its search or filter. A
 * page opened from a link has nothing of ours behind it, so it goes to `parent` and never leaves the site.
 * React Router numbers its entries: 0 is the page this visit began on. Sign-in opens Terms with a full page load, which
 * is also 0, so a page of this site that led here counts as well.
 */
export function backStep(idx: unknown, entries: number, referrer: string, origin: string): 'back' | 'parent' {
  if (typeof idx === 'number' && idx > 0) return 'back';
  return entries > 1 && referrer.startsWith(`${origin}/`) ? 'back' : 'parent';
}

export function useBack(parent: string): () => void {
  const navigate = useNavigate();
  return () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (backStep(idx, window.history.length, document.referrer, window.location.origin) === 'back') window.history.back();
    else void navigate(parent, { replace: true });
  };
}

export const ARROW = 'hit grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklch,currentColor_9%,transparent)] transition-colors hoverable:bg-[color-mix(in_oklch,currentColor_17%,transparent)]';

/** The way back, the same on every page below a main place: top left, on the line of the title. `to` is the page above. */
export function BackArrow({ to, className }: { to: string; className?: string }) {
  const back = useBack(to);
  const onClick = (e: MouseEvent) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    back();
  };
  return (
    <Link to={to} onClick={onClick} aria-label="Back" title="Back" className={clsx(ARROW, className)}>
      <Icon name="chevron" size={18} className="rotate-180" />
    </Link>
  );
}
