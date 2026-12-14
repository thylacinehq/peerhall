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
 * A copyright complaint that names a file is "actual knowledge" (IT Act s.79; Copyright Rules 2013 r.75): the file is
 * hidden within 36 hours. Migration 20261214001200 sets the same number on the server (a test keeps them equal).
 */
export const COPYRIGHT_HIDE_HOURS = 36;
/** After the uploader objects, the complainant has this long to bring a court order; without one the file comes back. */
export const RESTORE_WAIT_DAYS = 21;
/** This many upheld copyright removals (not restored) turn off a person's uploads. */
export const REPEAT_INFRINGER_LIMIT = 3;

// ---------- Who made this (the upload step) ----------

/** The four answers to "Who made this?". Mirrors files.origin. */
export const ORIGINS = [
  { id: 'own', label: 'My own notes' },
  { id: 'teacher', label: "My teacher's" },
  { id: 'past_paper', label: 'A past paper' },
  { id: 'book', label: 'A book or another website' },
] as const;
export type Origin = (typeof ORIGINS)[number]['id'];
/** The circles the upload step offers: the class, or everyone signed in on the same syllabus. Not worldwide. */
export type UploadShare = 'class' | 'ktu';

export const isOrigin = (x: unknown): x is Origin => ORIGINS.some((o) => o.id === x);
/** A book or website stays in the class and cannot be widened. */
export const canWiden = (o: Origin) => o !== 'book';
/** Own notes, teacher's slides and past papers start syllabus-wide; a book or website starts (and stays) in the class. */
export const defaultShare = (o: Origin): UploadShare => (canWiden(o) ? 'ktu' : 'class');
/** What will be stored for this answer and this switch position: a book is always the class, whatever was asked. */
export const shareFor = (o: Origin, wanted: UploadShare): UploadShare => (canWiden(o) ? wanted : 'class');
/** Only the student's own notes can carry a CC BY licence: nobody can licence someone else's work. */
export const ccByAllowed = (o: Origin | null) => o === 'own';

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
  /** When the file was hidden while the report is checked (copyright lane, or any report about a file). */
  hiddenAt?: string;
  resolvedAt?: string;
}

export type TakedownStatus = 'received' | 'acknowledged' | 'hidden' | 'resolved';
export type Lane = 'copyright' | 'general';

/** A copyright report that names a file goes in the 36-hour lane. The server decides it the same way (reason + file). */
export const laneOf = (t: Pick<Takedown, 'reason' | 'link'>): Lane => (t.reason === 'copyright' && !!t.link ? 'copyright' : 'general');

export const statusOf = (t: Pick<Takedown, 'acknowledgedAt' | 'hiddenAt' | 'resolvedAt'>): TakedownStatus =>
  t.resolvedAt ? 'resolved' : t.hiddenAt ? 'hidden' : t.acknowledgedAt ? 'acknowledged' : 'received';

/**
 * The deadlines, counted from when it was received: acknowledge in 24 hours and resolve in 7 days, and in the
 * copyright lane also hide the file within 36 hours.
 */
export function dueDates(receivedAt: string, lane: Lane = 'general') {
  const r = new Date(receivedAt);
  const ack = new Date(r.getTime() + ACK_HOURS * HOUR_MS);
  const resolve = new Date(r);
  resolve.setDate(resolve.getDate() + RESOLVE_DAYS);
  const hideBy = lane === 'copyright' ? new Date(r.getTime() + COPYRIGHT_HIDE_HOURS * HOUR_MS).toISOString() : undefined;
  return { acknowledgeBy: ack.toISOString(), resolveBy: resolve.toISOString(), hideBy };
}

/**
 * Which deadline is still open, and whether it has passed. Resolved reports have none. In the copyright lane the
 * open step is "hide" until the file is hidden (hiding acknowledges it), then "resolve".
 */
export function nextDue(t: Takedown, now: Date = new Date()) {
  const lane = laneOf(t);
  const { acknowledgeBy, resolveBy, hideBy } = dueDates(t.receivedAt, lane);
  const status = statusOf(t);
  if (status === 'resolved') return null;
  const [step, by] =
    lane === 'copyright' && hideBy && !t.hiddenAt
      ? (['hide', hideBy] as const)
      : status === 'received'
        ? (['acknowledge', acknowledgeBy] as const)
        : (['resolve', resolveBy] as const);
  return { step, by, overdue: now.getTime() > new Date(by).getTime() };
}

// ---------- After a takedown is upheld ----------

/** One upheld takedown that named a file. Mirrors public.file_removals. */
export interface Removal {
  id: string;
  fileId?: string;
  /** The file's name, for the uploader's notice. */
  title: string;
  lane: Lane;
  sha256?: string;
  removedAt: string;
  objectedAt?: string;
  objection?: string;
  restoredAt?: string;
}
export type RemovalState = 'removed' | 'objected' | 'restorable' | 'restored';

