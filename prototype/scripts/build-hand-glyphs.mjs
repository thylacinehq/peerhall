#!/usr/bin/env node
/**
 * Builds src/features/notes/explain/ink/hand-glyphs.json: the Explain pen's handwriting.
 *
 * SOURCE: the founder's own handwriting, recorded with a finger on his phone (stroke-recorder/1 JSON: one item per
 * character, each point [x, y, t_ms, pressure], plus the guide lines it was written on). The recording stays OUTSIDE
 * this repo and is passed in as an argument; only the simplified glyphs below come in. Whether his handwriting may be
 * published is not decided yet, so the output is committed locally only.
 *
 *   node scripts/build-hand-glyphs.mjs <recording.json> [--out <path>] [--report]
 *
 * What it does, per character item (a-z, A-Z, 0-9, the maths symbols):
 * - finds the line he actually wrote on (the recorder's middle guide: his letters sit on it, not on the lowest line)
 *   and his own x-height (the median height of a c e m n o r s u v w x z); 1 em = that x-height;
 * - drops a stray tap (a touch with no movement, followed by a long pause before the real letter), trims a finger
 *   resting still at a stroke's start or end to 40 ms, and shortens a long think between a letter's strokes to 450 ms;
 * - letters written alone run wider than the same letters inside his words; their widths are narrowed by the ratio
 *   measured from the three recorded words, and the side bearing is the median gap between letters in those words;
 * - simplifies every stroke (Ramer-Douglas-Peucker, 0.01 em), keeping each kept point's recorded time;
 * - measures his variance (size, slant, baseline) and his pen-down speed, and stores them for hand.ts.
 * Glyphs listed in DROP (finger slips) are left out, so the pen writes them with the Hershey font instead.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const input = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--out');
if (!input) {
  console.error('usage: node scripts/build-hand-glyphs.mjs <recording.json> [--out <path>] [--report]');
  process.exit(2);
}
const outIdx = args.indexOf('--out');
const out = outIdx >= 0 ? args[outIdx + 1] : path.join(here, '..', 'src', 'features', 'notes', 'explain', 'ink', 'hand-glyphs.json');
const report = args.includes('--report');

/** Recorded glyphs that came out malformed (a finger slip): written with the Hershey font instead. Filled in after
 * looking at every glyph rendered on a sheet. */
const DROP = new Map([
  ['q', 'finger slip: the bowl runs on into a long V, so it reads as "qy"'],
  ['>', 'the lower arm runs on down past the baseline, so it reads as a 7 (and "s->a" as "s-7a")'],
  ['^', 'a full-height upside-down V from the baseline: next to letters it reads as a capital lambda, not a caret'],
]);

const EPS = 0.01; // RDP tolerance, em
const DWELL_MS = 40; // a finger resting still at a stroke's ends keeps at most this long
const GAP_MAX = 450; // a pause between a letter's strokes keeps at most this long, ms (longer = he stopped to think)
const STRAY_GAP = 1500; // a tap followed by a pause this long is a stray touch, not a dot
/** Android CSS px per cm (160 dpi reference): the phone's physical scale, for cm/s. */
const PHONE_PX_CM = 160 / 2.54;

const rec = JSON.parse(fs.readFileSync(input, 'utf8'));
if (rec.format !== 'stroke-recorder/1') throw new Error(`unexpected format ${rec.format}`);
if (!/^\[x, y, t/.test(rec.pointFormat ?? '')) throw new Error(`unexpected pointFormat ${rec.pointFormat}`);

const med = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => {
  const m = mean(a);
  return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1));
};
const hyp = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const inkLen = (p) => p.slice(1).reduce((s, q, i) => s + hyp(p[i], q), 0);

const glyphItems = rec.items.filter((i) => !i.skipped && ['lower', 'upper', 'digit', 'symbol'].includes(i.kind) && i.layout?.guide);
const wordItems = rec.items.filter((i) => !i.skipped && i.kind === 'word' && i.layout?.guide);

