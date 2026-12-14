import type { Plugin } from 'vite';
import { injectHead, PUBLIC_PAGES, robotsTxt, sitemapXml } from './src/seo/meta';

/**
 * Link-preview and search tags (src/seo/meta.ts).
 *  - Every build: index.html gets the landing page's title, description, canonical, Open Graph and Twitter tags.
 *  - Cloudflare build only: one copy of index.html per public page (terms.html serves /terms), each with its own
 *    title, description and canonical, plus robots.txt and sitemap.xml. Pages behind sign-in and invite links
 *    get no copy and are kept out of search by X-Robots-Tag (vite-csp.ts) and the /j/ Function.
 */
export function seoPlugin(cf: boolean): Plugin {
  return {
    name: 'peerhall-seo',
    enforce: 'post',
    transformIndexHtml: (html) => injectHead(html, PUBLIC_PAGES['/']),
    generateBundle(_, bundle) {
      if (!cf) return;
      const index = bundle['index.html'];
      if (!index || index.type !== 'asset') this.error('index.html missing from the Cloudflare build');
      const html = String(index.source);
      for (const [path, meta] of Object.entries(PUBLIC_PAGES)) {
        if (path === '/') continue;
        this.emitFile({ type: 'asset', fileName: `${path.slice(1)}.html`, source: injectHead(html, meta) });
      }
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robotsTxt() });
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemapXml() });
    },
  };
}
