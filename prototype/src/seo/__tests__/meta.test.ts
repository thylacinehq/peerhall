import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet } from '../../../functions/j/[code]';
import indexHtml from '../../../index.html?raw';
import { clean, escapeHtml, GENERIC_INVITE, headTags, injectHead, inviteMeta, PUBLIC_PAGES, readPeek, robotsTxt, SEO_END, SEO_START, sitemapXml } from '../meta';

const preview = { institution: 'Example Institute of Technology', programme: 'B.Sc Physics', termLabel: 'S3', groupName: 'A', memberCount: 41 };
const SHELL = `<!doctype html><html><head><meta charset="UTF-8" />\n    ${SEO_START}\n    <title>Peerhall</title>\n    ${SEO_END}\n</head><body><div id="root"></div></body></html>`;
const titleOf = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1];
const metaOf = (html: string, key: string) => new RegExp(`(?:name|property)="${key}" content="([^"]*)"`).exec(html)?.[1];

describe('escaping', () => {
  it('escapes every character that could leave text or an attribute', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  });
  it('strips control and direction characters, folds space and caps length', () => {
    expect(clean('a\u0000b\n\tc\u202ed')).toBe('a b c d');
    const long = clean('x'.repeat(200), 20);
    expect(long).toHaveLength(20);
    expect(long.endsWith('\u2026')).toBe(true);
  });
  it('a hostile class name cannot open a tag or break out of an attribute', () => {
    const evil = { ...preview, institution: '"><script>alert(1)</script>', programme: "</title><img src=x onerror=alert(1)>" };
    const html = injectHead(SHELL, inviteMeta(evil, 'abcd1234'));
    expect(html).not.toMatch(/<script>|<img|onerror=alert\(1\)>/);
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(metaOf(html, 'og:description')).toContain('&quot;&gt;&lt;script&gt;');
  });
});

describe('invite card', () => {
  it('names the class, the institution and the count, and is never indexed', () => {
    const m = inviteMeta(preview, 'abcd1234');
    expect(m.title).toBe('Join B.Sc Physics S3 A on Peerhall');
    expect(m.description).toBe('Example Institute of Technology \u00b7 41 classmates');
    expect(m.url).toBe('https://peerhall.pages.dev/j/abcd1234');
    expect(m.robots).toBe('noindex, nofollow');
    const html = headTags(m);
    expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(html).not.toContain('rel="canonical"');
  });
  it('says one classmate, and leaves the count out when there is nobody yet', () => {
    expect(inviteMeta({ ...preview, memberCount: 1 }, 'abcd').description).toBe('Example Institute of Technology \u00b7 1 classmate');
    expect(inviteMeta({ ...preview, memberCount: 0 }, 'abcd').description).toBe('Example Institute of Technology');
  });
  it('falls back to the institution when the class has no name parts', () => {
    expect(inviteMeta({ ...preview, programme: '', termLabel: '', groupName: '' }, 'abcd').title).toBe('Join your class at Example Institute of Technology on Peerhall');
  });
  it('is the generic card for no class, or a class with no institution', () => {
    for (const p of [null, { ...preview, institution: '  ' }]) {
      const m = inviteMeta(p, 'abcd');
      expect(m.title).toBe(GENERIC_INVITE.title);
      expect(m.description).toBe(GENERIC_INVITE.description);
      expect(m.robots).toBe('noindex, nofollow');
    }
  });
  it('reads peek_class rows with the app parser and refuses odd answers', () => {
    expect(readPeek([{ institution: 'X', programme: 'P', term_label: 'S1', group_name: null, member_count: 3 }])).toMatchObject({ institution: 'X', termLabel: 'S1', memberCount: 3 });
    expect(readPeek([])).toBeNull();
    expect(readPeek('nope')).toBeNull();
    expect(readPeek({ message: 'rate limited' })).toBeNull();
  });
});

