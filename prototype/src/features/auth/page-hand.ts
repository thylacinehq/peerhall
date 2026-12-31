import letters from './page-hand.json';

/**
 * Writes on the sign-in page's ruled line, one pen stroke after another. Units are the photo's (720 wide). Loaded on its
 * own: paper.ts asks for it when the page goes up.
 */
type Letter = [advance: number, ...strokes: string[]];
const HAND = letters as unknown as Record<string, Letter>;

/** The words are centred on the page. */
const PAGE = 720;
/** Room for the words before they are written smaller. */
const ROOM = 540;
const SIZE = 0.098;
/** The pen's width on the page. It stays the same when a long name is written smaller. */
const PEN = 3.7;
/** Page units the pen covers in a millisecond, and the longest a whole name may take. */
const SPEED = 3.4;
const MAX_MS = 1100;
const NS = 'http://www.w3.org/2000/svg';

/** The photo's ruled lines, top to bottom: each a cubic in x, as [1, x, x^2, x^3]. The words stand on one of them. */
const LINES = [
  [169.1, 0.05995, -0.00024, 2.71e-07],
  [208.9, 0.03603, -0.000168, 2.11e-07],
  [246.9, 0.02485, -0.000123, 1.68e-07],
  [284.6, 0.0135, -7.32e-05, 1.2e-07],
  [321.4, 0.01531, -5.61e-05, 9.32e-08],
  [358.3, 0.01644, -4.33e-05, 7.35e-08],
  [395.5, 0.01352, -1.66e-05, 3.96e-08],
  [431.4, 0.01916, -1.89e-05, 3.54e-08],
  [468.5, 0.01406, 1.67e-05, -6.35e-09],
  [504.0, 0.02251, 1.14e-05, -1.24e-08],
  [539.4, 0.03059, 7.44e-06, -2.07e-08],
  [575.7, 0.03457, 1.12e-05, -3.26e-08],
  [611.8, 0.03711, 2.11e-05, -4.98e-08],
  [647.7, 0.03999, 3.37e-05, -7.3e-08],
  [683.4, 0.0416, 4.92e-05, -9.66e-08],
  [718.9, 0.04922, 4.54e-05, -1.03e-07],
  [754.1, 0.05161, 6.87e-05, -1.39e-07],
  [788.8, 0.0661, 4.12e-05, -1.23e-07],
  [824.7, 0.06302, 7.15e-05, -1.6e-07],
  [859.8, 0.0676, 7.98e-05, -1.77e-07],
  [895.2, 0.06446, 0.00011, -2.12e-07],
  [930.0, 0.07017, 0.000117, -2.29e-07],
];
export const ruled = (line: number, x: number) => LINES[line].reduceRight((y, k) => y * x + k, 0);

/** The photo's part above the page's top edge, and half the height of the letters. */
export const ABOVE = 126.2;
export const HALF = 25;

/** The ruled line that puts the words in the middle of what shows, `shown` units from the page's top edge down. */
export function middle(shown: number, below = HALF): number {
  const want = ABOVE + shown / 2 + below;
  const off = (i: number) => Math.abs(ruled(i, PAGE / 2) - want);
  return LINES.reduce((best, _, i) => (off(i) < off(best) ? i : best), 0);
}

/** The letter, or the same one without its mark (a pen with no "ś" writes "s"). Undefined: this hand cannot write it. */
const letter = (c: string): Letter | undefined => HAND[c === '\u2019' ? "'" : c] ?? HAND[{ ł: 'l', Ł: 'L', œ: 'oe' }[c] ?? c.normalize('NFD')[0]];

/** Can this hand write all of it? Names in other scripts are set in the reader's own font instead. */
export const canWrite = (text: string) => [...text.normalize('NFC')].every((c) => letter(c));

export interface Placed { key: string; x: number; y: number; turn: number; strokes: string[] }

