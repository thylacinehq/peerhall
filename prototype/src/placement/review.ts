// What a person does with placements: fix a run of pages, confirm them, export them as labels.
// Pure functions over a page list, so the browser screen and the tests share them.
import type { Level } from './confidence.ts';

export interface PlacedPage {
  page: number;
  /** Cleaned page text, kept so a page can be searched and placed again. */
  text: string;
  /** No text layer: a photo or scan. Never guessed. */
  needsVision: boolean;
  /** The text layer is there but unreadable (legacy font junk). Placed from the neighbouring pages, low confidence. */
  textUnreadable?: boolean;
  /** "M1".."M4", or null when the page is not on the syllabus. */
  module: string | null;
  topic: string | null;
  /** The machine's confidence. Pages you fix are always shown as high. */
  confidence: Level;
  /** A person looked at this page and agrees with where it sits (or moved it). */
  checked: boolean;
}

/** Pipeline output for one page, the part this file needs. */
interface Placement { page: number; needs_vision: boolean; module: string | null; topic: string | null; confidence: Level }

/**
 * Pages as stored after placing. A page with no text layer is left unplaced: the smoother may lend
 * it its neighbours' topic, but nothing was read on it, so that would be a guess.
 */
export function fromPlacement(texts: string[], placed: Placement[], unreadable: boolean[] = []): PlacedPage[] {
  return placed.map((r, i) => {
    if (unreadable[i]) {
      // Text exists but is junk: the smoother has already lent this page its neighbours' place. Keep it, but never
      // above low confidence, and keep the junk out of search.
      return { page: r.page, text: '', needsVision: false, textUnreadable: true, module: r.module, topic: r.topic, confidence: 'low', checked: false };
    }
    return {
      page: r.page,
      text: texts[i] ?? '',
      needsVision: r.needs_vision,
      module: r.needs_vision ? null : r.module,
      topic: r.needs_vision ? null : r.topic,
      confidence: r.confidence,
      checked: false,
    };
  });
}

export type Fix = { module: string; topic: string | null } | 'off';

export interface Run {
  from: number;
  to: number;
  module: string | null;
  topic: string | null;
}

/** Moves pages from..to (inclusive) to a module and topic, or off the syllabus. */
export function applyFix(pages: PlacedPage[], from: number, to: number, fix: Fix): PlacedPage[] {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  return pages.map((p) =>
    p.page < lo || p.page > hi
      ? p
      : fix === 'off'
        ? { ...p, module: null, topic: null, confidence: 'high', checked: true }
        : { ...p, module: fix.module, topic: fix.topic, confidence: 'high', checked: true },
  );
}

/** Says "these look right" for pages from..to without moving them. */
export function confirmRange(pages: PlacedPage[], from: number, to: number): PlacedPage[] {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  return pages.map((p) => (p.page >= lo && p.page <= hi ? { ...p, checked: true } : p));
}

const same = (a: PlacedPage, b: PlacedPage) => a.module === b.module && a.topic === b.topic;

/** Last page of the run that starts at `page`: consecutive pages with the same placement. */
export function runEnd(pages: PlacedPage[], page: number): number {
  const i = pages.findIndex((p) => p.page === page);
  if (i < 0) return page;
  let j = i;
  while (j + 1 < pages.length && same(pages[j + 1], pages[i])) j++;
  return pages[j].page;
}

/** Consecutive pages with the same placement, as ranges. `keep` filters which pages count. */
export function runs(pages: PlacedPage[], keep: (p: PlacedPage) => boolean = () => true): Run[] {
  const out: Run[] = [];
  let prev: PlacedPage | null = null;
  for (const p of pages) {
    if (!keep(p)) {
      prev = null;
      continue;
    }
    const last = out[out.length - 1];
    if (prev && last && last.to === prev.page && p.page === prev.page + 1 && same(prev, p)) last.to = p.page;
    else out.push({ from: p.page, to: p.page, module: p.module, topic: p.topic });
    prev = p;
  }
  return out;
}

const RANK: Record<Level, number> = { low: 0, medium: 1, high: 2 };

/** Pages a person should look at first: no text layer, then low, medium, high. Page order inside a group. */
export function reviewOrder(pages: PlacedPage[]): PlacedPage[] {
  const key = (p: PlacedPage) => (p.needsVision && !p.checked ? -1 : RANK[p.confidence]);
  return [...pages].sort((a, b) => Number(a.checked) - Number(b.checked) || key(a) - key(b) || a.page - b.page);
}

/**
 * A page worth a person's look: nothing was read on it, or the reader is least sure (low). Medium and high pages are
 * placed well enough to read from; a checked page never counts. The upload line and the check screen share this.
 */
export const isUnsure = (p: PlacedPage) => !p.checked && (p.needsVision || p.confidence === 'low');

/** A page nothing was read on and nobody placed: there is no placement to call correct. */
export const isUnread = (p: PlacedPage) => !p.checked && p.needsVision && !p.module;

/** Accepts every placed page, in one go: the same "checked" as Looks right. Unread pages stay to be checked. */
export const confirmAll = (pages: PlacedPage[]) => pages.map((p) => (isUnread(p) ? p : { ...p, checked: true }));

export function counts(pages: PlacedPage[]) {
  const c = { total: pages.length, high: 0, medium: 0, low: 0, noText: 0, checked: 0 };
  for (const p of pages) {
    if (p.checked) c.checked++;
    if (p.needsVision && !p.checked) c.noText++;
    else c[p.confidence]++;
  }
  return c;
}

const csvField = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * A text cell that starts with = + - @ (or a tab or CR) is run as a formula by Excel and Sheets, and a
 * file name is chosen by whoever made the file. A leading apostrophe makes the cell plain text.
 */
export const csvText = (s: string) => csvField(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

/**
 * The labels format scripts/placement/labels.mjs reads: file,page_from,page_to,module,topic,subject.
 * Only pages a person checked count as labels; the rest are the machine's guess, not ground truth.
 */
export function labelsCsv(fileName: string, subjectId: string, pages: PlacedPage[]): string {
  const rows = runs(pages, (p) => p.checked).map((r) =>
    [csvText(fileName), csvField(String(r.from)), csvField(String(r.to)), csvText(r.module ?? 'none'), csvText(r.topic ?? ''), csvText(subjectId)].join(','),
  );
  return ['file,page_from,page_to,module,topic,subject', ...rows].join('\n') + '\n';
}