/** A stroke's points with a finger resting still at either end cut to DWELL_MS. Returns null for nothing. */
function trimDwell(pts, tol) {
  const p = pts.map((q) => [q[0], q[1], q[2]]);
  const tap = (a) => [a, [a[0], a[1], a[2] + Math.max(DWELL_MS, Math.min(DWELL_MS * 2, p[p.length - 1][2] - a[2]))]];
  if (p.length < 2) return tap(p[0]);
  // Start: samples 1..i-1 have not moved yet.
  let i = 1;
  while (i < p.length && hyp(p[0], p[i]) < tol) i++;
  if (i >= p.length) return tap(p[0]); // a dot
  const lead = p[i - 1][2] - p[0][2];
  const body = [p[0], ...p.slice(i)];
  if (lead > DWELL_MS) for (let k = 1; k < body.length; k++) body[k][2] -= lead - DWELL_MS;
  // End: samples e..n-1 have stopped where the stroke ends.
  const n = body.length;
  let e = n - 1;
  while (e > 1 && hyp(body[e - 1], body[n - 1]) < tol) e--;
  const res = body.slice(0, e + 1);
  if (e < n - 1) {
    const last = body[n - 1];
    res.push([last[0], last[1], Math.min(last[2], body[e][2] + DWELL_MS)]);
  }
  return res;
}

