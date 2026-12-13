/**
 * Logic behind the join and start-class screens (docs/specs/apple/join-start-class.md), free of React so it can
 * be tested: the code found inside a pasted message, the wizard's progress and slip, the draft that survives a
 * WhatsApp detour, and the waiting-room copy. Only the lazy join chunk imports this file.
 */
import { START_DRAFT_KEY } from '../../data/signout-clear';
import { timeOfDay } from '../../ui/intl';
import type { College, DateOrder, Programme, StageInfo, University } from '../../data/api/classes-types';
import type { StorageLike } from './onboarding';
import { isPlausibleCode, normalizeCode } from './onboarding';

// ---------- the region note ----------

/** The zone's long name in the reader's language ("India Standard Time"), never the IANA id. '' if unknown. */
export function zoneName(timeZone: string, now = new Date(), locale?: string): string {
  try {
    const part = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'long' }).formatToParts(now).find((p) => p.type === 'timeZoneName');
    return part?.value ?? '';
  } catch {
    return '';
  }
}

/** Today written in the college's date order, with the reader's own digits: 14/12/2026, 12/14/2026, 2026-12-14. */
export function dateSample(order: DateOrder, now = new Date(), locale?: string, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const [d, m, y] = [get('day'), get('month'), get('year')];
  return order === 'ymd' ? `${y}-${m}-${d}` : order === 'mdy' ? `${m}/${d}/${y}` : `${d}/${m}/${y}`;
}

/** One honest line about the defaults a class gets from its college. Empty when the college gave none. */
export function regionLine(c: Pick<College, 'timezone' | 'dateOrder'>, now = new Date(), locale?: string): string {
  const zone = c.timezone ? zoneName(c.timezone, now, locale) : '';
  const tz = zone && c.timezone ? c.timezone : undefined;
  const dates = c.dateOrder ? `dates written like ${dateSample(c.dateOrder, now, locale, tz)}` : '';
  if (zone) return `Times in ${zone}${dates ? `, ${dates}` : ''}.`;
  return dates ? `${dates[0].toUpperCase()}${dates.slice(1)}.` : '';
}

// ---------- the code inside a pasted message ----------

/**
 * Whatever was pasted, down to the class code. A whole WhatsApp message works ("join our class
 * https://x/j/a1b2c3d4 pls"): a /j/ link wins; otherwise the one word that looks like a code (has a digit, 4 to
 * 32 letters, digits, dash or underscore). Plain typing of a single word comes back unchanged. '' when nothing fits.
 */
