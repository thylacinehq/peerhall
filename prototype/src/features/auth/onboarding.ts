/**
 * The logic behind the first-run screens, kept free of React so it can be tested: the invite code that
 * has to survive a sign-in, the resend timer, how a failed sign-in is named, and the markers that tell
 * a dropped session from a deliberate sign-out.
 */

/** The part of Storage these helpers touch, so a test can pass a plain object. */
export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

const CODE_KEY = 'peerhall-invite-code';
const RETURN_KEY = 'peerhall-return-to';
const LIVE_KEY = 'peerhall-was-signed-in';
/** Not `peerhall-` prefixed on purpose: wipeThisDevice() clears those, and this must outlive the wipe to show the goodbye page. */
export const GONE_KEY = 'ph-account-deleted';

const session = (): StorageLike | null => {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
};
const local = (): StorageLike | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};
const safe = <T,>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

// ---------- invite codes ----------

/** What a person typed or pasted, reduced to the code. A whole invite link is accepted too. */
export function normalizeCode(raw: string): string {
  let s = raw.trim();
  const m = /\/j\/([^/?#\s]+)/.exec(s);
  if (m) s = m[1];
  return s.replace(/\s+/g, '');
}

/** Letters, digits, dash and underscore, 4 to 32 long. The server decides whether the class exists. */
export const isPlausibleCode = (code: string) => /^[A-Za-z0-9_-]{4,32}$/.test(code);

export function rememberCode(code: string, st: StorageLike | null = session()) {
  const c = normalizeCode(code);
  if (st && isPlausibleCode(c)) safe(() => st.setItem(CODE_KEY, c), undefined);
}
export const pendingCode = (st: StorageLike | null = session()): string | null => (st ? safe(() => st.getItem(CODE_KEY), null) : null);
export function clearCode(st: StorageLike | null = session()) {
  if (st) safe(() => {
    st.removeItem(CODE_KEY);
    st.removeItem(CONFIRMED_KEY);
  }, undefined);
}
/**
 * The student already said "Join this class" on the invite page before signing in. After sign-in the same class
 * card must not ask again: the confirm step joins on its own. Only for this exact code, only in this tab.
 */
const CONFIRMED_KEY = 'peerhall-invite-confirmed';
export function rememberConfirmed(code: string, st: StorageLike | null = session()) {
  const c = normalizeCode(code);
  if (st && isPlausibleCode(c)) safe(() => st.setItem(CONFIRMED_KEY, c), undefined);
}
export const wasConfirmed = (code: string, st: StorageLike | null = session()): boolean =>
  !!st && safe(() => st.getItem(CONFIRMED_KEY), null) === normalizeCode(code) && isPlausibleCode(normalizeCode(code));
export function forgetConfirmed(st: StorageLike | null = session()) {
  if (st) safe(() => st.removeItem(CONFIRMED_KEY), undefined);
}

// ---------- resend timer ----------

/** Seconds left until `until` (ms since epoch), rounded up, never below 0. */
export const remaining = (until: number, now: number) => Math.max(0, Math.ceil((until - now) / 1000));

/** Supabase sends one email code per address per 60 seconds. */
export const RESEND_SECONDS = 60;

// ---------- sign-in failures ----------

export type OtpFailure = 'wrong' | 'rate' | 'network' | 'other';

interface AuthErr {
  message?: string;
  status?: number;
  code?: string;
}

/** Names a failed email-code step. Supabase answers a wrong code and an expired one the same way. */
export function otpFailure(e: AuthErr | null | undefined): OtpFailure {
  const msg = e?.message ?? '';
  if (e?.status === 429 || /rate.?limit|too many|over_(email|request)/i.test(`${e?.code ?? ''} ${msg}`)) return 'rate';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) return 'network';
  if (e?.code === 'otp_expired' || /expired|invalid|incorrect/i.test(msg)) return 'wrong';
  return 'other';
}

export const otpMessage: Record<OtpFailure, string> = {
  wrong: 'That code is wrong or has expired. Check the latest email, or ask for a new code.',
  rate: 'Too many tries. Wait for the timer, then ask for a new code.',
  network: 'Could not reach Peerhall. Check your connection and try again.',
  other: 'Something went wrong. Try again.',
};

/**
 * What a 429 from "send a code" means, in words a student can act on. Supabase uses the same status for three
 * different things: this address asked too soon ("after 42 seconds"), the whole project hit its email cap, or this
 * network asked too often. Only the first one means a code is already on its way.
 */
export function sendRateMessage(e: AuthErr | null | undefined): string {
  const msg = e?.message ?? '';
  const wait = /(?:after|in|wait)\s+(\d{1,4})\s*(?:second|sec|s\b)/i.exec(msg);
  if (wait) {
    const n = Number(wait[1]);
    return `Too many attempts for this address. Wait ${n} ${n === 1 ? 'second' : 'seconds'}, then ask again. A code you already received still works.`;
  }
  if (/email rate limit exceeded|over_email_send_rate_limit/i.test(`${e?.code ?? ''} ${msg}`)) {
    return 'We could not send a code right now because too many people are signing in. Use Google instead, or try again in a little while.';
  }
  return 'Too many tries from this connection. Wait a few minutes, or use Google instead.';
}

/** Six digits typed or pasted, with anything else dropped. */
export const digitsOnly = (s: string, max = 6) => s.replace(/\D/g, '').slice(0, max);

/** What Google (or any provider) sent back in the URL after a failed or cancelled sign-in. */
export function oauthReturnError(search: string, hash: string): 'cancelled' | 'other' | null {
  const q = new URLSearchParams(search);
  const h = new URLSearchParams(hash.replace(/^#/, ''));
  const err = q.get('error') ?? h.get('error');
  if (!err) return null;
  const code = q.get('error_code') ?? h.get('error_code') ?? '';
  return err === 'access_denied' && code !== 'otp_expired' ? 'cancelled' : 'other';
}

/** A server-checked "this user no longer exists" from getUser(). */
export function userGone(e: AuthErr | null | undefined): boolean {
  if (!e) return false;
  return e.code === 'user_not_found' || /user from sub claim in jwt does not exist|user not found/i.test(e.message ?? '');
}

/**
 * A stored session the server will no longer honour: ended on another device, signed out everywhere, or its refresh
 * token was used up or never existed. Retrying cannot fix it; the only way forward is to sign in again.
 */
export function sessionDead(e: AuthErr | null | undefined): boolean {
  if (!e || userGone(e)) return false;
  if (e.code && /^(session_not_found|session_expired|refresh_token_not_found|refresh_token_already_used|bad_jwt|no_authorization)$/.test(e.code)) return true;
  if (/auth session missing|session.*(not found|expired|missing)|invalid refresh token|refresh token (not found|is not valid|already used)|jwt expired|invalid jwt/i.test(e.message ?? '')) return true;
  return e.status === 401 || e.status === 403;
}

// ---------- dropped session vs deliberate sign-out ----------

/** Call whenever a session is seen. Later, a missing session with this set means it was dropped, not chosen. */
export const markSignedIn = (st: StorageLike | null = local()) => st && safe(() => st.setItem(LIVE_KEY, '1'), undefined);
export const markSignedOutByUser = (st: StorageLike | null = local()) => st && safe(() => st.removeItem(LIVE_KEY), undefined);
export const wasDropped = (st: StorageLike | null = local()): boolean => (st ? safe(() => st.getItem(LIVE_KEY) === '1', false) : false);

/** Where to go once the person has signed back in. Only same-app paths are kept. */
export function rememberReturn(path: string, st: StorageLike | null = session()) {
  if (st && path.startsWith('/') && !path.startsWith('//')) safe(() => st.setItem(RETURN_KEY, path), undefined);
}
export function takeReturn(st: StorageLike | null = session()): string | null {
  if (!st) return null;
  const v = safe(() => st.getItem(RETURN_KEY), null);
  safe(() => st.removeItem(RETURN_KEY), undefined);
  return v && v.startsWith('/') && !v.startsWith('//') ? v : null;
}

/** `deletedShared` records the deletion choice, so the goodbye page can say what happened to shared files. */
export const markAccountGone = (st: StorageLike | null = session(), deletedShared = false) =>
  st && safe(() => st.setItem(GONE_KEY, deletedShared ? 'shared' : '1'), undefined);
export const accountWasDeleted = (st: StorageLike | null = session()): boolean => (st ? safe(() => ['1', 'shared'].includes(st.getItem(GONE_KEY) ?? ''), false) : false);
export const sharedFilesWereDeleted = (st: StorageLike | null = session()): boolean => (st ? safe(() => st.getItem(GONE_KEY) === 'shared', false) : false);
export const clearAccountGone = (st: StorageLike | null = session()) => st && safe(() => st.removeItem(GONE_KEY), undefined);

// ---------- "I don't have a code" ----------

export const ASK_MESSAGE = 'Hi, can you send me the Peerhall link or code for our class? I want to join.';

export function whatsappLink(message = ASK_MESSAGE): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
