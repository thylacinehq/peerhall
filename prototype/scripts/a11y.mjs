// Accessibility audit with axe-core: every main route at phone (390) and desktop (1440) width, signed out and signed in.
// Usage: BASE_URL=http://localhost:5190 node scripts/a11y.mjs [outDir]
// Fails (exit 1) on any serious or critical WCAG 2.x A/AA violation. Moderate and minor ones are listed, not failed.
// axe-core is a devDependency loaded from node_modules; where it is not installed yet the script says so and
// skips (exit 0), except in CI where a missing axe-core is a failure so the check cannot silently turn off.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchBrowser } from './browser.mjs';

const BASE = process.env.BASE_URL ?? 'http://localhost:5190';
const OUT = process.argv[2] ?? 'a11y-out';
// AXE_PATH lets a machine without the devDependency point at a copy.
const AXE = process.env.AXE_PATH ? pathToFileURL(process.env.AXE_PATH) : new URL('../node_modules/axe-core/axe.min.js', import.meta.url);
const FAIL_ON = new Set(['serious', 'critical']);
// Rule ids to skip, with the reason. Keep this empty unless a violation is a false positive.
const IGNORE = new Set([]);

if (!existsSync(fileURLToPath(AXE))) {
  const msg = 'a11y: axe-core is not installed (node_modules/axe-core/axe.min.js missing). Run `npm install` in prototype/ to get it.';
  console.log(process.env.CI ? `FAIL ${msg}` : `SKIP ${msg}`);
  process.exit(process.env.CI ? 1 : 0);
}
mkdirSync(OUT, { recursive: true });

const WIDTHS = [390, 1440];
const browser = await launchBrowser();
let bad = 0;
let checked = 0;
const report = [];

async function audit(p, label) {
  // Measure the settled screen: a sheet still fading in reads as low contrast. Headless Chromium can also
  // hold CSS animations at their first frame, so finish them instead of waiting.
  await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* infinite: leave it */ } }));
  await p.addScriptTag({ path: fileURLToPath(AXE) });
  const res = await p.evaluate(async (ignore) => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, rules: Object.fromEntries(ignore.map((id) => [id, { enabled: false }])) });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => ({ target: n.target.join(' '), html: n.html.slice(0, 140), why: (n.any[0] ?? n.all[0] ?? n.none[0])?.message?.slice(0, 160) })), count: v.nodes.length }));
  }, [...IGNORE]);
  checked++;
  for (const v of res) {
    const fails = FAIL_ON.has(v.impact);
    if (fails) bad++;
    console.log(`${fails ? 'FAIL' : 'warn'}  ${label}: ${v.id} (${v.impact}, ${v.count}) ${v.help}`);
    for (const n of v.nodes) console.log(`        ${n.target}\n        ${n.html}${n.why ? `\n        -> ${n.why}` : ''}`);
    report.push({ label, ...v });
  }
  if (!res.length) console.log(`ok    ${label}`);
}

async function session(width, fn) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, bypassCSP: true });
  const p = await ctx.newPage();
  try {
    await fn(p);
  } finally {
    await ctx.close();
  }
}
const go = (p, path) => p.goto(BASE + path, { waitUntil: 'networkidle' });

// ---------- signed out: welcome page and the consent sheet ----------
for (const w of WIDTHS) {
  await session(w, async (p) => {
    await go(p, '/today');
    await audit(p, `welcome @${w}`);
    await go(p, '/j/DEMO1234');
    await audit(p, `invite preview @${w}`);
    await p.getByRole('button', { name: 'Join this class' }).click();
    await p.getByRole('button', { name: 'Use email' }).first().click();
    await p.getByRole('dialog').waitFor();
    await audit(p, `consent dialog @${w}`);
  });
}

// ---------- signed in: the demo sign-up, then every main route ----------
const ROUTES = ['/today', '/classroom', '/classroom/timetable', '/me', '/me/people', '/me/settings', '/me/data', '/me/help', '/me/account', '/notes', '/search', '/terms', '/privacy', '/takedown', '/takedown/log'];
for (const w of WIDTHS) {
  await session(w, async (p) => {
    await go(p, '/today');
    await p.getByRole('button', { name: 'Use email' }).first().click();
    if (await p.getByRole('dialog').count()) {
      await p.getByLabel('I am 18 or older.').check();
      await p.getByLabel(/I accept the terms/).check();
      await p.getByRole('button', { name: 'Accept and continue' }).click();
    }
    await p.locator('#ec-email').fill('student@example.com');
    await p.getByRole('button', { name: 'Email me a code' }).click();
    await p.getByLabel('6-digit code').fill('123456');
    await p.locator('#nm').fill('Test Student');
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('button', { name: 'Yes, this is my class' }).click();
    await p.getByRole('heading', { name: 'Today', exact: true }).waitFor({ timeout: 8000 });
    // Show every tab and tile, so nothing hides from the audit.
    await go(p, '/me/settings');
    await p.getByRole('switch', { name: 'Show everything' }).click();
    for (const r of ROUTES) {
      await go(p, r);
      await p.waitForTimeout(400);
      await audit(p, `${r} @${w}`);
    }
    // A subject page and a notes viewer, found from the lists rather than hard-coded.
    await go(p, '/classroom');
    const subject = await p.locator('a[href*="/classroom/"]:not([href$="/timetable"])').first().getAttribute('href').catch(() => null);
    if (subject) {
      await go(p, subject.slice(new URL(BASE).pathname.replace(/\/$/, '').length));
      await p.waitForTimeout(400);
      await audit(p, `subject page @${w}`);
    }
  });
}

writeFileSync(join(OUT, 'a11y.json'), JSON.stringify(report, null, 2));
await browser.close();
console.log(bad ? `\n${bad} serious/critical violation(s) across ${checked} pages. Report: ${join(OUT, 'a11y.json')}` : `\nNo serious or critical violations across ${checked} pages.`);
process.exit(bad ? 1 : 0);
