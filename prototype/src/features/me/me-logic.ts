// Small pure pieces of the Notebook page, kept out of the component so they can be tested.

/** The four regions of /me, in page order. The phone jump row and the laptop sidebar both point at these ids. */
export const ME_REGIONS = [
  { id: 'notebook', label: 'Notebook' },
  { id: 'people', label: 'People' },
  { id: 'settings', label: 'Settings' },
  { id: 'account', label: 'Account' },
] as const;
export type MeRegion = (typeof ME_REGIONS)[number]['id'];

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

/** The region whose top has most recently scrolled past the line under the sticky jump row. */
export function activeRegion(tops: { id: MeRegion; top: number }[], line: number): MeRegion {
  let best: MeRegion = tops[0]?.id ?? 'notebook';
  for (const t of tops) if (t.top <= line) best = t.id;
  return best;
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