export function codeFromMessage(text: string): string {
  const link = /\/j\/([A-Za-z0-9_-]{4,32})(?![A-Za-z0-9_-])/.exec(text);
  if (link) return link[1];
  const t = text.trim();
  if (isPlausibleCode(t)) return t;
  // Read back in fours ("A1B2 C3D4") and typed the same way.
  if (/^[A-Za-z0-9]{1,4}( [A-Za-z0-9]{1,4})+$/.test(t) && /\d/.test(t) && isPlausibleCode(normalizeCode(t))) return normalizeCode(t);
  const words = text.split(/[\s,.;:!?()"'<>[\]{}]+/).filter((w) => isPlausibleCode(w) && /\d/.test(w) && !/^https?$/i.test(w));
  // The longest such word: a time like "9pm" or "2nd" is shorter than any real code.
  return words.sort((a, b) => b.length - a.length)[0] ?? '';
}

/** "A1B2 C3D4": groups of four, upper-cased, for reading a found code back. */
export const groupCode = (code: string) => code.toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');

/** True when the paste held more than the code, so the screen should say it found one. */
export const foundInMessage = (raw: string, code: string) => !!code && raw.trim() !== code;

// ---------- wizard progress ----------

export type WizardStep = 'univ' | 'addcollege' | 'college' | 'prog' | 'stage' | 'division' | 'dup' | 'review' | 'requested' | 'proposed' | 'nosyllabus';
export const WIZARD_STEPS = 5;

/**
 * Where the strip stands for a step. Detours stay on their segment with a sub-label instead of the counter
 * disappearing; the duplicate check and the waiting room sit on the last segment.
 */
export function progressFor(step: WizardStep, adding = false): { at: number; note: string } {
  switch (step) {
    case 'college':
      return { at: 1, note: '' };
    case 'univ':
    case 'addcollege':
    case 'proposed':
      return { at: 1, note: 'Adding your college' };
    case 'prog':
      return { at: 2, note: adding ? 'Adding your programme' : '' };
    case 'stage':
    case 'nosyllabus':
      return { at: 3, note: '' };
    case 'division':
      return { at: 4, note: '' };
    case 'review':
      return { at: 5, note: '' };
    case 'dup':
    case 'requested':
      return { at: 5, note: 'Your class may exist' };
  }
}

// ---------- the class slip ----------

export interface SlipRow {
  k: string;
  v: string | null;
  step: WizardStep;
}

/** The four answers in order. The stage row uses the curriculum's word, or a neutral one until it is known. */
export function slipRows(a: { college: Pick<College, 'name'> | null; prog: Pick<Programme, 'name'> | null; info: Pick<StageInfo, 'label'> | null; stage: number; division: string }): SlipRow[] {
  return [
    { k: 'College', v: a.college?.name ?? null, step: 'college' },
    { k: 'Programme', v: a.prog?.name ?? null, step: 'prog' },
    { k: a.info?.label ?? 'Year or term', v: a.info && a.stage > 0 ? `${a.info.label} ${a.stage}` : null, step: 'stage' },
    { k: 'Division', v: a.division || null, step: 'division' },
  ];
}

/** The class as Home's header names it: programme, stage and division, without the college. */
export const classLabel = (rows: SlipRow[]) =>
  rows
    .filter((r) => r.step !== 'college' && r.v)
    .map((r) => (r.step === 'division' ? `${r.k} ${r.v}` : r.v))
    .join(', ');

/** "Periyar College . B.Tech CSE . Semester 5": the phone's one-line slip. */
export const slipLine = (rows: SlipRow[]) =>
  rows
    .map((r) => r.v)
    .filter(Boolean)
    .join(' · ');

// ---------- the draft that survives a detour ----------

// `peerhall-` so wipeThisDevice() removes it; sign-out clears it too (data/signout-clear.ts).
export const DRAFT_KEY = START_DRAFT_KEY;
type Univ = Pick<University, 'id' | 'name' | 'short'>;
export interface StartDraft {
  step: WizardStep;
  univ: Univ | null;
  college: College | null;
  prog: Programme | null;
  info: StageInfo | null;
  stage: number;
  division: string;
}
/** Steps a draft may reopen on. A detour or a waiting screen goes back to its main step. */
const RESUMABLE: WizardStep[] = ['college', 'prog', 'stage', 'division', 'review'];

const session = (): StorageLike | null => {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
};

export function saveDraft(d: StartDraft, st: StorageLike | null = session()) {
  if (!st || !d.college) return;
  try {
    st.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch {
    /* full or blocked: the draft is a convenience */
  }
}

/** The saved draft, or null when there is none or it does not hold together. */
export function loadDraft(st: StorageLike | null = session()): StartDraft | null {
  if (!st) return null;
  let d: Partial<StartDraft> | null;
  try {
    d = JSON.parse(st.getItem(DRAFT_KEY) ?? 'null') as Partial<StartDraft> | null;
  } catch {
    return null;
  }
  if (!d || typeof d !== 'object' || !d.college || typeof d.college.name !== 'string') return null;
  const prog = d.prog && typeof d.prog.name === 'string' ? d.prog : null;
  const info = prog && d.info && typeof d.info.label === 'string' && typeof d.info.count === 'number' ? d.info : null;
  const stage = info && typeof d.stage === 'number' && d.stage > 0 && d.stage <= info.count ? d.stage : 0;
  // Reopen no further than the answers reach.
  const reach: WizardStep = !d.univ ? 'college' : !prog ? 'prog' : !info || !stage ? 'stage' : 'division';
  const allowed = RESUMABLE.slice(0, RESUMABLE.indexOf(reach) + (reach === 'division' ? 2 : 1));
  const step = d.step && allowed.includes(d.step) ? d.step : reach;
  return { step, univ: d.univ ?? null, college: d.college, prog, info, stage, division: typeof d.division === 'string' ? d.division : '' };
}

export function clearDraft(st: StorageLike | null = session()) {
  try {
    st?.removeItem(DRAFT_KEY);
  } catch {
    /* nothing to clear */
  }
}

/** "Periyar College, B.Tech CSE" for the pick-up banner. */
export const draftSummary = (d: Pick<StartDraft, 'college' | 'prog'>) => [d.college?.name, d.prog?.name].filter(Boolean).join(', ');

// ---------- the waiting room ----------

/** 23:00 to 05:59 on the device's own clock: most classmates are asleep. */
// The one late-night window (00-system conflict 11): the same 23:00 to 04:59 that Home and the landing use.
export const isNightHour = (d: Date) => timeOfDay(d.getHours()) === 'late';

export const requestedBody = (night: boolean) =>
  night
    ? 'Most classmates answer in the morning. This page keeps checking, and you can close it.'
    : 'Anyone already in the class can let you in, and one yes is enough. This page keeps checking. You can also ask them for the invite link.';

/** "Last checked just now", "Last checked 8 seconds ago", in the reader's own language. */
export function lastChecked(at: number, now: number, locale?: string): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 5) return 'Last checked just now';
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  return `Last checked ${s < 60 ? rtf.format(-s, 'second') : rtf.format(-Math.round(s / 60), 'minute')}`;
}
