#!/usr/bin/env node
/**
 * Builds src/features/notes/explain/ink/ems-tech.json: the Explain pen's handwriting font.
 *
 * SOURCE: EMS Tech, a single-line SVG font from Evil Mad Scientist (gitlab.com/oskay/svg-fonts, fonts/EMS/EMSTech.svg),
 * itself a single-line conversion of Architects Daughter by Kimberly Geswein (SIL Open Font License 1.1, no reserved
 * font name). The SVG is passed in as an argument and parsed as data only (attributes and M/L path commands; nothing in
 * it is run). The output is a derivative and stays under the OFL: the notice travels in the JSON and the licence text
 * ships beside it (ink/OFL-EMS-Tech.txt).
 *
 *   node scripts/build-ems-tech.mjs <EMSTech.svg> [--out <path>] [--report]
 *
 * What it does:
 * - keeps printable ASCII (! to ~); hand.ts maps curly quotes, dashes, arrows and the like onto those;
 * - scales to the Hershey simplex units hand.ts writes in (baseline y = 0, y down) with the x-height set to Hershey's
 *   14, so a note keeps its size and a Hershey letter borrowed for a missing glyph matches;
 * - pen order, so the pen moves the way a hand does:
 *   1. a stroke that doubles back over ink already laid (the converter draws an E's spine down and back up to reach
 *      the middle bar) is split there and the retraced part dropped, so the pen lifts instead of visibly retracing;
 *   2. a mostly vertical stroke runs downward, a mostly horizontal one left to right (closed loops keep their way);
 *   3. dots and tiny strokes (the dot of i and j, a full stop) come last;
 * - simplifies every stroke (Ramer-Douglas-Peucker, 0.12 units) and rounds to 0.1 units.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const input = args.find((a, i) => !a.startsWith('--') && (outIdx < 0 || i !== outIdx + 1));
if (!input) {
  console.error('usage: node scripts/build-ems-tech.mjs <EMSTech.svg> [--out <path>] [--report]');
  process.exit(2);
}
const out = outIdx >= 0 ? args[outIdx + 1] : path.join(here, '..', 'src', 'features', 'notes', 'explain', 'ink', 'ems-tech.json');
const report = args.includes('--report');

/** Hershey simplex x-height, units (hand.ts HERSHEY_XH). */
const XH = 14;
/** RDP tolerance and the grid points are rounded to, units. */
const EPS = 0.12;
const ROUND = 10;
/** Retrace: ink within this of earlier ink (units; the pen is about 3 wide at this scale) for at least RUN units of
 * path is a doubling back. A crossing (an x, the middle of an 8) is covered for far less than RUN, so it stays. */
const NEAR = 0.9;
const RUN = 2.2;
/** A point is not compared with the ink just behind it on its own stroke (that is where it came from). */
const BEHIND = 2.4;
/** A stroke whose box is at most this many units across is a dot or a tick: written last. */
const TINY = 2.6;
/** Endpoint vector at least this many times longer one way than the other counts as vertical or horizontal. */
const AXIS = 1.6;

const NOTICE =
  'Handwriting: EMS Tech, a single-line font by Evil Mad Scientist Laboratories (Sheldon B. Michaels, Windell H. Oskay), ' +
  'derived from Architects Daughter, Copyright (c) 2010 Kimberly Geswein (kimberlygeswein.com). Licensed under the SIL Open ' +
  'Font License, Version 1.1 (the full text ships beside it as OFL-EMS-Tech.txt). Converted to ' +
  'Peerhall\'s pen format (scaled, pen order, retraces split) by scripts/build-ems-tech.mjs; this data stays under the OFL.';

// ---------------- parse (data only) ----------------
const raw = fs.readFileSync(input, 'utf8');
if (/<!ENTITY/i.test(raw)) throw new Error('refusing an SVG with entity declarations');
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? m[1] : null;
};
const decode = (s) =>
  s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const fontTag = raw.match(/<font\s[^>]*>/)?.[0];
const face = raw.match(/<font-face[^>]*>/)?.[0];
if (!fontTag || !face) throw new Error('no <font> / <font-face> in the SVG');
if (attr(face, 'font-family') !== 'EMS Tech') throw new Error(`expected EMS Tech, got ${attr(face, 'font-family')}`);
const defAdv = Number(attr(fontTag, 'horiz-adv-x') ?? 500);

