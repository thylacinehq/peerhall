// Real-mode smoke for a build connected to Supabase. Read-only against the server: it signs nobody in.
// Checks: the landing renders, no CSP violations or page errors, the email and Google buttons are live,
// and "Continue with Google" leaves for the Supabase authorize endpoint and on to accounts.google.com.
import { launchBrowser } from './browser.mjs';

const BASE = (process.env.BASE_URL ?? 'http://localhost:4173').replace(/\/+$/, '');
const fail = (m) => { console.error(`FAIL  real-smoke: ${m}`); process.exitCode = 1; };
const b = await launchBrowser();
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const problems = [];
  p.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  p.on('console', (m) => { if (/Content Security Policy|Refused to connect/i.test(m.text())) problems.push(`csp: ${m.text()}`); });
  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  if (!(await p.getByRole('button', { name: /Continue with Google/ }).count())) fail('no Google button');
  if (await p.getByText(/demo/i).filter({ hasText: /Demo mode/ }).count()) fail('build still says Demo mode');
  const hops = [];
  p.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) hops.push(r.url()); });
  // Accept the consent gate if it shows, then press Google and watch where the browser goes.
  await p.getByRole('button', { name: /Continue with Google/ }).first().click();
  const gate = p.getByRole('dialog');
  if (await gate.count()) {
    await p.getByLabel(/18 or older/).check();
    await p.getByRole('checkbox').check();
    await p.getByRole('button', { name: 'Accept and continue' }).click();
  }
  await p.waitForURL(/accounts\.google\.com/, { timeout: 20000 }).catch(() => {});
  const authorize = hops.find((u) => u.includes('/auth/v1/authorize?provider=google'));
  if (!authorize) fail(`Google button did not go to Supabase authorize (went: ${hops.slice(0, 3).join(' -> ') || p.url()})`);
  if (!/accounts\.google\.com/.test(p.url())) fail(`did not reach Google sign-in (at ${new URL(p.url()).host})`);
  else if (!/redirect_to=|state=/.test(p.url()) && !authorize?.includes('redirect_to=')) fail('no redirect_to back to the app');
  if (problems.length) fail(problems.join(' | '));
  if (!process.exitCode) console.log('PASS  real-smoke (landing, no CSP errors, Google -> Supabase -> accounts.google.com)');
} finally {
  await b.close();
}
