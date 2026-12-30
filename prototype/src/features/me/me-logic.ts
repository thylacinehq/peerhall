import { ME_SCREENS, type MeScreenId } from './screens';
// Small pure pieces of the Notebook page, kept out of the component so they can be tested.

export { ME_SCREENS, type MeScreenId };

export const isMeScreen = (id: string | undefined): id is MeScreenId => ME_SCREENS.some((s) => s.id === id);

/**
 * Where an old /me#region link goes now. The page used to be one long scroll; a bookmark or an old link to
 * /me#account still lands on the right screen. Notebook tiles (#activity, #marks...) stay anchors on /me: null.
 */
export function screenForAnchor(hash: string): MeScreenId | null {
  const id = hash.replace(/^#/, '');
  if (id === 'people' || id === 'settings' || id === 'account') return id;
  // "Your data" folded into Account and data (fewer rows, 2026-12-21).
  if (id === 'data') return 'account';
  return null;
}

/** The Help row's one line: how many reports are still open, when the list could be read. */
export function reportsLine(open: number | null): string {
  if (open === null) return 'Get help, see your reports, or reach the grievance officer.';
  if (open === 0) return 'No reports open. Get help or reach the grievance officer.';
  return `${open} ${open === 1 ? 'report' : 'reports'} open.`;
}

/** The Settings row's one line: how many of the optional uses are switched on. Null until the account has answered: never guess. */
export function settingsLine(on: number | null, of: number): string {
  if (on === null) return 'Choose what Peerhall may use.';
  if (on === 0) return 'Optional uses of your data are off.';
  if (on === of) return `${of === 2 ? 'Both' : 'All'} optional uses of your data are on.`;
  return `${on} of ${of} optional uses of your data on.`;
}

/** "24 kB", "48 MB", "1.2 GB" in the device's own number format. */
export function formatBytes(n: number, locale?: string): string {
  const units = [
    ['gigabyte', 1e9],
    ['megabyte', 1e6],
    ['kilobyte', 1e3],
  ] as const;
  for (const [unit, size] of units) {
    if (n >= size) return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: n >= size * 10 ? 0 : 1 }).format(n / size);
  }
  return new Intl.NumberFormat(locale, { style: 'unit', unit: 'byte', unitDisplay: 'short' }).format(n);
}

/** What the student should see on the identity line: the name they typed wins over any sample name. */
export function identityLine(parts: { typed?: string; fallback?: string; college?: string; group?: string }): string {
  return [parts.typed?.trim() || parts.fallback, parts.college, parts.group].filter(Boolean).join(' · ');
}

/**
 * The switches to change so this device matches what the account recorded. The account wins both ways, so turning a
 * switch off on one device turns it off on the others. Nothing changes when the account could not be read (null), or
 * for a switch the student flipped here since the read started: that newer choice is already on its way up.
 */
export function fromAccount<K extends string>(
  local: Record<K, boolean>,
  account: Record<K, boolean> | null,
  touched: ReadonlySet<K> = new Set(),
): [K, boolean][] {
  if (!account) return [];
  return (Object.keys(local) as K[]).filter((k) => !touched.has(k) && typeof account[k] === 'boolean' && account[k] !== local[k]).map((k) => [k, account[k]]);
}

/** The longest name the class sees. The join screen uses the same limit; the database allows a little more. */
export const NAME_MAX = 60;
/** Why a typed name cannot be saved, or null when it can. */
export function nameProblem(raw: string): string | null {
  const n = raw.trim();
  if (n.length < 2) return 'Use at least 2 letters.';
  if (n.length > NAME_MAX) return `Use ${NAME_MAX} letters or fewer.`;
  return null;
}
