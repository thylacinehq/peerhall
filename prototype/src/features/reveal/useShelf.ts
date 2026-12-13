import { create } from 'zustand';
import { useEffect } from 'react';
import type { Pick } from '../../data/shelf';

/** The shelf's picks, written by the sync (shelf-sync.ts) and read by Home and the daily suggestion. Null until first computed. */
export const useShelfStore = create<{ picks: Pick[] | null }>(() => ({ picks: null }));

/**
 * Starts keeping the shelf up to date. Rendered once (in the reveal boot). All of the work, and the scoring
 * code, is fetched on demand, so the first load carries only this stub.
 */
export function useShelfSync() {
  useEffect(() => {
    let live = true;
    let stop: (() => void) | undefined;
    void import('./shelf-sync').then((m) => {
      if (live) stop = m.startShelf();
    });
    return () => {
      live = false;
      stop?.();
    };
  }, []);
}
