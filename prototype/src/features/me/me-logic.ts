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
