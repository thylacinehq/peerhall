// A watchable walkthrough: a visible browser, slowed down, with a drawn cursor, a ring on every
// click and a caption for each step. Also saves a video. Needs the dev server (default :5190).
// Usage: node scripts/demo.mjs [videoDir]
import { chromium } from 'playwright-core';
import { join } from 'node:path';

const BASE = process.env.BASE_URL ?? 'http://localhost:5190';
const VIDEO = process.argv[2] ?? 'demo-video';
const exe = process.env.CHROME ?? join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const PDF = decodeURIComponent(new URL('../public/samples/r-cn-m3.pdf', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const W = 1280, H = 800;

// Drawn on every page: a cursor that follows the mouse, a ring on each click, and a caption bar.
const overlay = () => {
  const add = () => {
    if (document.getElementById('__demo_cursor')) return;
    const css = document.createElement('style');
    css.textContent = `
      #__demo_cursor{position:fixed;z-index:2147483647;left:0;top:0;width:22px;height:22px;pointer-events:none;
        transform:translate(-3px,-2px);transition:left .35s cubic-bezier(.22,1,.36,1),top .35s cubic-bezier(.22,1,.36,1)}
      .__demo_ring{position:fixed;z-index:2147483646;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;
        border:3px solid #f5a524;pointer-events:none;animation:__demo_ring .6s ease-out forwards}
      @keyframes __demo_ring{to{transform:scale(3.2);opacity:0}}
      #__demo_caption{position:fixed;z-index:2147483647;left:50%;top:14px;transform:translateX(-50%);max-width:80vw;
        background:#111;color:#fff;font:600 15px/1.35 system-ui,sans-serif;padding:9px 16px;border-radius:999px;
        box-shadow:0 6px 24px #0008;border:1px solid #f5a524;pointer-events:none}`;
    document.head.appendChild(css);
    const c = document.createElement('div');
    c.id = '__demo_cursor';
    c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M3 2l7 19 2.6-7.4L20 11z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    const pos = JSON.parse(sessionStorage.getItem('__demo_pos') || '[640,400]');
    c.style.left = pos[0] + 'px';
    c.style.top = pos[1] + 'px';
    addEventListener('mousemove', (e) => {
      c.style.left = e.clientX + 'px';
      c.style.top = e.clientY + 'px';
      sessionStorage.setItem('__demo_pos', JSON.stringify([e.clientX, e.clientY]));
    }, true);
    addEventListener('mousedown', (e) => {
      const r = document.createElement('div');
      r.className = '__demo_ring';
      r.style.left = e.clientX + 'px';
      r.style.top = e.clientY + 'px';
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 700);
    }, true);
    const cap = sessionStorage.getItem('__demo_caption');
    if (cap) window.__demoCaption(cap);
  };
  window.__demoCaption = (text) => {
    sessionStorage.setItem('__demo_caption', text);
    let el = document.getElementById('__demo_caption');
    if (!el) {
      el = document.createElement('div');
      el.id = '__demo_caption';
      document.body.appendChild(el);
    }
    el.textContent = text;
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', add);
  else add();
};

const browser = await chromium.launch({ executablePath: exe, headless: false, args: [`--window-size=${W},${H + 90}`] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: VIDEO, size: { width: W, height: H } } });
await ctx.addInitScript(overlay);
const p = await ctx.newPage();

const pause = (ms = 900) => p.waitForTimeout(ms);
const say = async (text) => {
  await p.evaluate((t) => window.__demoCaption?.(t), text).catch(() => {});
  await pause(1300);
};
// Glide the cursor to the element first, so the move is visible, then click.
async function tap(locator) {
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  if (b) await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 18 });
  await pause(450);
  await locator.click();
  await pause();
}
const go = async (path) => {
  await p.goto(BASE + path, { waitUntil: 'networkidle' });
  await pause(600);
};

await go('/today');
await say('First visit: the one-time consent screen');
await tap(p.getByLabel('I am 18 or older.'));
await tap(p.getByLabel(/I accept the terms/));
await tap(p.getByRole('button', { name: 'Accept and continue' }));

await say('Home: today\'s classes, readiness, and the week\'s study time');
await p.mouse.wheel(0, 300);
await pause(1500);

await go('/classroom/timetable');
await say('Timetable, set by the class rep. Tap a free period to plan revision');
await tap(p.getByRole('button', { name: /Tuesday 2 pm to 3 pm: free period/ }));
await tap(p.getByRole('button', { name: /^Plan .* here$/ }));
await say('Change your own copy: pick a subject, tap the period');
await tap(p.getByRole('button', { name: 'Change' }));
await tap(p.getByRole('radio', { name: 'CN' }));
await tap(p.getByRole('button', { name: /Tuesday 2 pm to 3 pm/ }));
await say('Only your copy changed. Undo puts the rep\'s version back');
await tap(p.getByRole('button', { name: 'Undo my changes' }));

await go('/me');
await say('When you study: minutes by day and part of the day');
await p.locator('#activity').scrollIntoViewIfNeeded();
await pause(800);
await tap(p.getByRole('button', { name: 'Last 4 weeks' }));
await tap(p.locator('#activity td[aria-label^="Tuesday Night"]'));
await pause(1200);

await go('/notes');
await say('Add a real PDF: every page gets placed on the syllabus');
await tap(p.getByRole('button', { name: /Add a file|Share a file/ }).first());
await p.locator('input[type=file]').setInputFiles(PDF);
await pause(700);
await tap(p.getByRole('radiogroup', { name: 'Subject' }).getByRole('radio', { name: /CN/ }).first());
await tap(p.locator('form#share-form input[type=checkbox]').first());
await tap(p.locator('button[form=share-form][type=submit]'));
await p.getByRole('button', { name: 'Open the file' }).waitFor({ timeout: 30000 });
await say('Placed. Every page is on the syllabus; a quiet link checks the unsure ones');
await pause(1200);
await tap(p.getByRole('button', { name: 'Open the file' }));
await p.locator('canvas').first().waitFor({ timeout: 20000 });
await say('It opens in the normal viewer, marked "Only on this device"');
await pause(1500);

await say('Check placements: unsure pages first, All correct accepts the rest');
await tap(p.getByRole('link', { name: 'Check placements' }).first());
if (!(await p.getByRole('button', { name: 'Looks right' }).count())) await tap(p.getByRole('button', { name: /confidence, show$/ }));
await tap(p.getByRole('button', { name: 'Looks right' }).first());
await say('Fix a wrong one, for a whole range of pages at once');
await tap(p.getByRole('button', { name: 'Fix', exact: true }).first());
await tap(p.getByRole('dialog').getByRole('radiogroup', { name: 'Module' }).getByRole('radio').first());
await tap(p.getByRole('dialog').getByRole('button', { name: 'Module only' }));
await pause(1200);

await go('/search?q=octets');
await say('Search looks inside your uploaded pages too');
await pause(2500);
await say('Done');
await pause(1200);

const video = await p.video()?.path();
await ctx.close();
await browser.close();
console.log('video:', video);
