/**
 * The tutor's handwriting. Latin text is written stroke by stroke in EMS Tech (ems-tech.json: Evil Mad Scientist's
 * single-line conversion of Architects Daughter, SIL OFL 1.1, notice in the JSON and OFL-EMS-Tech.txt beside it; built
 * by scripts/build-ems-tech.mjs with a pen-order pass: no retracing, dots last, verticals down, bars left to right). A
 * character it lacks is written with the single-line Hershey simplex font (the public-domain plotter font) at the same
 * x-height. Text neither can write (Malayalam, Hindi) is revealed instead, left to right, like ink being wiped on:
 * never faked with an outline font's dashoffset.
 *
 * The founder's own recorded hand (hand-glyphs.json, scripts/build-hand-glyphs.mjs) is still supported below but OFF:
 * USE_FOUNDER_HAND is false, so the bundler drops its import and the file is not in the build. Publishing his
 * handwriting is not approved. With it on, his glyphs come first, in his stroke order and recorded rhythm:
 *
 * No two instances of a letter are the same ink. The jitter is his own, measured from the recording: size, slant and
 * where a letter sits on the line spread across his letters by sizeCV, slantSD and baseSD (hand-glyphs.json stats).
 * The recorded glyph is already one draw from that spread, so each instance is re-drawn around it at half the spread
 * (Gaussian, cut at 2 SD): the total spread stays close to his (sqrt(1 + 1/4) = 1.12x) and he stays legible.
 *
 * The glyph files are loaded only when the tutor opens. Their notices travel inside the JSON. Pure apart from
 * loadFont, for tests.
 */
import type { Rng } from './rand';
import type { P } from './strokes';
import { resample } from './strokes';
// The OFL text travels in the build beside the glyph data (OFL 1.1, condition 2): an asset, linked from the notice.
import emsLicenceUrl from './OFL-EMS-Tech.txt?url';

export interface HandFont {
  notice: string;
  /** His cap height in em (1 em = his x-height). */
  cap: number;
  /** Advance of a space, em. */
  space: number;
  /** His pen-down speed when recorded, em per second. */
  speed: number;
  stats: {
    sizeCV: number;
    slantSD: number;
    slant: number;
    baseSD: number;
    /** Pen-up between letters, ms at his pace: 25th, 50th, 75th percentile. */
    letterGap: [number, number, number];
    wordGap: number;
  };
  /** char -> [advance em, ...strokes as flat x, y, t lists]. x, y in 1/100 em, baseline y = 0, y down; t in ms from
   * the glyph's first pen-down at his recorded pace. */
  glyphs: Record<string, [number, ...number[][]]>;
}

export interface Font {
  notice: string;
  /** Advance of a space, font units. */
  space: number;
  /** char -> [advance, ...strokes as flat x, y lists]. Baseline y = 0, x-height 14 units (Hershey cap height 21), y down. */
  glyphs: Record<string, [number, ...number[][]]>;
  /** Forward lean, degrees: Hershey's upright plotter letters get 8 to read as handwriting; EMS Tech is drawn upright. */
  slant?: number;
  /** Share of each advance kept: Hershey letters carry wide side bearings (0.8); EMS Tech's are a hand's (1). */
  track?: number;
  /** Deepest descender, units (Hershey 7). */
  descent?: number;
  /** Writes what this font lacks (Hershey under EMS Tech), at the same scale. */
  fallback?: Font | null;
  /** The founder's handwriting, used first when USE_FOUNDER_HAND is on; the fonts above write whatever it lacks. */
  hand?: HandFont | null;
}

/** The founder's recorded hand is not approved for publishing: off, so hand-glyphs.json is not even in the build. */
export const USE_FOUNDER_HAND = false;

