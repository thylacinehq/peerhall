// Per-page text from a PDF, plus the "no text layer" check. Same approach as
// scripts/extract-page-text.mjs, but for any path and returning objects.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readFileSync } from 'node:fs';

/** A page with fewer characters than this has no usable text layer (photo or scan). */
export const MIN_TEXT_CHARS = 20;

export function cleanText(raw) {
  return raw
    .replace(/\s+/g, ' ')
    // The demo footer sits on every generated page; it would match every query.
    .replace(/Peerhall demo sample\.[^.]*\./g, '')
    .trim();
}

export const needsVision = (text) => text.length < MIN_TEXT_CHARS;

export async function extractPages(pdfPath) {
  const doc = await getDocument({ data: new Uint8Array(readFileSync(pdfPath)), verbosity: 0 }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const text = cleanText(tc.items.map((it) => ('str' in it ? it.str : '')).join(' '));
    pages.push({ page: p, text, needsVision: needsVision(text) });
  }
  await doc.cleanup?.();
  return pages;
}

/** The generated demo PDFs start every page with a header like "DAA M3 4 / 14". Real notes do not. */
export const stripDemoHeader = (t) => t.replace(/^[A-Z]+ M\d+ \d+ \/ \d+ /, '').replace(/^\d+ \/ \d+ /, '');

/** Remove every syllabus topic name from the text: simulates notes whose headings do not use our words. */
export function maskTopicNames(text, topicNames) {
  const sorted = [...topicNames].sort((a, b) => b.length - a.length);
  let x = text;
  for (const tp of sorted) x = x.replace(new RegExp(tp.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'), 'gi'), ' ');
  return x;
}

/** Deterministic word dropout (mulberry32 seeded from the file name) so reruns match. */
export function dropWords(text, rate, seed) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { h = (h + 0x6d2b79f5) >>> 0; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return text.split(' ').filter(() => rnd() >= rate).join(' ');
}
