// How long the class invite link still works (staging gap #11). The server gives each code 30 days
// (class_invites_lifecycle.sql); a link copied after that answers "invalid code". Pure, so it is tested without a DOM.

import type { DateOrder } from '../../data/api/classes-types';
import { dateSample } from '../auth/joinSteps';
import { plural } from '../../ui/plural';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A link this close to its end is replaced on open, so the one people copy keeps working for a while. */
export const RENEW_WITHIN_DAYS = 2;

export type InviteFreshness = 'fresh' | 'renew' | 'expired' | 'unknown';

/** 'renew' when it ends within RENEW_WITHIN_DAYS, 'expired' when it has ended, 'unknown' when the server gave no date. */
export function inviteFreshness(expiresAt: string | undefined, now: Date): InviteFreshness {
  const end = expiresAt ? Date.parse(expiresAt) : NaN;
  if (Number.isNaN(end)) return 'unknown';
  if (end <= now.getTime()) return 'expired';
  return end - now.getTime() <= RENEW_WITHIN_DAYS * DAY_MS ? 'renew' : 'fresh';
}

/**
 * One line under the link. In the college's own date order when it has one ("Works until 14/01/2027"), otherwise
 * relative ("Works for 12 more days"). Empty when there is no date.
 */
export function expiryLine(expiresAt: string | undefined, now: Date, order?: DateOrder, timeZone?: string, locale?: string): string {
  const state = inviteFreshness(expiresAt, now);
  if (state === 'unknown') return '';
  if (state === 'expired') return 'This link has stopped working.';
  const end = new Date(expiresAt!);
  if (order) {
    try {
      return `Works until ${dateSample(order, end, locale, timeZone)}.`;
    } catch {
      // A zone this browser does not know: say it relatively instead.
    }
  }
  const days = Math.ceil((end.getTime() - now.getTime()) / DAY_MS);
  return days <= 1 ? 'Works for less than a day more.' : `Works for ${plural(days, 'more day')}.`;
}

/**
 * Whether the card replaces the link by itself as it opens. Only a dead link: rotating kills the old code at once, so
 * doing it for one that still works for two more days would break the link already in the class group.
 */
export const autoRenew = (f: InviteFreshness) => f === 'expired';