let fontP: Promise<Font> | null = null;
export function loadFont(): Promise<Font> {
  const unwrap = <T,>(m: unknown) => ((m as { default?: T }).default ?? (m as T));
  fontP ??= Promise.all([
    import('./ems-tech.json').then((m) => unwrap<Font>(m)),
    // Without it the pen still writes every letter EMS Tech has.
    import('./hershey-simplex.json').then((m) => unwrap<Font>(m)).catch(() => null),
    USE_FOUNDER_HAND ? import('./hand-glyphs.json').then((m) => unwrap<HandFont>(m)).catch(() => null) : null,
  ]).then(([f, fallback, hand]) => ({ ...f, notice: `${f.notice} Licence text: ${emsLicenceUrl}`, fallback, hand }));
  return fontP;
}

/** The glyph for `c` and the font it comes from: the font itself, else its fallback. */
function glyphOf(c: string, font: Font): { g: [number, ...number[][]]; f: Font } | null {
  const g = font.glyphs[c];
  if (g) return { g, f: font };
  const fb = font.fallback?.glyphs[c];
  return fb ? { g: fb, f: font.fallback! } : null;
}

/** Cap height in font units. */
const CAP = 21;
/** Hershey simplex x-height, font units. */
const HERSHEY_XH = 14;
/** Hershey's slant when there is no recorded hand to match, degrees. */
const SLANT = 8;
/** Hershey letters carry wide side bearings; handwriting sits closer. */
const TRACK = 0.8;
/** Hershey's deepest descender, units. */
const DESCENT = 7;
/** The deepest descender of the fonts that write, as a share of the cap height `size` (no recorded hand). */
export const descentOf = (font: Font | null) => Math.max(font?.descent ?? DESCENT, font?.fallback?.descent ?? (font?.fallback ? DESCENT : 0)) / CAP;
/** Share of his measured spread each instance is re-drawn with (see the header). */
const JITTER = 0.5;
const DEG = Math.PI / 180;

/** About a standard normal from three uniforms, cut at +-2; exactly 0 when the stream always says 0.5. */
const gauss = (g: Rng) => Math.max(-2, Math.min(2, (g.next() + g.next() + g.next() - 1.5) * 2));

/** Typographic stand-ins the font has no glyph for. */
const SWAP: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', '→': '->', '←': '<-', '≤': '<=', '≥': '>=', '×': 'x', ' ': ' ' };
export const normalise = (s: string) => s.replace(/[‘’“”–—…→←≤≥× ]/g, (c) => SWAP[c] ?? c);

/** Can the pen write all of it (his hand, or Hershey for what he did not record)? */
export function writable(text: string, font: Font): boolean {
  for (const c of normalise(text)) if (c !== ' ' && !font.hand?.glyphs[c] && !glyphOf(c, font)) return false;
  return true;
}

export interface WrittenWord {
  /** Pen strokes, in order. */
  strokes: P[][];
  /**
   * Per stroke, his recorded rhythm: when the pen reaches each point, ms from the stroke's start at his own pace
   * (scale with handPace), and the pen-up before it inside the letter (null: the first stroke of a letter). Null for
   * a stroke written in Hershey, which has no recorded rhythm.
   */
  rec: ({ ts: number[]; gap: number | null } | null)[];
  /** Ends a sentence: a longer pause follows. */
  stop: boolean;
}
export interface Written {
  kind: 'ink';
  words: WrittenWord[];
  w: number;
  h: number;
}
export interface Wiped {
  kind: 'wipe';
  lines: { text: string; x: number; y: number; w: number }[];
  size: number;
  w: number;
  h: number;
}

export interface WriteOpts {
  /** Left edge and the first line's baseline. */
  x: number;
  y: number;
  /** Cap height, px. */
  size: number;
  /** Wrap width, px. */
  maxW: number;
  g: Rng;
  /** At most this many lines; the rest is cut with "...". */
  maxLines?: number;
}

