/**
 * What a sign-out leaves behind for the next person on a shared laptop, and the function that clears it.
 * No imports, so the auth layer and every screen can share these keys without pulling code into first load.
 * wipeThisDevice() (data/wipe.ts) removes all of these and more, because they start with `peerhall-`.
 */

/** sessionStorage: the start-a-class answers, kept across a detour. */
export const START_DRAFT_KEY = 'peerhall-start-draft';
/** sessionStorage: unsent answer text on Home, keyed by question id. */
export const ANSWER_DRAFTS_KEY = 'peerhall-answer-drafts';
/** localStorage: how this device signed in last time. Holds an email only while someone is signed in. */
export const LAST_SIGNIN_KEY = 'peerhall-last-signin';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const get = (which: 'localStorage' | 'sessionStorage'): Store | null => {
  try {
    return globalThis[which] ?? null;
  } catch {
    return null;
  }
};

/**
 * Drops the drafts and forgets the email address. The sign-in method stays, so "Last time you used email"
 * still helps, but the field is no longer filled with someone else's address.
 */
export function clearOnSignOut(local: Store | null = get('localStorage'), session: Store | null = get('sessionStorage')) {
  try {
    session?.removeItem(START_DRAFT_KEY);
    session?.removeItem(ANSWER_DRAFTS_KEY);
  } catch {
    /* blocked storage: nothing was kept */
  }
  try {
    const raw = local?.getItem(LAST_SIGNIN_KEY);
    if (!raw) return;
    const v = JSON.parse(raw) as { method?: string };
    if (v?.method === 'email') local?.setItem(LAST_SIGNIN_KEY, JSON.stringify({ method: 'email' }));
  } catch {
    try {
      local?.removeItem(LAST_SIGNIN_KEY);
    } catch {
      /* nothing more to do */
    }
  }
}
