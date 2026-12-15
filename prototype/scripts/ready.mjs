// MVP readiness gate: the checks a machine can make. Run before every push with `npm run ready`.
// The checks a person has to make are in docs/READINESS.md. A push needs both.
//
// 1. types     tsc passes
// 2. tests     vitest passes
// 3. build     the Pages build succeeds
// 3b. cf-headers  the Cloudflare build's _headers CSP covers every origin the bundle names
// 4. budget    first-load JS and CSS stay under the gzip budget below
// 4b. private-glyphs  the founder's recorded hand (hand-glyphs.json) is not in the build; the EMS Tech pen font is in it
// 5. e2e       the click-through passes against the built site, phone width, no errors
//              (uses CHROME, else the Windows Playwright download, else Playwright's own Chromium; see scripts/browser.mjs)
// 5b. layout   every route x 12 viewports (320 phone to 4K TV, plus 200% zoom): no sideways scroll, dialogs and
//              backdrops inside the screen, no fixed overlay broken by a transformed ancestor, no cut text
//
// Exit code 1 if any check fails.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';

// Lower these when the app gets lighter; never raise them without saying why in the CHANGELOG.
const BUDGET = { firstLoadJsKB: 125, cssKB: 15 };
// A free port and private folders per run: parallel runs from several worktrees used to share
// port 5197 and one build folder, so one run tested another run's build.
const PORT = await new Promise((res, rej) => {
  const s = createServer();
  s.once('error', rej);
  s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); });
});

const root = resolve(import.meta.dirname, '..');
const out = join(tmpdir(), `peerhall-ready-build-${process.pid}`);
const results = [];
const run = (cmd, env = {}) =>
  spawnSync(cmd, { cwd: root, shell: true, encoding: 'utf8', env: { ...process.env, ...env } });
const record = (name, ok, note = '') => {
  results.push({ name, ok, note });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};
const tail = (r) => `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-6).join('\n');

let r = run('npx tsc --noEmit -p .');
record('types', r.status === 0, r.status === 0 ? '' : tail(r));

r = run('npx vitest run');
const tests = /Tests\s+.*?(\d+) passed/.exec(r.stdout.replace(/\x1b\[[0-9;]*m/g, ''))?.[1];
record('tests', r.status === 0, r.status === 0 ? `${tests} passed` : tail(r));

r = run(`npx vite build --outDir "${out}" --emptyOutDir`, { PAGES: '1' });
const built = r.status === 0;
record('build', built, built ? '' : tail(r));

// The Cloudflare build is checked here too: its _headers CSP must allow every origin the bundle names.
{
  const cfOut = join(tmpdir(), `peerhall-ready-cf-${process.pid}`);
  const cf = run(`npx vite build --outDir "${cfOut}" --emptyOutDir`, { CF: '1' });
  const chk = cf.status === 0 ? run(`node scripts/check-cf-headers.mjs "${cfOut}"`) : cf;
  record('cf-headers', chk.status === 0, chk.status === 0 ? '' : tail(chk));
}

if (built) {
  // First load = the entry script, everything it preloads, and the CSS linked from index.html.
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="\/peerhall\/(assets\/[^"]+\.(js|css))"/g)].map((m) => m[1]);
  const gz = (f) => gzipSync(readFileSync(join(out, f))).length / 1024;
  const js = refs.filter((f) => f.endsWith('.js')).reduce((a, f) => a + gz(f), 0);
  const css = refs.filter((f) => f.endsWith('.css')).reduce((a, f) => a + gz(f), 0);
  const total = readdirSync(join(out, 'assets')).reduce((a, f) => a + statSync(join(out, 'assets', f)).size, 0) / 1024;
  record(
    'budget',
    js <= BUDGET.firstLoadJsKB && css <= BUDGET.cssKB,
    `first-load JS ${js.toFixed(0)}/${BUDGET.firstLoadJsKB} KB gz, CSS ${css.toFixed(1)}/${BUDGET.cssKB} KB gz, all assets ${(total / 1024).toFixed(1)} MB raw`,
  );

  // The founder's recorded handwriting (ink/hand-glyphs.json) is not approved for publishing: it must not be in any
  // build. hand.ts keeps it behind USE_FOUNDER_HAND = false, so the bundler drops it; this catches a slip.
  {
    const files = readdirSync(join(out, 'assets'));
    const leaked = files.filter((f) => /\.(js|json)$/.test(f) && readFileSync(join(out, 'assets', f), 'utf8').includes("Peerhall founder's own"));
    const pen = files.some((f) => f.endsWith('.js') && readFileSync(join(out, 'assets', f), 'utf8').includes('EMS Tech, a single-line font'));
    record('private-glyphs', !leaked.length && pen, leaked.length ? `founder hand in ${leaked.join(', ')}` : pen ? 'founder hand absent; EMS Tech pen font present' : 'EMS Tech pen font missing');
  }

  const server = spawn(`npx vite preview --outDir "${out}" --port ${PORT} --strictPort`, {
    cwd: root, shell: true, env: { ...process.env, PAGES: '1' }, detached: process.platform !== 'win32',
  });
  const base = `http://localhost:${PORT}/peerhall`;
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    up = await fetch(`${base}/`).then((x) => x.ok, () => false);
    if (!up) await new Promise((res) => setTimeout(res, 500));
  }
  if (!up) record('e2e', false, 'preview server did not start');
  else {
    // E2E_OUT: CI points this at a folder it uploads when a step fails.
    r = run(`node scripts/e2e.mjs "${process.env.E2E_OUT ?? join(tmpdir(), `peerhall-ready-e2e-${process.pid}`)}"`, { BASE_URL: base });
    const failed = (r.stdout.match(/^FAIL .*/gm) ?? []).join('; ');
    record('e2e', r.status === 0, r.status === 0 ? `${(r.stdout.match(/^ok /gm) ?? []).length} steps` : failed || tail(r));
    // LAYOUT_STRICT defaults to on: the layout check reached 0 failures and now fails the gate. Set LAYOUT_STRICT=0 to only list.
    const strict = process.env.LAYOUT_STRICT ?? '1';
    r = run(`node scripts/layout.mjs "${join(tmpdir(), `peerhall-ready-layout-${process.pid}`)}"`, { BASE_URL: base, LAYOUT_STRICT: strict });
    const n = /: (\d+) failure/.exec(r.stdout)?.[1] ?? '?';
    if (n !== '0') console.log(r.stdout.split('\n').filter((l) => l.startsWith('FAIL')).slice(0, 40).join('\n'));
    record('layout', r.status === 0, `${n} failure(s)${strict === '1' ? '' : ', not enforced (LAYOUT_STRICT=0)'}`);
  }
  // Stop only the preview server this script started, with its child processes.
  if (process.platform === 'win32') spawnSync(`taskkill /pid ${server.pid} /T /F`, { shell: true });
  else {
    // The preview runs inside a shell; signal its whole process group so vite does not outlive this script.
    try { process.kill(-server.pid); } catch { server.kill(); }
  }
} else {
  record('budget', false, 'no build');
  record('e2e', false, 'no build');
  record('layout', false, 'no build');
}

const bad = results.filter((x) => !x.ok).length;
console.log(bad ? `\nNOT READY: ${bad} check(s) failed. Fix them before pushing.` : '\nREADY (machine checks). Now the human checks in docs/READINESS.md.');
process.exit(bad ? 1 : 0);
