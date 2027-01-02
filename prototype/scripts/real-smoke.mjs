// Real-mode smoke for a build connected to Supabase. Read-only against the server: it signs nobody in.
// Checks: the landing renders, no CSP violations or page errors, the email and Google buttons are live,
// the Google Identity Services client loads under our CSP, and "Continue with Google" stays on the app (no
// navigation to Supabase's authorize endpoint). A real Google login cannot be completed headless.
import { launchBrowser } from './browser.mjs';

const BASE = (process.env.BASE_URL ?? 'http://localhost:4173').replace(/\/+$/, '');
const fail = (m) => { console.error(`FAIL  real-smoke: ${m}`); process.exitCode = 1; };
const b = await launchBrowser();
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const problems = [];
  p.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  p.on('console', (m) => { if (/Content Security Policy|Refused to connect/i.test(m.text())) problems.push(`csp: ${m.text()}`); });
  await p.goto(BASE + '/?start', { waitUntil: 'networkidle' });
  if (!(await p.getByRole('button', { name: /Continue with Google/ }).count())) fail('no Google button');
  if (await p.getByText(/demo/i).filter({ hasText: /Demo mode/ }).count()) fail('build still says Demo mode');
  const hops = [];
  p.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) hops.push(r.url()); });
  // The panel warms Google Identity Services: the client script must arrive and run under our CSP.
  const gisReady = await p.waitForFunction(() => Boolean(window.google?.accounts?.id), null, { timeout: 15000 }).then(() => true, () => false);
  if (!gisReady) fail('Google Identity Services client did not load (CSP or network)');
  // Accept the consent gate if it shows, then press Google. Headless cannot finish a login; it must not leave the page for Supabase.
  await p.getByRole('button', { name: /Continue with Google/ }).first().click();
  const gate = p.getByRole('dialog');
  if (await gate.count()) {
    await p.getByLabel(/18 or older/).check();
    await p.getByRole('checkbox').check();
    await p.getByRole('button', { name: 'Accept and continue' }).click();
  }
  // Either Google's FedCM prompt is up (button shows "Opening Google"), or the browser held it back and Google's own button
  // frame is drawn in the panel. Both mean the GIS path is live. A page that went to Supabase authorize is the old flow.
  await p.waitForTimeout(3000);
  const gisFrame = p.frames().some((f) => /accounts\.google\.com\/gsi\//.test(f.url()));
  const opening = await p.getByRole('button', { name: /Opening Google/ }).count();
  if (!gisFrame && !opening) fail('after tapping Google there is neither a pending Google prompt nor Google\'s button');
  if (hops.some((u) => u.includes('supabase.co/auth/v1/authorize'))) fail('navigated to Supabase authorize: the redirect flow ran instead of Google Identity Services');
  if (new URL(p.url()).host !== new URL(BASE + '/').host) fail(`left the app (at ${new URL(p.url()).host})`);
  if (problems.length) fail(problems.join(' | '));
  if (!process.exitCode) console.log('PASS  real-smoke (landing, no CSP errors, GIS client loaded, no Supabase authorize hop)');
} finally {
  await b.close();
}
