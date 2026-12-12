import { useEffect, useState } from 'react';

/** How long a wait stays invisible. Under this, showing a skeleton only makes the screen flash. */
export const SKELETON_DELAY_MS = 300;

/** Runs `show` after `ms` unless cancelled first. Plain timers so it can be tested without a DOM. */
export function afterDelay(ms: number, show: () => void): () => void {
  const t = setTimeout(show, ms);
  return () => clearTimeout(t);
}

/** False for the first `ms` after mount, then true. */
export function useAfter(ms: number): boolean {
  const [past, setPast] = useState(ms <= 0);
  useEffect(() => {
    if (ms <= 0) return;
    return afterDelay(ms, () => setPast(true));
  }, [ms]);
  return past;
}