/** Where every letter goes. The key says which letter it is, so one that stays is moved and not written again. */
export function place(title: string, line = 5): { size: number; width: number; at: Placed[] } {
  const chars = [...title.normalize('NFC')];
  const total = chars.reduce((n, c) => n + (letter(c)?.[0] ?? 0), 0);
  const size = Math.min(SIZE, ROOM / Math.max(1, total));
  const tail = title.lastIndexOf('\u2019s ');
  const width = total * size;
  let x = (PAGE - width) / 2;
  const at = chars.map((c, i) => {
    const [advance, ...strokes] = letter(c)!;
    const p = { key: tail >= 0 && i >= tail ? `end${i - tail}` : `${i}${c}`, x, y: ruled(line, x), turn: Math.atan((ruled(line, x + 20) - ruled(line, x)) / 20), strokes };
    x += advance * size;
    return p;
  });
  return { size, width, at };
}

const length = (s: string) => {
  const n = s.split(' ').map(Number);
  let d = 0;
  for (let i = 2; i < n.length; i += 2) d += Math.hypot(n[i] - n[i - 2], n[i + 1] - n[i - 1]);
  return d;
};

/** The font stores straight pieces. Drawn large they show corners, so gentle turns are rounded and sharp ones kept. */
export function curve(s: string): string {
  const n = s.split(' ').map(Number);
  const at = (i: number): [number, number] => [n[i * 2], n[i * 2 + 1]];
  const last = n.length / 2 - 1;
  let d = `M${at(0).join(' ')}`;
  for (let i = 1; i < last; i++) {
    const [[ax, ay], [bx, by], [cx, cy]] = [at(i - 1), at(i), at(i + 1)];
    const turn = Math.abs(Math.atan2((bx - ax) * (cy - by) - (by - ay) * (cx - bx), (bx - ax) * (cx - bx) + (by - ay) * (cy - by)));
    if (turn > 1.45) d += `L${bx} ${by}`;
    else d += `L${(ax + bx) / 2} ${(ay + by) / 2}Q${bx} ${by} ${(bx + cx) / 2} ${(by + cy) / 2}`;
  }
  return last > 0 ? `${d}L${at(last).join(' ')}` : `${d}h1`;
}

interface Ink extends Placed { size: number; pen: number }

