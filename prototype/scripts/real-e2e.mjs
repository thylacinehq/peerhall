// Real-backend end-to-end: the app built against a real Supabase project (or a local `supabase start` stack),
// driven in a headless browser, with three throwaway users. PRIVATE TEST BUILD: it creates and deletes real rows.
//
//   SB_URL=https://<ref>.supabase.co SB_PUB=<publishable key> SB_SEC=<secret key> node scripts/real-e2e.mjs [outDir]
//   local stack:  SB_URL=http://127.0.0.1:54321 SB_PUB=<anon key> SB_SEC=<service_role key> node scripts/real-e2e.mjs
//
// What it does, in order:
//   1  creates users A, B, C (password sign-in, email confirmed) with the admin API, records their consent, and
//      has A create a class on MITS / CSE / semester 5 (the real reference data, migration 20261214000610);
//      B joins it with the code; C stays outside.
//   2  builds the app with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY set and serves it on PORT (default 5173:
//      the R2 bucket's CORS allows http://localhost:5173).
//   3  A, in the browser: adds a tiny generated PDF in DAA (bytes go to R2 through r2-sign), sees it in Notes,
//      opens it in the viewer, pastes a notice.
//   4  B, in a second browser: sees the file and the notice, opens the file (signed URL from R2), confirms the notice.
//   5  C, by the API: cannot read the file, the notice, a download URL, and cannot upload into the class.
//   6  cleans up: deletes the files through r2-sign (rows and R2 objects), the class, and the three users.
//
// Safety: SB_URL must be given explicitly (no default, no .env is read). Keys are read from the environment, are never
// written to a file or printed, and the temporary build that contains the publishable key is deleted at the end.
// The secret key is used only here, in Node, never in the browser.
import { launchBrowser } from './browser.mjs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, statSync, createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

const { SB_URL, SB_PUB, SB_SEC } = process.env;
if (!SB_URL || !SB_PUB || !SB_SEC) {
  console.error('Set SB_URL, SB_PUB (publishable key) and SB_SEC (secret key). Nothing is read from .env files and nothing runs by default.');
  process.exit(2);
}
let base;
try {
  base = new URL(SB_URL);
} catch {
  console.error('SB_URL is not a URL.');
  process.exit(2);
}
if (!/^https?:$/.test(base.protocol) || base.pathname !== '/' || base.search || base.hash) {
  console.error('SB_URL must be the bare project URL, for example https://abcdefgh.supabase.co or http://127.0.0.1:54321.');
  process.exit(2);
}
const ROOT = resolve(import.meta.dirname, '..');
const OUT = process.argv[2] ?? 'real-e2e-out';
mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 5173);
const API = SB_URL.replace(/\/$/, '');
const TAG = randomBytes(3).toString('hex');
const TITLE = `e2e-${TAG}-greedy-notes`;
const NOTICE = `Series test 2 for DAA on 16/12 FN, portions module 3 and 4 (e2e ${TAG})`;

// Never let a key reach the output, whatever an error message contains.
const scrub = (s) => String(s).split(SB_SEC).join('<secret>').split(SB_PUB).join('<publishable>');
const say = (s) => console.log(scrub(s));

