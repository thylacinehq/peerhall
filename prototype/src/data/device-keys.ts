/**
 * Every key Peerhall keeps in this browser, in one list, each marked by whose it is:
 *   user    one person's data. Cleared on every sign-out (this device, everywhere, the Doorway, the staging gate, the
 *           consent sheet's "Not now"), on account delete, and when a different person signs in than the one whose
 *           data is here (a session that ran out without a sign-out). data/signout-clear.ts does the clearing.
 *   device  belongs to the browser, not to a person. Kept across sign-outs. This is the allow-list: a key may only be
 *           here if the next person on a shared laptop learns nothing about the last one from it.
 *   auth    the sign-in itself and its markers. The auth layer owns these (Supabase's signOut, onboarding.ts); the
 *           sign-out clear leaves them to it.
 * There are no theme or reduced-motion keys: both follow the operating system.
 * A new key MUST be added here. __tests__/device-keys.test.ts scans src for `peerhall` key strings and fails on any
 * that this list does not name.
 * No imports, so the auth layer can read this without pulling screens into the first load.
 */

export type KeyScope = 'user' | 'device' | 'auth';
export type KeyStore = 'local' | 'session' | 'idb';

export interface DeviceKey {
  key: string;
  /** True when `key` is the start of a family of keys (`peerhall-done:<userId>`). */
  prefix?: true;
  store: KeyStore;
  scope: KeyScope;
  why: string;
}

/** localStorage: whose data is on this device now. Compared with the person signing in; a different id wipes. */
export const OWNER_KEY = 'peerhall-device-owner';

