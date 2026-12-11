// Draws a small WebP of every page of every sample PDF, so the viewer can show the page at once
// while pdf.js (about 500 KB on the wire) is still on its way. Also records each page's shape, so
// the viewer reserves the right space before anything loads.
// Usage: node scripts/make-previews.mjs   (run after `npm run samples`)
//
// The real backend does the same at upload time, in the worker that already extracts page text.
// Uses the Chromium Playwright installed, through pdf.js in a page: no native canvas module.
import { chromium } from 'playwright-core';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const samples = join(root, 'public', 'samples');
const outDir = join(root, 'public', 'previews');
const pdfjs = join(root, 'node_modules', 'pdfjs-dist', 'build');

/** Preview width in device px. Shown stretched to the page width for a second or two, then replaced. */
const WIDTH = 480;
const QUALITY = 0.5;

const exe = process.env.PW_CHROMIUM || join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage();
const ORIGIN = 'http://previews.local';
await page.route(`${ORIGIN}/**`, (route) => {
  const p = new URL(route.request().url()).pathname;
  const file = p === '/pdf.mjs' ? join(pdfjs, 'pdf.min.mjs') : p === '/worker.mjs' ? join(pdfjs, 'pdf.worker.min.mjs') : p.startsWith('/samples/') ? join(samples, p.slice(9)) : null;
  if (!file) return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>previews</title>' });
  route.fulfill({ status: 200, contentType: file.endsWith('.pdf') ? 'application/pdf' : 'text/javascript', body: readFileSync(file) });
});
await page.goto(`${ORIGIN}/`);

const shapes = {};
let count = 0;
let bytes = 0;
for (const name of readdirSync(samples).filter((n) => n.endsWith('.pdf')).sort()) {
  const id = name.replace(/\.pdf$/, '');
  const pages = await page.evaluate(
    async ({ id, WIDTH, QUALITY }) => {
      const lib = await import('/pdf.mjs');
      lib.GlobalWorkerOptions.workerSrc = '/worker.mjs';
      const doc = await lib.getDocument({ url: `/samples/${id}.pdf`, verbosity: 0 }).promise;
      const out = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const pg = await doc.getPage(n);
        const base = pg.getViewport({ scale: 1 });
        const vp = pg.getViewport({ scale: WIDTH / base.width });
        const c = document.createElement('canvas');
        c.width = Math.round(vp.width);
        c.height = Math.round(vp.height);
        await pg.render({ canvas: c, viewport: vp }).promise;
        out.push({ ratio: base.width / base.height, webp: c.toDataURL('image/webp', QUALITY).split(',')[1] });
      }
      await doc.cleanup?.();
      return out;
    },
    { id, WIDTH, QUALITY },
  );
  mkdirSync(join(outDir, id), { recursive: true });
  pages.forEach((p, i) => {
    const buf = Buffer.from(p.webp, 'base64');
    writeFileSync(join(outDir, id, `${i + 1}.webp`), buf);
    bytes += buf.length;
    count++;
  });
  shapes[id] = pages.map((p) => Math.round(p.ratio * 1000) / 1000);
}
await browser.close();

writeFileSync(join(root, 'src', 'data', 'page-shapes.json'), JSON.stringify(shapes));
console.log(`previews: ${count} pages, ${Math.round(bytes / 1024)} KB total, avg ${Math.round(bytes / count / 1024)} KB`);
