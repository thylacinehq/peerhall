/**
 * What a sign-out must not leave behind for the next person on a shared laptop, and the one function that clears it.
 * Which keys are one person's and which belong to the device is decided in data/device-keys.ts, not here.
 * Every way out goes through clearUserDevice(): auth.signOut and signOutEverywhere (so the Doorway, the staging gate
 * and the consent sheet's "Not now", which call them), a deleted account (wipeThisDevice), and claimDevice() when a
 * different person signs in over a session that ran out without a sign-out.
 * The only static import is the key list, so the auth layer can use this without pulling screens into first load;
 * the stores are imported when a sign-out happens.
 */
import { OWNER_KEY, isUserKey } from './device-keys';

export { OWNER_KEY };

/** sessionStorage: the start-a-class answers, kept across a detour. */
export const START_DRAFT_KEY = 'peerhall-start-draft';
/** sessionStorage: unsent answer text on Home, keyed by question id. */
export const ANSWER_DRAFTS_KEY = 'peerhall-answer-drafts';
/** sessionStorage: a half-typed notice in Home's add bar. */
export const NOTICE_DRAFT_KEY = 'peerhall-notice-draft';
/** localStorage: how this device signed in last time. Holds an email only while someone is signed in. */
export const LAST_SIGNIN_KEY = 'peerhall-last-signin';
/** localStorage: unsent chat text, one key per chat (`peerhall-chat-draft:<chatId>`). */
export const CHAT_DRAFT_PREFIX = 'peerhall-chat-draft:';
/** localStorage: class notices added here that have not reached the server yet. Never posted as the next person. */
export const UNSENT_NOTICES_KEY = 'peerhall-unsent-notices';

type Listable = Pick<Storage, 'length' | 'key'>;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const get = (which: 'localStorage' | 'sessionStorage'): Store | null => {
  try {
    return globalThis[which] ?? null;
  } catch {
    return null;
  }
};

function dropUserKeys(st: Store | null, which: 'local' | 'session') {
  const l = st as (Store & Partial<Listable>) | null;
  if (!l || typeof l.length !== 'number' || !l.key) return;
  const gone: string[] = [];
  for (let i = 0; i < l.length; i++) {
    const k = l.key(i);
    // The last sign-in keeps its method (below); the legal store is emptied through the store, so the page cannot
    // write the old copy back.
    if (k && k !== LAST_SIGNIN_KEY && k !== 'peerhall-legal' && isUserKey(k, which)) gone.push(k);
  }
  gone.forEach((k) => l.removeItem(k));
}

/**
 * The storage half: removes every key device-keys.ts marks `user`, in both stores, and forgets the email address.
 * The sign-in method stays, so "Last time you used email" still helps, but the field is no longer filled with someone
 * else's address. Synchronous; clearUserDevice() adds the files and the open stores.
 */
export function clearOnSignOut(local: Store | null = get('localStorage'), session: Store | null = get('sessionStorage')) {
  try {
    dropUserKeys(session, 'session');
  } catch {
    /* blocked storage: nothing was kept */
  }
  try {
    dropUserKeys(local, 'local');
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

/** Runs each step even when one fails: a blocked IndexedDB must not keep the keys from going. */
const step = (p: () => Promise<unknown>) => p().catch(() => undefined);

/**
 * Everything one person left on this device: the keys, the files added here (IndexedDB) and the copies the open page
 * holds in memory, so the next person sees none of it even without a reload. Never throws.
 */
export async function clearUserDevice(local: Store | null = get('localStorage'), session: Store | null = get('sessionStorage')): Promise<void> {
  clearOnSignOut(local, session);
  await Promise.all([
    step(async () => (await import('./local-files')).useLocalFiles.getState().clearAll()),
    step(async () => {
      const [{ useLibrary }, { parsePrefs }] = await Promise.all([import('./library-store'), import('./library')]);
      useLibrary.setState({ prefs: parsePrefs(null) });
    }),
    step(async () => (await import('../features/me/targets')).useTargets.getState().clear()),
    step(async () => {
      // Consent is one person's 18+ answer; the next person gives their own. Removals stand in for the server's
      // table, so they stay.
      const [{ useLegal }, { NO_OPTIONAL }] = await Promise.all([import('./legal'), import('./legal-rules')]);
      useLegal.setState({ consent: null, optional: NO_OPTIONAL, shares: [], takedowns: [], serverChecked: false });
    }),
  ]);
}

/**
 * Called once a session is confirmed. When this device holds another person's data (their session ran out and nobody
 * signed out), that data is wiped before anything shows. A device with no owner yet is adopted as it is: it holds data
 * from before this check, and wiping it would lose files that never reached the server.
 */
export async function claimDevice(userId: string, local: Store | null = get('localStorage'), session: Store | null = get('sessionStorage')): Promise<void> {
  let owner: string | null = null;
  try {
    owner = local?.getItem(OWNER_KEY) ?? null;
  } catch {
    /* blocked storage: nothing to compare */
  }
  if (owner && owner !== userId) await clearUserDevice(local, session);
  try {
    local?.setItem(OWNER_KEY, userId);
  } catch {
    /* blocked storage: nothing is kept either */
  }
}