// ---------- tiny HTTP helpers ----------
// A user's token is a JWT and goes in Authorization. The newer sb_publishable_ and sb_secret_ keys are not JWTs: they
// travel in the apikey header alone. The older anon and service_role keys are JWTs and work both ways.
const authHeader = (v) => (/^eyJ/.test(v) ? { authorization: `Bearer ${v}` } : {});
async function call(method, path, { key = SB_SEC, token, body, headers } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { apikey: key === SB_SEC ? SB_SEC : SB_PUB, ...authHeader(token ?? key), 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}
const admin = (m, p, body, headers) => call(m, p, { key: SB_SEC, body, headers });
const asUser = (token, m, p, body, headers) => call(m, p, { key: SB_PUB, token, body, headers });
const must = (r, what) => {
  if (r.status >= 400) throw new Error(`${what} failed (${r.status}): ${scrub(JSON.stringify(r.data)).slice(0, 300)}`);
  return r.data;
};

// ---------- steps ----------
let failed = 0;
async function step(name, fn) {
  try {
    const note = await fn();
    say(`ok    ${name}${note ? `  (${note})` : ''}`);
  } catch (e) {
    failed++;
    say(`FAIL  ${name}: ${String(e.message).split('\n')[0]}`);
  }
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const users = {};
let classId;
let joinCode;
let appDir;
let server;
let browser;
const fileIds = [];
const state = { collegeId: '', programId: '' };

async function makeUser(label) {
  const email = `e2e-${TAG}-${label}@example.test`;
  const password = `Pw-${randomBytes(9).toString('base64url')}`;
  const made = must(await admin('POST', '/auth/v1/admin/users', { email, password, email_confirm: true, user_metadata: { name: `E2E ${label.toUpperCase()} ${TAG}` } }), `create user ${label}`);
  const tok = must(await call('POST', '/auth/v1/token?grant_type=password', { key: SB_PUB, body: { email, password } }), `sign in ${label}`);
  users[label] = { id: made.id, email, session: tok, token: tok.access_token };
}

async function cleanup() {
  for (const id of fileIds) await asUser(users.a?.token, 'POST', '/functions/v1/r2-sign', { action: 'delete', fileId: id }).catch(() => {});
  if (classId) {
    // Files left over (a failed run) are removed through the function too, so no R2 object outlives the test.
    const left = await admin('GET', `/rest/v1/files?class_id=eq.${classId}&select=id`).catch(() => ({ data: [] }));
    for (const f of Array.isArray(left.data) ? left.data : []) await asUser(users.a?.token, 'POST', '/functions/v1/r2-sign', { action: 'delete', fileId: f.id }).catch(() => {});
    await admin('DELETE', `/rest/v1/classes?id=eq.${classId}`).catch(() => {});
  }
  for (const u of Object.values(users)) await admin('DELETE', `/auth/v1/admin/users/${u.id}`).catch(() => {});
  await browser?.close().catch(() => {});
  server?.close();
  if (appDir) rmSync(appDir, { recursive: true, force: true });
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png' };

async function pdfBytes() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const lines = [
    ['Greedy method: Dijkstra shortest path', 'Dijkstra picks the closest unvisited vertex. Edge weights must not be negative.', 'Kruskal and Prim build a minimum spanning tree.'],
    ['Dynamic programming: 0/1 knapsack', 'The knapsack table is filled row by row. Matrix chain multiplication follows the same idea.'],
  ];
  for (const page of lines) {
    const p = doc.addPage([420, 594]);
    page.forEach((t, i) => p.drawText(t, { x: 24, y: 540 - i * 28, size: i === 0 ? 16 : 11, font, maxWidth: 372 }));
  }
  return Buffer.from(await doc.save());
}

const sessionKey = `sb-${base.hostname.split('.')[0]}-auth-token`;
async function openAs(label) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [sessionKey, JSON.stringify(users[label].session)]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(scrub(e.message)));
  page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(scrub(m.text())));
  page.on('response', (r) => r.status() >= 500 && errors.push(`${r.status()} ${scrub(r.url()).split('?')[0]}`));
  // A fresh browser asks for age and terms once (kept per device), even when the server already has the consent.
  await page.goto(`http://localhost:${PORT}/today`, { waitUntil: 'networkidle' });
  if (await page.getByRole('heading', { name: 'Before you start' }).count()) {
    await page.getByLabel('I am 18 or older.').check();
    await page.getByLabel(/I accept the terms/).check();
    await page.getByRole('button', { name: 'Accept and continue' }).click();
    await page.getByRole('heading', { name: 'Before you start' }).waitFor({ state: 'detached', timeout: 10000 });
  }
  return { page, errors, ctx };
}

