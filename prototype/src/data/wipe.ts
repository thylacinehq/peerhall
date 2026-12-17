/**
 * Everything Peerhall keeps in this browser, and the one function that removes it. "Delete my
 * account" calls this, so a new store of personal data has to be added here or the promise breaks. Each key is listed,
 * per user or per device, in data/device-keys.ts; sign-out clears the per-user ones (data/signout-clear.ts).
 *   localStorage:  peerhall-legal (consent, takedown reports), peerhall-done:*, peerhall-last-read:* and
 *                  peerhall-home-visit:*, peerhall-practice-due:* (Home ticks, resume pages, last visit, when
 *                  practice cards are due), the Supabase session (sb-*)
 *   IndexedDB:     peerhall-local (uploaded PDFs, page text, placements)
 */
import { useLegal } from './legal';
import { useLocalFiles } from './local-files';
import { clearUserDevice } from './signout-clear';

const OURS = /^(peerhall|sb-)/i;

/** Removes every localStorage and sessionStorage key we own. Exported for the test. */
export function clearOwnedKeys(stores: Pick<Storage, 'length' | 'key' | 'removeItem'>[]) {
  for (const st of stores) {
    const keys: string[] = [];
    for (let i = 0; i < st.length; i++) {
      const k = st.key(i);
      if (k && OURS.test(k)) keys.push(k);
    }
    keys.forEach((k) => st.removeItem(k));
  }
}

export async function wipeThisDevice(): Promise<void> {
  // The sign-out clear first (the per-user keys, files and open stores), then everything else of ours.
  await clearUserDevice();
  useLegal.getState().wipe();
  useLegal.persist.clearStorage();
  try {
    await useLocalFiles.getState().clearAll();
  } finally {
    clearOwnedKeys([window.localStorage, window.sessionStorage]);
  }
}
