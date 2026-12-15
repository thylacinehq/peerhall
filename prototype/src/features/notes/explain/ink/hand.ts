/**
 * The tutor's handwriting. Latin text is written stroke by stroke with a single-line Hershey font (the public-domain
 * plotter font: real pen paths, not outlines), each letter a little different: baseline +-3%, size +-5%, a forward
 * slant of about 8 degrees. Text the font cannot write (Malayalam, Hindi, symbols) is revealed instead, left to
 * right, like ink being wiped on: never faked with an outline font's dashoffset.
 *
 * The font data (hershey-simplex.json) is loaded only when the tutor opens. Its notice travels inside the JSON.
 * Pure apart from loadFont, for tests.
 */
import type { Rng } from './rand';
import type { P } from './strokes';
import { resample } from './strokes';

export interface Font {
  notice: string;
  /** Advance of a space, font units. */
  space: number;
  /** char -> [advance, ...strokes as flat x, y lists]. Baseline y = 0, cap height 21 units, y down. */
  glyphs: Record<string, [number, ...number[][]]>;
}

let fontP: Promise<Font> | null = null;
export function loadFont(): Promise<Font> {
  fontP ??= import('./hershey-simplex.json').then((m) => (m as unknown as { default: Font }).default ?? (m as unknown as Font));
  return fontP;
}

/** Cap height in font units. */
const CAP = 21;
const SLANT = Math.tan(8 * (Math.PI / 180));
/** Hershey letters carry wide side bearings; handwriting sits closer. */
const TRACK = 0.8;

/** Typographic stand-ins the font has no glyph for. */
const SWAP: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', '→': '->', '←': '<-', '≤': '<=', '≥': '>=', '×': 'x', '\u00a0': ' ' };
export const normalise = (s: string) => s.replace(/[‘’“”–—…→←≤≥×\u00a0]/g, (c) => SWAP[c] ?? c);

/** Can the font write all of it? */
export function writable(text: string, font: Font): boolean {
  for (const c of normalise(text)) if (c !== ' ' && !font.glyphs[c]) return false;
  return true;
}

export interface WrittenWord {
  /** Pen strokes, in order. */
  strokes: P[][];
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

const lineGap = (size: number) => size * 1.9;

/** Width of a word, px, before jitter. */
function wordW(word: string, font: Font, scale: number): number {
  let w = 0;
  for (const c of word) w += (font.glyphs[c]?.[0] as number | undefined ?? font.space) * scale * TRACK;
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

/** Lays out and writes `text`. Latin -> pen strokes; anything else -> a wipe of ordinary text. */
export function write(text: string, font: Font | null, o: WriteOpts): Written | Wiped {
  const clean = normalise(text).replace(/\s+/g, ' ').trim();
  const max = o.maxLines ?? 4;
  if (!font || !writable(clean, font)) {
    // Scripts like Malayalam run wider than Latin per character; a rough width is enough for a clip.
    const cw = o.size * (/[ഀ-ൿऀ-ॿ]/.test(clean) ? 1.05 : 0.62);
    const lines = cut(wrapWords(clean.split(' '), (w) => [...w].length * cw, cw * 0.5, o.maxW), max);
    const ls = lines.map((ws, i) => {
      const t = ws.join(' ');
      return { text: t, x: o.x, y: o.y + i * lineGap(o.size), w: Math.min(o.maxW, [...t].length * cw) };
    });
    return { kind: 'wipe', lines: ls, size: o.size, w: Math.max(0, ...ls.map((l) => l.w)), h: lines.length * lineGap(o.size) };
  }
  const scale = o.size / CAP;
  const space = font.space * scale * 0.75;
  const lines = cut(wrapWords(clean.split(' '), (w) => wordW(w, font, scale), space, o.maxW), max);
  const words: WrittenWord[] = [];
  let maxX = 0;
  lines.forEach((ws, li) => {
    let x = o.x;
    const base = o.y + li * lineGap(o.size);
    // A line drifts a little, as handwriting on blank paper does.
    const drift = o.g.range(-0.012, 0.012);
    for (const word of ws) {
      const strokes: P[][] = [];
      for (const c of word) {
        const gl = font.glyphs[c];
        if (!gl) {
          x += font.space * scale * TRACK;
          continue;
        }
        const k = scale * o.g.range(0.95, 1.05);
        const dy = base + (x - o.x) * drift + o.g.range(-0.03, 0.03) * o.size;
        const sl = SLANT + o.g.range(-0.03, 0.03);
        for (let s = 1; s < gl.length; s++) {
          const flat = gl[s] as number[];
          const pts: P[] = [];
          for (let i = 0; i + 1 < flat.length; i += 2) {
            const gx = flat[i] * k;
            const gy = flat[i + 1] * k;
            pts.push([x + gx - gy * sl, dy + gy]);
          }
          // A dot is a single point in the font: give the pen something to touch.
          if (pts.length === 1 || (pts.length === 2 && Math.abs(pts[0][0] - pts[1][0]) + Math.abs(pts[0][1] - pts[1][1]) < 0.5))
            pts.push([pts[0][0] + 0.6, pts[0][1] + 0.4]);
          strokes.push(resample(pts, 1.6));
        }
        x += (gl[0] as number) * k * TRACK;
      }
      words.push({ strokes, stop: /[.!?:]$/.test(word) });
      maxX = Math.max(maxX, x);
      x += space * o.g.range(0.9, 1.15);
    }
  });
  return { kind: 'ink', words, w: maxX - o.x, h: lines.length * lineGap(o.size) };
}

/** How wide and tall `text` will be, without the jitter that changes only the ink. */
export function measure(text: string, font: Font | null, size: number, maxW: number, maxLines = 4): { w: number; h: number } {
  const r = write(text, font, { x: 0, y: 0, size, maxW, maxLines, g: { next: () => 0.5, range: (a, b) => (a + b) / 2, sign: () => 1, chance: () => false } });
  return { w: r.w, h: r.h };
}
