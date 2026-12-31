import { useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** The column's width, held by the shell while the page loads. */
const WIDTH = '340px';

/** True while the window is at least `px` wide. */
export function useMinWidth(px: number): boolean {
  const q = `(min-width: ${px}px)`;
  return useSyncExternalStore(
    (on) => {
      const m = window.matchMedia(q);
      m.addEventListener('change', on);
      return () => m.removeEventListener('change', on);
    },
    () => window.matchMedia(q).matches,
    () => false,
  );
}

/** A page with nothing to put beside it (an error, a file that is gone) takes the whole width. */
export const NoSide = () => <SideSlot label="" folded />;

/**
 * The column beside the page, drawn in the shell's own slot (#notes-side) so it keeps its own scroll, as Home's does.
 * What is in it belongs to the page (the open file's place, a fix in progress), so the page draws it: one state, and
 * the slot being found redraws only this. `folded` gives the width back to the page.
 */
export function SideSlot({ label, folded = false, rail, children }: { label: string; folded?: boolean; rail?: boolean; children?: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    let raf = 0;
    let tries = 0;
    // A window that has just been widened gets its slot a moment after this page hears about it.
    const find = () => {
      const el = document.getElementById('notes-side');
      if (el) setSlot(el);
      else if (tries++ < 30) raf = requestAnimationFrame(find);
    };
    find();
    return () => cancelAnimationFrame(raf);
  }, []);
  useLayoutEffect(() => {
    if (!slot) return;
    slot.style.minWidth = folded ? '0px' : WIDTH;
    return () => void (slot.style.minWidth = WIDTH);
  }, [slot, folded]);
  if (!slot || folded) return null;
  return createPortal(
    <aside aria-label={label} className="home-side" data-reader-rail={rail ? '' : undefined}>
      {children}
    </aside>,
    slot,
  );
}