/** The earliest moment a file can come back: 21 days after the uploader objected. Null before an objection. */
export function restoreFrom(r: Pick<Removal, 'objectedAt'>): string | null {
  if (!r.objectedAt) return null;
  const d = new Date(r.objectedAt);
  d.setDate(d.getDate() + RESTORE_WAIT_DAYS);
  return d.toISOString();
}

export function removalState(r: Removal, now: Date = new Date()): RemovalState {
  if (r.restoredAt) return 'restored';
  const from = restoreFrom(r);
  if (!from) return 'removed';
  return now.getTime() >= new Date(from).getTime() ? 'restorable' : 'objected';
}

/** True when these bytes were removed and the removal still stands. */
export const isBlockedHash = (sha: string | undefined, removals: Pick<Removal, 'sha256' | 'restoredAt'>[]) =>
  !!sha && removals.some((r) => r.sha256 === sha && !r.restoredAt);

/** Upheld copyright removals that were not restored. */
export const copyrightStrikes = (removals: Pick<Removal, 'lane' | 'restoredAt'>[]) =>
  removals.filter((r) => r.lane === 'copyright' && !r.restoredAt).length;

export const canUpload = (strikes: number) => strikes < REPEAT_INFRINGER_LIMIT;

export const BLOCKED_TEXT = 'This file was removed after a complaint, so it cannot be shared again.';
export const UPLOAD_OFF_TEXT = `Uploads are off for this account because ${REPEAT_INFRINGER_LIMIT} of your files were removed after copyright complaints. If you think this is wrong, write to the grievance officer.`;

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const validIso = (x: unknown): x is string => typeof x === 'string' && Number.isFinite(new Date(x).getTime());
const REASON_IDS: string[] = REASONS.map((r) => r.id);

/**
 * Whatever came out of localStorage, reduced to something the screens can render. A hand-edited,
 * half-written or older-shape record is dropped (or defaulted) instead of crashing the takedown log.
 */
/** One upload in the demo, with what the student answered. The demo's stand-in for the upload_attest consent row. */
export interface ShareRecord {
  id: string;
  name: string;
  ccBy: boolean;
  at: string;
  fileId?: string;
  origin?: Origin;
  share?: UploadShare;
  /** The "I'm allowed to share this" tick. */
  attested?: boolean;
}

export function sanitizeLegal(raw: unknown): { consent: Consent | null; takedowns: Takedown[]; shares: ShareRecord[]; optional: OptionalConsents; removals: Removal[] } {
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
      hiddenAt: validIso(t.hiddenAt) ? t.hiddenAt : undefined,
      resolvedAt: validIso(t.resolvedAt) ? t.resolvedAt : undefined,
    }));
  const shares = (Array.isArray(r.shares) ? r.shares : [])
    .filter((s): s is Record<string, unknown> => isObj(s) && typeof s.id === 'string' && validIso(s.at))
    .map((s): ShareRecord => ({
      id: s.id as string,
      name: typeof s.name === 'string' ? s.name : '',
      ccBy: s.ccBy === true,
      at: s.at as string,
      ...(typeof s.fileId === 'string' ? { fileId: s.fileId } : {}),
      ...(isOrigin(s.origin) ? { origin: s.origin } : {}),
      ...(s.share === 'class' || s.share === 'ktu' ? { share: s.share } : {}),
      ...(s.attested === true ? { attested: true } : {}),
    }));
  const o = isObj(r.optional) ? r.optional : {};
  const optional: OptionalConsents = { personalise: o.personalise === true, class_stats: o.class_stats === true };
  const removals = (Array.isArray(r.removals) ? r.removals : [])
    .filter((x): x is Record<string, unknown> => isObj(x) && typeof x.id === 'string' && validIso(x.removedAt))
    .map((x): Removal => ({
      id: x.id as string,
      title: typeof x.title === 'string' ? x.title : '',
      lane: x.lane === 'copyright' ? 'copyright' : 'general',
      removedAt: x.removedAt as string,
      ...(typeof x.fileId === 'string' ? { fileId: x.fileId } : {}),
      ...(typeof x.sha256 === 'string' && /^[0-9a-f]{64}$/.test(x.sha256) ? { sha256: x.sha256 } : {}),
      ...(validIso(x.objectedAt) && typeof x.objection === 'string' ? { objectedAt: x.objectedAt, objection: x.objection } : {}),
      ...(validIso(x.restoredAt) ? { restoredAt: x.restoredAt } : {}),
    }));
  return { consent, takedowns, shares, optional, removals };
}

/** The one line that states the deadlines, built from the constants so it cannot go stale. */
export const deadlineRule = () => `${ACK_HOURS} hour and ${RESOLVE_DAYS} day rule, and ${COPYRIGHT_HIDE_HOURS} hours to hide a file named in a copyright report`;