/** d -> polylines; this font uses only absolute M and L (anything else is refused, not guessed). */
function parsePath(d) {
  const toks = (d ?? '').match(/[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  const polys = [];
  let cur = null;
  let cmd = null;
  for (let i = 0; i < toks.length; ) {
    if (/^[A-Za-z]$/.test(toks[i])) cmd = toks[i++];
    if (cmd !== 'M' && cmd !== 'L') throw new Error(`unsupported path command ${cmd}`);
    const x = Number(toks[i++]);
    const y = Number(toks[i++]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('bad number in path');
    if (cmd === 'M') {
      cur = [[x, y]];
      polys.push(cur);
      cmd = 'L';
    } else cur.push([x, y]);
  }
  return polys.filter((p) => p.length >= 2);
}

const src = new Map();
for (const tag of raw.match(/<glyph\s[^>]*>/g) ?? []) {
  const u = attr(tag, 'unicode');
  if (u === null) continue;
  const c = decode(u);
  if ([...c].length !== 1) continue;
  const code = c.codePointAt(0);
  if (code < 32 || code > 126 || src.has(c)) continue;
  src.set(c, { adv: Number(attr(tag, 'horiz-adv-x') ?? defAdv), strokes: parsePath(attr(tag, 'd')).map((s) => s.map(([x, y]) => [x, -y])) });
}
for (let code = 33; code <= 126; code++) if (!src.has(String.fromCharCode(code))) throw new Error(`missing glyph ${String.fromCharCode(code)}`);

// x-height from the ink of x (its top), not the font-face figure.
const xTop = -Math.min(...src.get('x').strokes.flat().map((p) => p[1]));
const k = XH / xTop;

// ---------------- geometry ----------------
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function segDist(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function densify(pts, step) {
  const outp = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const n = Math.max(1, Math.ceil(dist(pts[i - 1], pts[i]) / step));
    for (let j = 1; j <= n; j++) outp.push([pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * j) / n, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * j) / n]);
  }
  return outp;
}
function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  let best = -1;
  let bi = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i], pts[0], pts[pts.length - 1]);
    if (d > best) [best, bi] = [d, i];
  }
  return best > eps ? [...rdp(pts.slice(0, bi + 1), eps).slice(0, -1), ...rdp(pts.slice(bi), eps)] : [pts[0], pts[pts.length - 1]];
}
const len = (s) => s.reduce((a, p, i) => (i ? a + dist(s[i - 1], p) : 0), 0);

/**
 * Splits strokes where they run back over ink already laid (earlier in the same stroke, or an earlier stroke of the
 * glyph) for RUN units or more, dropping the retraced part. Each kept piece starts on the point where it leaves the
 * old ink, so a bar still meets its spine.
 */
function splitRetraces(strokes) {
  const laid = []; // dense points of ink already kept, from earlier strokes
  const outS = [];
  for (const s of strokes) {
    const d = densify(s, 0.25);
    const arc = [0];
    for (let i = 1; i < d.length; i++) arc.push(arc[i - 1] + dist(d[i - 1], d[i]));
    const covered = d.map((p, i) => {
      if (laid.some((q) => dist(p, q) < NEAR)) return true;
      for (let j = 0; j < i && arc[i] - arc[j] > BEHIND; j++) if (dist(p, d[j]) < NEAR) return true;
      return false;
    });
    // Short covered runs are crossings: keep them.
    let i = 0;
    while (i < d.length) {
      if (!covered[i]) {
        i++;
        continue;
      }
      let j = i;
      while (j < d.length && covered[j]) j++;
      if (arc[j - 1] - arc[i] < RUN) for (let q = i; q < j; q++) covered[q] = false;
      i = j;
    }
    let piece = null;
    for (let q = 0; q < d.length; q++) {
      if (!covered[q]) {
        if (!piece) {
          piece = q > 0 ? [d[q - 1]] : [];
          outS.push(piece);
        }
        piece.push(d[q]);
      } else piece = null;
    }
    laid.push(...d);
  }
  return outS.filter((p) => p.length >= 2 && len(p) > 0.3);
}

const box = (s) => {
  const xs = s.map((p) => p[0]);
  const ys = s.map((p) => p[1]);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};
const isTiny = (s) => {
  const b = box(s);
  return Math.max(b.w, b.h) <= TINY;
};
const isLoop = (s) => dist(s[0], s[s.length - 1]) < Math.max(1.2, 0.2 * len(s));

/** A straight stroke that is mostly vertical runs down (y grows), mostly horizontal left to right, and a diagonal runs
 * down too (a / from its top). Curves and loops (an A's tent, an s, a bowl) keep the way the font draws them. */
function orient(s) {
  if (isLoop(s) || len(s) > 1.05 * dist(s[0], s[s.length - 1])) return s;
  const dx = s[s.length - 1][0] - s[0][0];
  const dy = s[s.length - 1][1] - s[0][1];
  if (Math.abs(dy) >= AXIS * Math.abs(dx)) return dy < 0 ? [...s].reverse() : s;
  if (Math.abs(dx) >= AXIS * Math.abs(dy)) return dx < 0 ? [...s].reverse() : s;
  const straight = Math.hypot(dx, dy) >= 0.96 * len(s);
  return straight && dy < 0 ? [...s].reverse() : s;
}

/** Unit direction over the first (or, from the end, the last) `reach` units of a stroke. */
function dir(s, fromEnd, reach = 2) {
  const pts = fromEnd ? [...s].reverse() : s;
  let i = 1;
  while (i < pts.length - 1 && dist(pts[0], pts[i]) < reach) i++;
  const v = fromEnd ? [pts[0][0] - pts[i][0], pts[0][1] - pts[i][1]] : [pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]];
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
}

