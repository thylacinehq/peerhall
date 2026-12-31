// Screenshots at phone (390) and laptop (1440) widths. Needs the dev server on :5190.
// Usage: npm run shots   (writes to ./shots, which is gitignored)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.BASE_URL ?? 'http://localhost:5190';
const exe =
  process.env.CHROME_PATH ??
  join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');

const views = [
  { name: 'laptop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
];

// `click` is a selector; `text` clicks the first button with exactly that text. `full` = full-page shot.
const pages = [
  { name: 'today', path: '/today', full: true },
  { name: 'classroom', path: '/classroom', full: true },
  { name: 'subject', path: '/classroom/daa' },
  { name: 'questions', path: '/classroom/questions' },
  { name: 'margin-sheet', path: '/classroom/daa#daa-m3', phoneOnly: true, click: '[aria-label^="Open the margin"]' },
  { name: 'kept', path: '/classroom/daa#daa-m3', laptopOnly: true, click: 'aside button.rounded-card' },
  { name: 'ask', path: '/today', click: 'button:text-is("Ask your class")' },
  { name: 'ask-match', path: '/today', click: 'button:text-is("Ask your class")', fill: ['[role=dialog] textarea', 'Why does Dijkstra give wrong answers with negative edges?'] },
  { name: 'practice', path: '/practice/daa-m3' },
  { name: 'me', path: '/me', full: true },
  { name: 'me-settings', path: '/me/settings' },
  { name: 'me-data', path: '/me/data' },
  { name: 'me-help', path: '/me/help' },
  { name: 'me-account', path: '/me/account' },
  { name: 'notes', path: '/notes', full: true },
  { name: 'notes-topic', path: '/notes?node=daa-m3&topic=Dijkstra', laptopOnly: true },
  { name: 'viewer', path: '/notes/r-daa-greedy?page=5', wait: 'canvas[role=img]' },
  { name: 'viewer-p1', path: '/notes/r-daa-greedy?page=1', wait: 'canvas[role=img]' },
  { name: 'viewer-slides', path: '/notes/r-cn-m3?page=40', wait: 'canvas[role=img]' },
  { name: 'viewer-board', path: '/notes/r-daa-dp-photos?page=8', wait: 'canvas[role=img]' },
  { name: 'search-start', path: '/search' },
  { name: 'search-words', path: '/search?q=dijkstra', full: true },
  { name: 'search-widen', path: '/search?q=support%20vectors' },
  { name: 'search-question', path: '/search?in=ktu&q=Explain%20TCP%20congestion%20control%20with%20slow%20start', full: true },
  { name: 'search-none', path: '/search?in=ktu&q=dijsktraa%20xyzzy' },
  { name: 'subject-ml', path: '/classroom/ml' },
  { name: 'terms', path: '/terms', full: true },
  { name: 'privacy', path: '/privacy', full: true },
  { name: 'takedown', path: '/takedown?file=r-daa-greedy&title=DAA%20greedy%20notes&page=5', full: true },
  { name: 'takedown-log', path: '/takedown/log', full: true, seed: true },
  { name: 'share-file', path: '/notes', click: 'button[aria-label="Add a file"]' },
  { name: 'delete-account', path: '/me/account', click: 'button:text-is("Delete account")' },
  { name: 'consent-gate', path: '/today?fresh=1' },
  { name: 'viewer-check', path: '/notes/r-cn-m2-notes?page=11', wait: 'canvas[role=img]', text: 'Wrong topic?' },
];
// ONLY=viewer shoots just the pages whose name starts with that.
const only = process.env.ONLY;

mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ executablePath: exe });
for (const v of views) {
  const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, deviceScaleFactor: 1 });
  // Other shots skip the first-run consent sheet; `?fresh=1` keeps it. The takedown log gets sample reports.
  await ctx.addInitScript(() => {
    if (!location.protocol.startsWith('http')) return;
    const day = 86400000;
    const iso = (ago) => new Date(Date.now() - ago).toISOString();
    const base = { details: '', contact: 'student@example.com', reason: 'copyright' };
    const state = {
      consent: location.search.includes('fresh=1') ? null : { version: '2026-12-draft-1', acceptedAt: iso(0), age: 'adult' },
      takedowns: location.pathname.endsWith('/takedown/log')
        ? [
            { ...base, id: 'TD-NEW1', target: 'DAA greedy notes, page 5', link: '/notes/r-daa-greedy?page=5', receivedAt: iso(2 * 3600000) },
            { ...base, id: 'TD-ACK2', target: 'CN Module 3 slides', reason: 'personal', receivedAt: iso(5 * day), acknowledgedAt: iso(5 * day - 3600000) },
            { ...base, id: 'TD-LATE3', target: 'Unknown scan of a textbook', receivedAt: iso(3 * day) },
            { ...base, id: 'TD-DONE4', target: 'ML notes page 2', reason: 'offensive', receivedAt: iso(9 * day), acknowledgedAt: iso(9 * day - 3600000), resolvedAt: iso(4 * day) },
          ]
        : [],
      shares: [],
    };
    localStorage.setItem('peerhall-legal', JSON.stringify({ state, version: 1 }));
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)));
  for (const p of pages) {
    errors.length = 0;
    if (p.phoneOnly && v.name !== 'phone') continue;
    if (p.laptopOnly && v.name !== 'laptop') continue;
    if (only && !p.name.startsWith(only)) continue;
    await page.goto('about:blank');
    await page.goto(BASE + p.path, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    if (p.wait) await page.locator(p.wait).first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(150);
    if (p.click) await page.locator(p.click).first().click();
    if (p.text) await page.getByRole('button', { name: p.text, exact: true }).first().click();
    if (p.fill) await page.locator(p.fill[0]).first().fill(p.fill[1]);
    await page.waitForTimeout(350);
    // Headless rendering can pin CSS animations at t=0; finish them so the shot shows the end state.
    await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
    const file = join('shots', `${p.name}-${v.name}.png`);
    if (p.full) {
      // The app scrolls inside <main>, so grow the viewport to its content for a full shot.
      const h = await page.evaluate(() => {
        const m = document.getElementById('main');
        return m ? m.scrollHeight + (window.innerHeight - m.clientHeight) : document.body.scrollHeight;
      });
      await page.setViewportSize({ width: v.width, height: Math.max(v.height, h) });
      await page.waitForTimeout(100);
      await page.screenshot({ path: file });
      await page.setViewportSize({ width: v.width, height: v.height });
    } else await page.screenshot({ path: file });
    console.log('shot', file, errors.length ? `\n  ERRORS: ${errors.join('\n  ')}` : '');
    if (errors.length) process.exitCode = 1;
  }
  await ctx.close();
}
await browser.close();
