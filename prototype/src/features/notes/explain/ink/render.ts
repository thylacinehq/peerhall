/**
 * Puts the ink on screen. Imperative on purpose: one requestAnimationFrame loop (the layer's) calls frame(t), and only
 * the paths whose ink moved get a new `d`. Strokes are outlined with perfect-freehand on the part drawn so far, so a
 * line thickens where the pen slowed and tapers where it landed. No getTotalLength or getBBox anywhere: every length
 * was measured when the strokes were planned.
 */
import { getStroke } from 'perfect-freehand';
import type { InkMark, InkStroke, Layer } from './plan';
import { strokePoint, penAt, type Offsets, type Timeline } from './timeline';
import { at as sampleAt } from './timing';
import { length } from './strokes';

const NS = 'http://www.w3.org/2000/svg';

/** The pen: a blue that keeps 3:1 on the white page and on the notebook sheet. Writing is a deeper blue, for text
 * contrast. A teacher switches pens: the red one (warnings, mistakes, crosses) also keeps 3:1 and sits well away from
 * the app's copper, which means "not sure". The marker is a warm yellow, multiplied, so black text under it stays
 * black. Earlier steps go quiet: page ink to 30%, the sheet's notes to 40%. */
export const INK = {
  pen: 'oklch(0.56 0.19 256)',
  write: 'oklch(0.45 0.17 258)',
  warn: 'oklch(0.54 0.2 25)',
  marker: 'oklch(0.9 0.15 95 / 0.62)',
  paper: 'oklch(0.975 0.012 92)',
  quiet: 0.3,
  sheetQuiet: 0.4,
};
/** prefers-contrast: more. Darker ink; earlier steps stay much stronger. */
export const INK_MORE = { ...INK, pen: 'oklch(0.42 0.2 258)', write: 'oklch(0.32 0.16 260)', warn: 'oklch(0.44 0.19 25)', quiet: 0.6, sheetQuiet: 0.72 };

export interface Roots {
  page: SVGGElement;
  cross: SVGGElement;
  /** Marker ink on the page, in its own multiplied layer. */
  marker: SVGGElement;
  pen: SVGGElement;
  sheet?: SVGGElement | null;
  sheetPen?: SVGGElement | null;
  /** The sheet's block list (HTML): each `[data-block]` is shown when its mark starts, sliding in. */
  blocks?: HTMLElement | null;
}

interface PathRec {
  el: SVGPathElement;
  strokes: number[];
  sig: string;
}
interface WipeRec {
  rect: SVGRectElement;
  stroke: number;
  last: number;
}
interface Reveal {
  el: HTMLElement;
  start: number;
  /** null: not decided yet in this scene. */
  shown: boolean | null;
}

const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element): SVGElementTagNameMap[K] => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  parent?.appendChild(e);
  return e;
};

const f1 = (n: number) => Math.round(n * 10) / 10;
const f2 = (n: number) => Math.round(n * 100) / 100;
/** An earlier step's ink fading to quiet. */
const FADE_MS = 300;
/** A new block on the sheet slides up into place, at full opacity. */
const SLIDE_MS = 220;

