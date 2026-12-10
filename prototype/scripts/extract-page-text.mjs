// Reads every sample PDF with pdf.js and writes the text of each page to src/data/page-text.json.
// Usage: node scripts/extract-page-text.mjs   (run after `npm run samples`)
//
// This is the build-time half of search: one record per page, so a hit opens on that page.
// A page whose text layer is nearly empty (a photo or a scan) is listed under `needsOcr`
// instead of being indexed with nothing; a real backend would queue it for OCR.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'public', 'samples');
const out = { pages: {}, needsOcr: [] };

for (const name of readdirSync(dir).filter((n) => n.endsWith('.pdf')).sort()) {
  const id = name.replace(/\.pdf$/, '');
  const doc = await getDocument({ data: new Uint8Array(readFileSync(join(dir, name))), verbosity: 0 }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const text = tc.items
      .map((it) => ('str' in it ? it.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      // The demo footer is on every page; it would match every search for "demo" or "sample".
      .replace(/Peerhall demo sample\.[^.]*\./g, '')
      .trim();
    if (text.length < 20) out.needsOcr.push(`${id}#${p}`);
    pages.push(text);
  }
  out.pages[id] = pages;
  await doc.cleanup?.();
}

writeFileSync(join(root, 'src', 'data', 'page-text.json'), JSON.stringify(out));
const total = Object.values(out.pages).reduce((n, x) => n + x.length, 0);
console.log(`page-text.json: ${Object.keys(out.pages).length} files, ${total} pages, ${out.needsOcr.length} need OCR`);
