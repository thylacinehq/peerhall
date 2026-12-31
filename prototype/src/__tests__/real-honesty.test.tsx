import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { fakeClient } from '../data/api/__tests__/fake-client';

/**
 * A real class must not see demo furniture that reads as real: zero-count margin tabs, "Ask" buttons that lead to
 * "not open yet", a past-paper line that implies papers were checked, a heatmap that never fills, or a reply time
 * nobody is on a rota to keep. Same set-up as no-seed-in-real: the production build with the client faked, one real
 * class loaded (one subject, one module, no files, no past papers). The demo half checks the same screens still show
 * all of it, so a test that passes for the wrong reason (nothing rendered) fails there.
 */
const CLASS = {
  class_members: [{ role: 'student', class: { id: 'class-1', college_id: 'col-1', program_id: 'prog-1', semester: 5, division: 'Q', program: { code: 'CSE' }, college: { short: 'TESTC' } } }],
  curricula: [{ id: 'cur-1' }],
  curriculum_courses: [{ stage: 5, course: { id: 's-1', code: 'XYZ501', short_code: 'ZED', title: 'Zebra Studies', credits: 4 } }],
  syllabus_nodes: [{ id: 'm-1', course_id: 's-1', parent_id: null, ordinal: 1, title: 'Stripes' }],
  colleges: [{ id: 'col-1', short: 'TESTC' }],
};

async function load(real: boolean) {
  vi.resetModules();
  // Wide screen, so the Subject page renders its laptop margin column.
  const win = { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) };
  vi.stubGlobal('window', win);
  if (real) {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    const { client, raw } = fakeClient(CLASS);
    (raw.auth as Record<string, unknown>).onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
    vi.doMock('../data/api/client', () => ({ makeClient: () => client, supabaseEnv: () => ({ url: 'u', anonKey: 'k' }) }));
    const { loadRealData } = await import('../data/real-boot');
    await loadRealData();
  } else {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
  }
}

async function page(mod: string, name: string, path: string, pattern = path) {
  const Page = ((await import(/* @vite-ignore */ mod)) as unknown as Record<string, React.ComponentType>)[name];
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={pattern} element={<Page />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.doUnmock('../data/api/client');
});

describe('a real class sees no empty demo furniture', () => {
  it('Subject page: the margin holds the module\'s questions and files, with no Dated or Kept tab and nothing from the demo', async () => {
    await load(true);
    const html = await page('../features/classroom/SubjectPage', 'SubjectPage', '/classroom/s-1', '/classroom/:subjectId');
    expect(html).toContain('Zebra Studies');
    expect(html).toContain('aria-label="Margin"');
    expect(html).toContain('id="margin-questions"');
    expect(html).toContain('id="margin-files"');
    for (const s of ['Dated', 'Doubts', 'Kept', '% right', 'Practise']) expect(html, s).not.toContain(s);
  });

  it('Search: no "asked most in past papers" box while the class has no past paper', async () => {
    await load(true);
    const html = await page('../features/search/SearchPage', 'SearchPage', '/search', '/search');
    expect(html).not.toContain('Asked most in past papers');
    expect(html).not.toContain('old question paper');
  });

  it('Search with no match: the way forward is Add a PDF, not Ask your class', async () => {
    await load(true);
    const html = await page('../features/search/SearchPage', 'SearchPage', '/search?q=zzqqxx', '/search');
    expect(html).toContain('Nothing matches');
    expect(html).toContain('Add a PDF');
    expect(html).not.toContain('Ask your class');
  });

  it('Practice with no cards: no Ask your class button', async () => {
    await load(true);
    const html = await page('../features/practice/PracticePage', 'PracticePage', '/practice/m-1', '/practice/:nodeId');
    expect(html).toContain('No practice cards');
    expect(html).not.toContain('Ask your class');
  });

  it('Me: no study heatmap, no static "Explained by you" tile, and no reply time nobody keeps', async () => {
    await load(true);
    const html = await page('../features/me/MePage', 'MePage', '/me', '/me');
    expect(html).toContain('Help and reports');
    const help = await page('../features/me/MeScreens', 'MeScreen', '/me/help', '/me/:section');
    for (const s of ['Your study days', 'SGPA', 'Series marks', 'Explained by you', 'Minutes you read', 'replies within 24 hours', 'within 24 hours']) {
      expect(html, s).not.toContain(s);
      expect(help, s).not.toContain(s);
    }
    expect(help).toContain('answered as soon as we can');
  });
});

describe('the demo keeps all of it', () => {
  it('Subject page margin has its tabs and Ask', async () => {
    await load(false);
    const html = await page('../features/classroom/SubjectPage', 'SubjectPage', '/classroom/daa', '/classroom/:subjectId');
    expect(html).toContain('role="tablist"');
    for (const s of ['Questions', 'Dated', 'Kept']) expect(html, s).toContain(s);
    expect(html).toContain('Ask');
  }, 30_000);

  it('You has the study days, the marks and the grades against their targets', async () => {
    await load(false);
    const html = await page('../features/me/MePage', 'MePage', '/me', '/me');
    for (const t of ['Your study days', 'Series marks', 'SGPA', 'CGPA', 'Target met']) expect(html, t).toContain(t);
  }, 30_000);

  it('Search start shows past papers asked most', async () => {
    await load(false);
    const html = await page('../features/search/SearchPage', 'SearchPage', '/search', '/search');
    expect(html).toContain('Asked most in past papers');
  }, 30_000);
});
