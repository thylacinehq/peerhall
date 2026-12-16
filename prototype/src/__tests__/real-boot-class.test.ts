import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeClient } from '../data/api/__tests__/fake-client';

/** The class header is set from class membership, so a timetable read that fails cannot hide the class name. */
const CLASS = {
  class_members: [{ role: 'student', class: { id: 'class-1', college_id: 'col-1', program_id: 'prog-1', semester: 4, division: 'Q', program: { code: 'ECE' }, college: { short: 'TESTC' } } }],
  curricula: [{ id: 'cur-1', label_pack: { stage: 'Term' } }],
  curriculum_courses: [{ stage: 4, course: { id: 's-1', code: 'XYZ401', short_code: 'ZED', title: 'Zebra Studies', credits: 4 } }],
  syllabus_nodes: [{ id: 'm-1', course_id: 's-1', parent_id: null, ordinal: 1, title: 'Stripes' }],
  colleges: [{ id: 'col-1', short: 'TESTC', timezone: 'Africa/Nairobi', date_order: 'ymd' }],
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.doUnmock('../data/api/client');
});

describe('real class header', () => {
  it('names the class and its term even when the timetable read fails, and notices read dates the college way', async () => {
    vi.resetModules();
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout });
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    const { client, raw } = fakeClient(CLASS, {
      respond: (c) => (c.table === 'timetable_entries' ? { data: null, error: { message: 'timetable is down' } } : undefined),
    });
    (raw.auth as Record<string, unknown>).onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
    vi.doMock('../data/api/client', () => ({ makeClient: () => client, supabaseEnv: () => ({ url: 'u', anonKey: 'k' }) }));
    const { loadRealData, realClass } = await import('../data/real-boot');
    await loadRealData();
    expect(realClass).toMatchObject({ label: 'Term 4 ECE Q', college: 'TESTC', termLabel: 'Term 4', timezone: 'Africa/Nairobi', dateOrder: 'ymd' });
    const { classDateCtx } = await import('../features/classroom/noticeCtx');
    expect(classDateCtx()).toEqual({ timeZone: 'Africa/Nairobi', dayFirst: false });
  });
});
