import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { fakeClient } from '../data/api/__tests__/fake-client';

/**
 * A real class's files arrive at subject level (the server stores subject_id); where each page goes comes as page
 * placements on topics, which the adapter turns into tags on modules. The Subject page and the margin must read those
 * tags, or every module says "No notes for Module N yet" while the class has placed files. Same set-up as
 * real-honesty: the production build with the client faked, one class, one subject with two modules, and one file
 * whose pages 1 to 4 are placed on a topic of the first module.
 */
const CLASS = {
  class_members: [{ role: 'student', class: { id: 'class-1', college_id: 'col-1', program_id: 'prog-1', semester: 5, division: 'Q', program: { code: 'CSE' }, college: { short: 'TESTC' } } }],
  curricula: [{ id: 'cur-1' }],
  curriculum_courses: [{ stage: 5, course: { id: 's-1', code: 'XYZ501', short_code: 'ZED', title: 'Zebra Studies', credits: 4 } }],
  syllabus_nodes: [
    { id: 'm-1', course_id: 's-1', parent_id: null, ordinal: 1, title: 'Stripes' },
    { id: 'm-2', course_id: 's-1', parent_id: null, ordinal: 2, title: 'Manes' },
    { id: 't-1', course_id: 's-1', parent_id: 'm-1', ordinal: 1, title: 'Black stripes' },
  ],
  colleges: [{ id: 'col-1', short: 'TESTC' }],
  files_shown: [
    { id: 'f-1', uploader_id: 'u1', class_id: 'class-1', college_id: 'col-1', subject_id: 's-1', title: 'Stripe notes', kind: 'notes', share_level: 'class', page_count: 6, created_at: '2026-12-01T00:00:00Z' },
  ],
  page_placements: [1, 2, 3, 4].map((page_no) => ({ file_id: 'f-1', page_no, topic_id: 't-1', confidence: 0.9, source: 'ai', created_at: '2026-12-01T00:00:00Z' })),
  profiles: [{ id: 'u1', display_name: 'Asha' }],
};

async function load() {
  vi.resetModules();
  const win = { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) };
  vi.stubGlobal('window', win);
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  const { client, raw } = fakeClient(CLASS);
  (raw.auth as Record<string, unknown>).onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
  vi.doMock('../data/api/client', () => ({ makeClient: () => client, supabaseEnv: () => ({ url: 'u', anonKey: 'k' }) }));
  const { loadRealData } = await import('../data/real-boot');
  await loadRealData();
}

async function subjectPage() {
  const { SubjectPage } = await import('../features/classroom/SubjectPage');
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/classroom/s-1']}>
      <Routes>
        <Route path="/classroom/:subjectId" element={<SubjectPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.doUnmock('../data/api/client');
});

describe('a real class sees its placed files on the module they were placed on', () => {
  it('notesOf and marginOf count the file on Module 1 only, with pages from the tag range', async () => {
    await load();
    const { notesOf } = await import('../data/notes-of');
    const { marginOf } = await import('../data/store');
    const n = notesOf('s-1');
    expect(n.files.map((f) => f.id)).toEqual(['f-1']);
    expect(n.pages).toBe(6);
    expect([...n.covered]).toEqual(['m-1']);
    expect(n.pagesOn('m-1')).toBe(4);
    expect(n.pagesOn('m-2')).toBe(0);
    expect(marginOf('m-1').files.map((f) => f.id)).toEqual(['f-1']);
    expect(marginOf('m-2').files).toEqual([]);
  });

  it('Subject page: Module 1 shows its notes and its file count, Module 2 still says it has none', async () => {
    await load();
    const html = await subjectPage();
    expect(html).toContain('1/2 modules');
    expect(html).toContain('4 pages');
    expect(html.match(/No notes yet/g)).toHaveLength(1);
    expect(html.indexOf('No notes yet')).toBeGreaterThan(html.indexOf('id="m-2"'));
    expect(html).toContain('1 file');
    expect(html).toContain('Files 1');
  });

  it('the "no class notes" fallback names no university', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    const win = { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) };
    vi.stubGlobal('window', win);
    const { client, raw } = fakeClient({ ...CLASS, files_shown: [], page_placements: [] });
    (raw.auth as Record<string, unknown>).onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
    vi.doMock('../data/api/client', () => ({ makeClient: () => client, supabaseEnv: () => ({ url: 'u', anonKey: 'k' }) }));
    const { loadRealData } = await import('../data/real-boot');
    await loadRealData();
    const html = await subjectPage();
    expect(html).toContain('No notes from your class yet');
    expect(html).toContain('See what other colleges shared');
    expect(html).not.toContain('KTU');
  });
});
