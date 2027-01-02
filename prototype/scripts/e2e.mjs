// End-to-end check in a headless browser: every main flow, as a new student would use it.
// Needs the dev server (default http://localhost:5190). Usage: node scripts/e2e.mjs [outDir]
// Prints one line per step and exits 1 if any step fails; failed steps leave a screenshot.
import { launchBrowser } from './browser.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = (process.env.BASE_URL ?? 'http://localhost:5190').replace(/\/+$/, ''); // with or without /peerhall
const OUT = process.argv[2] ?? 'e2e-out';
mkdirSync(OUT, { recursive: true });
const PDF = new URL('../public/samples/r-cn-m3.pdf', import.meta.url);

const browser = await launchBrowser();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
// GitHub Pages answers a deep link with status 404 but still serves the app
// (404.html is a copy of index.html). Count every other failed request.
p.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(m.text()));
p.on('response', (r) => {
  // The not-found step asks for no-such-file on purpose; that miss is expected.
  const expected = r.status() === 404 && (r.request().isNavigationRequest() || r.url().includes('no-such-'));
  if (r.status() >= 400 && !expected) errors.push(`${r.status()} ${r.url()}`);
});

let failed = 0;
const go = (path) => p.goto(BASE + path, { waitUntil: 'networkidle' });
async function step(name, fn) {
  try {
    const note = await fn();
    console.log(`ok    ${name}${note ? `  (${note})` : ''}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${String(e.message).split('\n')[0]}`);
    await p.screenshot({ path: join(OUT, `fail-${name.replace(/\W+/g, '-')}.png`), fullPage: true }).catch(() => {});
  }
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

// ---------- First visit ----------
// ---------- First run: the real flow (demo sign-in is pretend, the screens are real) ----------
/** Use email, accept age and terms, any 6 digits, a name, then "yes, this is my class". Starts on a signed-out screen. */
async function signUp(name = 'Test Student') {
  await p.getByRole('button', { name: 'Use email' }).first().click();
  const dialog = p.getByRole('dialog');
  if (await dialog.count()) {
    await p.getByLabel('I am 18 or older.').check();
    await p.getByLabel(/I accept the terms/).check();
    await p.getByRole('button', { name: 'Accept and continue' }).click();
  }
  await p.locator('#ec-email').fill('student@example.com');
  await p.getByRole('button', { name: 'Send the code' }).click();
  await p.getByLabel('6-digit code').fill('123456');
  await p.locator('#nm').fill(name);
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.getByRole('button', { name: 'Yes, this is my class' }).click();
  await p.getByRole('heading', { name: 'Today', exact: true }).waitFor({ timeout: 8000 });
}

await step('a first visit shows the welcome page, not the app', async () => {
  await go('/today');
  expect(await p.getByRole('heading', { level: 1 }).innerText().then((t) => /Sign in to start it/i.test(t)), 'no one-line pitch');
  // Signed out with accounts, a search box could only say "sign in first": it is gone.
  expect(!(await p.getByRole('search').count()), 'a dead search box is shown signed out');
  expect(await p.getByRole('button', { name: 'I have an invite code' }).count(), 'no invite disclosure');
  expect(await p.getByText('We never ask for your college portal password.').first().count(), 'no portal line');
  expect(!(await p.getByRole('heading', { name: 'Today', exact: true }).count()), 'app opened without sign-in');
  const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(!wide, 'sideways scroll');
});
await step('welcome page: a code leads to the class preview', async () => {
  await p.getByRole('button', { name: 'I have an invite code' }).click();
  await p.getByLabel('Invite code or link').fill('DEMO1234');
  await p.getByRole('button', { name: 'Look up' }).click();
  await p.waitForURL(/\/j\/DEMO1234/);
  await p.getByTestId('class-card').waitFor();
  const card = await p.getByTestId('class-card').innerText();
  expect(/Periyar College of Engineering/.test(card) && /Semester 5/.test(card) && /58/.test(card), `card: ${card.replace(/\s+/g, ' ')}`);
  expect(!/\brep\b/i.test(await p.locator('body').innerText()), 'mentions the rep');
});
await step('invite preview: a bad code says so', async () => {
  await go('/j/NOPE9999');
  await p.getByRole('heading', { name: "This link doesn't open a class" }).waitFor();
  // The bad-link screen has its own code box: a whole pasted message finds the code and opens the class.
  await p.getByLabel('Class code or link').fill('join our class https://peerhall.app/j/DEMO1234 pls');
  await p.getByRole('button', { name: 'Check this code' }).click();
  await p.getByTestId('class-card').waitFor();
  expect(/\/j\/DEMO1234$/.test(p.url()), `url: ${p.url()}`);
});
await step('signed out: anyone can report content, and a signed-out report hides nothing', async () => {
  await go('/takedown?file=r-daa-greedy&title=DAA%20greedy%20notes');
  await p.getByRole('radio', { name: /An intimate image of me/ }).check();
  await p.getByLabel('Your name').fill('A Visitor');
  await p.getByLabel('Your email').fill('visitor@example.com');
  await p.getByLabel(/I am telling the truth/).check();
  expect(!(await p.getByRole('link', { name: 'My reports' }).count()), 'My reports offered to someone signed out');
  await p.getByRole('button', { name: 'Send report' }).click();
  await p.getByText(/visitor@example\.com is saved with the report/).waitFor();
  const body = await p.locator('body').innerText();
  expect(/within 2 hours/.test(body), 'no 2-hour promise for an urgent report');
  expect(!/hid that file/.test(body), 'a signed-out report claims it hid the file');
  await go('/takedown/log');
  await p.getByText('Sign in to see your reports').waitFor();
});
await step('age and terms show before sign-in and cannot be skipped', async () => {
  await go('/j/DEMO1234');
  await p.getByRole('button', { name: 'Join this class' }).click();
  await p.getByRole('button', { name: 'Use email' }).first().click();
  expect(await p.getByRole('dialog').count(), 'no consent dialog');
  // Focus moves into the sheet and Tab stays there.
  expect(await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), 'focus did not move into the consent sheet');
  for (let i = 0; i < 12; i++) await p.keyboard.press('Tab');
  expect(await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), 'Tab walked out of the consent sheet');
  // Escape is "Not now": nothing was saved, so it costs nothing.
  await p.keyboard.press('Escape');
  await p.getByRole('dialog').waitFor({ state: 'detached', timeout: 2000 });
});
await step('under 18: there is no way past, and the refusal is counted (a number, nothing else)', async () => {
  await go('/j/DEMO1234');
  await p.getByRole('button', { name: 'Join this class' }).click();
  await p.getByRole('button', { name: 'Use email' }).first().click();
  await p.getByLabel('I am under 18.').check();
  await p.getByLabel(/I accept the terms/).check();
  expect(!(await p.getByRole('button', { name: 'Accept and continue' }).count()), 'an under-18 answer can still accept');
  expect((await p.evaluate(() => localStorage.getItem('peerhall-age-refusals'))) === '1', 'the refusal was not counted');
  await p.getByRole('button', { name: 'OK, leave' }).click();
  await p.getByRole('dialog').waitFor({ state: 'detached', timeout: 2000 });
});
await step('sign up: email code, name, confirm the class, land on Today', async () => {
  await p.getByRole('button', { name: 'Use email' }).first().click();
  await p.getByLabel('I am 18 or older.').check();
  await p.getByLabel(/I accept the terms/).check();
  await p.getByRole('button', { name: 'Accept and continue' }).click();
  await p.locator('#ec-email').fill('student@example.com');
  await p.getByRole('button', { name: 'Send the code' }).click();
  await p.getByLabel('6-digit code').fill('123456');
  await p.locator('#nm').fill('Test Student');
  await p.getByRole('button', { name: 'Continue' }).click();
  // "Join this class" was already tapped on the invite page: no second "Is this your class?" after sign-in.
  await p.getByRole('heading', { name: 'Today', exact: true }).waitFor({ timeout: 8000 });
  expect(/Test/.test(await p.getByRole('heading', { level: 1 }).innerText()), 'greeting does not use the name');
  await p.reload({ waitUntil: 'networkidle' });
  expect(await p.getByRole('heading', { name: 'Today', exact: true }).count(), 'signed out after reload');
});

