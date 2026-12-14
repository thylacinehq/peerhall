import { toClassPreview } from '../data/api/peek';
import type { ClassPreview } from '../data/api/types';

/**
 * Link previews and search. One builder for every place the <head> tags are written:
 *   - the build (vite-seo.ts) fills index.html with the landing tags and writes one HTML file per public page,
 *   - the Cloudflare Pages Function (functions/j/[code].ts) rewrites them per invite link.
 * Chat apps (WhatsApp, Telegram, Slack) do not run JavaScript, so the tags must be in the HTML the server sends.
 *
 * Everything between the two markers in index.html belongs to this file and is replaced whole.
 */
export const SITE = 'https://peerhall.pages.dev';
export const OG_IMAGE = `${SITE}/og.png`;
export const SEO_START = '<!-- seo:start -->';
export const SEO_END = '<!-- seo:end -->';

export interface HeadMeta {
  title: string;
  description: string;
  /** Absolute URL. Also the canonical unless `robots` says noindex. */
  url: string;
  /** e.g. "noindex, nofollow". Left out on public pages. */
  robots?: string;
  /** Structured data for the landing page only. */
  jsonLd?: boolean;
}

/** The pages anyone may find in search. Everything else sits behind sign-in or is private. */
export const PUBLIC_PAGES: Record<string, HeadMeta> = {
  '/': {
    title: 'Peerhall: your class\u2019s notes, placed on your syllabus',
    description:
      'Notes, notices and past papers from your class and everyone studying the same syllabus, each page placed on the topic it covers.',
    url: `${SITE}/`,
    jsonLd: true,
  },
  '/terms': {
    title: 'Terms of use \u00b7 Peerhall',
    description: 'Who can use Peerhall, what you may upload, what is not allowed, how reports and takedowns work, and deleting your account.',
    url: `${SITE}/terms`,
  },
  '/privacy': {
    title: 'Privacy notice \u00b7 Peerhall',
    description: 'What Peerhall collects and why, where it is stored, how long it is kept, and your rights over it.',
    url: `${SITE}/privacy`,
  },
  '/help': {
    title: 'Report a problem \u00b7 Peerhall',
    description: 'Tell us what went wrong or what worries you. A person reads every message.',
    url: `${SITE}/help`,
  },
  '/takedown': {
    title: 'Report content \u00b7 Peerhall',
    description: 'Ask us to take down a file or post on Peerhall: copyright, your own image or details, or a government or court order.',
    url: `${SITE}/takedown`,
  },
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Safe inside element text and double- or single-quoted attributes. */
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

/** Drops control characters and runs of space, and caps the length so one long name cannot fill a card. */
export function clean(s: string, max = 90): string {
  // eslint-disable-next-line no-control-regex
  const t = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}\u2026` : t;
}

const jsonLd = () =>
  JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Peerhall',
    url: `${SITE}/`,
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Any',
    description: PUBLIC_PAGES['/'].description,
    publisher: { '@type': 'Organization', name: 'Thylacine', url: 'https://thylacine.site' },
  }).replace(/</g, '\\u003c');

/** The tags that go between the markers. Every value is escaped here, so callers pass plain text. */
export function headTags(m: HeadMeta): string {
  const t = escapeHtml(m.title);
  const d = escapeHtml(m.description);
  const u = escapeHtml(m.url);
  const img = escapeHtml(OG_IMAGE);
  const alt = 'Peerhall: your class\u2019s notes, placed on your syllabus';
  return [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}" />`,
    m.robots ? `<meta name="robots" content="${escapeHtml(m.robots)}" />` : `<link rel="canonical" href="${u}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Peerhall" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${u}" />`,
    `<meta property="og:image" content="${img}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtml(alt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
    `<meta name="twitter:image" content="${img}" />`,
    ...(m.jsonLd ? [`<script type="application/ld+json">${jsonLd()}</script>`] : []),
  ]
    .map((l) => `    ${l}`)
    .join('\n');
}

/** Replaces the block between the markers. Without markers, removes any <title> and adds the block before </head>. */
export function injectHead(html: string, m: HeadMeta): string {
  const block = `${SEO_START}\n${headTags(m)}\n    ${SEO_END}`;
  const a = html.indexOf(SEO_START);
  const b = html.indexOf(SEO_END);
  if (a >= 0 && b > a) return html.slice(0, a) + block + html.slice(b + SEO_END.length);
  return html.replace(/<title>[\s\S]*?<\/title>\s*/i, '').replace(/<\/head>/i, `    ${block}\n  </head>`);
}

/** Same rule as the app (features/auth/onboarding.ts): anything else is not worth asking the server about. */
export const isPlausibleCode = (code: string) => /^[A-Za-z0-9_-]{4,32}$/.test(code);

export const GENERIC_INVITE = {
  title: 'Join your class on Peerhall',
  description: 'Your class\u2019s notes, notices and past papers, each page placed on the topic it covers.',
};

/** "Join <class> on Peerhall" and "<institution>, dot, <n> classmates". Names come only from the class's own data. */
export function inviteMeta(preview: ClassPreview | null, code: string): HeadMeta {
  const url = `${SITE}/j/${encodeURIComponent(code)}`;
  const robots = 'noindex, nofollow';
  if (!preview || !clean(preview.institution)) return { ...GENERIC_INVITE, url, robots };
  const name = clean([preview.programme, preview.termLabel, preview.groupName].map((s) => clean(s, 60)).filter(Boolean).join(' '), 80);
  const n = preview.memberCount;
  const people = n === 1 ? '1 classmate' : n > 1 ? `${n} classmates` : '';
  return {
    title: name ? `Join ${name} on Peerhall` : `Join your class at ${clean(preview.institution, 70)} on Peerhall`,
    description: [clean(preview.institution), people].filter(Boolean).join(' \u00b7 '),
    url,
    robots,
  };
}

/** What peek_class answered, read with the app's own parser; anything odd is null (the generic card). */
export function readPeek(data: unknown): ClassPreview | null {
  try {
    return toClassPreview(data);
  } catch {
    return null;
  }
}

export const robotsTxt = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`;

export const sitemapXml = () =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.values(PUBLIC_PAGES)
    .map((p) => `  <url><loc>${escapeHtml(p.url)}</loc></url>`)
    .join('\n')}\n</urlset>\n`;
