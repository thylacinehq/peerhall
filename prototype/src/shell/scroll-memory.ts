import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';

/** Where each page of this visit was scrolled to, by history entry. */
const places = new Map<string, number>();
/** A page that is still loading is too short to scroll. Keep trying this long. */
const WAIT_MS = 3000;
const TOUCHED = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/** A new page starts at its top. Going back or forward returns to where that page was. A #link is left to its page. */
export function useScrollMemory(): void {
  const { key, pathname, hash } = useLocation();
  const type = useNavigationType();
  const before = useRef<string>();
  useLayoutEffect(() => {
    const main = document.getElementById('main');
    if (!main) return;
    const id = `${key}:${pathname}`;
    const moved = before.current !== pathname;
    before.current = pathname;
    const was = type === 'POP' ? places.get(id) : undefined;
    let frame = 0;
    let restoring = false;
    const stop = () => {
      restoring = false;
      cancelAnimationFrame(frame);
    };
    if (was) {
      restoring = true;
      const until = performance.now() + WAIT_MS;
      const tick = () => {
        main.scrollTop = was;
        if (Math.abs(main.scrollTop - was) < 2 || performance.now() > until) return stop();
        frame = requestAnimationFrame(tick);
      };
      tick();
    } else if (moved && !hash) main.scrollTop = 0;
    const note = () => {
      if (!restoring) places.set(id, main.scrollTop);
    };
    note();
    main.addEventListener('scroll', note, { passive: true });
    TOUCHED.forEach((e) => main.addEventListener(e, stop, { passive: true }));
    return () => {
      stop();
      main.removeEventListener('scroll', note);
      TOUCHED.forEach((e) => main.removeEventListener(e, stop));
    };
  }, [key, pathname, hash, type]);
}