// ---------- Home, timetable, heatmap ----------
await step('day one is calm: three tabs, one suggestion, no empty tiles', async () => {
  await go('/today');
  const tabs = await p.getByRole('navigation', { name: 'Main' }).getByRole('link').allInnerTexts();
  expect(tabs.length === 3, `tabs: ${tabs.join(', ')}`);
  expect(await p.getByRole('heading', { name: 'For today' }).count() || (await p.locator('#daily-h').count()), 'no daily suggestion');
  expect(!(await p.getByRole('heading', { name: 'Your subjects' }).count()), 'the subjects list is back on Home (Class has it)');
  expect(!(await p.getByTestId('goal-ring').count()), 'goal ring shown on day one');
  expect((await p.locator('.btn-primary:visible').count()) <= 1, 'more than one teal button on day one');
  // The old Focus tile and the Circle half are gone from Home.
  expect(!(await p.getByRole('heading', { name: 'Focus module' }).count()), 'focus tile still on Home');
  return tabs.map((t) => t.replace(/\s+/g, ' ')).join(' / ');
});
await step('Show everything in Me brings back every tab and tile', async () => {
  await go('/me/settings');
  await p.getByRole('switch', { name: 'Show everything' }).click();
  await go('/today');
  expect((await p.getByRole('navigation', { name: 'Main' }).getByRole('link').count()) === 5, 'not five tabs');
  const hero = p.getByTestId('next-step');
  expect(await hero.getByRole('button', { name: /^Start, \d+ min$/ }).count(), 'no next step with everything on');
  expect(await p.getByRole('heading', { name: 'Today', exact: true }).count(), 'no Today tile');
  expect((await p.locator('.btn-primary:visible').count()) === 1, 'not exactly one teal button');
  const exam = (await p.getByTestId('hero-exam').innerText()).replace(/\s+/g, ' ');
  expect(/today|tomorrow|in \d+ days/.test(exam), `exam line reads ${exam}`);
  return exam;
});
await step('Something else swaps the next step, then rests', async () => {
  await go('/today');
  const hero = p.getByTestId('next-step');
  const before = await hero.locator('#daily-h').innerText();
  await hero.getByRole('button', { name: 'Something else' }).click();
  await hero.getByText('Here is something lighter.').waitFor();
  const after = await hero.locator('#daily-h').innerText();
  expect(after !== before, `title did not change: ${before}`);
  await hero.getByRole('button', { name: 'Something else' }).click();
  await hero.getByText('Rest counts too. Back tomorrow.').waitFor();
  expect(!(await hero.getByRole('button', { name: 'Something else' }).count()), 'Something else still offered after two');
  return `${before} -> ${after}`;
});
await step('ticking a deadline sinks it to the bottom, Undo brings it back', async () => {
  await go('/today');
  const tile = p.getByTestId('cal-list');
  const first = await tile.locator('li').first().locator('.strike').innerText();
  await tile.locator('li').first().getByRole('button', { name: /^Mark .* done$/ }).click();
  await p.getByRole('status').filter({ hasText: 'Marked done' }).waitFor();
  // The row holds its place for 1.5 s before it sinks.
  await p.waitForTimeout(1900);
  const last = await tile.locator('li').last().locator('.strike').innerText();
  expect(last === first, `done row did not sink: last is ${last}`);
  await p.getByRole('button', { name: /^Undo/ }).click();
  await p.waitForTimeout(400);
  const back = await tile.locator('li').first().locator('.strike').innerText();
  expect(back === first, `undo did not restore: first is ${back}`);
  return first;
});
await step('the add bar opens, and Done closes it on the first click with nothing typed', async () => {
  await go('/today');
  await p.getByTestId('paste-entry').click();
  const done = p.getByTestId('paste-open').getByRole('button', { name: 'Done', exact: true });
  await done.waitFor();
  await p.waitForTimeout(400);
  await done.scrollIntoViewIfNeeded();
  // A held press, as a hand makes it: the box used to shrink on blur and move Done from under the pointer.
  const b = await done.boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.mouse.down();
  await p.waitForTimeout(80);
  await p.mouse.up();
  await p.getByTestId('paste-open').waitFor({ state: 'detached', timeout: 3000 });
});
await step('tapping the place you are in starts its screen over', async () => {
  const places = p.locator('nav[aria-label="Places"], nav[aria-label="Main"]').filter({ visible: true });
  for (const [path, name] of [['/today', 'Home'], ['/classroom', /^Class/]]) {
    await go(path);
    if (path === '/today') {
      await p.locator('.add-bar').click();
      await p.locator('#main textarea').first().fill('CN test on 4/1');
    }
    await p.evaluate(() => { document.querySelector('#main').scrollTop = 300; });
    expect(await p.evaluate(() => document.querySelector('#main').scrollTop) > 0, `${path} did not scroll, so this checks nothing`);
    await places.getByRole('link', { name }).click();
    await p.waitForFunction(() => document.querySelector('#main').scrollTop === 0);
    if (path === '/today') {
      await p.getByTestId('paste-open').waitFor({ state: 'detached' });
      // The screen starts over; what was typed does not get lost.
      await p.locator('.add-bar').click();
      expect((await p.locator('#main textarea').first().inputValue()) === 'CN test on 4/1', 'the half-typed notice was lost');
      await p.locator('#main textarea').first().fill('');
      await p.getByTestId('paste-open').getByRole('button', { name: 'Done', exact: true }).last().click();
    }
  }
});
await step('an unknown address shows a not-found page with a way home', async () => {
  await go('/no-such-page');
  await p.getByTestId('not-found').waitFor();
  await p.getByRole('link', { name: 'Go to Today' }).click();
  await p.getByTestId('next-step').waitFor();
});
await step('timetable: plan a free period', async () => {
  await go('/classroom/timetable');
  const before = await p.locator('button[aria-label^="Remove"]').count();
  await p.getByRole('button', { name: /Tuesday 2 pm to 3 pm: free period/ }).click();
  await p.getByRole('button', { name: /^Plan .* here$/ }).click();
  expect((await p.locator('button[aria-label^="Remove"]').count()) === before + 1, 'block not added');
  // On a phone the period detail is a bottom sheet; it closes with Escape.
  if (await p.getByRole('dialog').count()) {
    await p.keyboard.press('Escape');
    await p.getByRole('dialog').waitFor({ state: 'detached' });
  }
});
await step('timetable: edit my copy, then undo', async () => {
  await p.getByRole('button', { name: 'Edit my copy' }).click();
  await p.getByRole('radio', { name: 'CN' }).click();
  await p.getByRole('button', { name: /Tuesday 2 pm to 3 pm/ }).click();
  expect(await p.getByText('Your changes are only on your phone').count(), 'no banner');
  await p.getByRole('button', { name: 'Undo my changes' }).click();
  expect(/free period/.test((await p.getByRole('button', { name: /Tuesday 2 pm to 3 pm/ }).getAttribute('aria-label')) ?? ''), 'undo failed');
});
await step('classroom: notices come first, a pasted notice lands in the stream, adding can be undone', async () => {
  await go('/classroom');
  const stream = p.getByRole('heading', { name: 'Notices', exact: true });
  const subj = p.getByRole('heading', { name: 'Subjects' });
  const [ys, yj] = [await stream.boundingBox(), await subj.boundingBox()];
  expect(ys && yj && ys.y < yj.y, 'notices are not above the subjects');
  expect(!(await p.getByText(/new notices$/).count()), 'the fake notices pill is back');
  await p.getByTestId('class-paste').click();
  await p.locator('#paste-notice').fill('Submit the CN assignment before Friday');
  // "Before Friday" is read, then confirmed: an inferred date is never added on its own.
  if (await p.getByRole('button', { name: /^Yes, / }).count()) await p.getByRole('button', { name: /^Yes, / }).click();
  await p.getByRole('button', { name: /^Add (to class|without a date)$/ }).click();
  const row = p.locator('[data-card]').first();
  await row.waitFor();
  expect(/CN assignment/i.test(await row.innerText()), 'added card not in the stream');
  await p.getByRole('button', { name: /^Undo/ }).click();
  await p.waitForTimeout(300);
  expect(!(await p.locator('[data-card]').count()), 'undo did not take the card back');
});
await step('classroom: a guessed date is never printed as fact', async () => {
  if (!(await p.locator('#paste-notice').count())) await p.getByTestId('class-paste').click();
  await p.locator('#paste-notice').fill('Lab record submission on 5/1');
  const due = p.getByText(/^Due .* or .*\?$/);
  await due.waitFor({ timeout: 5000 });
  await p.getByRole('button', { name: 'Clear' }).click();
});
await step('questions: ask the class, open it, answer it, take it back', async () => {
  await go('/classroom/questions');
  const q = 'Why does BFS need a queue and not a stack?';
  await p.getByTestId('ask-bar').click();
  const form = p.getByRole('form', { name: 'Ask a question' });
  await form.getByLabel('Your question, in one line').fill(q);
  await form.locator('.btn-primary, .btn-secondary').click();
  await p.getByRole('link', { name: new RegExp(q.replace('?', '\\?')) }).first().click();
  await p.waitForURL(/\/classroom\/questions\/.+/);
  await p.getByRole('heading', { name: q }).waitFor();
  // A phone number never goes out: the words stay in the box and the reason is said.
  await p.getByRole('button', { name: 'Add your own answer' }).first().click();
  await p.getByLabel('Your answer', { exact: true }).fill('Call me on 9847012345');
  await p.getByRole('button', { name: 'Send answer' }).click();
  await p.getByRole('alert').first().waitFor();
  await p.getByLabel('Your answer', { exact: true }).fill('A queue visits level by level, so the first time you reach a node is the shortest way.');
  await p.getByRole('button', { name: 'Send answer' }).click();
  await p.getByText('A queue visits level by level').first().waitFor();
  await p.locator('#main').getByRole('button', { name: 'Remove', exact: true }).first().click();
  await p.getByRole('button', { name: 'Remove', exact: true }).first().click();
  await p.getByText(/^Removed your/).first().waitFor();
});
await step('search to practice: shaky topic offers Practise, Close returns to the search', async () => {
  await go('/search?q=' + encodeURIComponent('Why does Dijkstra fail with negative edge weights?'));
  const practise = p.getByRole('link', { name: /^Practise \d+ cards?$/ });
  await practise.waitFor({ timeout: 10000 });
  await practise.click();
  await p.waitForURL(/\/practice\/daa-m3/);
  await p.getByRole('radio').first().click();
  await p.getByRole('button', { name: 'Check' }).click();
  // The right answer is labelled; a wrong pick says so in words, not colour.
  expect(await p.getByText('Right answer').count(), 'no right-answer label');
  await p.getByRole('button', { name: 'Close practice' }).click();
  await p.waitForURL(/\/search\?q=/);
});
await step('practice: a whole session ends in a per-card summary, and its return day is the schedule\'s', async () => {
  await go('/practice/daa-m3');
  for (let i = 0; i < 3; i++) {
    await p.getByRole('button', { name: "I don't know" }).click();
    await p.getByRole('button', { name: /^(Next|Finish)$/ }).click();
  }
  const t = await p.locator('main').last().innerText();
  expect(/3 done · 0 right · 3 skipped/.test(t), `summary line: ${t.slice(0, 120)}`);
  // The day said must be the one the scheduler stored (practice-logic.ts: a skip is due tomorrow), and nothing else.
  const due = await p.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith('peerhall-practice-due:'));
    return k ? Object.values(JSON.parse(localStorage.getItem(k) ?? '{}')).map((d) => d.due) : [];
  });
  const tomorrow = await p.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  expect(due.includes(tomorrow), `no card stored as due tomorrow: ${due.join(', ')}`);
  expect(/The ones you skipped come back tomorrow\./.test(t), `summary does not say tomorrow: ${t.slice(0, 200)}`);
  expect(!/\bback (on )?(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day/.test(t), 'summary names a weekday the schedule did not set');
});
await step('you: a tapped study day, a new target and a new mark', async () => {
  await go('/me');
  const days = p.locator('#activity .you-day[data-k="4"]:visible');
  await days.last().click();
  await p.locator('#activity [aria-live]').getByText(/min over/).waitFor();
  await p.getByRole('button', { name: 'Change the numbers' }).first().click();
  await p.getByLabel('CGPA target').fill('8.2');
  await p.getByRole('button', { name: 'Save' }).click();
  await p.getByRole('region', { name: 'Your grades' }).getByText('8.2', { exact: true }).waitFor();
  await p.getByRole('button', { name: 'Add a Series 2 mark' }).click();
  await p.getByLabel('Mark', { exact: true }).fill('44');
  await p.locator('#marks').getByRole('button', { name: 'Save' }).click();
  await p.locator('#marks li', { hasText: 'DAA' }).getByText('Target met').waitFor();
  // Kept: a reload shows the same numbers.
  await p.reload({ waitUntil: 'networkidle' });
  await p.getByRole('region', { name: 'Your grades' }).getByText('8.2', { exact: true }).waitFor();
  await p.getByRole('button', { name: /^Change the DAA mark: 44 .*of 50$/ }).waitFor();
});

