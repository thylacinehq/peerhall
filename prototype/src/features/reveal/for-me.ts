import { useEffect } from 'react';
import { create } from 'zustand';
import { api } from '../../data/api';
import type { ClassQuestion } from '../../data/api/questions-types';
import type { ID } from '../../data/types';

/*
 * The questions this person was picked for, read once and shared: the reveal asks "is there anything", Home's "Asked
 * you" draws the rows. Read on coming to Home only, never on other pages. The last answer stays up while a new one is
 * on its way, so the card does not blink. Nothing is shown where there is no backend or the read fails.
 */

/** Coming back to Home sooner than this uses what is already here. */
export const FOR_ME_FRESH_MS = 60_000;

interface ForMe {
  /** Whose list this is: another account on this device never sees it. */
  who: string | null;
  list: ClassQuestion[];
  /** Answered from the card just now. The row says so until this person leaves Home. */
  sent: Record<ID, true>;
  /** When the list was read. 0 asks for a new read next time. */
  at: number;
}
export const useForMe = create<ForMe>(() => ({ who: null, list: [], sent: {}, at: 0 }));

let flying: { who: string; read: Promise<void> } | null = null;

export function loadForMe(who: string, now = Date.now()): Promise<void> {
  const s = useForMe.getState();
  if (s.who !== who) useForMe.setState({ who, list: [], sent: {}, at: 0 });
  else if (s.at && now - s.at < FOR_ME_FRESH_MS) return Promise.resolve();
  if (flying?.who === who) return flying.read;
  const mine = { who, read: Promise.resolve() };
  mine.read = (api.questions?.forMe() ?? Promise.resolve([]))
    .then((list) => {
      if (useForMe.getState().who === who) useForMe.setState({ list, at: now });
    }, () => {})
    .finally(() => {
      if (flying === mine) flying = null;
    });
  flying = mine;
  return mine.read;
}

/** Shown as sent before the server answers; `on: false` takes it back when it refuses. */
export const markSent = (id: ID, on: boolean) =>
  useForMe.setState(({ sent: { [id]: _, ...rest } }) => ({ sent: on ? { ...rest, [id]: true } : rest, at: 0 }));

/** Something changed on another screen: read again next time. `answered` leaves the list at once. */
export const staleForMe = (answered?: ID) => useForMe.setState((s) => ({ at: 0, list: s.list.filter((q) => q.id !== answered) }));

/** Leaving Home: rows answered there are done with. */
export const leaveForMe = () => useForMe.setState((s) => (Object.keys(s.sent).length ? { list: s.list.filter((q) => !s.sent[q.id]), sent: {} } : s));

/** How many there are for `who`. Reads them while `onHome`. */
export function useForMeCount(who: string | null, onHome: boolean): number {
  useEffect(() => {
    if (!who || !onHome) return;
    void loadForMe(who);
    return leaveForMe;
  }, [who, onHome]);
  return useForMe((s) => (who && s.who === who ? s.list.length : 0));
}
