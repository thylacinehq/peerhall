// Deploy the Cloudflare Pages build. Founder steps (once):
//   1. In the company Cloudflare account, create a Pages project named `peerhall` (Direct Upload, no Git).
//   2. Create an API token with Account > Cloudflare Pages > Edit. Note the Account ID.
//   3. Add two GitHub repo secrets: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
//   4. Push to main (CI deploys), or run `npm run deploy:cf` here with both set in the environment.
//
// What it does: builds the demo with CF=1 into dist-cf, checks _headers, runs the e2e click-through on it.
// If VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set (public values: the publishable key is meant for
// browsers, row-level security guards the data), it rebuilds connected to the real server, checks headers
// again and runs a real-mode smoke (scripts/real-smoke.mjs), then `wrangler pages deploy` if both
// Cloudflare variables are set.
// Without them it stops after the checks and prints what it would run. It never prints the secrets.
// Run from prototype/: `wrangler pages deploy` picks up ./functions (the /j/:code invite-preview Function) from here.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';

const WRANGLER = 'wrangler@4.173.1';
const root = resolve(import.meta.dirname, '..');
const run = (cmd, env = {}) => spawnSync(cmd, { cwd: root, shell: true, stdio: 'inherit', env: { ...process.env, ...env } });
const must = (r, what) => { if (r.status !== 0) { console.error(`\nFAIL  ${what}`); process.exit(1); } };

const DEMO = { CF: '1', VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', VITE_LANDING_FIRST: '' };
must(run('npx vite build', DEMO), 'Cloudflare build (demo)');
must(run('node scripts/check-cf-headers.mjs dist-cf'), 'headers check');

const port = await new Promise((res, rej) => {
  const s = createServer();
  s.once('error', rej);
  s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); });
});
const server = spawn(`npx vite preview --outDir dist-cf --port ${port} --strictPort`, {
  cwd: root, shell: true, env: { ...process.env, ...DEMO }, detached: process.platform !== 'win32',
});
const base = `http://localhost:${port}`;
let up = false;
for (let i = 0; i < 60 && !up; i++) {
  up = await fetch(`${base}/`).then((x) => x.ok, () => false);
  if (!up) await new Promise((res) => setTimeout(res, 500));
}
let e2e = { status: 1 };
if (up) e2e = run(`node scripts/e2e.mjs "${process.env.E2E_OUT ?? join(tmpdir(), `peerhall-cf-e2e-${process.pid}`)}"`, { BASE_URL: base });
// Stop only the preview server started here.
if (process.platform === 'win32') spawnSync(`taskkill /pid ${server.pid} /T /F`, { shell: true });
else { try { process.kill(-server.pid); } catch { server.kill(); } }
must(e2e, up ? 'e2e on the Cloudflare build' : 'preview server did not start');

const REAL = !!(process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_ANON_KEY);
if (REAL) {
  must(run('npx vite build', { CF: '1' }), 'Cloudflare build (real server)');
  must(run('node scripts/check-cf-headers.mjs dist-cf'), 'headers check (real)');
  const rs = spawn(`npx vite preview --outDir dist-cf --port ${port} --strictPort`, {
    cwd: root, shell: true, env: { ...process.env, CF: '1' }, detached: process.platform !== 'win32',
  });
  let ok = false;
  for (let i = 0; i < 60 && !ok; i++) {
    ok = await fetch(`${base}/`).then((x) => x.ok, () => false);
    if (!ok) await new Promise((res) => setTimeout(res, 500));
  }
  const smoke = ok ? run('node scripts/real-smoke.mjs', { BASE_URL: base }) : { status: 1 };
  if (process.platform === 'win32') spawnSync(`taskkill /pid ${rs.pid} /T /F`, { shell: true });
  else { try { process.kill(-rs.pid); } catch { rs.kill(); } }
  must(smoke, ok ? 'real-mode smoke' : 'preview server did not start (real)');
} else {
  console.log('\nVITE_SUPABASE_* not set: deploying the demo build.');
}

const cmd = `npx ${WRANGLER} pages deploy dist-cf --project-name peerhall --branch main`;
if (process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID) {
  // The invite-link Function (functions/j/[code].ts) reads the publishable key at run time to fill WhatsApp and
  // Telegram previews. Wrangler bundles ./functions on deploy. Set the variables first so this deploy picks them up.
  // A failure here only means generic invite cards, so it warns and goes on.
  if (REAL) {
    const dir = mkdtempSync(join(tmpdir(), 'peerhall-fn-vars-'));
    const file = join(dir, 'vars.json');
    writeFileSync(file, JSON.stringify({ SUPABASE_URL: process.env.VITE_SUPABASE_URL, SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY }), { mode: 0o600 });
    const v = run(`npx ${WRANGLER} pages secret bulk "${file}" --project-name peerhall`);
    rmSync(file, { force: true });
    try { rmdirSync(dir); } catch { /* empty temp folder; the OS clears it */ }
    if (v.status !== 0) console.warn('\nWARN  could not set the invite Function variables; invite links will show the generic card.');
  }
  console.log(`\nDeploying: ${cmd}`);
  must(run(cmd), 'wrangler deploy');
} else {
  console.log(`\nChecks passed. CLOUDFLARE_API_TOKEN and/or CLOUDFLARE_ACCOUNT_ID not set, so nothing was deployed.\nWould run: ${cmd}`);
}
