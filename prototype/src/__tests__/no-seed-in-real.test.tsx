import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { fakeClient } from '../data/api/__tests__/fake-client';

/**
 * The production build must never show sample content: a real student would see classmates, marks and
 * countdowns that belong to nobody. This builds the app the way production does (both Supabase variables set,
 * the client faked so nothing leaves the machine) and renders every main screen on the first frame, which is
 * where seed data shows if a screen still reads it directly. Strings are picked to be unmistakably sample.
 */
const SEED = [
  'Fathima',
  'Aditi Nair',
  'Rahul Menon',
  'Arjun Das',
  'Sneha Pillai',
  'Nikhil Varghese',
  'Meera Krishnan',
  'Joseph Thomas',
  'Periyar College',
  'S5 CSE B',
  'Wumpus',
  'Dijkstra',
  'Greedy method notes',
  'Series exam 2',
  'Series 2',
  'Series 1',
  'subnetting',
  'Exam Cell, PCE',
  'Devika',
  'Ameen',
  '62 students',
];

const ROUTES: [string, string, string][] = [
  ['/today', '../features/home/HomePage', 'HomePage'],
  ['/classroom', '../features/classroom/ClassroomPage', 'ClassroomPage'],
  ['/classroom/timetable', '../features/classroom/TimetablePage', 'TimetablePage'],
  ['/classroom/daa', '../features/classroom/SubjectPage', 'SubjectPage'],
  ['/me', '../features/me/MePage', 'MePage'],
  ['/me/people', '../features/me/MeScreens', 'MeScreen'],
  ['/me/settings', '../features/me/MeScreens', 'MeScreen'],
  ['/me/help', '../features/me/MeScreens', 'MeScreen'],
  ['/me/account', '../features/me/MeScreens', 'MeScreen'],
  ['/practice/daa-m3', '../features/practice/PracticePage', 'PracticePage'],
  ['/notes', '../features/notes/NotesPage', 'NotesPage'],
  ['/messages', '../features/messages/MessagesPage', 'MessagesPage'],
  ['/search', '../features/search/SearchPage', 'SearchPage'],
];

async function load(real: boolean, tables: Record<string, unknown[]> = {}) {
  vi.resetModules();
  if (real) {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    const { client, raw } = fakeClient(tables);
    (raw.auth as Record<string, unknown>).onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) });
    vi.doMock('../data/api/client', () => ({ makeClient: () => client, supabaseEnv: () => ({ url: 'u', anonKey: 'k' }) }));
  } else {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
  }
}

