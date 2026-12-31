#!/usr/bin/env node
/**
 * Builds src/features/auth/page-hand.json: the pen that writes your name on the sign-in page.
 *   node scripts/build-page-hand.mjs <EMSTech.svg>
 * SOURCE: EMS Tech, a single-line SVG font (gitlab.com/oskay/svg-fonts), itself derived from Architects Daughter by
 * Kimberly Geswein. It is the Explain pen's font too (build-ems-tech.mjs); this copy keeps the accented letters of names.
 * Both are under the SIL Open Font License 1.1, and so is the output (features/auth/OFL-page-hand.txt). The SVG is read
 * as data only. Each letter is [advance, stroke, stroke, ...]; a stroke is "x y x y ..." in font units, y down.
 */
import { readFileSync, writeFileSync } from 'node:fs';
const svg = readFileSync(process.argv[2], 'utf8');
const plain = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const out = {};
for (const [tag] of svg.matchAll(/<glyph\b[^>]*>/g)) {
  const at = (n) => tag.match(new RegExp(`\\b${n}="([^"]*)"`))?.[1];
  const ch = plain(at('unicode') ?? '');
  // Letters, digits, marks used in names of people, colleges and courses. The rest is never written here.
  if (!/^[\p{L}\d '.,&():/+-]$/u.test(ch)) continue;
  const strokes = (at('d') ?? '').split('M').slice(1).map((s) => s.replace(/L/g, ' ').trim().split(/\s+/).map((n, i) => Math.round(i % 2 ? -n : +n)).join(' '));
  out[ch] = [Math.round(+(at('horiz-adv-x') ?? 378)), ...strokes];
}
writeFileSync(new URL('../src/features/auth/page-hand.json', import.meta.url), JSON.stringify(out));
console.log(Object.keys(out).length, 'letters', Object.keys(out).join(''));
