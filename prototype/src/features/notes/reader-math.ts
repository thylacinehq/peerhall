/**
 * The arithmetic behind the PDF reader, kept free of React and the DOM so it can be tested.
 * Scale is CSS pixels per PDF point: 1 draws a 960 pt slide 960 px wide.
 */

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
export const ZOOM_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;
/** Space around pages inside the scroller, and between them, in CSS px. */
export const PAD = 16;
export const GAP = 14;
/** Most canvas pixels all mounted pages may hold together, and the least one page is given. */
export const MAX_TOTAL_PX = 16_000_000;
export const MIN_PAGE_PX = 4_000_000;

export type FitMode = 'page' | 'width';
/** What the reader remembers: a fit mode, a percent, or 'auto' (fit page for slides, fit width for documents). */
export type ZoomPref = 'auto' | FitMode | number;
export type View = 'continuous' | 'single';

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const clampZoom = (s: number) => clamp(Number.isFinite(s) ? s : 1, MIN_ZOOM, MAX_ZOOM);

/** Fit page for landscape pages (slides), fit width for portrait ones (documents). */
export function resolveFit(pref: ZoomPref, aspect: number): FitMode | null {
  if (pref === 'page' || pref === 'width') return pref;
  if (pref === 'auto') return aspect >= 1 ? 'page' : 'width';
  return null;
}

/** The scale at which a page of `pageW` x `pageH` points fits the box, less padding. */
export function fitScale(mode: FitMode, boxW: number, boxH: number, pageW: number, pageH: number, pad = PAD): number {
  if (pageW <= 0 || pageH <= 0) return 1;
  const w = Math.max(1, boxW - pad * 2);
  const h = Math.max(1, boxH - pad * 2);
  return clampZoom(mode === 'width' ? w / pageW : Math.min(w / pageW, h / pageH));
}

/** The next preset above or below `scale`, or the limit. `dir` is 1 to zoom in, -1 to zoom out. */
export function stepZoom(scale: number, dir: 1 | -1): number {
  const eps = 0.005;
  if (dir > 0) return ZOOM_PRESETS.find((p) => p > scale + eps) ?? MAX_ZOOM;
  for (let i = ZOOM_PRESETS.length - 1; i >= 0; i--) if (ZOOM_PRESETS[i] < scale - eps) return ZOOM_PRESETS[i];
  return MIN_ZOOM;
}

export interface Pt {
  x: number;
  y: number;
}

/**
 * Scroll position that keeps the content under `anchor` (a point in the viewport) still while the
 * scale goes from `from` to `to`. The result is not clamped; the browser clamps scroll.
 */
export function zoomAround(scroll: Pt, anchor: Pt, from: number, to: number): Pt {
  const r = from > 0 ? to / from : 1;
  return { x: (scroll.x + anchor.x) * r - anchor.x, y: (scroll.y + anchor.y) * r - anchor.y };
}

/** Reads what a person typed in the page box. Null when it is not a page number; otherwise clamped to the file. */
export function parsePageInput(text: string, total: number): number | null {
  const m = /^\s*(\d{1,6})\s*(?:\/\s*\d*)?\s*$/.exec(text);
  if (!m || total < 1) return null;
  const n = Number(m[1]);
  if (n < 1) return null;
  return Math.min(total, n);
}

export interface Layout {
  tops: number[];
  heights: number[];
  widths: number[];
  contentW: number;
  contentH: number;
  /** Height the pages need, never padded out to fill the box. */
  naturalH: number;
}