try {
  // ---------- the backend has what the test needs ----------
  await step('backend: reference data and r2-sign are deployed', async () => {
    const col = must(await admin('GET', '/rest/v1/colleges?short=eq.MITS&select=id,university_id'), 'read colleges');
    expect(col.length === 1, 'college MITS is missing: apply migration 20261214000610 first');
    const prog = must(await admin('GET', `/rest/v1/programs?code=eq.CSE&university_id=eq.${col[0].university_id}&select=id`), 'read programs');
    expect(prog.length === 1, 'program CSE is missing');
    state.collegeId = col[0].id;
    state.programId = prog[0].id;
    const subj = must(await admin('GET', `/rest/v1/subjects?program_id=eq.${state.programId}&semester=eq.5&select=code`), 'read subjects');
    expect(subj.length === 5, `expected 5 semester 5 subjects, found ${subj.length}`);
    const probe = await call('POST', '/functions/v1/r2-sign', { key: SB_PUB, body: {} });
    expect(probe.status !== 404, 'the r2-sign function is not deployed');
    const mig = await admin('GET', '/rest/v1/module_progress?limit=0');
    expect(mig.status === 200, 'migration 20261214000600 is not applied (module_progress is missing)');
    return `${subj.length} subjects`;
  });

  await step('three throwaway users, consent recorded', async () => {
    const version = /CONSENT_VERSION\s*=\s*'([^']+)'/.exec(readFileSync(join(ROOT, 'src/data/legal-rules.ts'), 'utf8'))?.[1];
    expect(version, 'could not read CONSENT_VERSION');
    for (const l of ['a', 'b', 'c']) await makeUser(l);
    for (const u of Object.values(users)) {
      must(await admin('POST', '/rest/v1/consents', [{ user_id: u.id, kind: 'terms', terms_version: version, granted: true }, { user_id: u.id, kind: 'age_18', terms_version: version, granted: true }]), 'consent');
    }
  });

  await step('A creates a class on MITS, B joins with its code, C stays outside', async () => {
    classId = must(await asUser(users.a.token, 'POST', '/rest/v1/rpc/create_class', { p_college: state.collegeId, p_program: state.programId, p_semester: 5, p_division: `E${TAG}`.slice(0, 8) }), 'create_class');
    const code = must(await admin('GET', `/rest/v1/class_join_codes?class_id=eq.${classId}&select=code`), 'read code');
    joinCode = code[0]?.code;
    expect(joinCode, 'no join code');
    must(await asUser(users.b.token, 'POST', '/rest/v1/rpc/join_class', { p_code: joinCode }), 'join_class');
    const members = must(await admin('GET', `/rest/v1/class_members?class_id=eq.${classId}&select=user_id`), 'members');
    expect(members.length === 2, `expected 2 members, found ${members.length}`);
  });

  // ---------- build and serve the app against this backend ----------
  await step('build the app with the backend set', async () => {
    appDir = mkdtempSync(join(tmpdir(), 'peerhall-real-e2e-'));
    const r = spawnSync('npx vite build --outDir "' + appDir + '" --emptyOutDir', {
      cwd: ROOT, shell: true, encoding: 'utf8',
      env: { ...process.env, VITE_SUPABASE_URL: API, VITE_SUPABASE_ANON_KEY: SB_PUB, SB_SEC: '' },
    });
    expect(r.status === 0, `vite build failed: ${scrub(`${r.stdout}${r.stderr}`).split('\n').slice(-5).join(' | ')}`);
    server = createServer((req, res) => {
      const url = new URL(req.url, 'http://x');
      let file = join(appDir, decodeURIComponent(url.pathname));
      if (!file.startsWith(appDir) || !existsSync(file) || statSync(file).isDirectory()) file = join(appDir, 'index.html');
      res.setHeader('content-type', MIME[extname(file)] ?? 'application/octet-stream');
      createReadStream(file).pipe(res);
    });
    await new Promise((ok, bad) => server.once('error', bad).listen(PORT, ok));
    return `http://localhost:${PORT}`;
  });

  browser = await launchBrowser();
  const bytes = await pdfBytes();
  const pdfPath = join(OUT, `${TITLE}.pdf`);
  (await import('node:fs')).writeFileSync(pdfPath, bytes);
  const APP = `http://localhost:${PORT}`;
  const A = await openAs('a');
  const shot = (name, who) => who.page.screenshot({ path: join(OUT, `${name}.png`), fullPage: true }).catch(() => {});

  await step('A: adds a PDF, which goes to R2 and is shared with the class', async () => {
    await A.page.goto(`${APP}/notes`, { waitUntil: 'networkidle' });
    await A.page.getByRole('button', { name: /Add a file|Share a file/ }).first().click();
    await A.page.locator('input[type=file]').setInputFiles(pdfPath);
    await A.page.getByRole('radiogroup', { name: 'Subject' }).getByRole('radio', { name: /DAA/ }).first().click();
    await A.page.locator('form#share-form input[type=checkbox]').first().check();
    await A.page.locator('button[form=share-form][type=submit]').click();
    await A.page.getByText(/Your class can see it now/).waitFor({ timeout: 60000 });
    const rows = must(await admin('GET', `/rest/v1/files?class_id=eq.${classId}&select=id,status,storage_path,size_bytes,page_count`), 'files');
    expect(rows.length === 1, `expected 1 file row, found ${rows.length}`);
    fileIds.push(rows[0].id);
    expect(rows[0].status === 'ready', `status is ${rows[0].status}, expected ready`);
    expect(rows[0].storage_path === `r2:classes/${classId}/files/${rows[0].id}.pdf`, 'storage_path is not the r2: key');
    expect(rows[0].size_bytes === bytes.length, 'size_bytes does not match the bytes sent');
    const pages = must(await admin('GET', `/rest/v1/file_pages?file_id=eq.${rows[0].id}&select=page_no`), 'file_pages');
    expect(pages.length === 2, `expected 2 page rows, found ${pages.length}`);
    const place = must(await admin('GET', `/rest/v1/page_placements?file_id=eq.${rows[0].id}&select=page_no`), 'placements');
    expect(place.length >= 1, 'no page placements were saved');
    return `${rows[0].size_bytes} bytes, ${pages.length} pages, ${place.length} placed`;
  });

  await step('A: the bytes are in R2 at the promised size', async () => {
    const d = await asUser(users.a.token, 'POST', '/functions/v1/r2-sign', { action: 'download', fileId: fileIds[0] });
    expect(d.status === 200 && d.data?.url, `download URL: ${d.status}`);
    // The signed link is for GET only, so read it (HEAD would need its own signature).
    const got = await fetch(d.data.url);
    expect(got.ok, `R2 GET ${got.status}`);
    expect((await got.arrayBuffer()).byteLength === bytes.length, 'R2 object size differs');
  });

  await step('A: sees it in Notes (from the server) and opens it in the viewer', async () => {
    await A.page.reload({ waitUntil: 'networkidle' });
    await A.page.goto(`${APP}/notes`, { waitUntil: 'networkidle' });
    await A.page.getByText(TITLE).first().waitFor({ timeout: 20000 });
    await A.page.goto(`${APP}/notes/${fileIds[0]}`, { waitUntil: 'domcontentloaded' });
    await A.page.locator('canvas').first().waitFor({ timeout: 30000 });
    await shot('a-viewer', A);
  });

  await step('A: posts a notice to the class', async () => {
    await A.page.goto(`${APP}/classroom`, { waitUntil: 'networkidle' });
    await A.page.locator('#paste-notice').fill(NOTICE);
    await A.page.getByRole('button', { name: /Add to class|Add without a date/ }).click();
    await A.page.getByText(/Added:/).waitFor({ timeout: 10000 });
    let rows = [];
    for (let i = 0; i < 20 && rows.length === 0; i++) {
      rows = must(await admin('GET', `/rest/v1/class_items?class_id=eq.${classId}&select=id,title,seen_via,date_state`), 'class_items');
      if (!rows.length) await new Promise((r) => setTimeout(r, 500));
    }
    expect(rows.length === 1, `expected 1 class item, found ${rows.length}`);
    return `date_state ${rows[0].date_state}`;
  });

  const B = await openAs('b');
  await step('B: sees the file and the notice, opens the file, confirms the notice', async () => {
    await B.page.goto(`${APP}/notes`, { waitUntil: 'networkidle' });
    await B.page.getByText(TITLE).first().waitFor({ timeout: 20000 });
    await B.page.goto(`${APP}/notes/${fileIds[0]}`, { waitUntil: 'domcontentloaded' });
    await B.page.locator('canvas').first().waitFor({ timeout: 30000 });
    await B.page.goto(`${APP}/classroom`, { waitUntil: 'networkidle' });
    await B.page.getByText(/Series test 2|DAA/).first().waitFor({ timeout: 20000 });
    const before = must(await admin('GET', `/rest/v1/item_sightings?class_id=eq.${classId}&select=id`), 'sightings').length;
    await B.page.getByRole('button', { name: 'Looks right' }).first().click();
    let after = before;
    for (let i = 0; i < 20 && after === before; i++) {
      await new Promise((r) => setTimeout(r, 500));
      after = must(await admin('GET', `/rest/v1/item_sightings?class_id=eq.${classId}&select=id`), 'sightings').length;
    }
    expect(after === before + 1, `confirm did not add a sighting (${before} -> ${after})`);
    await shot('b-classroom', B);
  });

  await step('C (outside the class): cannot read the file, the notice or the bytes, and cannot upload into the class', async () => {
    const files = must(await asUser(users.c.token, 'GET', `/rest/v1/files?id=eq.${fileIds[0]}&select=id`), 'C reads files');
    expect(files.length === 0, 'C can read the file row');
    const items = must(await asUser(users.c.token, 'GET', `/rest/v1/class_items?class_id=eq.${classId}&select=id`), 'C reads items');
    expect(items.length === 0, 'C can read the class notice');
    const pages = must(await asUser(users.c.token, 'GET', `/rest/v1/file_pages?file_id=eq.${fileIds[0]}&select=page_no`), 'C reads pages');
    expect(pages.length === 0, 'C can read page text');
    const dl = await asUser(users.c.token, 'POST', '/functions/v1/r2-sign', { action: 'download', fileId: fileIds[0] });
    expect(dl.status === 404, `C got a download answer: ${dl.status}`);
    // A complete, valid request, so the only thing that can refuse it is the class-membership check.
    // C is at the same college (as an outsider classmate would be), so only membership is left to stop them.
    const col = must(await admin('GET', '/rest/v1/colleges?short=eq.MITS&select=id'), 'read MITS')[0].id;
    must(await admin('PATCH', `/rest/v1/profiles?id=eq.${users.c.id}`, { college_id: col }), 'give C a college');
    const subj = must(await admin('GET', `/rest/v1/files?id=eq.${fileIds[0]}&select=subject_id`), 'read subject')[0]?.subject_id;
    const up = await asUser(users.c.token, 'POST', '/functions/v1/r2-sign', { action: 'upload', classId, subjectId: subj ?? null, title: 'sneaky', kind: 'notes', pageCount: 1, sizeBytes: 100, sha256: 'a'.repeat(64) });
    expect(up.status === 403, `C could reserve an upload into the class: ${up.status} ${JSON.stringify(up.data)}`);
    const del = await asUser(users.b.token, 'POST', '/functions/v1/r2-sign', { action: 'delete', fileId: fileIds[0] });
    expect(del.status === 404, `B (not the uploader) could delete: ${del.status}`);
  });

  await step('no page errors or server errors in either browser', async () => {
    const all = [...A.errors, ...B.errors];
    expect(all.length === 0, all.slice(0, 3).join(' | '));
  });
} finally {
  await step('cleanup: files and R2 objects, class, users, temporary build', async () => {
    await cleanup();
    const left = users.a ? await admin('GET', `/auth/v1/admin/users/${users.a.id}`) : { status: 404 };
    expect(left.status === 404 || left.status === 400, 'user A still exists');
  });
}
say(failed ? `\n${failed} step(s) failed` : '\nall steps passed');
process.exit(failed ? 1 : 0);