/** Writing pen width for cap height `size`, px: a little heavier than a plotter line, so it reads as ink. */
export const writeWidth = (size: number) => Math.max(1.4, size * 0.147);
/** Line pitch, px. His ascenders and descenders reach further than Hershey's (1.17 + 0.67 sizes, before jitter): 13% more room, so
 * one line's descenders never meet the next line's ascenders. */
const lineGap = (size: number, hand = false) => size * (hand ? 2.15 : 1.9);
/** How far a letter may reach above and below its line's baseline, em of his hand, whatever its jitter and the
 * line's drift: with the pen's width these fill the line pitch exactly, so lines never touch. */
const BAND_UP = 1.95;
const BAND_DOWN = 1.05;
/** Least white between two letters, em of his hand: a jittered letter is pushed along rather than touch its neighbour. */
const MIN_WHITE = 0.06;
/** Seeded spread of the white between letters, em SD. */
const GAP_SD = 0.025;

/**
 * Px per em of his hand when writing at `size`: his x-height is set to the plotter font's (2/3 of `size`), so notes
 * read at the same size as before and a borrowed Hershey letter matches his. His capitals stand taller than
 * Hershey's (1.86 x-heights against 1.5); `size` stays the layout's cap height. His lines are pitched 2.15 sizes
 * apart and every letter is kept inside its line's band (BAND_UP, BAND_DOWN), so lines never touch.
 */
export const handEm = (size: number) => (size * HERSHEY_XH) / CAP;

/** How a font's letters map to pixels at cap height `size`. */
function scales(font: Font, size: number) {
  const hand = font.hand ?? null;
  const em = hand ? handEm(size) : 0;
  const hershey = size / CAP;
  const space = hand ? hand.space * em : font.space * hershey * 0.75;
  // With his hand, the glyphs' bearings are white space: each letter also makes room for the pen's own width.
  const pen = hand ? writeWidth(size) : 0;
  return { hand, em, hershey, space, pen };
}

/** A character's advance, px, before jitter. */
function adv(c: string, font: Font, s: ReturnType<typeof scales>): number {
  const h = s.hand?.glyphs[c];
  if (h) return (h[0] as number) * s.em + s.pen;
  const o = glyphOf(c, font);
  return ((o?.g[0] as number | undefined) ?? font.space) * s.hershey * (o?.f.track ?? font.track ?? TRACK) + s.pen;
}

/** Width of a word, px, before jitter. */
function wordW(word: string, font: Font, s: ReturnType<typeof scales>): number {
  let w = 0;
  for (const c of word) w += adv(c, font, s);
  return w;
}

/** Splits text into lines that fit maxW. */
function wrapWords(words: string[], width: (w: string) => number, space: number, maxW: number): string[][] {
  const lines: string[][] = [];
  let cur: string[] = [];
  let w = 0;
  for (const word of words) {
    const ww = width(word);
    if (cur.length && w + space + ww > maxW) {
      lines.push(cur);
      cur = [word];
      w = ww;
    } else {
      w += (cur.length ? space : 0) + ww;
      cur.push(word);
    }
  }
  if (cur.length) lines.push(cur);
  return lines;
}

function cut(lines: string[][], max: number): string[][] {
  if (lines.length <= max) return lines;
  const out = lines.slice(0, max);
  const last = out[max - 1];
  last[last.length - 1] = `${last[last.length - 1].replace(/[.,;:]$/, '')}...`;
  return out;
}

/** Points about `step` px apart, each with its time interpolated along the recorded path. */
function resampleTimed(pts: readonly P[], ts: readonly number[], step: number): { pts: P[]; ts: number[] } {
  if (pts.length < 2) return { pts: pts.map((p) => [p[0], p[1]] as P), ts: [...ts] };
  const out: P[] = [[pts[0][0], pts[0][1]]];
  const ot = [ts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = step - carry;
    while (t <= d) {
      const u = t / d;
      out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
      ot.push(ts[i - 1] + (ts[i] - ts[i - 1]) * u);
      t += step;
    }
    carry = d - (t - step);
  }
  const n = pts.length - 1;
  const last = out[out.length - 1];
  if (Math.hypot(last[0] - pts[n][0], last[1] - pts[n][1]) > 0.4 || ot[ot.length - 1] < ts[n]) {
    out.push([pts[n][0], pts[n][1]]);
    ot.push(ts[n]);
  }
  return { pts: out, ts: ot };
}

