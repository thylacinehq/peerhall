// Every screen, every size: visits each route (signed out and in demo) at phone, tablet, laptop, desktop and TV
// viewports, opens the dialogs it can reach, and checks nothing runs off screen.
// Usage: BASE_URL=http://localhost:5190 node scripts/layout.mjs [outDir]
// Env: LAYOUT_STRICT=1 exits 1 on any failure (otherwise failures are listed and the exit code is 0);
//      LAYOUT_VIEWPORTS=1280x720,390x844 narrows the sizes; LAYOUT_CONCURRENCY=6 sets parallel contexts.
// Born from a consent dialog drawn inside an animated card: `position: fixed` inside a transformed ancestor is
// placed against that ancestor, so on a 1280x720 laptop the dialog ran off screen. On 1920x1080 it looked fine.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launchBrowser } from './browser.mjs';

const BASE = (process.env.BASE_URL ?? 'http://localhost:5190').replace(/\/+$/, '');
const OUT = process.argv[2] ?? join(tmpdir(), `peerhall-layout-${process.pid}`);
const STRICT = process.env.LAYOUT_STRICT === '1';
const CONCURRENCY = Number(process.env.LAYOUT_CONCURRENCY ?? 6);
mkdirSync(OUT, { recursive: true });

// width x height @ deviceScaleFactor. The last one is 200% browser zoom on a 1280x720 screen.
const ALL_VIEWPORTS = [
  [320, 568, 2], [360, 740, 3], [390, 844, 3], [768, 1024, 2], [1024, 600, 1], [1280, 720, 1.5],
  [1366, 768, 1], [1536, 864, 1.25], [1920, 1080, 1], [2560, 1440, 1], [3840, 2160, 1], [640, 360, 2],
];
const only = process.env.LAYOUT_VIEWPORTS?.split(',');
const VIEWPORTS = only ? ALL_VIEWPORTS.filter(([w, h]) => only.includes(`${w}x${h}`)) : ALL_VIEWPORTS;

const SKIP_BUTTON = /sign out|log out|delete|remove|leave|report|clear|reset|erase|download/i;

