/**
 * The words of one PDF page, as the tutor sees them: every non-blank pdf.js text item gets a stable id (`t0`, `t1`,
 * ... in reading order as pdf.js reports it) and a box in page coordinates normalised to 0..1, origin top left, in
 * the page's own orientation. The same page of the same file always gives the same ids, so a cached explanation and
 * the demo script can point at items by id. Pure: tests pass plain objects, no PDF.
 */

/** The part of a pdf.js TextItem this needs (the same shape find uses). */
export interface RawItem {
  str: string;
  /** [a, b, c, d, e, f]: e, f is the baseline start point, d is about the font size. */
  transform: number[];
  width: number;
  height: number;
}

/** pdf.js PageViewport at scale 1 with the page's own rotation: its size and its PDF-to-screen matrix. */
export interface ViewportLike {
  width: number;
  height: number;
  transform: number[];
}

const apply = (m: number[], x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** x, y, w, h in 0..1 of the page, origin top left. */
export type Box = [number, number, number, number];

export interface PageItem {
  id: string;
  str: string;
  box: Box;
}

/** More than this and the rest of the page is left out of the prompt; a dense page still fits. */
export const MAX_ITEMS = 400;
/** One item's text is cut here (a whole paragraph in one item happens with some exporters). */
export const MAX_ITEM_CHARS = 300;

const r3 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;

export function pageItems(raw: readonly RawItem[], vp: ViewportLike, max = MAX_ITEMS): PageItem[] {
  const out: PageItem[] = [];
  let n = 0;
  for (const it of raw) {
    if (typeof it.str !== 'string' || !it.str.trim() || !Array.isArray(it.transform)) continue;
    const id = `t${n++}`;
    if (out.length >= max) continue;
    const [, , c, d, e, f] = it.transform;
    const h = it.height > 0 ? it.height : Math.hypot(c, d) || 1;
    // Glyphs sit about 0.78 of the size above the baseline and 0.22 below it.
    const [x1, y1] = apply(vp.transform, e, f - h * 0.22);
    const [x2, y2] = apply(vp.transform, e + Math.max(it.width, 0), f + h * 0.78);
    const left = Math.min(x1, x2) / vp.width;
    const top = Math.min(y1, y2) / vp.height;
    const right = Math.max(x1, x2) / vp.width;
    const bottom = Math.max(y1, y2) / vp.height;
    if (![left, top, right, bottom].every(Number.isFinite)) continue;
    out.push({ id, str: it.str.replace(/\s+/g, ' ').trim().slice(0, MAX_ITEM_CHARS), box: [r3(left), r3(top), r3(right - left), r3(bottom - top)] });
  }
  return out;
}

/** Characters of real text on the page. Under LITTLE_TEXT the page is treated as a scan or a photo. */
export const textLength = (items: readonly PageItem[]) => items.reduce((n, i) => n + i.str.length, 0);
export const LITTLE_TEXT = 80;