describe('public pages', () => {
  it('replaces the whole marked block once and keeps the rest of the page', () => {
    const once = injectHead(SHELL, PUBLIC_PAGES['/terms']);
    const twice = injectHead(once, PUBLIC_PAGES['/privacy']);
    expect(titleOf(twice)).toBe('Privacy notice \u00b7 Peerhall');
    expect(twice.match(/rel="canonical"/g)).toHaveLength(1);
    expect(twice).toContain('<div id="root"></div>');
  });
  it('without markers drops the old title and adds the block before </head>', () => {
    const html = injectHead('<html><head><title>Old</title></head><body></body></html>', PUBLIC_PAGES['/']);
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toMatch(/seo:end -->\s*<\/head>/);
  });
  it('only the landing page carries JSON-LD, and it names the company, never a person', () => {
    expect(headTags(PUBLIC_PAGES['/'])).toContain('"@type":"Organization","name":"Thylacine"');
    expect(headTags(PUBLIC_PAGES['/terms'])).not.toContain('ld+json');
  });
  it('index.html has the markers the build and the invite function write between', () => {
    const src = indexHtml;
    expect(src.indexOf(SEO_START)).toBeGreaterThan(0);
    expect(src.indexOf(SEO_END)).toBeGreaterThan(src.indexOf(SEO_START));
  });
  it('sitemap lists the public pages only, and robots.txt blocks nothing', () => {
    const xml = sitemapXml();
    for (const p of ['/', '/terms', '/privacy', '/help', '/takedown']) expect(xml).toContain(`<loc>https://peerhall.pages.dev${p}</loc>`);
    expect(xml).not.toMatch(/\/j\/|\/today|\/notes|\/me</);
    expect(robotsTxt()).not.toMatch(/Disallow/);
  });
});

describe('invite Function (/j/:code)', () => {
  const asset = () => new Response(SHELL, { headers: { 'content-type': 'text/html', etag: '"x"' } });
  const ctx = (code: string, env: Record<string, string> = { SUPABASE_ANON_KEY: 'anon' }) => ({
    request: new Request(`https://peerhall.pages.dev/j/${code}`),
    env: { ...env, ASSETS: { fetch: vi.fn(async () => asset()) } },
    params: { code },
    waitUntil: () => undefined,
  });
  afterEach(() => vi.unstubAllGlobals());

  it('writes the class card with noindex headers', async () => {
    const fetchMock = vi.fn(async () => Response.json([{ institution: 'Example Institute', programme: 'B.Sc Physics', term_label: 'S3', group_name: 'A', member_count: 41 }]));
    vi.stubGlobal('fetch', fetchMock);
    const res = await onRequestGet(ctx('AbCd1234'));
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('etag')).toBeNull();
    expect(titleOf(html)).toBe('Join B.Sc Physics S3 A on Peerhall');
    expect(metaOf(html, 'og:description')).toBe('Example Institute \u00b7 41 classmates');
    expect(metaOf(html, 'robots')).toBe('noindex, nofollow');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://hizpyulfrzhnzxitdscl.supabase.co/rest/v1/rpc/peek_class');
    expect(JSON.parse(String(init.body))).toEqual({ p_code: 'AbCd1234' });
  });

  it('sends the generic card when the server refuses, throws, has no key, or the code is not plausible', async () => {
    const cases: [string, () => Promise<Response>, Record<string, string>?][] = [
      ['abcd1234', async () => new Response('{"code":"54000"}', { status: 400 })],
      ['abcd1234', async () => { throw new Error('down'); }],
      ['abcd1234', async () => Response.json([])],
      ['abcd1234', async () => Response.json([]), {}],
      ['<script>', async () => Response.json([{ institution: 'X' }])],
    ];
    for (const [code, impl, env] of cases) {
      const fetchMock = vi.fn(impl);
      vi.stubGlobal('fetch', fetchMock);
      const res = await onRequestGet(ctx(code, env));
      const html = await res.text();
      expect(titleOf(html)).toBe(GENERIC_INVITE.title);
      expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(html).not.toContain('<script>');
      if (code === '<script>' || env) expect(fetchMock).not.toHaveBeenCalled();
    }
  });
});