/** Stacks pages top to bottom. `sizes` are on-screen sizes. Pages narrower than the box are centred by the caller. */
export function buildLayout(sizes: ReadonlyArray<readonly [number, number]>, boxW: number, boxH: number, single: boolean): Layout {
  const tops: number[] = [];
  const heights: number[] = [];
  const widths: number[] = [];
  let y = PAD;
  let maxW = 0;
  for (const [w, h] of sizes) {
    tops.push(y);
    widths.push(w);
    heights.push(h);
    y += h + GAP;
    if (w > maxW) maxW = w;
  }
  const contentW = Math.max(boxW, maxW + PAD * 2);
  let contentH = y - GAP + PAD;
  const naturalH = Math.max(contentH, 0);
  if (single && sizes.length === 1) {
    // One page alone is centred up and down when it is smaller than the box.
    const free = boxH - heights[0];
    if (free > PAD * 2) {
      tops[0] = Math.round(free / 2);
      contentH = boxH;
    }
  }
  return { tops, heights, widths, contentW, contentH: Math.max(contentH, 0), naturalH };
}

/** Index of the page that covers y, or the nearest one when y falls in a gap. */
export function pageAt(l: Pick<Layout, 'tops' | 'heights'>, y: number): number {
  const n = l.tops.length;
  if (n === 0) return 0;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (l.tops[mid] <= y) lo = mid;
    else hi = mid - 1;
  }
  // In the gap below page `lo`, pick whichever neighbour is closer.
  if (lo < n - 1 && y > l.tops[lo] + l.heights[lo]) return y - (l.tops[lo] + l.heights[lo]) < l.tops[lo + 1] - y ? lo : lo + 1;
  return lo;
}

/** First and last page index whose box meets [top - before, bottom + after]. Empty (first > last) if none. */
export function visibleRange(l: Pick<Layout, 'tops' | 'heights'>, top: number, h: number, before: number, after: number, maxPages = 5): [number, number] {
  const n = l.tops.length;
  if (n === 0) return [0, -1];
  const from = top - before;
  const to = top + h + after;
  let first = pageAt(l, from);
  while (first < n && l.tops[first] + l.heights[first] < from) first++;
  let last = first;
  while (last + 1 < n && l.tops[last + 1] <= to) last++;
  if (first >= n) return [0, -1];
  // Keep the page in the middle of the screen if the window is too wide to hold.
  if (last - first + 1 > maxPages) {
    const mid = pageAt(l, top + h / 2);
    first = clamp(mid - Math.floor(maxPages / 2), first, last - maxPages + 1);
    last = first + maxPages - 1;
  }
  return [first, last];
}

export interface RenderPlan {
  /** Bitmap size in device pixels. */
  w: number;
  h: number;
  /** Bitmap pixels per CSS pixel actually used (may be below `dpr` when the budget bites). */
  ratio: number;
}

/** Bitmap size for a page shown at cssW x cssH: sharp up to `maxPx` pixels, then lower, shown stretched by CSS. */
export function renderPlan(cssW: number, cssH: number, dpr: number, maxPx: number): RenderPlan {
  const w0 = Math.max(1, cssW);
  const h0 = Math.max(1, cssH);
  let ratio = Math.max(0.25, dpr);
  if (w0 * h0 * ratio * ratio > maxPx) ratio = Math.sqrt(maxPx / (w0 * h0));
  return { w: Math.max(1, Math.round(w0 * ratio)), h: Math.max(1, Math.round(h0 * ratio)), ratio };
}

/** Each mounted page's share of the pixel budget. */
export function pagePixelBudget(mounted: number): number {
  return Math.max(MIN_PAGE_PX, Math.floor(MAX_TOTAL_PX / Math.max(1, mounted)));
}

/** True when a bitmap `have` pixels wide is worth redrawing for a page that now wants `want`. */
export function needsRedraw(have: number, want: number): boolean {
  if (have <= 0) return true;
  return have < want * 0.98 || have > want * 1.6;
}

/** Page size in points after a quarter-turn count (0-3). */
export function turned(w: number, h: number, quarter: number): [number, number] {
  return quarter % 2 === 0 ? [w, h] : [h, w];
}

/** Height of the reader frame: the room there is, or less when the pages need less (no dead space under a short page). */
export function frameHeight(room: number, naturalH: number, minH = 240): number {
  if (naturalH <= 0) return room;
  return Math.round(Math.min(room, Math.max(minH, naturalH + 2)));
}
