/**
 * Pure legal rules: consent versioning and takedown due dates. No store, no DOM, so tests can run them.
 * Draft: to be reviewed by a lawyer.
 */

/** Bump this string whenever the terms or the privacy notice change in a way users must re-accept. */
export const CONSENT_VERSION = '2026-12-draft-1';

export const HOUR_MS = 60 * 60 * 1000;
/**
 * IT Rules 2021, Rule 3(2) as amended in Feb 2026 (in force 20 Feb 2026): resolve within 7 days.
 * Sources disagree on 24 or 36 hours to acknowledge, so keep the stricter 24.
 */
export const ACK_HOURS = 24;
export const RESOLVE_DAYS = 7;

/**
 * Only adults can use Peerhall for now. Under DPDP a ticked "my parent agrees" box is not verifiable
 * parental consent, so there is deliberately no half-built under-18 path.
 */
export type AgeAnswer = 'adult';

export interface Consent {
  version: string;
  acceptedAt: string;
  age: AgeAnswer;
}

/** True when the stored acceptance is for the current version. Anything else means ask again. */
export function hasCurrentConsent(c: Consent | null | undefined, current = CONSENT_VERSION): boolean {
  return !!c && c.version === current && !!c.acceptedAt;
}

/**
 * Two optional consents, both off until the student says yes (research 2026-12-14, privacy). `personalise`: use what
 * I opened and practised to choose notes for me; the scoring runs on this device. `class_stats`: let counts from my
 * class include me. Mirrors the `consents.kind` values in migration 20261214000501. No marks, attendance or portal
 * data is ever one of these.
 */
export const OPTIONAL_CONSENTS = ['personalise', 'class_stats'] as const;
export type OptionalConsent = (typeof OPTIONAL_CONSENTS)[number];
export type OptionalConsents = Record<OptionalConsent, boolean>;
export const NO_OPTIONAL: OptionalConsents = { personalise: false, class_stats: false };
/** A class count is shown only at this many... */
export const COUNT_MIN = 5;
/** ...and only when the class has at least this many people, so a number cannot point at one person. */
export const K_CLASS = 8;
export const aggregateShown = (count: number, groupSize: number) => count >= COUNT_MIN && groupSize >= K_CLASS;

export const REASONS = [
  { id: 'copyright', label: 'Copyright', hint: 'It is my work, or a publisher scan, and I did not allow it.' },
  { id: 'personal', label: 'Personal information', hint: 'It shows my name, number or photo.' },
  { id: 'offensive', label: 'Wrong or offensive', hint: 'It is false, abusive or harmful.' },
  { id: 'other', label: 'Something else', hint: 'None of the above.' },
] as const;
export type ReasonId = (typeof REASONS)[number]['id'];

export interface Takedown {
  id: string;
  /** What is being reported, in the reporter's words or the file title. */
  target: string;
  /** In-app link to the file or page, when the report started from one. */
  link?: string;
  reason: ReasonId;
  details: string;
  contact: string;
  receivedAt: string;
  acknowledgedAt?: string;
  resolvedAt?: string;
}

export type TakedownStatus = 'received' | 'acknowledged' | 'resolved';

export const statusOf = (t: Pick<Takedown, 'acknowledgedAt' | 'resolvedAt'>): TakedownStatus =>
  t.resolvedAt ? 'resolved' : t.acknowledgedAt ? 'acknowledged' : 'received';

/** When we must acknowledge by, and when we must resolve by, counted from the day it was received. */
export function dueDates(receivedAt: string) {
  const r = new Date(receivedAt);
  const ack = new Date(r.getTime() + ACK_HOURS * HOUR_MS);
  const resolve = new Date(r);
  resolve.setDate(resolve.getDate() + RESOLVE_DAYS);
  return { acknowledgeBy: ack.toISOString(), resolveBy: resolve.toISOString() };
}

/** Which deadline is still open, and whether it has passed. Resolved reports have none. */
export function nextDue(t: Takedown, now: Date = new Date()) {
  const { acknowledgeBy, resolveBy } = dueDates(t.receivedAt);
  const status = statusOf(t);
  if (status === 'resolved') return null;
  const [step, by] = status === 'received' ? (['acknowledge', acknowledgeBy] as const) : (['resolve', resolveBy] as const);
  return { step, by, overdue: now.getTime() > new Date(by).getTime() };
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const validIso = (x: unknown): x is string => typeof x === 'string' && Number.isFinite(new Date(x).getTime());
const REASON_IDS: string[] = REASONS.map((r) => r.id);

/**
 * Whatever came out of localStorage, reduced to something the screens can render. A hand-edited,
 * half-written or older-shape record is dropped (or defaulted) instead of crashing the takedown log.
 */
export function sanitizeLegal(raw: unknown): { consent: Consent | null; takedowns: Takedown[]; shares: { id: string; name: string; ccBy: boolean; at: string }[]; optional: OptionalConsents } {
  const r = isObj(raw) ? raw : {};
  const c = r.consent;
  const consent = isObj(c) && typeof c.version === 'string' && validIso(c.acceptedAt) && c.age === 'adult' ? (c as unknown as Consent) : null;
  const takedowns = (Array.isArray(r.takedowns) ? r.takedowns : [])
    .filter((t): t is Record<string, unknown> => isObj(t) && typeof t.id === 'string' && validIso(t.receivedAt))
    .map((t) => ({
      id: t.id as string,
      target: typeof t.target === 'string' ? t.target : '',
      link: typeof t.link === 'string' ? t.link : undefined,
      reason: (REASON_IDS.includes(t.reason as string) ? t.reason : 'other') as ReasonId,
      details: typeof t.details === 'string' ? t.details : '',
      contact: typeof t.contact === 'string' ? t.contact : '',
      receivedAt: t.receivedAt as string,
      acknowledgedAt: validIso(t.acknowledgedAt) ? t.acknowledgedAt : undefined,
      resolvedAt: validIso(t.resolvedAt) ? t.resolvedAt : undefined,
    }));
  const shares = (Array.isArray(r.shares) ? r.shares : [])
    .filter((s): s is Record<string, unknown> => isObj(s) && typeof s.id === 'string' && validIso(s.at))
    .map((s) => ({ id: s.id as string, name: typeof s.name === 'string' ? s.name : '', ccBy: s.ccBy === true, at: s.at as string }));
  const o = isObj(r.optional) ? r.optional : {};
  const optional: OptionalConsents = { personalise: o.personalise === true, class_stats: o.class_stats === true };
  return { consent, takedowns, shares, optional };
}

/** The one line that states the deadlines, built from the constants so it cannot go stale. */
export const deadlineRule = () => `${ACK_HOURS} hour and ${RESOLVE_DAYS} day rule`;