export const DEVICE_KEYS: readonly DeviceKey[] = [
  // ---------- user: cleared ----------
  { key: OWNER_KEY, store: 'local', scope: 'user', why: 'whose data is on this device' },
  { key: 'peerhall-start-draft', store: 'session', scope: 'user', why: 'start-a-class answers' },
  { key: 'peerhall-answer-drafts', store: 'session', scope: 'user', why: 'unsent answers on Home' },
  { key: 'peerhall-notice-draft', store: 'session', scope: 'user', why: 'half-typed notice in the add bar on Home' },
  { key: 'peerhall-chat-draft:', prefix: true, store: 'local', scope: 'user', why: 'unsent chat text, per chat' },
  { key: 'peerhall-unsent-notices', store: 'local', scope: 'user', why: 'class notices not yet on the server' },
  { key: 'peerhall-library', store: 'local', scope: 'user', why: 'saved and hidden files, term view' },
  { key: 'peerhall-reader-fixes', store: 'local', scope: 'user', why: 'page fixes made in the reader' },
  { key: 'peerhall.explain.saved.v1', store: 'local', scope: 'user', why: 'explain sheets saved to my notes' },
  { key: 'peerhall-notes-seen', store: 'local', scope: 'user', why: 'last Notes visit (the "new" dots)' },
  { key: 'peerhall-done:', prefix: true, store: 'local', scope: 'user', why: 'Mark done ticks, per user id' },
  { key: 'peerhall-last-read:', prefix: true, store: 'local', scope: 'user', why: 'resume page per subject, per user id' },
  { key: 'peerhall-practice-due:', prefix: true, store: 'local', scope: 'user', why: 'when each practice card is next due, per user id' },
  { key: 'peerhall-home-visit:', prefix: true, store: 'local', scope: 'user', why: 'last Home visit, per user id' },
  { key: 'peerhall-reveal-', prefix: true, store: 'local', scope: 'user', why: 'what Home has shown, per user id' },
  { key: 'peerhall-new-class', store: 'local', scope: 'user', why: 'the class this person just started' },
  { key: 'peerhall-stream-seen', store: 'local', scope: 'user', why: 'last class stream visit' },
  { key: 'peerhall-composer-used', store: 'local', scope: 'user', why: 'has posted in the class stream' },
  { key: 'peerhall-stage-snooze', store: 'local', scope: 'user', why: 'snoozed "new semester?" prompt' },
  { key: 'peerhall-home-counted', store: 'local', scope: 'user', why: 'first Home visit today' },
  { key: 'peerhall-pending-delete', store: 'local', scope: 'user', why: 'deletes in their undo window; never run as the next person' },
  { key: 'peerhall-whatsnew-run', store: 'session', scope: 'user', why: 'tour in progress' },
  { key: 'peerhall-questions', store: 'local', scope: 'user', why: 'demo class questions and answers' },
  { key: 'peerhall-return-to', store: 'session', scope: 'user', why: 'page to land on after signing back in' },
  { key: 'peerhall-invite-confirmed', store: 'session', scope: 'user', why: '"Join this class" already said; would auto-join the next person' },
  // Consent (the 18+ answer is one person's), optional consents, shares and takedown reports. Cleared through the
  // store (signout-clear.ts), not by key, so the open page cannot write them back. Removals stay: they stand in for
  // the server's table.
  { key: 'peerhall-legal', store: 'local', scope: 'user', why: 'consent, optional consents, shares, takedown reports' },
  { key: 'peerhall-local', store: 'idb', scope: 'user', why: 'IndexedDB: files added on this device ("Files I added")' },
  // Special: the sign-in method stays as a hint, the email address goes (signout-clear.ts).
  { key: 'peerhall-last-signin', store: 'local', scope: 'user', why: 'email dropped; the method alone is kept' },

  // ---------- device: kept (the allow-list) ----------
  { key: 'peerhall.reader.v1', store: 'local', scope: 'device', why: 'reader zoom and page view, a display setting like theme' },
  { key: 'peerhall.explain.v1', store: 'local', scope: 'device', why: 'explain playback speed and voice on/off' },
  { key: 'peerhall-errors', store: 'local', scope: 'device', why: 'scrubbed crash reports, no user id by design (telemetry-core.ts)' },
  { key: 'peerhall-age-refusals', store: 'local', scope: 'device', why: 'demo: a count of "under 18" answers, nothing about a person' },
  { key: 'peerhall-demo-classes', store: 'local', scope: 'device', why: 'demo: stands in for the server class table' },
  { key: 'peerhall-demo-staff', store: 'local', scope: 'device', why: 'demo: team switch for testing' },
  { key: 'peerhall-whatsnew-seen', store: 'local', scope: 'device', why: 'staging tour step ids already shown; ids only, so it replays only after a deploy adds one (#10)' },
  { key: 'peerhall-invite-code', store: 'session', scope: 'device', why: 'the invite link opened in this tab; the next person is still asked' },

  // ---------- auth: owned by the auth layer ----------
  { key: 'sb-', prefix: true, store: 'local', scope: 'auth', why: 'Supabase session; its signOut removes it' },
  { key: 'peerhall-demo-session', store: 'local', scope: 'auth', why: 'demo session; demo signOut removes it' },
  { key: 'ph-front', store: 'session', scope: 'auth', why: 'the landing page shows / as its address (public/first.js)' },
  { key: 'peerhall-was-signed-in', store: 'local', scope: 'auth', why: 'tells a dropped session from a sign-out (onboarding.ts)' },
  { key: 'ph-account-deleted', store: 'local', scope: 'auth', why: 'shows the goodbye page after a delete (onboarding.ts)' },
];

/** Strings that look like keys but are not stored: an event name, a download file name. */
export const NOT_KEYS: readonly string[] = ['peerhall-draft', 'peerhall-my-data.json', 'ph-paper', 'ph-first'];

/** The registry entry for a stored key, or undefined when nothing names it. */
export function entryFor(key: string, store?: KeyStore): DeviceKey | undefined {
  return DEVICE_KEYS.find((e) => (!store || e.store === store) && (e.prefix ? key.startsWith(e.key) : key === e.key));
}

/** True when this stored key holds one person's data and must go at sign-out. */
export const isUserKey = (key: string, store: 'local' | 'session') => entryFor(key, store)?.scope === 'user';