/** Runs in the page. Returns [{ kind, sel, text, detail }]. */
function inPage() {
  const iw = window.innerWidth, ih = window.innerHeight, TOL = 1;
  const out = [];
  const sel = (el) => {
    if (el.id) return `#${el.id}`;
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
    const t = el.getAttribute?.('data-testid');
    return `${el.tagName.toLowerCase()}${t ? `[data-testid=${t}]` : ''}${cls ? '.' + cls : ''}`;
  };
  const snippet = (el) => (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 50);
  const add = (kind, el, detail = '') => out.push({ kind, sel: sel(el), text: snippet(el), detail });
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const fmt = (r) => `[${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.right)},${Math.round(r.bottom)}] in ${iw}x${ih}`;
  const inside = (r) => r.left >= -TOL && r.top >= -TOL && r.right <= iw + TOL && r.bottom <= ih + TOL;
  const covers = (r) => r.left <= TOL && r.top <= TOL && r.right >= iw - TOL && r.bottom >= ih - TOL;
  // sr-only style hiding: a 1px clipped box is not content.
  const hiddenBySize = (el) => { const r = el.getBoundingClientRect(); return r.width <= 1 || r.height <= 1; };

  // a. horizontal page scroll
  if (document.documentElement.scrollWidth > iw + TOL) add('page-scrolls-sideways', document.documentElement, `scrollWidth ${document.documentElement.scrollWidth} > ${iw}`);

  // b. dialogs
  for (const d of document.querySelectorAll('[role=dialog],[aria-modal=true]')) {
    if (!visible(d)) continue;
    const r = d.getBoundingClientRect();
    if (!inside(r)) add('dialog-off-screen', d, fmt(r));
    const nodes = [...d.children, ...(d.parentElement ? [...d.parentElement.children].filter((c) => c !== d) : [])];
    for (const c of nodes) {
      const cs = getComputedStyle(c);
      if (!visible(c)) continue;
      const isCover = (cs.position === 'fixed' || cs.position === 'absolute') && c.className.toString().split(/\s+/).includes('inset-0');
      if (isCover && !covers(c.getBoundingClientRect())) add('backdrop-not-full-screen', c, fmt(c.getBoundingClientRect()));
      else if (!isCover && c.parentElement === d && !inside(c.getBoundingClientRect())) add('dialog-panel-off-screen', c, fmt(c.getBoundingClientRect()));
    }
  }

  // d. fixed positioning broken by an ancestor
  const breaker = (a) => {
    const cs = getComputedStyle(a);
    if (cs.transform !== 'none') return 'transform';
    if (cs.filter !== 'none') return 'filter';
    if (cs.perspective !== 'none') return 'perspective';
    if ((cs.backdropFilter ?? 'none') !== 'none') return 'backdrop-filter';
    if (/layout|paint|strict|content/.test(cs.contain)) return `contain:${cs.contain}`;
    if (/transform|filter|perspective/.test(cs.willChange)) return `will-change:${cs.willChange}`;
    return '';
  };
  const all = [...document.body.querySelectorAll('*')];
  for (const el of all) {
    if (getComputedStyle(el).position !== 'fixed') continue;
    for (let a = el.parentElement; a; a = a.parentElement) {
      const why = breaker(a);
      if (why) { add('fixed-inside-' + why, el, `ancestor ${sel(a)}`); break; }
    }
    if (el.className.toString().split(/\s+/).includes('inset-0') && visible(el) && !covers(el.getBoundingClientRect())) add('fixed-inset-0-not-viewport', el, fmt(el.getBoundingClientRect()));
  }

  // c. visible content beyond the right edge, unless an ancestor clips it. Report the outermost offender only.
  const clipped = (el) => {
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (/hidden|auto|scroll|clip/.test(cs.overflowX)) return true;
    }
    return false;
  };
  const offenders = new Set();
  for (const el of all) {
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
    if (!visible(el) || hiddenBySize(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > iw + TOL && !clipped(el)) offenders.add(el);
  }
  for (const el of offenders) {
    if (el.parentElement && offenders.has(el.parentElement)) continue;
    add('beyond-right-edge', el, `right ${Math.round(el.getBoundingClientRect().right)} > ${iw}`);
  }

  // e. text cut without an ellipsis
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (!/hidden|clip/.test(cs.overflowX) || cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none') continue;
    if (!visible(el) || el.scrollWidth <= el.clientWidth + TOL) continue;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    if (el.clientWidth <= 1) continue;
    add('text-cut', el, `scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
  }
  return out;
}

const browser = await launchBrowser();
const T0 = Date.now();
const failures = [];
let checks = 0;
const seen = new Set();
let shotN = 0;

async function settle(p) {
  await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* infinite: leave it */ } })).catch(() => {});
}

const DEBUG = process.env.LAYOUT_DEBUG === '1';
async function audit(p, route, vp, what) {
  if (DEBUG) console.log(`[${Math.round((Date.now() - T0) / 1000)}s] ${vp} ${route}${what}`);
  await settle(p);
  const tq = Date.now();
  const res = await p.evaluate(inPage).catch((e) => [{ kind: 'checker-error', sel: '', text: String(e.message).slice(0, 80), detail: '' }]);
  checks++;
  if (DEBUG) console.log(`   inPage ${Date.now() - tq}ms`);
  if (!res.length) return;
  const file = `${vp}-${(route + what).replace(/\W+/g, '_').slice(0, 60)}-${++shotN}.png`;
  await p.screenshot({ path: join(OUT, file) }).catch(() => {});
  for (const f of res) {
    const key = `${route}|${vp}|${what}|${f.kind}|${f.sel}`;
    if (seen.has(key)) continue;
    seen.add(key);
    failures.push({ route, vp, where: what, ...f, shot: file });
  }
}

/** Click buttons that may open a dialog; audit each dialog; put the page back. */
async function dialogs(p, route, vp, reload, tried) {
  // One round trip for every button's name and popup hint; clicks then go by index.
  const info = await p.evaluate(() => [...document.querySelectorAll('button')].map((b, i) => {
    const r = b.getBoundingClientRect();
    const vis = r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden';
    return { i, vis, popup: b.getAttribute('aria-haspopup') === 'dialog', name: (b.getAttribute('aria-label') ?? b.innerText ?? '').replace(/\s+/g, ' ').trim() };
  }));
  // Shell buttons (nav, header) repeat on every page: try each plain button once per viewport, popups on every page.
  const todo = info.filter((b) => b.vis && (b.popup || (!SKIP_BUTTON.test(b.name) && !tried.has(b.name)))).sort((a, b) => Number(b.popup) - Number(a.popup));
  let plain = 0;
  for (const b of todo) {
    if (!b.popup && (plain++ >= 6 || tried.has(b.name))) continue;
    tried.add(b.name);
    const before = p.url();
    const clicked = await p.locator('button').nth(b.i).click({ timeout: 500, noWaitAfter: true }).then(() => true, () => false);
    if (!clicked) continue;
    await p.waitForTimeout(b.popup ? 200 : 80);
    const open = await p.evaluate(() => !!document.querySelector('[role=dialog],[aria-modal=true]'));
    if (open) {
      await audit(p, route, vp, ` dialog "${b.name.slice(0, 30)}"`);
      await p.keyboard.press('Escape').catch(() => {});
      await p.waitForTimeout(80);
    }
    if (p.url() !== before || open) await reload();
  }
}

async function signIn(p) {
  await p.goto(BASE + '/today', { waitUntil: 'networkidle' });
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
  await p.goto(BASE + '/me', { waitUntil: 'networkidle' });
  await p.getByRole('switch', { name: 'Show everything' }).click(); // every tab and tile
}

// Sign in once at phone width, keep the demo state, and find the routes that need an id.
const setupCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const sp = await setupCtx.newPage();
await signIn(sp);
const state = await setupCtx.storageState();
const basePath = new URL(BASE + '/').pathname.replace(/\/$/, '');
const found = {};
for (const from of ['/classroom', '/notes', '/messages', '/today']) {
  await sp.goto(BASE + from, { waitUntil: 'networkidle' });
  await sp.waitForTimeout(300);
  for (const h of await sp.locator('a[href]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))) {
    const path = h.startsWith(basePath) ? h.slice(basePath.length) : h;
    for (const [k, re] of Object.entries({ subject: /^\/classroom\/(?!timetable)[^/]+$/, note: /^\/notes\/[^/]+$/, thread: /^\/messages\/(?!requests)[^/]+$/, req: /^\/messages\/requests\/[^/]+$/, practice: /^\/practice\/[^/]+$/ })) {
      if (!found[k] && re.test(path)) found[k] = path;
    }
  }
}
await setupCtx.close();
const note = found.note;
const SIGNED_IN = ['/today', '/classroom', '/classroom/timetable', found.subject, '/me', '/messages', found.thread, found.req, '/terms', '/privacy', '/takedown', '/takedown/log', '/notes', note, note && `${note}/review`, '/search', '/mod', found.practice].filter(Boolean);
console.log(`routes: ${SIGNED_IN.length} signed in, 3 signed out; viewports: ${VIEWPORTS.length}; output: ${OUT}`);

async function runViewport([w, h, dpr]) {
  const tried = new Set();
  const vp = `${w}x${h}@${dpr}`;
  const opts = { viewport: { width: w, height: h }, deviceScaleFactor: dpr };
  // signed out
  {
    const ctx = await browser.newContext(opts);
    const p = await ctx.newPage();
  p.setDefaultTimeout(4000);
    const open = (path) => async () => { await p.goto(BASE + path, { waitUntil: 'load' }); await p.waitForTimeout(250); };
    for (const r of ['/welcome', '/j/DEMO1234', '/today']) {
      await open(r)();
      await audit(p, `out:${r}`, vp, '');
      await dialogs(p, `out:${r}`, vp, open(r), tried);
    }
    // The consent gate, reached the two ways a visitor can reach it.
    await open('/today')();
    await p.getByRole('button', { name: 'Use email' }).first().click().catch(() => {});
    await p.getByRole('dialog').waitFor({ timeout: 2000 }).catch(() => {});
    await audit(p, 'out:/today', vp, ' consent gate');
    await open('/j/DEMO1234')();
    await p.getByRole('button', { name: 'Join this class' }).click().catch(() => {});
    await p.getByRole('button', { name: 'Use email' }).first().click().catch(() => {});
    await p.getByRole('dialog').waitFor({ timeout: 2000 }).catch(() => {});
    await audit(p, 'out:/j/DEMO1234', vp, ' consent gate');
    await ctx.close();
  }
  // signed in
  const ctx = await browser.newContext({ ...opts, storageState: state });
  const p = await ctx.newPage();
  p.setDefaultTimeout(4000);
  for (const r of SIGNED_IN) {
    const open = async () => { await p.goto(BASE + r, { waitUntil: 'load' }); await p.waitForTimeout(350); };
    await open();
    await audit(p, r, vp, '');
    await dialogs(p, r, vp, open, tried);
  }
  await ctx.close();
}

const t0 = Date.now();
const queue = [...VIEWPORTS];
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (queue.length) {
    const v = queue.shift();
    try { await runViewport(v); } catch (e) { failures.push({ route: '-', vp: v.join('x'), where: '', kind: 'checker-crashed', sel: '', text: String(e.message).split('\n')[0], detail: '' }); }
  }
}));
await browser.close();

failures.sort((a, b) => a.route.localeCompare(b.route) || a.vp.localeCompare(b.vp));
for (const f of failures) console.log(`FAIL  ${f.route}${f.where}  @${f.vp}  ${f.kind}  ${f.sel}${f.text ? `  "${f.text}"` : ''}${f.detail ? `  (${f.detail})` : ''}`);
writeFileSync(join(OUT, 'layout.json'), JSON.stringify(failures, null, 2));
console.log(`\n${checks} page states checked in ${Math.round((Date.now() - t0) / 1000)}s: ${failures.length} failure(s). Screenshots + layout.json: ${OUT}`);
if (failures.length && !STRICT) console.log('LAYOUT_STRICT is off: not failing the gate. Run with LAYOUT_STRICT=1 to enforce.');
process.exit(failures.length && STRICT ? 1 : 0);
