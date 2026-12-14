// Static check on a built Cloudflare folder: every https/wss origin the built JS and HTML name must be
// allowed by the CSP in _headers, so a missing host fails here and not as a silent block in production.
// Usage: node scripts/check-cf-headers.mjs [dir]   (default dist-cf)
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dir = resolve(process.argv[2] ?? 'dist-cf');
const headers = readFileSync(join(dir, '_headers'), 'utf8');
const csp = /Content-Security-Policy:\s*(.+)/.exec(headers)?.[1] ?? '';
const fail = (m) => { console.error(`FAIL  ${m}`); process.exit(1); };
if (!csp) fail('no Content-Security-Policy in _headers');
const directive = (name) => (new RegExp(`(?:^|; )${name} ([^;]*)`).exec(csp)?.[1] ?? '').split(/\s+/);

for (const must of ["default-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "worker-src 'self' blob:"]) if (!csp.includes(must)) fail(`CSP lacks ${must}`);
if (/script-src[^;]*'unsafe-(inline|eval)'/.test(csp)) fail('script-src allows unsafe code');
for (const h of ['Strict-Transport-Security', 'X-Content-Type-Options: nosniff', 'Referrer-Policy: strict-origin-when-cross-origin', 'Permissions-Policy', 'Cross-Origin-Opener-Policy: same-origin', 'immutable'])
  if (!headers.includes(h)) fail(`_headers lacks ${h}`);
if (!readFileSync(join(dir, '_redirects'), 'utf8').includes('/* /index.html 200')) fail('_redirects lacks the SPA fallback');

const html = readFileSync(join(dir, 'index.html'), 'utf8');
// A JSON-LD block is data the browser never runs (CSP does not apply to it); any other inline script is code.
const inlineCode = (h) => /<script(?![^>]*\bsrc=)(?![^>]*type="application\/ld\+json")[^>]*>[^<]/i.test(h) || /\son(load|error|click)=/i.test(h);
if (inlineCode(html)) fail('index.html has an inline script or handler');

// Search and link previews (src/seo/meta.ts): public pages are listed and indexable, private ones are not.
const sitemap = readFileSync(join(dir, 'sitemap.xml'), 'utf8');
const robots = readFileSync(join(dir, 'robots.txt'), 'utf8');
if (!/Sitemap: https:\/\//.test(robots)) fail('robots.txt does not name the sitemap');
// A crawler must be able to fetch /j/ links to read their noindex, so robots.txt may not block them.
if (/^Disallow:\s*\/(j\/?|\*)?\s*$/im.test(robots)) fail('robots.txt blocks invite links or the whole site');
if (/\/j\//.test(sitemap)) fail('sitemap.xml lists an invite link');
for (const p of ['terms', 'privacy', 'help', 'takedown']) {
  const page = readFileSync(join(dir, `${p}.html`), 'utf8');
  if (!page.includes(`<link rel="canonical" href="https://peerhall.pages.dev/${p}"`)) fail(`${p}.html lacks its canonical`);
  if (!sitemap.includes(`/${p}</loc>`)) fail(`sitemap.xml lacks /${p}`);
  if (inlineCode(page)) fail(`${p}.html has an inline script or handler`);
}
if (!/og:image" content="https:\/\/[^"]+\.png"/.test(html)) fail('index.html lacks an absolute og:image');
if (/name="robots" content="noindex/.test(html)) fail('the landing page says noindex');
const noindex = (path) => new RegExp(`^${path.replace(/[*/]/g, '\\$&')}\\n  X-Robots-Tag: noindex`, 'm').test(headers);
for (const p of ['/j/*', '/today', '/me', '/notes/*', '/messages/*']) if (!noindex(p)) fail(`_headers does not mark ${p} noindex`);

const files = [join(dir, 'index.html'), ...readdirSync(join(dir, 'assets')).filter((f) => f.endsWith('.js') || f.endsWith('.css')).map((f) => join(dir, 'assets', f))];
const origins = new Set();
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/\b(?:https|wss):\/\/[a-z0-9.-]+\.[a-z]{2,}/gi)) origins.add(m[0].toLowerCase());

// Hosts that appear only as links, namespaces or comments (bundled libraries, our own link-preview tags) are never fetched, so need no CSP entry.
const NOT_FETCHED = /^https:\/\/(?:peerhall\.pages\.dev|thylacine\.site|mail\.google\.com|outlook\.live\.com|mail\.yahoo\.com|www\.icloud\.com|wa\.me|www\.w3\.org|github\.com|reactjs\.org|reactrouter\.com|foo\.bar|react\.dev|developer\.mozilla\.org|mozilla\.github\.io|(?:www\.)?(?:adobe|ietf|unicode|whatwg|iso|spdx|json-schema|schema|npmjs|supabase)\.(?:com|org|io))$/;
const covers = (src, o) => src === o || (src.startsWith('https://*.') && o.endsWith(src.slice(9)));
const allowed = [...directive('connect-src'), ...directive('style-src'), ...directive('font-src'), ...directive('img-src')];
const missing = [...origins].filter((o) => !NOT_FETCHED.test(o) && !allowed.some((s) => covers(s, o)));
console.log(`origins named in build: ${[...origins].sort().join(', ') || '(none)'}`);
if (missing.length) fail(`origin(s) not allowed by the CSP (add them, or list them as link-only): ${missing.join(', ')}`);
console.log('ok    _headers CSP covers every origin the build names');