// ---------- Messages ----------
await step('messages: open a classmate chat, send a normal message, get a reply', async () => {
  await go('/messages');
  await p.getByRole('link', { name: /Fathima Rasheed/ }).click();
  await p.getByRole('log', { name: /Messages with Fathima/ }).waitFor();
  const box = p.getByLabel(/^Message Fathima/);
  await box.fill('Which page of the greedy notes covers Dijkstra?');
  await p.getByRole('button', { name: 'Send', exact: true }).click();
  const log = p.getByRole('log');
  await log.getByText('Which page of the greedy notes covers Dijkstra?').waitFor();
  await log.getByText(/matches how I understood|page 6 of the greedy notes|recurrence first/).first().waitFor({ timeout: 5000 });
  // The box went back to one line after sending.
  const h = await box.evaluate((el) => el.getBoundingClientRect().height);
  expect(h <= 48, `composer stayed ${h}px tall after send`);
  // Day separators and an Intl clock (no hard-coded 12-hour pattern is asserted, only that one exists per run).
  expect(await log.getByText('Today', { exact: true }).count() === 1, 'no Today separator');
  expect(await log.getByText('Yesterday', { exact: true }).count() === 1, 'no earlier-day separator');
});
await step('messages: a half-typed message survives leaving the chat, and shows as a draft', async () => {
  await p.getByLabel(/^Message Fathima/).fill('half a question about relaxation');
  await p.getByRole('link', { name: 'Back', exact: true }).click();
  await p.getByRole('link', { name: /Fathima Rasheed/ }).getByText(/Draft:/).waitFor();
  await p.getByRole('link', { name: /Fathima Rasheed/ }).click();
  const v = await p.getByLabel(/^Message Fathima/).inputValue();
  expect(v === 'half a question about relaxation', `draft came back as "${v}"`);
  await p.getByLabel(/^Message Fathima/).fill('');
});
await step('messages: a phone number is blocked with a plain reason, and is not delivered', async () => {
  await p.getByLabel(/^Message Fathima/).fill('call me on 98765 43210');
  await p.getByRole('button', { name: 'Send', exact: true }).click();
  await p.getByText(/Contact details are not allowed/).waitFor({ timeout: 3000 });
  expect(await p.getByText('Not sent.').count() === 1, 'no "Not sent" marker');
});
await step('messages: the seeded held message says it is held', async () => {
  expect(await p.getByText(/Held for review/).count() >= 1, 'no held note');
});
await step('messages: report a message through the sheet', async () => {
  // As in other chat apps: nothing under the messages; Report is in the menu behind the bubble's arrow.
  expect((await p.getByRole('log').getByText('Report', { exact: true }).count()) === 0, 'Report shows in the thread before a menu is open');
  await p.getByRole('button', { name: /^Options for the message from Fathima Rasheed: Because once/ }).click();
  await p.getByRole('menuitem', { name: 'Copy' }).waitFor();
  await p.getByRole('menuitem', { name: 'Report' }).click();
  const sheet = p.getByRole('dialog');
  await sheet.getByRole('radio', { name: 'Not about studies' }).check();
  await sheet.getByRole('button', { name: 'Send report' }).click();
  await sheet.getByText(/Thank you\. A moderator/).waitFor();
  await sheet.getByRole('button', { name: 'Done' }).click();
});
await step('messages: accept the request from another college and land in the chat', async () => {
  await p.getByRole('link', { name: 'Back', exact: true }).click();
  await p.getByRole('link', { name: /Ameen K wants to chat/ }).click();
  await p.locator('article').getByText('Dijkstra, Module 3').waitFor();
  expect(/not in your class/.test(await p.locator('article').innerText()), 'no class note');
  await p.getByRole('button', { name: 'Accept' }).click();
  await p.waitForURL(/\/messages\/chat-/);
  await p.getByRole('log').getByText(/About: Dijkstra, Module 3/).waitFor();
});
await step('people: everyone is listed once, and someone with no chat yet can be messaged', async () => {
  await go('/messages');
  const list = p.getByRole('region', { name: 'People', exact: true });
  for (const who of ['Fathima Rasheed', 'Arjun Das', 'Sneha Pillai', 'Dr. Joseph Thomas']) {
    const n = await list.getByText(who, { exact: true }).count();
    expect(n === 1, `${who} is listed ${n} times`);
  }
  await list.getByRole('button', { name: /^Sneha Pillai/ }).click();
  await p.waitForURL(/\/messages\/chat-u-sneha/);
  await p.getByLabel(/^Message Sneha/).waitFor();
});
await step('people: join a group from the invite, and it opens', async () => {
  await p.getByRole('link', { name: 'Back', exact: true }).click();
  // One thing waits at a time: Next goes past the chat request to the group.
  if (!(await p.getByRole('button', { name: 'Accept: Exam week revision' }).count())) await p.getByRole('button', { name: /^Next/ }).click();
  await p.getByRole('button', { name: 'Accept: Exam week revision' }).click();
  await p.waitForURL(/\/messages\/demo-group-1/);
  await p.getByRole('log').getByText(/one module a night/).waitFor();
  await p.getByRole('link', { name: 'Back', exact: true }).click();
  await p.getByRole('button', { name: 'Groups', exact: true }).click();
  await p.getByRole('link', { name: /Exam week revision/ }).waitFor();
  expect(!(await p.getByText('wants you in Exam week revision').count()) && !(await p.getByRole('button', { name: /Exam week revision$/ }).count()), 'the answered invite is still waiting');
});
await step('people: a request to another college picks its topic from the question', async () => {
  await go('/messages');
  await p.getByRole('button', { name: /^Devika S/ }).click();
  const sheet = p.getByRole('dialog');
  await sheet.getByLabel('What are you stuck on?').fill('Why does Dijkstra fail with a negative edge?');
  await sheet.getByRole('button', { name: /Dijkstra, DAA Module 3/, pressed: true }).waitFor();
  // Wrong guess: two taps to any other module.
  await sheet.getByRole('button', { name: 'Something else' }).click();
  await sheet.getByRole('button', { name: 'CN', exact: true }).click();
  await sheet.getByRole('button', { name: /^Module 2/ }).click();
  await sheet.getByRole('button', { name: 'CN Module 2', pressed: true }).waitFor();
  await sheet.getByRole('button', { name: 'Send request' }).click();
  await sheet.getByText(/Your request is/).waitFor();
});
// A past paper from another college: who shared it is not shown (public.files_shown), so there is nobody to message
// from here. The contact-details filter on first messages is covered by src/chat/__tests__/moderation-rules.test.ts
// and the classmate chat step above.
await step('messages: a file from outside the class names nobody and offers no stranger request', async () => {
  await go('/notes/r-daa-qp24?page=1');
  await p.getByText(/Shared by a classmate/).first().waitFor();
  expect(!(await p.getByRole('button', { name: /^(Ask about this:|Message )/ }).count()), 'a stranger can be messaged through their file');
  expect(!/Devika/.test(await p.locator('body').innerText()), 'the uploader of a past paper is named');
});

