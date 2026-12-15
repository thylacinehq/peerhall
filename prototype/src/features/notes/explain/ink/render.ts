/**
 * Puts the ink on screen. Imperative on purpose: one requestAnimationFrame loop (the layer's) calls frame(t), and only
 * the paths whose ink moved get a new `d`. Strokes are outlined with perfect-freehand on the part drawn so far, so a
 * line thickens where the pen slowed and tapers where it landed. No getTotalLength or getBBox anywhere: every length
 * was measured when the strokes were planned.
 */
import { getStroke } from 'perfect-freehand';
import type { Card, InkMark, InkStroke, Layer } from './plan';
import { strokePoint, penAt, type Offsets, type Timeline } from './timeline';
import { at as sampleAt } from './timing';
import { length } from './strokes';

const NS = 'http://www.w3.org/2000/svg';

/** The pen: a blue that keeps 3:1 on the white page and across the dark margin. Writing is a deeper blue, for text
 * contrast on white paper. The marker is a warm yellow, multiplied, so black text under it stays black. */
export const INK = {
  pen: 'oklch(0.56 0.19 256)',
  write: 'oklch(0.45 0.17 258)',
  marker: 'oklch(0.9 0.15 95 / 0.62)',
  paper: 'oklch(0.975 0.012 92)',
  quiet: 0.3,
};

export interface Roots {
  page: SVGGElement;
  cross: SVGGElement;
  lane: SVGGElement;
  /** Marker ink on the page, in its own multiplied layer. */
  marker: SVGGElement;
  pen: SVGGElement;
  sheet?: SVGGElement | null;
  sheetPen?: SVGGElement | null;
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

const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element): SVGElementTagNameMap[K] => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  parent?.appendChild(e);
  return e;
};

const f1 = (n: number) => Math.round(n * 10) / 10;
const f2 = (n: number) => Math.round(n * 100) / 100;
/** An earlier step's ink fading to quiet; a margin slip appearing. */
const FADE_MS = 300;
const CARD_MS = 180;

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
  const out = getStroke(pts, marker
    ? { size: s.w, thinning: 0, smoothing: 0.5, streamline: 0.2, simulatePressure: false, start: { cap: true, taper: 0 }, end: { cap: true, taper: 0 }, last: done }
    : { size: s.w * 1.2, thinning: 0.45, smoothing: 0.6, streamline: 0.2, simulatePressure: false, start: { cap: true, taper: taper ? Math.min(s.w * 2.5, L * 0.2) : 0 }, end: { cap: true, taper: taper && done ? Math.min(s.w * 2, L * 0.2) : 0 }, last: done });
  return outlineD(out);
}

/** A small tilted fountain-pen nib, tip at (0, 0), body up and to the right as a right hand holds it. 19 px. */
const NIB = 'M0 0 L10.5 -3.4 Q15.8 -4.4 18.6 -2.2 Q19.6 0 18.6 2.2 Q15.8 4.4 10.5 3.4 Z';

export class InkRenderer {
  private paths = new Map<string, PathRec>();
  private wipes: WipeRec[] = [];
  private cards: { g: SVGGElement; start: number; op: number }[] = [];
  private groups: SVGGElement[] = [];
  private cache = new Map<number, string>();
  private all: { s: InkStroke; t0: number; t1: number }[] = [];
  private pens: Partial<Record<'stage' | 'sheet', { g: SVGGElement; nib: SVGGElement; shade: SVGPathElement }>> = {};
  private tl: Timeline | null = null;
  /** Marks that were drawn bright in the last scene: going faint, they fade instead of jumping. */
  private bright = new Set<string>();
  private fading: SVGGElement[] = [];
  private uid = Math.random().toString(36).slice(2, 7);

  constructor(private roots: Roots) {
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
    return { g, nib, shade };
  }

  private layerEl(l: Layer, tool: 'pen' | 'marker'): SVGGElement | null {
    if (l === 'page') return tool === 'marker' ? this.roots.marker : this.roots.page;
    if (l === 'cross') return this.roots.cross;
    if (l === 'lane') return this.roots.lane;
    return this.roots.sheet ?? null;
  }