/** Cuts a stroke at sharp corners (a turn over CORNER degrees), so each straight run can take its own way. */
const CORNER = 70;
function cutCorners(s) {
  const pts = rdp(s, 0.4);
  const pieces = [];
  let from = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]];
    const b = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]];
    const cos = (a[0] * b[0] + a[1] * b[1]) / ((Math.hypot(...a) || 1) * (Math.hypot(...b) || 1));
    if (Math.acos(Math.max(-1, Math.min(1, cos))) * (180 / Math.PI) > CORNER) {
      pieces.push(pts.slice(from, i + 1));
      from = i;
    }
  }
  pieces.push(pts.slice(from));
  return pieces.map((p) => densify(p, 0.25));
}

/** Joins two pieces that run on from each other in a straight line (the two halves of a t's bar, the two arms of an
 * x's second stroke), in whichever direction makes them continue. */
function mergeStraight(strokes) {
  const s = strokes.map((p) => [...p]);
  for (let again = true; again; ) {
    again = false;
    outer: for (let i = 0; i < s.length; i++)
      for (let j = 0; j < s.length; j++) {
        if (i === j) continue;
        for (const [a, b] of [[s[i], s[j]], [s[i], [...s[j]].reverse()], [[...s[i]].reverse(), s[j]]]) {
          const gap = dist(a[a.length - 1], b[0]);
          if (gap > 3) continue;
          const u = dir(a, true);
          const v = dir(b, false);
          if (u[0] * v[0] + u[1] * v[1] < Math.cos((30 * Math.PI) / 180)) continue;
          // The gap itself must lie along the line, not beside it (two parallel bars never join).
          const g = [(b[0][0] - a[a.length - 1][0]) / (gap || 1), (b[0][1] - a[a.length - 1][1]) / (gap || 1)];
          if (gap > 0.5 && g[0] * u[0] + g[1] * u[1] < 0.85) continue;
          s[Math.min(i, j)] = [...a, ...b.slice(dist(a[a.length - 1], b[0]) < 0.2 ? 1 : 0)];
          s.splice(Math.max(i, j), 1);
          again = true;
          break outer;
        }
      }
  }
  return s;
}

/** Joins a piece onto the one that ends where it starts. */
function rejoin(strokes) {
  const s = strokes.map((p) => [...p]);
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < s.length && !again; i++)
      for (let j = 0; j < s.length && !again; j++)
        if (i !== j && dist(s[i][s[i].length - 1], s[j][0]) < 0.3) {
          s[Math.min(i, j)] = [...s[i], ...s[j].slice(1)];
          s.splice(Math.max(i, j), 1);
          again = true;
        }
  }
  return s;
}

const glyphs = {};
const log = [];
for (let code = 33; code <= 126; code++) {
  const c = String.fromCharCode(code);
  const g = src.get(c);
  const scaled = g.strokes.map((s) => s.map(([x, y]) => [x * k, y * k]));
  let split = splitRetraces(scaled);
  // Where the converter doubled back, the pieces left often turn a corner into the next run (an H's bar runs on up its
  // right stem): cut those corners, rejoin straight runs, then give each its way.
  if (split.length !== scaled.length) {
    split = mergeStraight(split.flatMap(cutCorners)).map(orient);
    // Pieces that still run on from one another after that (a 5's stem into its bowl, an E's spine into its foot) are
    // one stroke again; a scrap left touching other ink (under 1 unit) is dropped. A lone dot is kept.
    split = rejoin(split).filter((p, i, all) => len(p) >= 1 || !all.some((q, j) => j !== i && p.some((a) => q.some((b) => dist(a, b) < NEAR))));
    // A piece that lies mostly on a longer piece's ink (an F's little spur back over its bar) is a retrace too.
    split = split.filter((p, i) => {
      const d = densify(p, 0.25);
      const on = d.filter((a) => split.some((q, j) => j !== i && len(q) > len(p) && q.some((b) => dist(a, b) < NEAR))).length;
      return on < 0.6 * d.length;
    });
  } else split = split.map(orient);
  const ordered = [...split.filter((s) => !isTiny(s)), ...split.filter(isTiny)];
  const flat = ordered.map((s) => rdp(s, EPS).flatMap(([x, y]) => [Math.round(x * ROUND) / ROUND, Math.round(y * ROUND) / ROUND]));
  glyphs[c] = [Math.round(g.adv * k * ROUND) / ROUND, ...flat];
  if (split.length !== scaled.length) log.push(`${c}: ${scaled.length} -> ${split.length} strokes`);
}

// The deepest descender of the letters (g j p q y), for the room a note keeps under its last line.
const descent = Math.ceil(Math.max(...[...'abcdefghijklmnopqrstuvwxyz'].flatMap((c) => glyphs[c].slice(1).flatMap((f) => f.filter((_, i) => i % 2)))));
const json = { notice: NOTICE, space: Math.round((src.get(' ')?.adv ?? defAdv) * k * ROUND) / ROUND, slant: 0, track: 1, descent, glyphs };
const text = JSON.stringify(json);
fs.writeFileSync(out, text);
console.log(`wrote ${path.relative(process.cwd(), out)}: ${Object.keys(glyphs).length} glyphs, ${text.length} bytes, ${zlib.gzipSync(text, { level: 9 }).length} gz`);
if (report) for (const l of log) console.log(`  ${l}`);
