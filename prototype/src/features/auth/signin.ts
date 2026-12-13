import { timeOfDay, type TimeOfDay } from '../../ui/intl';
/**
 * Small pure helpers behind the sign-in card (docs/specs/apple/landing-signin.md section c): reading a code out of
 * whatever was pasted, the inbox shortcut for the student's provider, the domain typo check, the countdown label,
 * and the device-only memory of how this person signed in last time.
 */
import type { StorageLike } from './onboarding';
import { LAST_SIGNIN_KEY } from '../../data/signout-clear';

// ---------- the code ----------

/**
 * The six digits out of anything pasted or typed: "123456", "123 456", "123-456", or a whole email sentence
 * with the code in it. A run of exactly six digits wins, then two groups of three. Anything else falls back to
 * the digits in order, capped at six, so typing one digit at a time still works.
 */
export function extractCode(text: string): string {
  const six = /(?<!\d)\d{6}(?!\d)/.exec(text);
  if (six) return six[0];
  const split = /(?<!\d)(\d{3})[\s. -]+(\d{3})(?!\d)/.exec(text);
  if (split) return split[1] + split[2];
  return text.replace(/\D/g, '').slice(0, 6);
}

/**
 * True when the text clearly holds a code: a six-digit run, two groups of three, or nothing but digits (typing).
 * A paste like an order or phone number only reaches six through the fallback, so it fills the slots but must not
 * sign in by itself and burn an attempt.
 */
export function codeIsClear(text: string): boolean {
  const t = text.trim();
  if (/^\d{0,6}$/.test(t)) return true;
  return /(?<!\d)\d{6}(?!\d)/.test(t) || /(?<!\d)\d{3}[\s. -]+\d{3}(?!\d)/.test(t);
}

/** "0:42" for 42 seconds, "1:00" for 60. */
export function countdownLabel(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---------- the address ----------

/** Has an @, something before it, and a dot with something after it in the part after. */
export function emailLooksComplete(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(email.trim());
}

/** Where to open the inbox for this address, when it is one of the big webmail providers. */
export function mailShortcut(email: string): { label: string; href: string } | null {
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  if (/^(gmail|googlemail)\.com$/.test(domain)) return { label: 'Open Gmail', href: 'https://mail.google.com/' };
  if (/^(outlook|hotmail|live|msn)\.[a-z.]+$/.test(domain)) return { label: 'Open Outlook', href: 'https://outlook.live.com/mail/' };
  if (/^(yahoo|ymail)\.[a-z.]+$/.test(domain)) return { label: 'Open Yahoo Mail', href: 'https://mail.yahoo.com/' };
  if (/^(icloud|me|mac)\.com$/.test(domain)) return { label: 'Open iCloud Mail', href: 'https://www.icloud.com/mail' };
  return null;
}

const PROVIDERS = ['gmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'hotmail.com'];
/** Real domains that happen to sit one edit from a provider above: never "correct" these. */
const REAL = ['mail.com', 'email.com', 'ymail.com', 'gmx.com', 'live.com', 'me.com', 'mac.com', 'msn.com', 'aol.com'];

/** Edit distance where swapping two neighbours counts as one edit ("gmial" is one away from "gmail"). */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** "name@gmial.com" gives "name@gmail.com". Null when the domain is right, unknown, or more than one edit away. */
export function suggestEmail(email: string): string | null {
  const t = email.trim();
  const at = t.lastIndexOf('@');
  if (at < 1) return null;
  const domain = t.slice(at + 1).toLowerCase();
  if (!domain || PROVIDERS.includes(domain) || REAL.includes(domain)) return null;
  const hit = PROVIDERS.find((p) => editDistance(domain, p) === 1);
  return hit ? `${t.slice(0, at)}@${hit}` : null;
}

// ---------- welcome back ----------

export type Method = 'google' | 'email';
export interface LastSignIn {
  method: Method;
  /** Only for email: the address they typed, so the field can be filled. Never a token. */
  email?: string;
}

/** Device-only. `peerhall-` prefixed so wipeThisDevice() removes it with the account. */
const LAST_KEY = LAST_SIGNIN_KEY;

const local = (): StorageLike | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export function rememberSignIn(last: LastSignIn, st: StorageLike | null = local()) {
  try {
    st?.setItem(LAST_KEY, JSON.stringify(last.method === 'email' ? { method: 'email', email: last.email?.trim() ?? '' } : { method: 'google' }));
  } catch {
    /* private mode: nothing to remember */
  }
}

export function lastSignIn(st: StorageLike | null = local()): LastSignIn | null {
  try {
    const v = JSON.parse(st?.getItem(LAST_KEY) ?? 'null') as LastSignIn | null;
    if (v?.method === 'google') return { method: 'google' };
    if (v?.method === 'email') return { method: 'email', email: typeof v.email === 'string' ? v.email : '' };
  } catch {
    /* unreadable: treat as a first visit */
  }
  return null;
}

/** The line above the card title: welcome-back when this device remembers a sign-in, else the time of day. */
export function cardGreeting(last: LastSignIn | null, part: TimeOfDay): string {
  if (last) return `Welcome back. Last time you used ${last.method === 'google' ? 'Google' : 'email'}.`;
  return GREETING[part];
}

// ---------- time of day ----------

// One helper for landing, Home and Me (00-system conflict 11). It lives in ui/intl so Home does not load sign-in code.
export { timeOfDay, type TimeOfDay };

export const GREETING: Record<TimeOfDay, string> = {
  morning: 'Good morning.',
  afternoon: 'Good afternoon.',
  evening: 'Good evening.',
  late: 'Up late? It is all here when you are in.',
};

/** The tab title while the code is on its way. */
export const CODE_TITLE = 'Code sent - Peerhall';