  clear() {
    this.fading = [];
    for (const g of this.groups) g.remove();
    this.groups = [];
    this.paths.clear();
    this.wipes = [];
    this.cards = [];
    this.cache.clear();
    this.all = [];
    this.tl = null;
  }

  /** New marks (a step, a replay, or a re-plan after a zoom). */
  setScene(marks: readonly InkMark[], tl: Timeline) {
    this.clear();
    this.tl = tl;
    const was = this.bright;
    this.bright = new Set(marks.filter((m) => !m.dim).map((m) => m.id));
    const timed = new Map(tl.strokes.map((x) => [x.s, x]));
    let wipeN = 0;
    marks.forEach((m, mi) => {
      const groups = new Map<SVGGElement, SVGGElement>();
      const group = (parent: SVGGElement) => {
        let g = groups.get(parent);
        if (!g) {
          const fade = m.dim && was.has(m.id);
          g = el('g', { 'data-mark': m.kind, 'data-step': m.step, opacity: m.dim && !fade ? INK.quiet : 1 }, parent);
          if (fade) this.fading.push(g);
          groups.set(parent, g);
          this.groups.push(g);
        }
        return g;
      };
      if (m.card) {
        const root = this.layerEl(m.card.layer, 'pen');
        if (root) this.cards.push({ g: this.paper(group(root), m.card), start: tl.markStart[mi], op: -1 });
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
          const text = el('text', { x: s.wipe.x, y: s.wipe.y, fill: INK.write, 'clip-path': `url(#${id})` }, group(root));
          text.style.font = `italic 500 ${f1(fs)}px Newsreader, Georgia, serif`;
          text.textContent = s.wipe.text;
          this.wipes.push({ rect, stroke: idx, last: -1 });
          continue;
        }
        let rec = this.paths.get(s.key);
        if (!rec) {
          const p = el('path', { fill: s.tool === 'marker' ? INK.marker : /\.w\d+$/.test(s.key) ? INK.write : INK.pen }, group(root));
          rec = { el: p, strokes: [], sig: '' };
          this.paths.set(s.key, rec);
        }
        rec.strokes.push(idx);
      }
    });
  }

  private paper(parent: SVGGElement, c: Card): SVGGElement {
    const g = el('g', { transform: `rotate(${f1(c.rot)} ${f1(c.x + c.w / 2)} ${f1(c.y + c.h / 2)})`, opacity: 0 }, parent);
    el('rect', { x: c.x + 1, y: c.y + 2.5, width: c.w, height: c.h, rx: 2.5, fill: 'oklch(0 0 0 / 0.28)' }, g);
    el('rect', { x: c.x, y: c.y, width: c.w, height: c.h, rx: 2.5, fill: INK.paper }, g);
    return g;
  }

  /** Moves the layers with the page card and the lane (scrolling, no re-plan). */
  place(off: Offsets) {
    const tr = (p: readonly number[]) => `translate(${f1(p[0])} ${f1(p[1])})`;
    const pg = tr(off.page);
    if (this.roots.page.getAttribute('transform') !== pg) {
      this.roots.page.setAttribute('transform', pg);
      this.roots.marker.setAttribute('transform', pg);
    }
    const ln = tr(off.lane);
    if (this.roots.lane.getAttribute('transform') !== ln) this.roots.lane.setAttribute('transform', ln);
  }

  /** Draw the state at time t (ms into the step). `pen`: false hides the nib (reduced motion). */
  frame(t: number, off: Offsets, pen = true) {
    // Fades run on the step's own clock, not CSS transitions: they follow speed and skip, and land at once under
    // reduced motion (the clock starts at the end there).
    if (this.fading.length) {
      const k = Math.min(1, Math.max(0, t) / FADE_MS);
      for (const g of this.fading) g.setAttribute('opacity', String(f2(1 - (1 - INK.quiet) * k)));
      if (k >= 1) this.fading = [];
    }
    for (const c of this.cards) {
      const op = f2(Math.min(1, Math.max(0, (t - c.start) / CARD_MS)));
      if (op !== c.op) {
        c.op = op;
        c.g.setAttribute('opacity', String(op));
      }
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
        pr.g.setAttribute('opacity', '0');
        continue;
      }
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