/** Puts letters on the page. Those already there move over; new ones are written, one stroke after another. */
function ink(svg: SVGSVGElement, at: Ink[], still: boolean) {
  const old = new Map([...svg.querySelectorAll('g')].map((g) => [g.dataset.key!, g]));
  const fresh: { path: SVGPathElement; len: number; run: number }[] = [];
  for (const p of at) {
    let g = old.get(p.key);
    old.delete(p.key);
    if (!g) {
      g = document.createElementNS(NS, 'g');
      g.dataset.key = p.key;
      for (const s of p.strokes) {
        const path = document.createElementNS(NS, 'path');
        path.setAttribute('d', curve(s));
        g.append(path);
        const len = Math.max(1, length(s));
        fresh.push({ path, len, run: len * p.size });
      }
      svg.append(g);
    }
    g.style.strokeWidth = (p.pen / p.size).toFixed(1);
    g.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) rotate(${p.turn.toFixed(4)}rad) scale(${p.size.toFixed(4)})`;
  }
  old.forEach((g) => g.remove());
  if (still) return;
  const speed = Math.max(SPEED, fresh.reduce((n, f) => n + f.run, 0) / MAX_MS);
  let t = 0;
  for (const { path, len, run } of fresh) {
    const ms = run / speed;
    path.style.strokeDasharray = `${len} ${len + 60}`;
    path.animate([{ strokeDashoffset: len + 30 }, { strokeDashoffset: 0 }], { duration: ms, delay: t, easing: 'linear', fill: 'backwards' })
      .finished.then(() => (path.style.strokeDasharray = ''), () => undefined);
    t += ms;
  }
}

/** Writes the name. Returns the words' width. */
export function write(svg: SVGSVGElement, title: string, line: number, still: boolean): number {
  const { size, width, at } = place(title, line);
  ink(svg, at.map((p) => ({ ...p, size, pen: PEN })), still);
  return width;
}

/** One row about the class: what it is, and the answer once there is one. */
export interface ClassRow { id: string; label: string; text: string | null }
/** Where a row landed, in the photo's units: for the button that changes it. */
export interface Spot { id: string; y: number; lines: number }

/** Small enough that a tall letter stays under the line above. An answer too long for one line takes two or three. */
const SMALL = 0.032;
const SMALL_PEN = 1.9;
const LABEL_X = 56;
const LABEL_ROOM = 126;
const DASH_X = 192;
const TEXT_X = 222;
const TEXT_ROOM = 412;
/** From the name's line down to the middle of the name and its rows together, with room for two long answers. */
const BLOCK = -104;
const wide = (text: string) => [...text.normalize('NFC')].reduce((n, c) => n + (letter(c)?.[0] ?? 420), 0);

/** The line for the name when the class is under it, so the two together are in the middle of the page. */
export const middleWithClass = (shown: number) => middle(shown, BLOCK);

/** The text on as many lines as it needs, the lines about as long as each other. */
export function split(text: string): string[] {
  const words = text.split(' ');
  const count = Math.min(3, words.length, Math.ceil((wide(text) * SMALL) / (TEXT_ROOM * 1.05)));
  const cut = (from: number, left: number): { most: number; lines: string[] } => {
    const rest = words.slice(from).join(' ');
    if (left <= 1) return { most: wide(rest), lines: [rest] };
    let best = { most: Infinity, lines: [rest] };
    for (let i = from + 1; i <= words.length - left + 1; i++) {
      const head = words.slice(from, i).join(' ');
      const tail = cut(i, left - 1);
      const most = Math.max(wide(head), tail.most);
      if (most < best.most) best = { most, lines: [head, ...tail.lines] };
    }
    return best;
  };
  return cut(0, count).lines;
}

interface Typed { text: string; x: number; y: number }

/** Where the class goes under the name: a row for each question, the label, a "-", and the answer after it once there is one. */
export function layClass(rows: ClassRow[], nameLine: number): { at: Ink[]; typed: Typed[]; spots: Spot[] } {
  const at: Ink[] = [];
  const typed: Typed[] = [];
  const spots: Spot[] = [];
  let line = nameLine + 2;
  // Every label is the same size: the size at which the longest one fits.
  const labels = LABEL_ROOM / Math.max(1, ...rows.map((r) => wide(r.label)));
  const put = (key: string, text: string, x: number, room: number, on: number, most = SMALL) => {
    // A script this pen does not know is set in the reader's own font, on the same line.
    if (!canWrite(text)) return typed.push({ text, x, y: ruled(on, x) - 4 });
    const size = Math.min(most, SMALL, room / Math.max(1, wide(text)));
    [...text.normalize('NFC')].forEach((c, i) => {
      const [advance, ...strokes] = letter(c)!;
      at.push({ key: `${key}|${text}|${i}`, x, y: ruled(on, x), turn: Math.atan((ruled(on, x + 40) - ruled(on, x)) / 40), strokes, size, pen: SMALL_PEN });
      x += advance * size;
    });
  };
  for (const r of rows) {
    const lines = split(r.text ?? '');
    spots.push({ id: r.id, y: ruled(Math.min(line, LINES.length - 1), PAGE / 2), lines: lines.length });
    lines.forEach((text, n) => {
      const on = Math.min(line, LINES.length - 1);
      if (!n) {
        put(`label-${r.id}`, r.label, LABEL_X, LABEL_ROOM, on, labels);
        put(`dash-${r.id}`, '-', DASH_X, LABEL_ROOM, on);
      }
      put(`${r.id}-${n}`, text, TEXT_X, TEXT_ROOM, on);
      line++;
    });
  }
  return { at, typed, spots };
}

/** Writes the class under the name. */
export function writeClass(svg: SVGSVGElement, rows: ClassRow[], nameLine: number, still: boolean): Spot[] {
  const { at, typed, spots } = layClass(rows, nameLine);
  svg.querySelectorAll('text').forEach((t) => t.remove());
  for (const { text, x, y } of typed) {
    const t = document.createElementNS(NS, 'text');
    t.textContent = text;
    t.setAttribute('x', String(x));
    t.setAttribute('y', y.toFixed(1));
    svg.append(t);
  }
  ink(svg, at, still);
  return spots;
}