// ---------- Add a real PDF ----------
await step('add a PDF: place every page', async () => {
  await go('/notes');
  await p.getByRole('button', { name: /Add a file|Share a file/ }).first().click();
  await p.locator('input[type=file]').setInputFiles(PDF.pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  await p.getByRole('radiogroup', { name: 'Subject' }).getByRole('radio', { name: /CN/ }).first().click();
  await p.locator('button[form=share-form][type=submit]').click();
  await p.getByText(/Placed on \d+ topic/).waitFor({ timeout: 30000 });
  return (await p.getByText(/Placed on \d+ topic/).innerText()).replace(/\s+/g, ' ');
});
await step('who made this: defaults, the class switch, the book rule, the tick', async () => {
  const dlg = p.getByRole('dialog');
  const who = dlg.getByRole('radiogroup', { name: 'Who made this?' });
  const share = dlg.getByRole('button', { name: 'Share it' });
  expect(await share.isDisabled(), 'Share it enabled before an answer');
  await who.getByRole('radio', { name: "My teacher's" }).click();
  const wide = dlg.getByRole('button', { name: /^Everyone on / });
  expect((await wide.getAttribute('aria-pressed')) === 'true', 'teacher slides did not default to the syllabus');
  await dlg.getByText(/teacher gets the credit/).waitFor();
  await dlg.getByRole('button', { name: 'My class only' }).click();
  await dlg.getByText(/^Only your class can find this/).waitFor();
  await who.getByRole('radio', { name: 'A book or another website' }).click();
  expect(!(await wide.count()), 'a book could be widened');
  await dlg.getByText(/stay in your class/).waitFor();
  await who.getByRole('radio', { name: 'My own notes' }).click();
  expect((await dlg.getByRole('button', { name: /^Everyone on / }).getAttribute('aria-pressed')) === 'true', 'own notes did not default to the syllabus');
  expect(await share.isDisabled(), 'Share it enabled before the tick');
  await dlg.getByLabel(/I'm allowed to share this/).check();
  await share.click();
  // Every page is placed already: one primary, Open the file. The check screen is a quiet link, only for unsure pages.
  await dlg.getByRole('button', { name: 'Open the file' }).waitFor({ timeout: 30000 });
  expect(!(await dlg.getByRole('button', { name: /Review placements/ }).count()), 'the upload still routes to the check screen');
  const line = (await dlg.getByText(/^Placed on \d+ topics?\./).innerText()).replace(/\s+/g, ' ');
  expect(/unsure: check them$/.test(line) === !!(await dlg.getByRole('link', { name: 'check them' }).count()), `unsure line and link disagree: ${line}`);
  return line;
});
let reviewUrl = '';
await step('open it in the viewer', async () => {
  await p.getByRole('button', { name: 'Open the file' }).click();
  await p.locator('canvas').first().waitFor({ timeout: 20000 });
  expect(await p.getByText('Only on this device').count(), 'no device badge');
  reviewUrl = (await p.getByRole('link', { name: 'Check placements' }).first().getAttribute('href')) ?? '';
  expect(/\/review/.test(reviewUrl), `no check link in the viewer: ${reviewUrl}`);
});
await step('library lists it as only on this device', async () => {
  await go('/notes');
  expect(await p.getByText('Only on this device').count(), 'no badge in library');
  // The card asks for a look only when pages are unsure.
  const card = p.locator('li', { has: p.getByText('Only on this device') }).first();
  const link = card.getByRole('link', { name: /^Check / });
  if (!(await link.count())) return 'no unsure pages, no check link';
  const text = await link.innerText();
  expect(/^Check (page )?\d+/.test(text), `card link does not say which or how many pages: ${text}`);
  return text;
});

await step('notes: hide a file, the named toast takes it back, counts follow', async () => {
  await go('/notes');
  const sub = async () => (await p.getByText(/^\d+ files?, \d+ pages?/).first().innerText()).trim();
  const before = await sub();
  const card = p.locator('li', { has: p.getByRole('button', { name: /More actions for/ }) }).first();
  const title = (await card.getByRole('button', { name: /More actions for/ }).getAttribute('aria-label')).replace('More actions for ', '');
  await card.getByRole('button', { name: /More actions for/ }).click();
  await p.getByRole('menuitem', { name: /Hide from my Notes/ }).click();
  const toast = p.locator('.toast');
  await toast.getByText('Hidden', { exact: true }).waitFor();
  expect((await toast.innerText()).includes(title), `toast does not name "${title}"`);
  await p.waitForTimeout(300);
  expect((await sub()) !== before, `header count did not drop (${before})`);
  await toast.getByRole('button', { name: /Undo/ }).click();
  await p.waitForTimeout(300);
  expect((await sub()) === before, 'undo did not bring it back');
  return `${title}: ${before}`;
});
await step('notes on a phone: earlier semesters open by semester, and All goes back', async () => {
  await go('/notes');
  const strip = p.getByRole('group', { name: 'Browse by subject' });
  await strip.getByRole('button', { name: /^Earlier semesters/ }).click();
  await p.getByRole('dialog').getByRole('button', { name: /^Semester 4/ }).click();
  await p.waitForURL(/term=4/);
  await p.getByRole('status').filter({ hasText: /Semester 4: \d+ files?/ }).waitFor();
  await strip.getByRole('button', { name: 'All', exact: true }).click();
  expect(!/term=/.test(p.url()), 'All did not leave the earlier semester');
});
await step('notes on a phone: subject chip opens its modules, picking one narrows the list', async () => {
  await go('/notes');
  await p.getByRole('group', { name: 'Browse by subject' }).getByRole('button', { name: /^DAA/ }).click();
  const sheet = p.getByRole('dialog');
  await sheet.getByRole('button', { name: /^M3 / }).click();
  await p.waitForURL(/node=/);
  // The list says what it is narrowed to, and All takes it back.
  await p.getByRole('status').filter({ hasText: /M3: \d+ files?/ }).waitFor();
  const strip = p.getByRole('group', { name: 'Browse by subject' });
  await strip.getByRole('button', { name: 'All', exact: true }).click();
  await strip.getByRole('button', { name: 'All', exact: true, pressed: true }).waitFor();
  expect(!/node=/.test(p.url()), 'All did not clear the module');
  await p.getByRole('button', { name: /^Where:/ }).click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Your college' }).click();
  await p.waitForURL(/in=college/);
  // Back to the whole class list: the review steps start from the uploaded file's card.
  await go('/notes');
});

// ---------- Review and labels ----------
const checked = async () => (await p.locator('[aria-label$="pages checked"]').getAttribute('aria-label')) ?? '';
await step('review: confirm one page and fix a range', async () => {
  await go(`/notes/${/notes\/([^/?]+)\/review/.exec(reviewUrl)?.[1]}/review`);
  await p.waitForURL(/\/review/);
  expect((await p.getByRole('button', { name: 'All correct' }).count()) === 1, 'not exactly one All correct');
  expect(!(await p.getByRole('button', { name: /Mark every page/ }).count()), 'the old bulk button is back');
  const start = await checked();
  // Confident pages fold away; open them when there is nothing unsure to look at.
  if (!(await p.getByRole('button', { name: 'Looks right' }).count())) await p.getByRole('button', { name: /confidence, show$/ }).click();
  await p.getByRole('button', { name: 'Looks right' }).first().click();
  // The row says Checked for a beat, then leaves; the toast offers Undo.
  await p.locator('.toast').getByText(/^Checked p /).waitFor();
  await p.getByRole('button', { name: 'Fix', exact: true }).first().click();
  const sheet = p.getByRole('dialog');
  await sheet.getByRole('radiogroup', { name: 'Module' }).getByRole('radio').first().click();
  await sheet.getByRole('button', { name: 'Module only' }).click();
  await p.waitForTimeout(300);
  const end = await checked();
  expect(end !== start, `count did not move (${start})`);
  return `${start} -> ${end}`;
});
await step('download labels CSV', async () => {
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Download labels/ }).click()]);
  const path = join(OUT, 'labels.csv');
  await dl.saveAs(path);
  const lines = readFileSync(path, 'utf8').trim().split(/\r?\n/);
  expect(/file.*page_from.*page_to.*module.*topic/.test(lines[0]), `bad header: ${lines[0]}`);
  expect(lines.length > 1, 'no rows');
  return `${lines.length - 1} rows`;
});
await step('All correct checks every page in one tap', async () => {
  await p.getByRole('button', { name: 'All correct' }).click();
  await p.locator('.toast').getByText(/correct$/).waitFor();
  const [, done, total] = /(\d+) of (\d+)/.exec(await checked()) ?? [];
  expect(done && done === total, `not every page checked (${await checked()})`);
  expect(!(await p.getByRole('button', { name: 'All correct' }).count()), 'All correct still offered');
  return `${done} of ${total}`;
});
await step('review survives a reload', async () => {
  const before = await checked();
  await p.reload({ waitUntil: 'networkidle' });
  expect((await checked()) === before, 'lost review state');
});
await step('search counts say what they count (#13)', async () => {
  await go('/search?q=dijkstra');
  await p.getByText(/\d+ pages match/).first().waitFor();
  const t = await p.locator('body').innerText();
  expect(/\d+ more matching pages? in this file/.test(t), 'the "more" line does not say matching pages');
  expect(!/\d+ more pages? in this file/.test(t), 'a bare "more pages" line is back');
});
await step('search finds words inside the uploaded file', async () => {
  await go('/search?q=octets');
  await p.waitForTimeout(800);
  const t = await p.locator('body').innerText();
  expect(/octet/i.test(t), 'no hit');
});

