import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';

/** The results share one card: note pages first, then the other kinds, each cut short with a way to the rest. */
async function render(path: string) {
  vi.resetModules();
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) });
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

describe('search results card', () => {
  it('puts note pages first, then the kept answer, then messages', async () => {
    const { html } = await render('/search?q=dijkstra');
    const at = ['id="found-page"', 'id="found-kept"', 'id="found-message"'].map((s) => html.indexOf(s));
    expect(at.every((n) => n > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  }, 30_000);

  it('cuts a long kind short and says how many there are; picking that kind shows every one', async () => {
    // Counted from the page itself: a file written for another scheme waits behind its own row and is not in the number.
    const one = await render('/search?q=algorithm&in=ktu&kind=page');
    const files = one.html.match(/<article/g)!.length;
    expect(files).toBeGreaterThan(3);
    expect(one.html).not.toContain('Show all');
    const { html } = await render('/search?q=algorithm&in=ktu');
    expect(html).toContain(`Show all ${files} files`);
    expect(html).toContain('Show all 11 past questions');
  }, 30_000);

  it('has one teal button at most, with a topic card and nothing found', async () => {
    for (const q of ['why does dijkstra fail with negative edge weights?', 'zzqxjvk']) {
      const { html } = await render(`/search?q=${encodeURIComponent(q)}`);
      expect((html.match(/btn-primary/g) ?? []).length, q).toBeLessThanOrEqual(1);
    }
  }, 30_000);
});
