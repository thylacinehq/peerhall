import { useEffect, useRef } from 'react';

/*
 * The browser's Back (and a phone's back gesture) closes an open sheet and stays on the page. An open sheet has its own
 * history entry, a copy of the page's with a mark on it. Closing the sheet another way takes the entry out again.
 */
interface Entry { idx?: number; sheet?: number }
const entry = () => window.history.state as Entry | null;
const open = new Set<number>();
let last = 0;

// A sheet closed by a link inside it leaves its entry behind. Coming back to one is a page nobody asked for: go past it.
if (typeof window !== 'undefined')
  window.addEventListener('popstate', () => {
    const mark = entry()?.sheet;
    if (mark && !open.has(mark)) window.history.back();
  });

export function useBackCloses(close: () => void, on: boolean): void {
  const run = useRef(close);
  run.current = close;
  useEffect(() => {
    if (!on) return;
    let mark = 0;
    // After this turn, so a link that opens a sheet and changes the address has done both.
    const t = window.setTimeout(() => {
      mark = ++last;
      open.add(mark);
      window.history.pushState({ ...entry(), idx: (entry()?.idx ?? 0) + 1, sheet: mark }, '');
    }, 0);
    const onPop = () => {
      // A sheet opened over this one has a later mark, and closing it lands on ours.
      if (!mark || entry()?.sheet === mark) return;
      open.delete(mark);
      mark = 0;
      run.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('popstate', onPop);
      if (!mark) return;
      const mine = mark;
      // If the same tap also opened another page, that page is on top now and stays.
      window.setTimeout(() => {
        open.delete(mine);
        if (entry()?.sheet === mine) window.history.back();
      }, 0);
    };
  }, [on]);
}