// ---------- Legal flows ----------
await step('report a page from the viewer', async () => {
  await go('/notes/r-daa-greedy?page=6');
  await p.getByRole('button', { name: /More actions for/ }).click();
  await p.getByRole('menuitem', { name: /Report/ }).click();
  await p.waitForURL(/takedown/);
  // react-router 7 renders inside a transition, so the form can appear a moment after the URL changes.
  // A general report: an urgent one would hide this file, and later steps read it.
  const reason = p.getByRole('radio', { name: /Wrong or offensive/ });
  await reason.waitFor();
  await reason.check();
  const fields = p.locator('form textarea, form input[type=text], form input[type=email], form input:not([type])');
  for (let i = 0, n = await fields.count(); i < n; i++) {
    const f = fields.nth(i);
    if (!(await f.inputValue())) await f.fill(i === n - 1 ? 'reporter@example.com' : 'Copied from a paid textbook.');
  }
  const boxes = p.locator('form input[type=checkbox]');
  for (let i = 0, n = await boxes.count(); i < n; i++) await boxes.nth(i).check();
  await p.locator('form button[type=submit], form button:not([type=button])').last().click();
  await go('/takedown/log');
  expect(/Received/.test(await p.locator('body').innerText()), 'not in the log');
});
await step('an urgent report hides the named file at once, and its link says it was removed', async () => {
  await go('/takedown?file=r-ml-svm&title=SVM%20margin');
  await p.getByRole('radio', { name: /Pretending to be me/ }).check();
  await p.getByPlaceholder('Email or phone').fill('me@example.com');
  await p.getByLabel(/I am telling the truth/).check();
  await p.getByRole('button', { name: 'Send report' }).click();
  await p.getByText(/We hid that file while we check/).waitFor();
  await go('/notes/r-ml-svm');
  await p.getByText('This file was removed after a report').waitFor();
});
await step('the reader names who shared a file only for a classmate\'s own notes', async () => {
  await go('/notes/r-daa-greedy');
  // uploaderName(): a first name in the byline, and the header offers to message her.
  await p.getByText(/Shared by Fathima\b/).first().waitFor();
  await p.getByRole('button', { name: /^Message Fathima/ }).first().waitFor();
  await go('/notes/r-cn-m3');
  await p.getByText(/Shared by a classmate/).first().waitFor();
  expect(!/Meera/.test(await p.locator('body').innerText()), "a teacher's file names its uploader");
  expect(!(await p.getByRole('button', { name: /^Message / }).count()), "a teacher's file offers to message its uploader");
});
await step('reader: the Page/Width switch is in sight, and find jumps from match to match', async () => {
  await go('/notes/r-daa-greedy?page=1');
  await p.locator('canvas[role=img]').first().waitFor({ timeout: 20000 });
  // A phone gets one button named for the mode it switches to; a wide bar gets the two-way switch.
  const fit = p.getByRole('toolbar', { name: 'PDF controls' }).getByRole('button', { name: /^Fit (page|width)/ }).first();
  const before = await fit.getAttribute('aria-label');
  await fit.click();
  const after = await fit.getAttribute('aria-label');
  expect(before !== after, `fit switch did not switch (${before})`);
  expect(/Now fit/.test(after ?? ''), `fit switch does not say the mode now in use (${after})`);
  await p.getByRole('button', { name: 'Zoom in' }).click();
  expect(!/Now fit/.test((await fit.getAttribute('aria-label')) ?? ''), 'a zoom step left a fit mode selected');
  // Ctrl+F opens this file's find, not the browser's.
  await p.locator('body').click({ position: { x: 2, y: 2 } });
  await p.keyboard.press('Control+f');
  const box = p.getByRole('textbox', { name: 'Find in this PDF' });
  await box.waitFor({ timeout: 3000 });
  expect(await box.evaluate((el) => el === document.activeElement), 'find box not focused');
  await box.fill('dijkstra');
  const bar = p.getByRole('search', { name: 'Find in this PDF' });
  await bar.getByText(/1 of 10/).first().waitFor({ timeout: 8000 });
  await box.press('Enter');
  await bar.getByText(/2 of 10/).first().waitFor();
  await p.waitForURL(/page=4/);
  expect(/Page 4/.test(await bar.innerText()), 'no page and snippet for the match');
  await box.press('Shift+Enter');
  await p.waitForURL(/page=1\b/);
  await box.press('Escape');
  expect(!(await box.count()), 'Esc left find open');
  // The reader hands focus back on the next animation frame; a slow runner may not have painted it yet.
  await p.waitForFunction(() => document.activeElement?.getAttribute('data-reader') === 'find', null, { timeout: 3000 }).catch(() => {});
  expect(await p.getByRole('button', { name: 'Find in this PDF', exact: true }).evaluate((el) => el === document.activeElement), 'focus did not return to the find button');
  await p.evaluate(() => localStorage.removeItem('peerhall.reader.v1'));
});
await step('explain this page: the demo tutor draws step 1, Space finishes it, Next draws step 2, Esc closes', async () => {
  await go('/notes/r-daa-greedy?page=4');
  await p.locator('[data-page-slot="4"] canvas[role=img]').first().waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: 'Explain this page' }).click();
  const panel = p.getByRole('region', { name: 'Explain this page' });
  await panel.waitFor({ timeout: 5000 });
  await panel.locator('[data-explain-step="1"]').waitFor({ timeout: 8000 });
  expect(/one start vertex/.test(await panel.locator('[data-explain-caption]').innerText()), 'step 1 caption');
  const marks = (s) => p.locator(`[data-explain-overlay] [data-step="${s}"]`).count();
  expect((await marks(0)) >= 2, `step 1 drew ${await marks(0)} marks`);
  // The pen draws over a few seconds; Space finishes the drawing at once.
  await p.keyboard.press('Space');
  await p.waitForFunction(() => (document.querySelector('[data-explain-overlay] [data-mark="circle"] path')?.getAttribute('d') ?? '').length > 20, null, { timeout: 3000 });
  // Finish and Replay are one button: its label (and state) turns to Replay once the drawing is done.
  expect(await panel.locator('[data-explain="replay"][data-state="done"]').waitFor({ timeout: 1000 }).then(() => true, () => false), 'Space did not finish the drawing');
  expect((await panel.locator('[data-explain="replay"]').innerText()).trim() === 'Replay', 'the finished step does not offer Replay');
  // Step 1's note is on the notebook sheet.
  expect(await panel.locator('[data-explain-sheet] [data-block-step="1"]').count(), 'step 1 has no note on the sheet');
  // The ring around "Dijkstra" sits on the word: inside the page card, near its top.
  const ring = await p.locator('[data-explain-overlay] [data-mark="circle"] path').first().boundingBox();
  const slot = await p.locator('[data-page-slot="4"]').boundingBox();
  expect(ring && slot && ring.x > slot.x && ring.y > slot.y && ring.y < slot.y + slot.height * 0.2, 'ring is not on the title');
  await panel.getByRole('button', { name: 'Next' }).click();
  await panel.locator('[data-explain-step="2"]').waitFor({ timeout: 3000 });
  expect((await marks(1)) >= 1, 'step 2 drew nothing');
  expect((await marks(0)) >= 1, 'step 1 marks did not stay');
  // The sheet keeps every step: step 1's note is still there under step 2's.
  expect(await panel.locator('[data-explain-sheet] [data-block-step="1"]').count(), "step 1's note left the sheet after Next");
  await p.keyboard.press('Escape');
  await panel.waitFor({ state: 'detached', timeout: 3000 });
  expect(!(await p.locator('[data-explain-overlay]').count()), 'overlay left behind');
  // Beside the page (a laptop): the side panel folds away while it is open and comes back after; its Ask button
  // is hidden while the tutor's own Ask box is on screen; hovering a note lights up its words on the page.
  const size = p.viewportSize();
  await p.setViewportSize({ width: 1280, height: 800 });
  try {
    await p.locator('[data-reader-rail]').waitFor({ timeout: 3000 });
    await p.getByRole('button', { name: 'Explain this page' }).click();
    await panel.locator('[data-explain-step="1"]').waitFor({ timeout: 8000 });
    expect(!(await p.locator('[data-reader-rail]').count()), 'the side panel did not fold away');
    expect(!(await p.getByRole('button', { name: 'Ask about this page' }).count()), 'two Ask entry points while explaining');
    await p.keyboard.press('Space');
    await panel.locator('[data-explain="next"]').click();
    await panel.locator('[data-explain-step="2"]').waitFor({ timeout: 3000 });
    await panel.locator('[data-block-step="1"]').first().hover();
    await p.waitForFunction(() => document.querySelectorAll('[data-explain-halo] rect').length > 0, null, { timeout: 2000 }).catch(() => {});
    expect(await p.locator('[data-explain-halo] rect').count(), 'hovering a note lit nothing on the page');
    await p.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached', timeout: 3000 });
    await p.locator('[data-reader-rail]').waitFor({ timeout: 3000 });
    expect(await p.getByRole('button', { name: 'Ask about this page' }).count(), 'Ask about this page did not come back');
  } finally {
    if (size) await p.setViewportSize(size);
  }
});
await step('lasso: a loop round nothing asks nothing; the keyboard picks a line and asks; the ask box passes axe; Esc and focus', async () => {
  const size = p.viewportSize();
  await p.setViewportSize({ width: 1280, height: 800 });
  try {
    await go('/notes/r-daa-greedy?page=4');
    await p.locator('[data-page-slot="4"] canvas[role=img]').first().waitFor({ timeout: 20000 });
    await p.getByRole('button', { name: 'Ask about part of the page' }).click();
    const surface = p.getByRole('application', { name: 'Loop part of the page to ask about it' });
    await surface.waitFor({ timeout: 5000 });
    // A loop round the empty paper beside the second graph: a gentle note, no tutor.
    await p.locator('[data-reader-viewport]').evaluate((vp) => vp.scrollBy({ top: 300 }));
    const s2 = await p.locator('[data-page-slot="4"]').boundingBox();
    const cx = s2.x + s2.width * 0.78;
    const cy = s2.y + s2.height * 0.72;
    await p.mouse.move(cx + 60, cy);
    await p.mouse.down();
    for (let i = 1; i <= 40; i++) await p.mouse.move(cx + 60 * Math.cos(i / 6), cy + 50 * Math.sin(i / 6));
    await p.mouse.up();
    await p.locator('[data-lasso-note]').waitFor({ timeout: 3000 });
    expect(!(await p.locator('[data-lasso-ask]').count()), 'an empty loop opened the ask box');
    expect(!(await p.locator('[data-explain-panel]').count()), 'an empty loop started the tutor');
    // The keyboard: walk to the relaxation line, Enter asks about it.
    await surface.focus();
    let found = false;
    for (let i = 0; i < 25 && !found; i++) {
      await p.keyboard.press('ArrowDown');
      found = /if dist\[u\]/.test(await p.locator('[data-lasso-say]').innerText().catch(() => ''));
    }
    expect(found, 'the arrow keys never reached the relaxation line');
    await p.keyboard.press('Enter');
    const dialog = p.getByRole('dialog', { name: 'Ask about this part' });
    await dialog.waitFor({ timeout: 3000 });
    expect(/if dist\[u\] \+ w\(u, v\)/.test(await dialog.innerText()), 'the ask box does not quote the line');
    // The ask box moves focus to its first suggestion on the next frame: wait for it, do not race it.
    const focused = await p.waitForFunction(() => document.activeElement?.textContent === 'Explain this', null, { timeout: 2000 }).then(() => true, () => false);
    expect(focused, 'focus did not move into the ask box');
    // axe on the ask box (skipped where axe-core is not installed).
    const axePath = new URL('../node_modules/axe-core/axe.min.js', import.meta.url);
    let axeNote = 'axe skipped';
    try {
      // Evaluated, not a script tag: the built site's CSP (rightly) blocks inline scripts.
      await p.evaluate(readFileSync(axePath, 'utf8'));
      const v = await p.evaluate(async () => {
        const r = await window.axe.run(document.querySelector('[data-lasso-ask]'), { preload: false, runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } });
        return r.violations.map((x) => `${x.id}: ${x.nodes.length}`);
      });
      expect(!v.length, `axe: ${v.join(', ')}`);
      axeNote = 'axe clean';
    } catch (e) {
      if (String(e.message).startsWith('axe:')) throw e;
    }
    // Esc closes the ask box and gives the keyboard back to the lasso; a second Esc ends the lasso.
    await p.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached', timeout: 2000 });
    await p.waitForFunction(() => document.activeElement?.getAttribute('role') === 'application', null, { timeout: 2000 });
    await p.keyboard.press('Enter');
    await dialog.waitFor({ timeout: 3000 });
    await dialog.getByRole('button', { name: 'Why?' }).click();
    const panel = p.getByRole('region', { name: 'Explain this page' });
    await panel.locator('[data-explain-step="1"]').waitFor({ timeout: 8000 });
    expect(/You asked Why\?/.test(await panel.locator('[data-explain-answer]').innerText()), 'the answer does not say what was asked');
    expect(await p.locator('[data-lasso-ink] path[d^="M"]').count(), 'the loop did not stay drawn');
    await p.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached', timeout: 3000 });
    await p.waitForFunction(() => document.activeElement?.getAttribute('data-reader') === 'lasso', null, { timeout: 3000 });
    return axeNote;
  } finally {
    if (size) await p.setViewportSize(size);
  }
});
await step('Me: My reports, a correction and the grievance officer; the footer has no takedown log', async () => {
  await go('/me');
  expect(!(await p.getByRole('link', { name: 'Takedown log' }).count()), 'the takedown log is still in the footer');
  await p.getByTestId('me-rows').getByRole('link', { name: /^Account and data/ }).click();
  await p.waitForURL(/\/me\/account$/);
  await p.locator('#main').getByRole('link', { name: 'Something about me is wrong' }).waitFor();
  await go('/me/help');
  const rights = p.getByTestId('me-help');
  await rights.waitFor();
  // One grievance constant: "being appointed" until named, never the [to be added] placeholder.
  expect(/being appointed/i.test(await rights.getByTestId('grievance-contact').innerText()), 'grievance officer not shown as being appointed');
  expect(!/to be added/.test(await rights.innerText()), 'grievance placeholder shown on Me');
  await rights.getByRole('link', { name: 'My reports' }).click();
  await p.getByRole('heading', { name: 'My reports' }).waitFor();
});
await step('copyright report on an uploaded file: 36-hour hide, uphold, objection, re-upload refused', async () => {
  const id = /notes\/([^/?]+)\/review/.exec(reviewUrl)?.[1];
  expect(id, `no local file id in ${reviewUrl}`);
  await go(`/takedown?file=${id}&title=E2E%20copyright%20file`);
  await p.getByRole('radio', { name: /Copyright/ }).check();
  await p.getByPlaceholder('Email or phone').fill('owner@example.com');
  await p.getByLabel(/I am telling the truth/).check();
  await p.getByRole('button', { name: 'Send report' }).click();
  await p.getByText(/due to be hidden within 36 hours/).waitFor();
  await go('/takedown/log');
  const row = p.locator('li', { hasText: 'E2E copyright file' });
  await row.getByText('Hide the file by').waitFor();
  await row.getByRole('button', { name: 'Demo: hide the file' }).click();
  await row.getByText(/hidden /).waitFor();
  await row.getByRole('button', { name: 'Demo: uphold it' }).click();
  const removed = p.locator('li', { hasText: /Removed .* after a copyright report/ });
  await removed.waitFor();
  await removed.getByRole('textbox').fill('I wrote these notes myself in class.');
  await removed.getByRole('button', { name: 'Object' }).click();
  // The row's words change once the objection is in, so look for them on the page, not inside the old match.
  await p.getByText(/Objection sent|You objected on/).first().waitFor();
  // The same bytes again: refused before any reading.
  await go('/notes');
  await p.getByRole('button', { name: /Add a file|Share a file/ }).first().click();
  await p.locator('input[type=file]').setInputFiles(PDF.pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  await p.getByRole('radiogroup', { name: 'Subject' }).getByRole('radio', { name: /CN/ }).first().click();
  await p.locator('button[form=share-form][type=submit]').click();
  await p.getByRole('alert').filter({ hasText: /removed after a complaint/ }).waitFor({ timeout: 15000 });
  await p.keyboard.press('Escape');
});
await step('me: one row per screen, back works, old anchors land, danger delete, demo download gives a receipt', async () => {
  await go('/me');
  const rows = await p.getByTestId('me-rows').getByRole('link').evaluateAll((els) => els.map((e) => new URL(e.href).pathname.replace(/^.*\/me/, '/me')));
  expect(rows.join(',') === '/me/people,/me/settings,/me/help,/me/account', `rows: ${rows}`);
  expect(!(await p.getByRole('link', { name: /^Moderation/ }).count()), 'moderation row shown to a non-admin');
  await p.getByTestId('me-rows').getByRole('link', { name: /^Account/ }).click();
  await p.waitForURL(/\/me\/account$/);
  expect(await p.getByRole('button', { name: 'Delete account' }).evaluate((el) => el.classList.contains('btn-danger')), 'delete is not danger');
  await p.goBack();
  await p.getByTestId('me-rows').waitFor();
  // A link to the old long page still lands on the right screen.
  await go('/today');
  await go('/me#settings');
  await p.waitForURL(/\/me\/settings$/);
  // "Your data" folded into Account and data: the old link lands there.
  await go('/me/data');
  await p.waitForURL(/\/me\/account$/);
  const dl = p.waitForEvent('download');
  await p.getByRole('button', { name: 'Download', exact: true }).click();
  expect((await dl).suggestedFilename() === 'peerhall-my-data.json', 'file not named');
  await p.getByRole('status').filter({ hasText: 'Saved peerhall-my-data.json' }).waitFor();
});
await step('help: ?about=account preselects, sending shows a reference', async () => {
  await go('/help?about=account');
  expect(await p.getByRole('radio', { name: 'My account or sign-in' }).isChecked(), 'about=account not preselected');
  expect(!(await p.getByText(/to be added/).count()), 'placeholder shown');
  await p.getByTestId('grievance-contact').getByText(/being appointed/i).waitFor();
  // The short-text hint waits for a blur, so nobody is told off mid-word.
  expect(!(await p.getByText('A few words more, please.').count()), 'hint shown before typing');
  await p.getByLabel('What happened?').focus();
  await p.keyboard.press('Tab');
  await p.getByText('A few words more, please.').waitFor();
  await p.getByLabel('What happened?').fill('The download button did nothing on my phone.');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByText(/^PH-[0-9A-Z]{8}$/).waitFor();
});
await step('delete account clears everything', async () => {
  await go('/me/account');
  await p.getByRole('button', { name: 'Delete account' }).click();
  expect(await p.getByRole('dialog').getByRole('button', { name: 'Keep my account' }).evaluate((el) => el === document.activeElement), 'safe choice not focused');
  await p.getByRole('dialog').getByRole('button', { name: /Delete/i }).last().click();
  await p.getByRole('heading', { name: 'Your account is deleted' }).waitFor({ timeout: 8000 });
  await p.getByRole('button', { name: 'Back to the start' }).click();
  await p.waitForLoadState('networkidle');
  await signUp();
  await go('/notes');
  expect(!(await p.getByText('Only on this device').count()), 'uploaded file survived');
});

// ---------- States: not found, empty, gallery ----------
await step('bad file link shows not-found with a way back', async () => {
  await go('/notes/no-such-file');
  const nf = p.locator('[data-state="not-found"]');
  await nf.waitFor({ timeout: 10000 });
  expect(/cannot find|not on this device|removed/i.test(await nf.innerText()), 'no plain not-found words');
  await nf.getByRole('link', { name: 'Back to notes' }).click();
  await p.waitForURL(/\/notes$/);
});
await step('bad subject link shows not-found, not a silent redirect', async () => {
  await go('/classroom/no-such-subject');
  await p.locator('[data-state="not-found"]').waitFor({ timeout: 10000 });
  expect(/\/classroom\/no-such-subject/.test(p.url()), 'redirected away');
});
await step('search with no results shows the empty state', async () => {
  await go('/search?q=zzqxjvk');
  const empty = p.locator('[data-state="empty"]');
  await empty.waitFor({ timeout: 10000 });
  expect(/Nothing matches/.test(await empty.innerText()), 'no plain empty words');
  expect(await empty.getByRole('button').count(), 'no action');
});
await step('/dev/states renders every state', async () => {
  await go('/dev/states');
  await p.getByRole('heading', { name: 'States' }).waitFor();
  const kinds = await p.locator('[data-state]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-state')))]);
  for (const k of ['loading', 'progress', 'empty', 'offline', 'error', 'not-found', 'not-allowed', 'storage-full']) expect(kinds.includes(k), `missing ${k}`);
  const w = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(w <= 1, `page scrolls sideways by ${w}px`);
  return `${await p.locator('[data-state-id]').count()} cards`;
});
await step('/dev/errors lists the crash reports kept on this device', async () => {
  await go('/dev/errors');
  await p.getByRole('heading', { name: 'Crash reports on this device' }).waitFor();
  expect(await p.getByText('Demo mode: reports stay in this browser and are never sent.').count(), 'demo note missing');
});
await step('/mod console: open, allow one, remove one, each logged out of the queue', async () => {
  await go('/mod');
  await p.getByRole('heading', { name: 'Moderation' }).waitFor({ timeout: 10000 });
  // CSS, not roles: on a phone the list is hidden while a case is open, and role queries skip hidden nodes.
  const rows = p.locator('ul[aria-label="Cases"] > li > button');
  const before = await rows.count();
  expect(before >= 6, `only ${before} seed cases`);
  expect(/Overdue/.test(await rows.first().innerText()), 'the overdue takedown is not first');
  // Allow: pick the held message, click Allow.
  await rows.filter({ hasText: 'borderline' }).first().click();
  await p.getByRole('article').getByText('canteen').waitFor({ timeout: 5000 });
  await p.getByRole('button', { name: /^Allow/ }).click();
  await p.getByRole('status').filter({ hasText: 'Allowed.' }).waitFor();
  expect((await rows.count()) === before - 1, 'allowed case still listed');
  // Remove: keyboard, with the confirm step.
  await rows.filter({ hasText: 'Free coaching' }).first().click();
  await p.getByRole('article').getByText('Guaranteed marks').waitFor({ timeout: 5000 });
  await p.keyboard.press('r');
  await p.getByRole('group', { name: 'Confirm' }).waitFor();
  expect((await rows.count()) === before - 1, 'removed before confirming');
  await p.keyboard.press('Enter');
  await p.getByRole('status').filter({ hasText: 'Removed.' }).waitFor();
  expect((await rows.count()) === before - 2, 'removed case still listed');
  const w = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(w <= 1, `page scrolls sideways by ${w}px`);
  return `${before} -> ${before - 2} cases`;
});
await step('going offline shows the bar, coming back clears it', async () => {
  await go('/today');
  await ctx.setOffline(true);
  await p.evaluate(() => window.dispatchEvent(new Event('offline')));
  await p.locator('[data-state="offline-banner"]').waitFor({ timeout: 5000 });
  expect(/Notes on this device still open/.test(await p.locator('[data-state="offline-banner"]').innerText()), 'offline bar does not say notes still open');
  await ctx.setOffline(false);
  await p.evaluate(() => window.dispatchEvent(new Event('online')));
  await p.locator('[data-state="offline-banner"]').waitFor({ state: 'detached', timeout: 5000 });
});


