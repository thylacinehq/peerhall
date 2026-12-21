import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';

/** #13: on the page itself every number says what it counts, and a file card's count agrees with its "more" line. */
async function render(path: string) {
  vi.resetModules();
  const win = { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) };
  vi.stubGlobal('window', win);
  vi.stubEnv('VITE_SUPABASE_URL', '');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
  const { SearchPage } = await import('../SearchPage');
  const { search } = await import('../../../data/search');
  const html = renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/search" element={<SearchPage />} />
      </Routes>
    </MemoryRouter>,
  );
  return { html, search };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('search counts on the page (#13)', () => {
  it('a file card says how many of its pages match, and "more" means more of those', async () => {
    const { html, search } = await render('/search?q=dijkstra');
    const greedy = search('dijkstra', 'class').groups.find((g) => g.key === 'file:r-daa-greedy')!;
    const n = greedy.hits.length;
    expect(n).toBeGreaterThan(3);
    expect(html).toContain(`${n} pages match`);
    // At most three pages are shown; the rest of the matching pages are the "more" line.
    const more = Number(html.match(/(\d+) more matching pages? in this file/)?.[1]);
    expect(more).toBeGreaterThan(0);
    expect(more).toBeLessThan(n);
    expect(html).not.toMatch(/\d+ more pages? in this file/);
  }, 30_000);

  it('the scope row and the Notes pages tab count pages and matches, not files', async () => {
    const { html, search } = await render('/search?q=dijkstra');
    const r = search('dijkstra', 'class');
    for (const c of ['class', 'college', 'ktu'] as const) expect(html).toContain(`>${r.counts[c]} matches<`);
    expect(r.byKind.page).toBeGreaterThan(r.files.class);
    expect(html).toMatch(new RegExp(`Notes pages<span[^>]*>${r.byKind.page}<`));
  }, 30_000);
});
