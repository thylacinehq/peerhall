import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSupabaseApi, TIMETABLE_POLL_MS } from '../supabase';
import { callsTo, fakeClient } from './fake-client';
import { dateCtxFor } from '../../../features/classroom/noticeCtx';

const member = {
  role: 'student',
  class: { id: 'class-1', college_id: 'col-1', program_id: 'prog-1', semester: 6, division: 'B', program: { code: 'CSE' }, college: { short: 'PCE' } },
};

describe('classInfo: the class header comes from membership, not the timetable', () => {
  it('names the class, its college, the term in the curriculum word, and the college zone and date order', async () => {
    const { client } = fakeClient({
      class_members: [member],
      colleges: [{ timezone: 'Europe/Berlin', date_order: 'mdy', universities: { timezone: 'Asia/Kolkata', date_order: 'dmy' } }],
      curricula: [{ label_pack: { stage: 'Term' } }],
      // A timetable read that would fail is never asked.
    });
    const info = await createSupabaseApi(client).classInfo!();
    expect(info).toEqual({ classId: 'class-1', label: 'Term 6 CSE B', collegeShort: 'PCE', termLabel: 'Term 6', timezone: 'Europe/Berlin', dateOrder: 'mdy' });
  });

  it("falls back to the university's region, and a neutral stage word when the curriculum has none", async () => {
    const { client } = fakeClient({
      class_members: [member],
      colleges: [{ timezone: null, date_order: null, universities: [{ timezone: 'Asia/Kolkata', date_order: 'dmy' }] }],
      curricula: [{ label_pack: {} }],
    });
    const info = await createSupabaseApi(client).classInfo!();
    expect(info).toMatchObject({ termLabel: 'Stage 6', timezone: 'Asia/Kolkata', dateOrder: 'dmy' });
  });

  it('still names the class when the region reads fail', async () => {
    const { client } = fakeClient(
      { class_members: [member] },
      { respond: (c) => (c.table === 'colleges' || c.table === 'curricula' ? { data: null, error: { message: 'boom' } } : undefined) },
    );
    const info = await createSupabaseApi(client).classInfo!();
    expect(info).toEqual({ classId: 'class-1', label: 'CSE B', collegeShort: 'PCE', termLabel: 'Stage 6' });
  });

  it('is null for a person with no class yet', async () => {
    const { client } = fakeClient({ class_members: [] });
    expect(await createSupabaseApi(client).classInfo!()).toBeNull();
  });
});

describe('timetable watch: a classmate edit reaches this device', () => {
  // A page: the watch runs only where there is a document to see.
  const doc = { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  beforeEach(() => {
    doc.hidden = false;
    vi.stubGlobal('document', doc);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('checks while watched, tells watchers once when the rows change, and stops when nobody watches', async () => {
    vi.useFakeTimers();
    const tables: Record<string, unknown[]> = { class_members: [member], timetable_entries: [{ id: 'a' }, { id: 'b' }] };
    const { client, calls } = fakeClient(tables);
    const api = createSupabaseApi(client);
    let pings = 0;
    const off = api.subscribe('timetable', () => pings++);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(TIMETABLE_POLL_MS);
    expect(pings).toBe(0);
    tables.timetable_entries = [{ id: 'a' }, { id: 'c' }];
    await vi.advanceTimersByTimeAsync(TIMETABLE_POLL_MS);
    expect(pings).toBe(1);
    await vi.advanceTimersByTimeAsync(TIMETABLE_POLL_MS);
    expect(pings).toBe(1);
    off();
    const before = callsTo(calls, 'timetable_entries').length;
    tables.timetable_entries = [];
    await vi.advanceTimersByTimeAsync(TIMETABLE_POLL_MS * 3);
    expect(callsTo(calls, 'timetable_entries').length).toBe(before);
    expect(pings).toBe(1);
  });

  it('reads nothing while the tab is hidden', async () => {
    vi.useFakeTimers();
    doc.hidden = true;
    const { client, calls } = fakeClient({ class_members: [member], timetable_entries: [] });
    const off = createSupabaseApi(client).subscribe('timetable', () => {});
    await vi.advanceTimersByTimeAsync(TIMETABLE_POLL_MS * 2);
    expect(callsTo(calls, 'timetable_entries')).toHaveLength(0);
    off();
  });
});

describe("notice dates follow the class's college", () => {
  it('uses the college zone and order, with Asia/Kolkata and day first only as the last fallback', () => {
    expect(dateCtxFor({ timezone: 'America/New_York', dateOrder: 'mdy' })).toEqual({ timeZone: 'America/New_York', dayFirst: false });
    expect(dateCtxFor({ timezone: 'Asia/Tokyo', dateOrder: 'ymd' })).toEqual({ timeZone: 'Asia/Tokyo', dayFirst: false });
    expect(dateCtxFor({})).toEqual({ timeZone: 'Asia/Kolkata', dayFirst: true });
    expect(dateCtxFor({ timezone: 'Not/AZone', dateOrder: 'dmy' })).toEqual({ timeZone: 'Asia/Kolkata', dayFirst: true });
  });
});