// ---------- Start your class (a student with no invite) ----------
const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
const q = await ctx2.newPage();
q.on('pageerror', (e) => errors.push(e.message));
q.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(m.text()));
let madeLink = '';
/** Email sign-in on the page `q`, then the name. Leaves it on whatever comes next. */
async function signUpQ(name) {
  await q.getByRole('button', { name: 'Use email' }).first().click();
  if (await q.getByRole('dialog').count()) {
    await q.getByLabel('I am 18 or older.').check();
    await q.getByLabel(/I accept the terms/).check();
    await q.getByRole('button', { name: 'Accept and continue' }).click();
  }
  await q.locator('#ec-email').fill(`${name.toLowerCase().replace(/\W+/g, '')}@example.com`);
  await q.getByRole('button', { name: 'Send the code' }).click();
  await q.getByLabel('6-digit code').fill('123456');
  await q.locator('#nm').fill(name);
  await q.getByRole('button', { name: 'Continue' }).click();
}
/** Pick from a searchable list: type, press the matching row. */
async function pickQ(search, rowName) {
  await q.locator('#sc-search').fill(search);
  await q.getByRole('button', { name: rowName }).first().click();
}
/** College first: the combobox lists colleges under the box; the university comes from the pick. */
async function pickCollegeQ(search, rowName) {
  await q.getByRole('combobox').fill(search);
  await q.getByRole('option', { name: rowName }).first().click();
}
async function startToDivision(division, stageLabel = 'Semester 3', progQuery = 'Computer', college = ['muthoot', /Muthoot/]) {
  await pickCollegeQ(college[0], college[1]);
  await pickQ(progQuery, /Computer Science/);
  await q.getByRole('button', { name: stageLabel, exact: true }).click();
  await q.locator('#sc-div').fill(division);
  await q.getByRole('button', { name: 'Continue' }).click();
}
await step('start a class: no code, pick KTU, MITS (unconfirmed), CSE, Semester 3, div; lands on Today with the invite card', async () => {
  await q.goto(BASE + '/', { waitUntil: 'networkidle' });
  await signUpQ('Asha First');
  await q.getByRole('button', { name: 'Not mine' }).click();
  await q.getByRole('button', { name: "I don't have a code" }).click();
  await q.getByRole('button', { name: 'Start your class' }).click();
  // College first: a labelled box with a hint, no university question, step 1 of 5
  const box = q.getByRole('combobox', { name: /search for your college/i });
  await box.waitFor();
  expect(/MITS/.test((await box.getAttribute('placeholder')) ?? ''), 'college box has no hint');
  expect(/step 1 of 5/i.test(await q.getByTestId('start-step').innerText()), 'step count is not 1 of 5');
  await box.fill('muthoot');
  const mits = await q.getByRole('option', { name: /Muthoot/ }).first().innerText();
  expect(/Not confirmed yet/.test(mits) && /KTU/.test(mits), `MITS row: ${mits}`);
  await q.getByRole('option', { name: /Muthoot/ }).first().click();
  await pickQ('Computer', /Computer Science/);
  await q.getByRole('button', { name: 'Semester 3', exact: true }).click();
  await q.locator('#sc-div').fill('div a');
  expect(await q.getByText('Saved as A').count(), 'division not normalised on screen');
  await q.getByRole('button', { name: 'Continue' }).click();
  await q.getByRole('heading', { name: 'Start this class?' }).waitFor();
  const main = await q.locator('main').innerText();
  expect(/dates written like/i.test(main) && !/Asia\//.test(main), 'region line missing or shows the IANA id');
  await q.getByRole('button', { name: 'Start my class' }).click();
  await q.getByRole('heading', { name: 'Today', exact: true }).waitFor({ timeout: 8000 });
  await q.getByTestId('new-class-card').waitFor();
  madeLink = (await q.getByTestId('invite-link').innerText()).trim();
  expect(/\/j\/[0-9a-f]{10}$/.test(madeLink), `link: ${madeLink}`);
  expect(await q.getByRole('heading', { name: 'You are the first one here' }).count(), 'no first-one guidance');
  const wa = await q.getByRole('link', { name: 'Share on WhatsApp' }).getAttribute('href');
  expect(wa.startsWith('https://wa.me/?text=') && decodeURIComponent(wa).includes(madeLink), 'WhatsApp text lacks the link');
  expect(!(await q.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'sideways scroll');
  return madeLink;
});
await step('start a class: the second student joins with that link', async () => {
  await q.evaluate(() => { localStorage.removeItem('peerhall-demo-session'); localStorage.removeItem('peerhall-was-signed-in'); });
  await q.goto(madeLink, { waitUntil: 'networkidle' });
  const card = await q.getByTestId('class-card').innerText();
  expect(/Muthoot/.test(card) && /Semester 3/.test(card) && /Division A/.test(card), `card: ${card.replace(/\s+/g, ' ')}`);
  await q.getByRole('button', { name: 'Join this class' }).click();
  await signUpQ('Ben Second');
  await q.getByRole('heading', { name: 'Today', exact: true }).waitFor({ timeout: 8000 });
});
await step('start a class: an existing class says so, shows nothing about it, and offers to ask', async () => {
  await q.evaluate(() => { localStorage.removeItem('peerhall-demo-session'); localStorage.removeItem('peerhall-was-signed-in'); });
  await q.goto(BASE + '/', { waitUntil: 'networkidle' });
  await signUpQ('Cara Third');
  await q.getByRole('button', { name: 'Not mine' }).click();
  await q.getByRole('button', { name: "I don't have a code" }).click();
  await q.getByRole('button', { name: 'Start your class' }).click();
  await startToDivision('b', 'Semester 5', 'Computer', ['periyar', /Periyar/]);
  await q.getByRole('heading', { name: 'Your class may already be on Peerhall' }).waitFor();
  const text = await q.locator('main').innerText();
  expect(!/DEMO1234|58 people|members/i.test(text), 'the page reveals the class');
  expect(/Ask a classmate for the invite link/.test(text), 'no ask-a-classmate line');
  await q.getByRole('button', { name: 'Ask to join' }).click();
  await q.getByRole('heading', { name: 'Asked your class' }).waitFor();
});
await ctx2.close();

await step('the app fonts load', async () => {
  const ok = await p.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px Manrope'); });
  expect(ok, 'Manrope did not load');
});
await step('no console or page errors', async () => {
  expect(errors.length === 0, errors.slice(0, 3).join(' | '));
});

await browser.close();
console.log(failed ? `\n${failed} step(s) failed. Screenshots in ${OUT}` : '\nAll steps passed.');
process.exit(failed ? 1 : 0);
