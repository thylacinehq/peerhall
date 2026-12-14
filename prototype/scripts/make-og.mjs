// Renders the link-preview image (public/og.png, 1200x630) and the home-screen icons (apple-touch-icon.png,
// icon-192.png, icon-512.png) from HTML, in the app's dark palette and fonts. Run after a brand change:
//   node scripts/make-og.mjs
// Needs the network once for Google Fonts. Keeps og.png under 150 KB (chat apps drop big images).
import { statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchBrowser } from './browser.mjs';

const out = resolve(import.meta.dirname, '..', 'public');
const FONTS = 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500&family=Manrope:wght@500;600;700&display=block';

// The favicon's cairn: three stones, copper, verdigris, bone.
const cairn = (size) => `<svg width="${size}" height="${size}" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
  <ellipse cx="16" cy="24" rx="10" ry="3.6" fill="oklch(0.73 0.13 55)"/>
  <ellipse cx="16" cy="17" rx="7" ry="3.2" fill="oklch(0.62 0.08 178)"/>
  <ellipse cx="16" cy="10.5" rx="4.2" ry="2.8" fill="oklch(0.93 0.015 85)"/></svg>`;

// A syllabus ruler along the foot: modules as groups of topic squares in the app's colour code. Mostly hatched
// grey (not started), a few teal (solid), one copper (shaky). Teal stays a small accent.
const MODULES = ['sshh', 'hhhh', 'hhhh', 'hchh', 'hhhh'];
const ruler = MODULES.map((m, i) => `<div class="mod"><span class="code">M${i + 1}</span><div class="ticks">${[...m]
  .map((t) => `<i class="${{ s: 'solid', h: 'hatch', c: 'shaky' }[t]}"></i>`).join('')}</div></div>`).join('');

const card = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${FONTS}"><style>
  * { margin: 0; box-sizing: border-box; }
  html, body { width: 1200px; height: 630px; }
  body { background: oklch(0.135 0.004 70); color: oklch(0.95 0.005 80); font-family: Manrope, sans-serif;
    display: grid; grid-template-rows: 1fr auto; overflow: hidden; position: relative; }
  /* A faint ruled-paper texture, the "sheet" step of the app's surfaces, fading out to the edges. */
  body::before { content: ''; position: absolute; inset: 0; pointer-events: none;
    background: repeating-linear-gradient(0deg, oklch(0.2 0.005 70 / 0.55) 0 1px, transparent 1px 42px);
    mask: radial-gradient(ellipse 70% 65% at 50% 42%, #000 20%, transparent 75%); }
  main { position: relative; display: grid; justify-items: center; align-content: center; text-align: center; padding-top: 18px; }
  h1 { font-weight: 700; font-size: 148px; letter-spacing: -0.045em; line-height: 0.95; margin-top: 18px; }
  p { margin-top: 26px; font-weight: 500; font-size: 38px; letter-spacing: -0.012em; color: oklch(0.79 0.008 75); }
  footer { position: relative; display: flex; justify-content: center; gap: 22px; padding: 0 0 54px; }
  .mod { display: grid; justify-items: start; gap: 9px; }
  .code { font: 500 15px 'JetBrains Mono', monospace; letter-spacing: 0.04em; color: oklch(0.6 0.008 70); }
  .ticks { display: flex; gap: 6px; }
  .ticks i { width: 30px; height: 30px; border-radius: 7px; display: block; }
  .solid { background: oklch(0.76 0.1 178); }
  .shaky { background: oklch(0.73 0.13 55); }
  .hatch { background: repeating-linear-gradient(135deg, oklch(0.315 0.006 70) 0 3px, oklch(0.2 0.005 70) 3px 7px); }
</style></head><body>
  <main>${cairn(84)}<h1>Peerhall</h1><p>Your class\u2019s notes, placed on your syllabus</p></main>
  <footer>${ruler}</footer>
</body></html>`;

const icon = (size, pad) => `<!doctype html><html><head><style>
  * { margin: 0; } html, body { width: ${size}px; height: ${size}px; }
  body { background: oklch(0.2 0.005 70); display: grid; place-items: center; }
</style></head><body>${cairn(Math.round(size * (1 - pad)))}</body></html>`;

const browser = await launchBrowser();
const shoot = async (html, w, h, file) => {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(out, file), type: 'png' });
  await page.close();
  console.log(`wrote public/${file}  ${(statSync(join(out, file)).size / 1024).toFixed(1)} KB`);
};
await shoot(card, 1200, 630, 'og.png');
// Home-screen icons are full-bleed squares: iOS rounds the corners itself, Android masks to its own shape.
await shoot(icon(180, 0.2), 180, 180, 'apple-touch-icon.png');
await shoot(icon(192, 0.28), 192, 192, 'icon-192.png');
await shoot(icon(512, 0.28), 512, 512, 'icon-512.png');
await browser.close();

const kb = statSync(join(out, 'og.png')).size / 1024;
if (kb > 150) {
  console.error(`FAIL  og.png is ${kb.toFixed(0)} KB, over 150 KB`);
  process.exit(1);
}