function render(Page: React.ComponentType, path: string) {
  const pattern = path.startsWith('/practice') ? '/practice/:nodeId' : path.startsWith('/me/') ? '/me/:section' : path.startsWith('/classroom/') && path !== '/classroom/timetable' ? '/classroom/:subjectId' : path;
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

describe('production build shows no sample data', () => {
  it('every seed list is empty', async () => {
    await load(true);
    const seed = await import('../data/seed');
    const student = await import('../data/seed-student');
    const week = await import('../data/seed-week');
    const notes = await import('../data/seed-notes');
    const pyq = await import('../data/seed-pyq');
    const store = await import('../data/store');
    for (const list of [seed.nodes, seed.people, seed.institutions, seed.channels, seed.messages, seed.resources, seed.questions, seed.knowledge, seed.deadlines, seed.otherCourses, student.exams, student.progress, student.marks, student.guideNotes, student.practiceCards, student.circle, student.SUBJECTS, week.studyBlocks, notes.files, notes.arrivals, pyq.pastQuestions]) {
      expect(list).toHaveLength(0);
    }
    expect(Object.keys(student.presence).length + student.examPortion.syllabus.length + Object.keys(week.otherSlots).length + Object.keys(notes.pageTags).length).toBe(0);
    expect(week.timetable.periods).toHaveLength(0);
    expect(week.makeSessions()).toHaveLength(0);
    const s = store.useApp.getState();
    expect(s.recent).toHaveLength(0);
    expect(Object.keys(s.lastRead)).toHaveLength(0);
    expect(s.sessions).toHaveLength(0);
    expect(s.notes).toHaveLength(0);
    expect(Object.keys(s.progress)).toHaveLength(0);
  });

  it.each(ROUTES)('%s renders without sample names, titles or countdowns', async (path, mod, name) => {
    await load(true);
    const { isSupabase } = await import('../data/api');
    expect(isSupabase).toBe(true);
    const Page = ((await import(/* @vite-ignore */ mod)) as unknown as Record<string, React.ComponentType>)[name];
    const html = render(Page, path);
    for (const s of SEED) expect(html.includes(s), `${path} shows "${s}"`).toBe(false);
  });

  it('with a real class loaded, screens show its subjects and still no sample content', async () => {
    const member = { role: 'student', class: { id: 'class-1', college_id: 'col-1', program_id: 'prog-1', semester: 5, division: 'Q', program: { code: 'CSE' }, college: { short: 'TESTC' } } };
    await load(true, {
      class_members: [member],
      curricula: [{ id: 'cur-1' }],
      curriculum_courses: [{ stage: 5, course: { id: 's-1', code: 'XYZ501', short_code: 'ZED', title: 'Zebra Studies', credits: 4 } }],
      syllabus_nodes: [{ id: 'm-1', course_id: 's-1', parent_id: null, ordinal: 1, title: 'Stripes' }],
      colleges: [{ id: 'col-1', short: 'TESTC' }],
    });
    const { loadRealData } = await import('../data/real-boot');
    await loadRealData();
    for (const [path, mod, name] of ROUTES.filter(([p]) => ['/today', '/classroom', '/me'].includes(p))) {
      const Page = ((await import(/* @vite-ignore */ mod)) as unknown as Record<string, React.ComponentType>)[name];
      const html = render(Page, path);
      for (const s of SEED) expect(html.includes(s), `${path} shows "${s}"`).toBe(false);
      // Home no longer lists the subjects; Class does, and its rail tile always shows.
      if (path === '/classroom') expect(html, path).toContain('Zebra Studies');
    }
  });

  it('an exam notice is shown by its own name, never a board-specific one, and Home can link to its card', async () => {
    const member = { role: 'student', class: { id: 'class-1', college_id: 'col-1', program_id: 'prog-1', semester: 5, division: 'Q', program: { code: 'CSE' }, college: { short: 'TESTC' } } };
    await load(true, {
      class_members: [member],
      curricula: [{ id: 'cur-1' }],
      curriculum_courses: [{ stage: 5, course: { id: 's-1', code: 'XYZ501', short_code: 'ZED', title: 'Zebra Studies', credits: 4 } }],
      syllabus_nodes: [{ id: 'm-1', course_id: 's-1', parent_id: null, ordinal: 1, title: 'Stripes' }],
      colleges: [{ id: 'col-1', short: 'TESTC' }],
    });
    const { loadRealData } = await import('../data/real-boot');
    await loadRealData();
    const store = await import('../data/store');
    const day = new Date();
    day.setDate(day.getDate() + 3);
    day.setHours(9, 30, 0, 0);
    const text = 'Internal 1 for ZED starts on Monday. Module 1.';
    store.useApp.setState({
      noticeCards: [
        { id: 'n1', kind: 'exam', title: text, subjectIds: ['s-1'], dateCandidates: [], confidence: 'sure', reasons: [], doubts: [], sourceText: text, receivedAt: new Date().toISOString(), seenVia: 1, manyDates: false, due: { start: day.toISOString(), allDay: false, phrase: 'Monday', ambiguous: null, basis: 'explicit' } as never },
      ],
    });
    expect(store.nextExam()?.name).toBe('ZED Internal 1');
    const Classroom = ((await import('../features/classroom/ClassroomPage')) as unknown as Record<string, React.ComponentType>).ClassroomPage;
    const cls = render(Classroom, '/classroom');
    expect(cls).toContain('id="exam"');
    expect(cls).toContain('ZED Internal 1');
    const Subject = ((await import('../features/classroom/SubjectPage')) as unknown as Record<string, React.ComponentType>).SubjectPage;
    const subj = render(Subject, '/classroom/s-1');
    expect(subj).toContain('ZED Internal 1 in 3 days');
    for (const html of [cls, subj]) {
      expect(/.{0,60}Series [12].{0,60}/.exec(html)?.[0]).toBeUndefined();
    }
  });

  it('the same screens do show sample data in the demo, so this test can see a leak', async () => {
    await load(false);
    const Home = ((await import('../features/home/HomePage')) as unknown as Record<string, React.ComponentType>).HomePage;
    const html = render(Home, '/today');
    expect(SEED.some((s) => html.includes(s))).toBe(true);
    // Usually about 300 ms. A cold re-import of the whole demo module graph after resetModules has gone past vitest's
    // 5 s default on Windows (1 run in 3 locally), so this one case gets more room.
  }, 30_000);
});