/** Lays out and writes `text`. Latin -> pen strokes; anything else -> a wipe of ordinary text. */
export function write(text: string, font: Font | null, o: WriteOpts): Written | Wiped {
  const clean = normalise(text).replace(/\s+/g, ' ').trim();
  const max = o.maxLines ?? 4;
  if (!font || !writable(clean, font)) {
    // Scripts like Malayalam run wider than Latin per character; a rough width is enough for a clip.
    const cw = o.size * (/[\u0d00-\u0d7f\u0900-\u097f]/.test(clean) ? 1.05 : 0.62);
    const lines = cut(wrapWords(clean.split(' '), (w) => [...w].length * cw, cw * 0.5, o.maxW), max);
    const ls = lines.map((ws, i) => {
      const t = ws.join(' ');
      return { text: t, x: o.x, y: o.y + i * lineGap(o.size, !!font?.hand), w: Math.min(o.maxW, [...t].length * cw) };
    });
    return { kind: 'wipe', lines: ls, size: o.size, w: Math.max(0, ...ls.map((l) => l.w)), h: lines.length * lineGap(o.size, !!font?.hand) };
  }
  const sc = scales(font, o.size);
  const hand = sc.hand;
  const st = hand?.stats;
  // His own spread (or, with no recorded hand, the plotter's old small one).
  const sizeSD = st ? st.sizeCV * JITTER : 0.029;
  const slantSD = st ? Math.tan(st.slantSD * JITTER * DEG) : 0.017;
  const baseSD = st ? st.baseSD * JITTER * sc.em : 0.017 * o.size;
  const lean = Math.tan((st ? st.slant : font.slant ?? SLANT) * DEG);
  const lines = cut(wrapWords(clean.split(' '), (w) => wordW(w, font, sc), sc.space, o.maxW), max);
  const words: WrittenWord[] = [];
  let maxX = 0;
  const unit = hand ? sc.em : HERSHEY_XH * sc.hershey;
  lines.forEach((ws, li) => {
    let x = o.x;
    const base = o.y + li * lineGap(o.size, !!hand);
    // A line drifts a little, as handwriting on blank paper does.
    const drift = o.g.range(-0.012, 0.012);
    for (const word of ws) {
      const strokes: P[][] = [];
      const rec: WrittenWord['rec'] = [];
      // Right edge of the last letter's ink (its centre line), to keep white between letters.
      let prevRight = -Infinity;
      for (const c of word) {
        const hg = hand?.glyphs[c];
        const go = hg ? null : glyphOf(c, font);
        const gl = go?.g;
        if (!hg && !gl) {
          x += font.space * sc.hershey * (font.track ?? TRACK);
          continue;
        }
        const k = 1 + gauss(o.g) * sizeSD;
        const dy = base + (x - o.x) * drift + gauss(o.g) * baseSD;
        const sl = gauss(o.g) * slantSD;
        // A little seeded give in the white before this letter (none in measure()).
        const nudge = hand ? gauss(o.g) * GAP_SD * sc.em : 0;
        const ls: P[][] = [];
        const lr: WrittenWord['rec'] = [];
        let adv0: number;
        if (hg) {
          const a = hg[0] as number;
          // Size jitter about the letter's middle, so a bigger letter spreads both ways into its bearings.
          const s = (sc.em * k) / 100;
          const mid = (a * 100) / 2;
          for (let si = 1; si < hg.length; si++) {
            const flat = hg[si] as number[];
            const pts: P[] = [];
            const ts: number[] = [];
            for (let i = 0; i + 2 < flat.length; i += 3) {
              const gx = (flat[i] - mid) * s + mid * (sc.em / 100) + sc.pen / 2 + nudge;
              const gy = flat[i + 1] * s;
              pts.push([x + gx - gy * sl, dy + gy]);
              ts.push(flat[i + 2]);
            }
            const r = resampleTimed(pts, ts, 1.6);
            const t0 = r.ts[0];
            const prev = si > 1 ? (hg[si - 1] as number[]) : null;
            ls.push(r.pts);
            lr.push({ ts: r.ts.map((t) => t - t0), gap: prev ? Math.max(0, t0 - prev[prev.length - 1]) : null });
          }
          adv0 = a * sc.em + sc.pen;
        } else {
          const kh = sc.hershey * k;
          const tilt = lean + sl;
          for (let s = 1; s < gl!.length; s++) {
            const flat = gl![s] as number[];
            const pts: P[] = [];
            for (let i = 0; i + 1 < flat.length; i += 2) {
              const gx = flat[i] * kh + sc.pen / 2;
              const gy = flat[i + 1] * kh;
              pts.push([x + gx - gy * tilt, dy + gy]);
            }
            // A dot is a single point in the font: give the pen something to touch.
            if (pts.length === 1 || (pts.length === 2 && Math.abs(pts[0][0] - pts[1][0]) + Math.abs(pts[0][1] - pts[1][1]) < 0.5))
              pts.push([pts[0][0] + 0.6, pts[0][1] + 0.4]);
            ls.push(resample(pts, 1.6));
            lr.push(null);
          }
          adv0 = (gl![0] as number) * sc.hershey * (go!.f.track ?? TRACK) + sc.pen;
        }
        // Inside its line's band: a letter whose jitter and drift took it past is pulled in toward the baseline.
        if (hand) {
          const up = BAND_UP * sc.em;
          const down = BAND_DOWN * sc.em;
          let top = Infinity;
          let bot = -Infinity;
          for (const st of ls) for (const [, py] of st) {
            top = Math.min(top, py);
            bot = Math.max(bot, py);
          }
          const fu = base - top > up ? up / (base - top) : 1;
          const fd = bot - base > down ? down / (bot - base) : 1;
          if (fu < 1 || fd < 1)
            for (const st of ls) for (const q of st) q[1] = q[1] < base ? base - (base - q[1]) * fu : base + (q[1] - base) * fd;
        }
        // Never touching: if jitter brought this letter's ink within MIN_WHITE of the last one's, it moves along.
        let left = Infinity;
        let right = -Infinity;
        for (const st of ls) for (const [px] of st) {
          left = Math.min(left, px);
          right = Math.max(right, px);
        }
        const want = prevRight + sc.pen + MIN_WHITE * unit;
        const push = hand && left < want ? want - left : 0;
        for (const st of ls) strokes.push(push ? st.map(([px, py]) => [px + push, py] as P) : st);
        rec.push(...lr);
        prevRight = right + push;
        // The advance stays nominal (plus any push): a line is never wider than measure() says unless ink would touch.
        x += adv0 + push;
      }
      words.push({ strokes, rec, stop: /[.!?:]$/.test(word) });
      maxX = Math.max(maxX, x);
      x += sc.space * o.g.range(0.9, 1.15);
    }
  });
  return { kind: 'ink', words, w: maxX - o.x, h: lines.length * lineGap(o.size, !!hand) };
}

/** How wide and tall `text` will be, without the jitter that changes only the ink. */
export function measure(text: string, font: Font | null, size: number, maxW: number, maxLines = 4): { w: number; h: number } {
  const r = write(text, font, { x: 0, y: 0, size, maxW, maxLines, g: { next: () => 0.5, range: (a, b) => (a + b) / 2, sign: () => 1, chance: () => false } });
  return { w: r.w, h: r.h };
}