/** Ramer-Douglas-Peucker on [x, y, t] points by their x, y. */
function rdp(p, eps) {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const stack = [[0, p.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const A = p[a];
    const B = p[b];
    const L = hyp(A, B);
    let best = -1;
    let bd = 0;
    for (let k = a + 1; k < b; k++) {
      const d = L < 1e-9 ? hyp(A, p[k]) : Math.abs((B[0] - A[0]) * (A[1] - p[k][1]) - (A[0] - p[k][0]) * (B[1] - A[1])) / L;
      if (d > bd) {
        bd = d;
        best = k;
      }
    }
    if (best >= 0 && bd > eps) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return p.filter((_, k) => keep[k]);
}

// --- His line and his x-height ---------------------------------------------------------------------------------
const G = glyphItems[0].layout.guide;
for (const it of [...glyphItems, ...wordItems]) {
  const g = it.layout.guide;
  if (g.baseline !== G.baseline || g.xHeight !== G.xHeight) throw new Error('guides differ between items: this script assumes one layout');
}

/** Each item's strokes, strays dropped, dwell trimmed, in recorded px with times. */
function clean(it) {
  const tol = G.xHeight * 0.01;
  let ss = it.strokes.filter((s) => !s.cancelled && s.points.length).map((s) => s.points);
  const dropped = [];
  ss = ss.filter((p, k) => {
    const tap = inkLen(p) < tol * 2;
    const next = ss[k + 1];
    if (tap && next && next[0][2] - p[p.length - 1][2] > STRAY_GAP) {
      dropped.push(`stray tap before a ${Math.round(next[0][2] - p[p.length - 1][2])} ms pause`);
      return false;
    }
    return true;
  });
  ss = ss.map((p) => trimDwell(p, tol));
  // Time from the first pen-down; long thinks between strokes shortened.
  const t0 = ss[0][0][2];
  let shift = t0;
  const outS = [];
  ss.forEach((p, k) => {
    if (k) {
      const gap = p[0][2] - ss[k - 1][ss[k - 1].length - 1][2];
      if (gap > GAP_MAX) shift += gap - GAP_MAX;
    }
    outS.push(p.map((q) => [q[0], q[1], q[2] - shift]));
  });
  return { strokes: outS, dropped };
}

const cleaned = new Map(glyphItems.map((it) => [it.target, clean(it)]));
// The line he wrote on: the median bottom of the letters that sit on it (x-height letters, no descenders).
const XL = 'acemnorsuvwxz'.split('').filter((c) => cleaned.has(c));
const box = (ss) => {
  const pts = ss.flat();
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
const LINE = med(XL.map((c) => box(cleaned.get(c).strokes).y1));
const U = med(XL.map((c) => {
  const b = box(cleaned.get(c).strokes);
  return b.y1 - b.y0;
}));
const em = (v) => v / U;

// --- Letters inside his words: how much narrower, and how far apart -----------------------------------------------
/** Which strokes of each recorded word make which letter (by order and position), for measuring only. */
const WORD_LETTERS = {
  dist: [['d', [0]], ['i', [1, 2]], ['s', [3]], ['t', [4, 5]]],
  relax: [['r', [0]], ['e', [1]], ['l', [2]], ['a', [3]], ['x', [4, 5]]],
  'shortest path': [['s', [0]], ['h', [1]], ['o', [2]], ['r', [3]], ['t', [4, 5]], ['e', [6]], ['s', [7]], ['t', [8, 9]], ['p', [10, 11]], ['a', [12]], ['t', [13, 14]], ['h', [15]]],
};
const ratios = [];
const gaps = [];
const wordHeights = [];
const letterGapsMs = [];
const ascs = [];
let wordGapMs = null;
for (const it of wordItems) {
  const seg = WORD_LETTERS[it.target];
  const ss = it.strokes.map((s) => s.points);
  if (!seg || seg.flatMap((s) => s[1]).length !== ss.length) {
    console.warn(`word "${it.target}": strokes do not match the expected letters; not measured`);
    continue;
  }
  const letters = seg.map(([c, ix]) => ({ c, b: box(ix.map((i) => ss[i])), first: ix[0], last: ix[ix.length - 1] }));
  const xh = med(letters.filter((l) => XL.includes(l.c)).map((l) => l.b.y1 - l.b.y0));
  wordHeights.push(xh / U);
  // Ascender height over x-height, line by line ("shortest path" runs onto a second line).
  const rows = [[letters[0]]];
  for (let k = 1; k < letters.length; k++) {
    if (letters[k].b.y0 > letters[k - 1].b.y1) rows.push([]);
    rows[rows.length - 1].push(letters[k]);
  }
  for (const row of rows) {
    const xl = row.filter((l) => XL.includes(l.c));
    if (!xl.length) continue;
    const base = med(xl.map((l) => l.b.y1));
    const rh = med(xl.map((l) => l.b.y1 - l.b.y0));
    for (const l of row) if ('bdhkl'.includes(l.c)) ascs.push((base - l.b.y0) / rh);
  }
  for (const l of letters) {
    const iso = cleaned.get(l.c);
    if (!iso || !'aceorsux'.includes(l.c)) continue;
    const ib = box(iso.strokes);
    // Width over height, in the word vs alone.
    ratios.push(((l.b.x1 - l.b.x0) / (l.b.y1 - l.b.y0)) / ((ib.x1 - ib.x0) / (ib.y1 - ib.y0)));
  }
  for (let k = 1; k < letters.length; k++) {
    const a = letters[k - 1];
    const b = letters[k];
    // A word written on a second line ("path") is not a gap.
    if (b.b.y1 < a.b.y0 || b.b.y0 > a.b.y1) {
      wordGapMs = ss[b.first][0][2] - ss[a.last][ss[a.last].length - 1][2];
      continue;
    }
    gaps.push((b.b.x0 - a.b.x1) / xh);
    letterGapsMs.push(ss[b.first][0][2] - ss[a.last][ss[a.last].length - 1][2]);
  }
}
const NARROW = ratios.length >= 3 ? Math.min(1, med(ratios)) : 1;
/** The gap he left between letters in his words, em (measured, for the report). */
const WORD_LETTER_GAP = gaps.length >= 3 ? med(gaps) : null;
/**
 * The gap the pen leaves between letters, em. His finger left 0.35 x-heights (a fingertip cannot place ink closer),
 * and at pen size that falls apart into pieces ("re bui lds"); 0.12 is what a pen keeps between print letters.
 */
const BEARING = 0.12;
/** The gap between words, em of white: one x-height. 0.6 ran words together at pen size ("rebuildsthe"); one
 * x-height is still tighter than the plotter font's, and about eight times the gap between his letters. */
const WORD_GAP = 1.0;
/** His s and e stand small beside his other lowercase letters (0.37 and 0.40 em, against 0.46): grown by this. */
const GROW = { s: 1.12, e: 1.12 };
/**
 * How deep a descender may hang, em. His lone g, j, y hang 1.35..1.46 x-heights; with ascenders of 1.76 that is more
 * than a line's pitch can hold, so a lone descender below this is brought up to it, only the part below the line
 * squeezed (the same way his ascenders are brought down).
 */
const DESC_MAX = 1.0;
/** Brackets and parentheses: no taller than from his descender depth to his cap height. */
const BRACKETS = '()[]';
/** How tall his ascenders stand inside words, em. Written alone they reach far higher (2.1..2.7 em); a lone ascender
 * above this is brought down to it, only the part above the x-height squeezed. */
const ASC = ascs.length >= 2 ? med(ascs) : null;

// --- His variance and speed --------------------------------------------------------------------------------------
const rel = (c) => {
  const b = box(cleaned.get(c).strokes);
  return { bot: em(LINE - b.y1), top: em(LINE - b.y0) };
};
const capsOnLine = 'ABCDEFGHIKLMNOPRSTUVWXZ'.split('').filter((c) => cleaned.has(c));
const CAP = med(capsOnLine.map((c) => rel(c).top));
/** His descender depth, em below the line: the median bottom of g, p, y. */
const DESC = -med('gpy'.split('').filter((c) => cleaned.has(c)).map((c) => rel(c).bot));
const xHeights = XL.map((c) => rel(c).top - rel(c).bot);
const capHeights = capsOnLine.map((c) => rel(c).top - rel(c).bot);
const sizeCV = mean([sd(xHeights) / mean(xHeights), sd(capHeights) / mean(capHeights)]);
const onLine = [...XL, ...'bdhklt'.split(''), ...capsOnLine, ...'0123456789'.split('')].filter((c) => cleaned.has(c));
const baseSD = sd(onLine.map((c) => rel(c).bot)); // em
// Slant: near-vertical pieces of ink (within 25 degrees), length-weighted; + leans forward (top to the right).
const slants = [];
for (const c of [...'abcdefghijklmnopqrstuvwxyz', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ...'0123456789']) {
  const g = cleaned.get(c);
  if (!g) continue;
  let w = 0;
  let a = 0;
  for (const p of g.strokes)
    for (let i = 2; i < p.length; i++) {
      const dx = p[i][0] - p[i - 2][0];
      const dy = p[i][1] - p[i - 2][1];
      const l = Math.hypot(dx, dy);
      if (l < 2) continue;
      let ang = (Math.atan2(dx, -dy) * 180) / Math.PI;
      if (ang > 90) ang -= 180;
      if (ang < -90) ang += 180;
      if (Math.abs(ang) < 25) {
        w += l;
        a += ang * l;
      }
    }
  if (w > U * 0.6) slants.push(a / w);
}
let downLen = 0;
let downMs = 0;
for (const [, g] of cleaned)
  for (const p of g.strokes) {
    const t = p[p.length - 1][2] - p[0][2];
    if (t < 50 || p.length < 3) continue;
    downLen += inkLen(p);
    downMs += t;
  }
// His pen-down speed on the phone, raw (the number to report).
const speedCm = downLen / PHONE_PX_CM / (downMs / 1000);

// --- The glyphs ---------------------------------------------------------------------------------------------------
const r2 = (v) => Math.round(v * 100);
const glyphs = {};
const dropped = [];
const squeezed = [];
for (const it of glyphItems) {
  const c = it.target;
  if (DROP.has(c)) {
    dropped.push(`${c}: ${DROP.get(c)}`);
    continue;
  }
  const g = cleaned.get(c);
  for (const d of g.dropped) dropped.push(`${c}: ${d} (stroke dropped, glyph kept)`);
  const b = box(g.strokes);
  const x0 = b.x0;
  const top = em(LINE - b.y0);
  const bot = em(LINE - b.y1);
  const squeeze = ASC && 'bdfhkl'.includes(c) && top > ASC ? (ASC - 1) / (top - 1) : 1;
  if (squeeze < 1) squeezed.push(`${c} ${top.toFixed(2)}->${ASC.toFixed(2)}`);
  const grow = GROW[c] ?? 1;
  // A bracket taller than cap height over descender depth is mapped into that band.
  const fit = BRACKETS.includes(c) && (top > CAP || bot < -DESC_MAX) ? { lo: Math.max(bot, -DESC_MAX), hi: Math.min(top, CAP) } : null;
  const dsq = !fit && /[a-z]/.test(c) && bot < -DESC_MAX ? DESC_MAX / -bot : 1;
  if (dsq < 1) squeezed.push(`${c} ${bot.toFixed(2)}->${(-DESC_MAX).toFixed(2)}`);
  if (fit) squeezed.push(`${c} ${bot.toFixed(2)}..${top.toFixed(2)}->${fit.lo.toFixed(2)}..${fit.hi.toFixed(2)}`);
  const strokes = g.strokes.map((p) => {
    const q = p.map(([x, y, t]) => {
      let h = em(LINE - y);
      if (fit) h = fit.lo + ((h - bot) / (top - bot)) * (fit.hi - fit.lo);
      if (h < 0) h *= dsq;
      // Grown from where it sits on the line, left edge fixed.
      return [em(x - x0) * NARROW * grow + BEARING / 2, -(h > 1 ? 1 + (h - 1) * squeeze : h) * grow, t];
    });
    let s = rdp(q, EPS);
    if (s.length === 1) s = [s[0], [s[0][0] + 0.02, s[0][1] + 0.01, s[0][2] + DWELL_MS]];
    const flat = [];
    for (const [x, y, t] of s) flat.push(r2(x), r2(y), Math.round(t));
    return flat;
  });
  const adv = em(b.x1 - b.x0) * NARROW * grow + BEARING;
  glyphs[c] = [Math.round(adv * 100) / 100, ...strokes];
}
// The playback clock needs the speed of the ink as stored (narrowed and simplified: less ink than the finger's
// jittery path, in the same time), em per recorded second, so a played pen-down speed comes out as intended. Over
// the lowercase letters: notes are mostly lowercase, and his capitals and symbols ran about 10% faster.
let storedEm = 0;
let storedMs = 0;
for (const [c, g] of Object.entries(glyphs))
  if (/[a-z]/.test(c)) for (const f of g.slice(1)) {
    // Every stroke, dots too: his dots take time and leave almost no ink.
    const t = f[f.length - 1] - f[2];
    for (let i = 3; i < f.length; i += 3) storedEm += Math.hypot(f[i] - f[i - 3], f[i + 1] - f[i - 2]) / 100;
    storedMs += t;
  }
const speedEm = storedEm / (storedMs / 1000);

const json = {
  notice:
    "Handwriting: the Peerhall founder's own, recorded with a finger on a phone (stroke-recorder/1, 2026-12-15) and simplified by scripts/build-hand-glyphs.mjs. Not licensed for reuse; publication not yet decided. Coordinates in 1/100 em (1 em = his x-height), baseline y = 0, y down; t in ms from the glyph's first pen-down at his recorded pace.",
  em: 'x-height',
  cap: Math.round(CAP * 100) / 100,
  // A space's advance plus the two half bearings either side of it is the word gap.
  space: Math.round((WORD_GAP - BEARING) * 100) / 100,
  /** His pen-down speed over the stored ink, em per recorded second. */
  speed: Math.round(speedEm * 100) / 100,
  stats: {
    /** Height spread across his letters, SD over mean. */
    sizeCV: Math.round(sizeCV * 1000) / 1000,
    /** Slant spread across his letters, degrees SD, and his mean slant (+ forward). */
    slantSD: Math.round(sd(slants) * 10) / 10,
    slant: Math.round(mean(slants) * 10) / 10,
    /** Spread of where letters sit on the line, em SD. */
    baseSD: Math.round(baseSD * 1000) / 1000,
    /** Pen-up time between letters inside a word, ms at his pace: 25th, 50th, 75th percentile. */
    letterGap: letterGapsMs.length ? [pct(letterGapsMs, 0.25), pct(letterGapsMs, 0.5), pct(letterGapsMs, 0.75)].map(Math.round) : [180, 230, 290],
    /** Pen-up time between words, ms at his pace. */
    wordGap: Math.round(wordGapMs ?? 560),
  },
  glyphs,
};
function pct(a, q) {
  const s = [...a].sort((x, y) => x - y);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo);
}

const text = JSON.stringify(json);
fs.writeFileSync(out, text);
const gz = zlib.gzipSync(text).length;
console.log(`wrote ${path.relative(process.cwd(), out)}: ${Object.keys(glyphs).length} glyphs, ${text.length} B raw, ${gz} B gz`);
if (dropped.length) console.log(`dropped: ${dropped.join('; ')}`);
if (report) {
  const PXCM = PHONE_PX_CM;
  console.log(
    JSON.stringify(
      {
        lineY: LINE,
        xHeightPx: U,
        xHeightMm: (U / PXCM) * 10,
        capEm: CAP,
        narrow: NARROW,
        narrowSamples: ratios.length,
        bearingEm: BEARING,
        wordLetterGapEm: WORD_LETTER_GAP,
        ascenderInWordsEm: ascs,
        ascenderEm: ASC,
        squeezed,
        wordXHeightEm: wordHeights,
        sizeCV,
        xHeightCV: sd(xHeights) / mean(xHeights),
        capCV: sd(capHeights) / mean(capHeights),
        slantMeanDeg: mean(slants),
        slantSDDeg: sd(slants),
        baseSDem: baseSD,
        baseSDcap: baseSD / CAP,
        speedEmS: speedEm,
        speedCmS: speedCm,
        letterGapMs: json.stats.letterGap,
        wordGapMs: json.stats.wordGap,
      },
      null,
      1,
    ),
  );
}