/** perfect-freehand's outline as a smooth closed path. */
export function outlineD(pts: number[][]): string {
  const n = pts.length;
  if (n < 2) return '';
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}Q`;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    d += `${f1(a[0])} ${f1(a[1])} ${f1((a[0] + b[0]) / 2)} ${f1((a[1] + b[1]) / 2)} `;
  }
  return `${d}Z`;
}

/** A written word's path key. */
const WRITTEN = /\.w\d+$/;

/** The outline of a stroke drawn up to time e (ms into it); `done` tapers its end. */
export function inkD(s: InkStroke, e: number): string {
  const done = e >= s.dur;
  const { i } = sampleAt(s.ts, e);
  const pts: number[][] = [];
  for (let k = 0; k <= i; k++) pts.push([s.pts[k][0], s.pts[k][1], s.pr[k]]);
  if (!done) {
    const p = strokePoint(s, e);
    pts.push([p[0], p[1], s.pr[Math.min(s.pr.length - 1, i + 1)]]);
  }
  if (pts.length === 1) pts.push([pts[0][0] + 0.3, pts[0][1] + 0.2, pts[0][2]]);
  const marker = s.tool === 'marker';
  // Short strokes (a t's bar, a comma) get round caps and no taper: perfect-freehand folds a tapered short stroke
  // to a hairline.
  const L = length(s.pts);
  const taper = L > s.w * 10;
  // Handwriting swells and thins more than a mark: it should read as ink from a nib, not a plotter's even line.
  const thin = WRITTEN.test(s.key) ? 0.6 : 0.45;
  const out = getStroke(pts, marker
    ? { size: s.w, thinning: 0, smoothing: 0.5, streamline: 0.2, simulatePressure: false, start: { cap: true, taper: 0 }, end: { cap: true, taper: 0 }, last: done }
    : { size: s.w * 1.2, thinning: thin, smoothing: 0.6, streamline: 0.2, simulatePressure: false, start: { cap: true, taper: taper ? Math.min(s.w * 2.5, L * 0.2) : 0 }, end: { cap: true, taper: taper && done ? Math.min(s.w * 2, L * 0.2) : 0 }, last: done });
  return outlineD(out);
}

/** A small tilted fountain-pen nib, tip at (0, 0), body up and to the right as a right hand holds it. 19 px. */
const NIB = 'M0 0 L10.5 -3.4 Q15.8 -4.4 18.6 -2.2 Q19.6 0 18.6 2.2 Q15.8 4.4 10.5 3.4 Z';

export class InkRenderer {
  private paths = new Map<string, PathRec>();
  private wipes: WipeRec[] = [];
  private reveals: Reveal[] = [];
  private groups: SVGGElement[] = [];
  /** Each dim group's resting opacity (hover lifts it to full). */
  private base = new Map<SVGGElement, number>();
  private cache = new Map<number, string>();
  private all: { s: InkStroke; t0: number; t1: number }[] = [];
  private pens: Partial<Record<'stage' | 'sheet', { g: SVGGElement; nib: SVGGElement; shade: SVGPathElement; shown: boolean }>> = {};
  private tl: Timeline | null = null;
  /** Marks that were drawn bright in the last scene: going faint, they fade instead of jumping. */
  private bright = new Set<string>();
  private fading: { g: SVGGElement; to: number }[] = [];
  private hot: number | null = null;
  private uid = Math.random().toString(36).slice(2, 7);
  private ink: typeof INK;

  constructor(
    private roots: Roots,
    o: { more?: boolean } = {},
  ) {
    this.ink = o.more ? INK_MORE : INK;
    this.pens.stage = this.makePen(roots.pen);
    if (roots.sheetPen) this.pens.sheet = this.makePen(roots.sheetPen);
  }

  private makePen(parent: SVGGElement) {
    const g = el('g', { opacity: 0 }, parent);
    const shade = el('path', { d: NIB, fill: 'oklch(0 0 0 / 0.22)', transform: 'rotate(-55)' }, g);
    const nib = el('g', {}, g);
    const body = el('g', { transform: 'rotate(-55)' }, nib);
    el('path', { d: NIB, fill: 'oklch(0.3 0.03 255)', stroke: 'oklch(0.97 0.005 90 / 0.85)', 'stroke-width': 0.9, 'stroke-linejoin': 'round' }, body);
    el('path', { d: 'M1.6 0 L9.2 0', stroke: 'oklch(0.86 0.02 255)', 'stroke-width': 0.7, 'stroke-linecap': 'round' }, body);
    el('circle', { cx: 10.4, cy: 0, r: 1.15, fill: 'oklch(0.86 0.02 255)' }, body);
    return { g, nib, shade, shown: false };
  }

  private layerEl(l: Layer, tool: 'pen' | 'marker'): SVGGElement | null {
    if (l === 'page') return tool === 'marker' ? this.roots.marker : this.roots.page;
    if (l === 'cross') return this.roots.cross;
    return this.roots.sheet ?? null;
  }

  clear() {
    this.fading = [];
    for (const g of this.groups) g.remove();
    this.groups = [];
    this.base.clear();
    this.paths.clear();
    this.wipes = [];
    this.reveals = [];
    this.cache.clear();
    this.all = [];
    this.tl = null;
  }

  /** New marks (a step, a replay, or a re-plan after a zoom or a scroll of the sheet). */
  setScene(marks: readonly InkMark[], tl: Timeline) {
    this.clear();
    this.tl = tl;
    const was = this.bright;
    this.bright = new Set(marks.filter((m) => !m.dim).map((m) => m.id));
    const timed = new Map(tl.strokes.map((x) => [x.s, x]));
    const blockEls = new Map<string, HTMLElement>();
    this.roots.blocks?.querySelectorAll<HTMLElement>('[data-block]').forEach((b) => blockEls.set(b.dataset.block!, b));
    let wipeN = 0;
    marks.forEach((m, mi) => {
      const groups = new Map<SVGGElement, SVGGElement>();
      const group = (parent: SVGGElement) => {
        let g = groups.get(parent);
        if (!g) {
          const quiet = parent === this.roots.sheet ? this.ink.sheetQuiet : this.ink.quiet;
          const fade = m.dim && was.has(m.id);
          g = el('g', { 'data-mark': m.kind, 'data-step': m.step, opacity: m.dim && !fade ? quiet : 1 }, parent);
          if (m.dim) this.base.set(g, quiet);
          if (fade) this.fading.push({ g, to: quiet });
          groups.set(parent, g);
          this.groups.push(g);
        }
        return g;
      };
      if (m.card) {
        const b = blockEls.get(m.id);
        if (b) {
          blockEls.delete(m.id);
          if (m.quiet) b.style.visibility = '';
          else this.reveals.push({ el: b, start: tl.markStart[mi], shown: null });
        }
      }
      for (const s of m.strokes) {
        const t = timed.get(s);
        const idx = this.all.length;
        this.all.push({ s, t0: m.quiet ? -Infinity : (t?.t0 ?? -Infinity), t1: m.quiet ? -Infinity : (t?.t1 ?? -Infinity) });
        const root = this.layerEl(s.layer, s.tool);
        if (!root) continue;
        if (s.wipe) {
          const id = `ink-${this.uid}-${wipeN++}`;
          const fs = s.wipe.size / 0.66;
          const clip = el('clipPath', { id }, group(root));
          const rect = el('rect', { x: s.wipe.x - 2, y: s.wipe.y - fs, width: 0, height: fs * 1.5 }, clip);
          const text = el('text', { x: s.wipe.x, y: s.wipe.y, fill: this.ink.write, 'clip-path': `url(#${id})` }, group(root));
          text.style.font = `italic 500 ${f1(fs)}px Newsreader, Georgia, serif`;
          text.textContent = s.wipe.text;
          this.wipes.push({ rect, stroke: idx, last: -1 });
          continue;
        }
        let rec = this.paths.get(s.key);
        if (!rec) {
          const p = el('path', { fill: s.tool === 'marker' ? this.ink.marker : s.warn ? this.ink.warn : WRITTEN.test(s.key) ? this.ink.write : this.ink.pen }, group(root));
          rec = { el: p, strokes: [], sig: '' };
          this.paths.set(s.key, rec);
        }
        rec.strokes.push(idx);
      }
    });
    // Blocks with no mark in this scene (nothing to draw) are simply shown.
    for (const b of blockEls.values()) b.style.visibility = '';
    if (this.hot !== null) this.focus(this.hot);
  }

  /** Hovering or focusing a block on the sheet: that step's ink comes up to full strength; null puts it back. */
  focus(step: number | null) {
    this.hot = step;
    for (const [g, o] of this.base) {
      if (this.fading.some((f) => f.g === g)) continue;
      g.setAttribute('opacity', String(step !== null && g.getAttribute('data-step') === String(step) ? 1 : o));
    }
  }

  /** Moves the page layers with the page card (scrolling, no re-plan). */
  place(off: Offsets) {
    const pg = `translate(${f1(off.page[0])} ${f1(off.page[1])})`;
    if (this.roots.page.getAttribute('transform') !== pg) {
      this.roots.page.setAttribute('transform', pg);
      this.roots.marker.setAttribute('transform', pg);
    }
  }

  /** Draw the state at time t (ms into the step). `pen`: false hides the nib and the slide (reduced motion). */
  frame(t: number, off: Offsets, pen = true) {
    // Fades run on the step's own clock, not CSS transitions: they follow speed and skip, and land at once under
    // reduced motion (the clock starts at the end there).
    if (this.fading.length) {
      const k = Math.min(1, Math.max(0, t) / FADE_MS);
      for (const f of this.fading) f.g.setAttribute('opacity', String(f2(1 - (1 - f.to) * k)));
      if (k >= 1) {
        this.fading = [];
        if (this.hot !== null) this.focus(this.hot);
      }
    }
    for (const r of this.reveals) {
      const want = t >= r.start;
      if (r.shown === want) continue;
      const fresh = want && r.shown === false;
      r.shown = want;
      r.el.style.visibility = want ? '' : 'hidden';
      // Slides up and settles, at full opacity: never a fade over the dark app.
      if (fresh && pen && typeof r.el.animate === 'function')
        r.el.animate([{ transform: 'translateY(10px) scale(0.985)' }, { transform: 'none' }], { duration: SLIDE_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
    for (const rec of this.paths.values()) {
      let sig = '';
      for (const i of rec.strokes) {
        const x = this.all[i];
        const e = t - x.t0;
        sig += e <= 0 ? '0,' : e >= x.s.dur ? '1,' : `${sampleAt(x.s.ts, e).i}.${Math.round((e / x.s.dur) * 400)},`;
      }
      if (sig === rec.sig) continue;
      rec.sig = sig;
      let d = '';
      for (const i of rec.strokes) {
        const x = this.all[i];
        const e = t - x.t0;
        if (e <= 0) continue;
        if (e >= x.s.dur) {
          let c = this.cache.get(i);
          if (c === undefined) {
            c = inkD(x.s, x.s.dur);
            this.cache.set(i, c);
          }
          d += c;
        } else d += inkD(x.s, e);
      }
      rec.el.setAttribute('d', d);
    }
    for (const w of this.wipes) {
      const x = this.all[w.stroke];
      const p = t <= x.t0 ? 0 : t >= x.t1 ? 1 : (t - x.t0) / (x.t1 - x.t0);
      if (p === w.last) continue;
      w.last = p;
      w.rect.setAttribute('width', String(f1((x.s.wipe?.w ?? 0) * p + (p ? 4 : 0))));
    }
    const at = pen && this.tl ? penAt(this.tl, t, off) : null;
    for (const root of ['stage', 'sheet'] as const) {
      const pr = this.pens[root];
      if (!pr) continue;
      if (!at || at.root !== root) {
        if (pr.shown) pr.g.setAttribute('opacity', '0');
        pr.shown = false;
        continue;
      }
      pr.shown = true;
      pr.g.setAttribute('opacity', String(f1(at.alpha * 100) / 100));
      pr.g.setAttribute('transform', `translate(${f1(at.x)} ${f1(at.y)})`);
      pr.nib.setAttribute('transform', `translate(${f1(at.raise * 3)} ${f1(-at.raise * 6)})`);
      pr.shade.setAttribute('transform', `translate(${f1(1.5 + at.raise * 4)} ${f1(2 + at.raise * 5)}) rotate(-55)`);
    }
  }

  destroy() {
    this.clear();
    for (const p of Object.values(this.pens)) p?.g.remove();
  }
}
