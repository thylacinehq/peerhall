// Deploy the Cloudflare Pages build. Founder steps (once):
//   1. In the company Cloudflare account, create a Pages project named `peerhall` (Direct Upload, no Git).
//   2. Create an API token with Account > Cloudflare Pages > Edit. Note the Account ID.
//   3. Add two GitHub repo secrets: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
//   4. Push to main (CI deploys), or run `npm run deploy:cf` here with both set in the environment.
//
// What it does: builds with CF=1 into dist-cf, checks _headers against the build, runs the e2e click-through
// on `vite preview` of that build, then `wrangler pages deploy` only if both variables are set.
// Without them it stops after the checks and prints what it would run. It never prints the secrets.
import { spawn, spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';

const WRANGLER = 'wrangler@4.173.1';
const root = resolve(import.meta.dirname, '..');
const run = (cmd, env = {}) => spawnSync(cmd, { cwd: root, shell: true, stdio: 'inherit', env: { ...process.env, ...env } });
const must = (r, what) => { if (r.status !== 0) { console.error(`\nFAIL  ${what}`); process.exit(1); } };

must(run('npx vite build', { CF: '1' }), 'Cloudflare build');
must(run('node scripts/check-cf-headers.mjs dist-cf'), 'headers check');

const port = await new Promise((res, rej) => {
  const s = createServer();
  s.once('error', rej);
  s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); });
});
const server = spawn(`npx vite preview --outDir dist-cf --port ${port} --strictPort`, {
  cwd: root, shell: true, env: { ...process.env, CF: '1' }, detached: process.platform !== 'win32',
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

const cmd = `npx ${WRANGLER} pages deploy dist-cf --project-name peerhall --branch main`;
if (process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID) {
  console.log(`\nDeploying: ${cmd}`);
  must(run(cmd), 'wrangler deploy');
} else {
  console.log(`\nChecks passed. CLOUDFLARE_API_TOKEN and/or CLOUDFLARE_ACCOUNT_ID not set, so nothing was deployed.\nWould run: ${cmd}`);
}
