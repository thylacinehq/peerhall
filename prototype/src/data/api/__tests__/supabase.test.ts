import { describe, expect, it } from 'vitest';
import { createSupabaseApi, NotSignedIn } from '../supabase';
import { callsTo, fakeClient, ops } from './fake-client';

const member = {
  role: 'rep',
  class: { id: 'class-1', college_id: 'col-1', program_id: 'prog-1', semester: 5, division: 'B', program: { code: 'CSE' }, college: { short: 'PCE' } },
};
const base = {
  class_members: [member],
  curricula: [{ id: 'cur-1' }],
  curriculum_courses: [
    { stage: 5, course: { id: 's-daa', code: 'PCCST502', short_code: 'DAA', title: 'Algorithms', credits: 4 } },
    { stage: 3, course: { id: 's-old', code: 'X', short_code: 'DS', title: 'Data structures', credits: 4 } },
  ],
  // syllabus_nodes answers both reads: top-level modules, then topics under them.
  syllabus_nodes: [
    { id: 'm-1', course_id: 's-daa', parent_id: null, ordinal: 1, title: 'Basics' },
    { id: 'm-3', course_id: 's-daa', parent_id: null, ordinal: 3, title: 'Greedy' },
    { id: 'm-old', course_id: 's-old', parent_id: null, ordinal: 1, title: 'Arrays' },
    { id: 't-dij', course_id: 's-daa', parent_id: 'm-3', ordinal: 1, title: 'Dijkstra' },
  ],
  profiles: [{ id: 'u2', display_name: 'Arjun' }],
  colleges: [{ id: 'col-1', short: 'PCE' }, { id: 'col-2', short: 'MIT' }],
};
const file = (id: string, extra = {}) => ({ id, uploader_id: 'u2', class_id: 'class-1', college_id: 'col-1', subject_id: 's-daa', title: id, kind: 'notes', share_level: 'class', page_count: 4, created_at: '2026-12-01T00:00:00Z', ...extra });

describe('syllabus', () => {
  it('asks for the class program, this semester as own subjects, and builds module codes', async () => {
    const { client, calls } = fakeClient(base);
    const s = await createSupabaseApi(client).syllabus();
    expect(s.subjectIds).toEqual(['s-daa']);
    expect(s.nodes.map((n) => n.id)).toEqual(['s-old', 'm-old', 's-daa', 'm-1', 'm-3']);
    expect(ops(callsTo(calls, 'curricula')[0])).toContain('eq("program_id","prog-1")');
    expect(ops(callsTo(calls, 'curricula')[0])).toContain('eq("status","published")');
    expect(ops(callsTo(calls, 'curriculum_courses')[0])).toContain('eq("curriculum_id","cur-1")');
    // Topics are fetched for this semester's modules only.
    expect(ops(callsTo(calls, 'syllabus_nodes')[1])).toContain('in("parent_id",["m-1","m-3"])');
  });
  it('reports progress as it goes and reads the class only once', async () => {
    const { client, calls } = fakeClient(base);
    const api = createSupabaseApi(client);
    const seen: string[] = [];
    await api.syllabus((d, t, l) => seen.push(`${d}/${t} ${l}`));
    await api.syllabus();
    expect(seen[0]).toBe('0/3 Reading your subjects');
    expect(seen.at(-1)).toMatch(/^3\/3/);
    expect(callsTo(calls, 'class_members')).toHaveLength(1);
    expect(callsTo(calls, 'curriculum_courses')).toHaveLength(1);
  });
});

describe('syllabus with elective baskets', () => {
  const course = (id: string, short: string, category: string) => ({ id, code: `K-${short}`, short_code: short, title: short, credits: 3, category });
  const tables = {
    ...base,
    curriculum_courses: [
      { stage: 5, required: true, group_id: null, course: course('s-daa', 'DAA', 'core') },
      { stage: 5, required: false, group_id: 'g-pe2', course: course('s-ai', 'AI', 'program_elective') },
      { stage: 5, required: false, group_id: 'g-pe2', course: course('s-dm', 'DMIN', 'program_elective') },
      { stage: 5, required: true, group_id: null, course: course('s-nl', 'NL', 'lab') },
      { stage: 6, required: false, group_id: 'g-pe3', course: course('s-dl', 'DL', 'program_elective') },
    ],
    requirement_groups: [{ id: 'g-pe2', name: 'PE-2', n: 1, stage: 5 }],
    enrolments: [{ course_id: 's-dm' }],
  };

  it('gives the student the required courses and their own pick, never the whole basket', async () => {
    const { client, calls } = fakeClient(tables);
    const s = await createSupabaseApi(client).syllabus();
    expect(s.subjectIds).toEqual(['s-daa', 's-dm']);
    expect(s.electives).toEqual([
      { id: 'g-pe2', name: 'PE-2', pick: 1, chosen: ['s-dm'], options: [
        { id: 's-ai', code: 'AI', courseCode: 'K-AI', name: 'AI' }, { id: 's-dm', code: 'DMIN', courseCode: 'K-DMIN', name: 'DMIN' },
      ] },
    ]);
    // Every option is a node, so a file filed under one still has a subject to show.
    expect(s.nodes.find((n) => n.id === 's-ai')?.course?.elective).toBe('PE-2');
    // A lab is not a subject; it is listed with the other courses.
    expect(s.nodes.some((n) => n.id === 's-nl')).toBe(false);
    expect(s.otherCourses).toEqual([{ code: 'K-NL', name: 'NL', credits: 3, how: 'Lab' }]);
    expect(ops(callsTo(calls, 'requirement_groups')[0])).toEqual(expect.arrayContaining(['eq("curriculum_id","cur-1")', 'eq("stage",5)']));
    expect(ops(callsTo(calls, 'enrolments')[0])).toEqual(expect.arrayContaining(['eq("user_id","u1")', 'eq("curriculum_id","cur-1")']));
  });

  it('shows no subject from an unpicked basket', async () => {
    const { client } = fakeClient({ ...tables, enrolments: [] });
    const s = await createSupabaseApi(client).syllabus();
    expect(s.subjectIds).toEqual(['s-daa']);
    expect(s.electives?.[0].chosen).toEqual([]);
  });

  it('records a pick by replacing the basket\'s earlier ones, then reads the syllabus again', async () => {
    const { client, calls } = fakeClient(tables);
    const api = createSupabaseApi(client);
    await api.syllabus();
    await api.chooseElectives('g-pe2', ['s-ai', 's-dl']);
    const [del, ins] = callsTo(calls, 'enrolments').slice(1);
    expect(ops(del)).toEqual(expect.arrayContaining(['delete()', 'eq("user_id","u1")', 'in("course_id",["s-ai","s-dm"])']));
    // An id from another basket is dropped, never recorded.
    expect(ops(ins)).toContain('insert([{"user_id":"u1","curriculum_id":"cur-1","course_id":"s-ai","stage":5}])');
    await api.syllabus();
    expect(callsTo(calls, 'curriculum_courses')).toHaveLength(2);
  });

  it('refuses a basket the class does not have', async () => {
    const { client } = fakeClient(tables);
    await expect(createSupabaseApi(client).chooseElectives('g-nope', ['s-ai'])).rejects.toThrow('not open');
  });
});

describe('class stage', () => {
  const tables = {
    ...base,
    classes: [{ created_at: '2026-06-01T00:00:00Z' }],
    curricula: [{ id: 'cur-1', label_pack: { stage: 'Semester' } }],
    curriculum_courses: [{ stage: 8 }],
    class_stage_changes: [{ changed_at: '2026-07-01T00:00:00Z' }],
  };
  it("reads the stage, the scheme's word and last stage, and the last move", async () => {
    const { client } = fakeClient(tables);
    expect(await createSupabaseApi(client).stage!.get()).toEqual({ classId: 'class-1', stage: 5, count: 8, word: 'Semester', since: '2026-07-01T00:00:00Z' });
  });
  it('counts from the day the class was made when the move log is not there yet', async () => {
    const { client } = fakeClient(tables, { respond: (c) => (c.table === 'class_stage_changes' ? { data: null, error: { message: 'missing', code: '42P01' } } : undefined) });
    const s = await createSupabaseApi(client).stage!.get();
    expect(s?.since).toBe('2026-06-01T00:00:00Z');
  });
  it('moves the class, then reads the class and its subjects again and tells the screens', async () => {
    const { client, calls, rpcCalls } = fakeClient(base);
    const api = createSupabaseApi(client);
    await api.syllabus();
    const told: string[] = [];
    api.subscribe('syllabus', () => told.push('syllabus'));
    await api.stage!.advance(6);
    expect(rpcCalls).toContainEqual({ fn: 'advance_stage', args: { p_class: 'class-1', p_to: 6 } });
    expect(told).toEqual(['syllabus']);
    await api.syllabus();
    expect(callsTo(calls, 'class_members')).toHaveLength(2);
  });
  it('says so in words when the server does not have the move yet', async () => {
    const { client } = fakeClient(tables, { rpc: () => ({ data: null, error: { message: 'no function', code: 'PGRST202' } }) });
    await expect(createSupabaseApi(client).stage!.advance(6)).rejects.toThrow('not switched on yet');
  });
});

describe('notes.list', () => {
  const tables = { ...base, files_shown: [file('f1'), file('f2', { college_id: 'col-2', class_id: null, share_level: 'ktu' })], page_placements: [
    { file_id: 'f1', page_no: 1, topic_id: 't-dij', confidence: 0.9 }, { file_id: 'f1', page_no: 2, topic_id: 't-dij', confidence: 0.8 },
  ] };
  it.each([
    ['class', 'eq("class_id","class-1")'],
    ['college', 'eq("college_id","col-1")'],
  ] as const)('filters the %s circle', async (circle, filter) => {
    const { client, calls } = fakeClient(tables);
    await createSupabaseApi(client).notes.list(circle);
    const q = ops(callsTo(calls, 'files_shown')[0]);
    expect(q).toContain(filter);
    expect(q).toContain('is("taken_down_at",null)');
  });
  it('asks for every visible file in the ktu circle (RLS narrows it)', async () => {
    const { client, calls } = fakeClient(tables);
    await createSupabaseApi(client).notes.list('ktu');
    const q = ops(callsTo(calls, 'files_shown')[0]);
    expect(q.some((x) => x.startsWith('eq('))).toBe(false);
  });
  it('maps files, placed page ranges, colleges and uploader names', async () => {
    const { client, calls } = fakeClient(tables);
    const seen: string[] = [];
    const data = await createSupabaseApi(client).notes.list('class', (d, t) => seen.push(`${d}/${t}`));
    expect(data.files[0].tags).toEqual([{ from: 1, to: 2, nodeId: 'm-3', topic: 'Dijkstra', conf: 0.8 }]);
    expect(data.files[0].file).toMatchObject({ id: 'f1', scope: 'private' });
    expect(data.colleges).toEqual({ 'col-1': 'PCE', 'col-2': 'MIT' });
    expect(data.people).toEqual({ u2: 'Arjun' });
    expect(data.homeCollege).toBe('col-1');
    expect(data.arrivals).toBeNull();
    expect(seen).toEqual(['0/4', '1/4', '2/4', '3/4', '4/4']);
    expect(ops(callsTo(calls, 'page_placements')[0])).toContain('in("file_id",["f1","f2"])');
  });
  it('fetches the topics of a file that sit outside this semester', async () => {
    const { client, calls } = fakeClient({ ...tables, page_placements: [{ file_id: 'f1', page_no: 1, topic_id: 't-far', confidence: 1 }] }, {
      respond: (c) => (c.table === 'syllabus_nodes' && c.ops.some(([n, k]) => n === 'in' && k === 'id') ? { data: [{ id: 't-far', course_id: 's-old', parent_id: 'm-old', ordinal: 1, title: 'Arrays' }], error: null } : undefined),
    });
    const data = await createSupabaseApi(client).notes.list('class');
    expect(data.files[0].tags[0]).toMatchObject({ nodeId: 'm-old', topic: 'Arrays' });
    expect(callsTo(calls, 'syllabus_nodes').some((c) => ops(c).includes('in("id",["t-far"])'))).toBe(true);
  });
  it('skips the placements read when there are no files', async () => {
    const { client, calls } = fakeClient({ ...base, files_shown: [] });
    const data = await createSupabaseApi(client).notes.list('class');
    expect(data.files).toEqual([]);
    expect(callsTo(calls, 'page_placements')).toHaveLength(0);
  });
});

describe('errors', () => {
  it('throws NotSignedIn without a session', async () => {
    const { client } = fakeClient(base, { userId: null });
    await expect(createSupabaseApi(client).notes.list('class')).rejects.toBeInstanceOf(NotSignedIn);
  });
  it('turns a database error into an Error carrying its message and code', async () => {
    const { client } = fakeClient(base, { respond: (c) => (c.table === 'files_shown' ? { data: null, error: { message: 'permission denied', code: '42501' } } : undefined) });
    await expect(createSupabaseApi(client).notes.list('class')).rejects.toMatchObject({ message: 'permission denied', code: '42501' });
  });
  it('says so when the person has not joined a class', async () => {
    const { client } = fakeClient({ ...base, class_members: [] });
    await expect(createSupabaseApi(client).syllabus()).rejects.toMatchObject({ name: 'NoClass' });
  });
  it('retries the class lookup after a failure instead of caching it', async () => {
    let fail = true;
    const { client } = fakeClient(base, { respond: (c) => (fail && c.table === 'class_members' ? { data: null, error: { message: 'down' } } : undefined) });
    const api = createSupabaseApi(client);
    await expect(api.syllabus()).rejects.toThrow('down');
    fail = false;
    await expect(api.syllabus()).resolves.toBeTruthy();
  });
});

describe('class label', () => {
  it('names the stage with the curriculum term word', async () => {
    const { client } = fakeClient({ ...base, curricula: [{ id: 'cur-1', label_pack: { stage: 'Semester' } }] });
    expect((await createSupabaseApi(client).classInfo!())?.label).toBe('Semester 5 CSE B');
  });
  it('keeps the class name when the curriculum read fails', async () => {
    const { client } = fakeClient(base, { respond: (c) => (c.table === 'curricula' ? { data: null, error: { message: 'nope' } } : undefined) });
    expect((await createSupabaseApi(client).classInfo!())?.label).toBe('CSE B');
  });
});

describe('timetable', () => {
  const entries = [
    { id: 'e1', weekday: 1, starts_at: '09:00:00', ends_at: '10:00:00', subject_id: 's-daa', room: null, set_by: 'u2', created_at: '2026-12-01T00:00:00Z' },
    { id: 'e2', weekday: 1, starts_at: '10:00:00', ends_at: '11:00:00', subject_id: null, room: 'Networks lab', set_by: 'u2', created_at: '2026-12-01T00:00:00Z' },
  ];
  it('reads the class timetable with slot info, rep name and edit rights', async () => {
    const { client, calls } = fakeClient({ ...base, timetable_entries: entries });
    const td = await createSupabaseApi(client).timetable.get();
    expect(ops(callsTo(calls, 'timetable_entries')[0])).toContain('eq("class_id","class-1")');
    // No term word in the curriculum: programme and division only, never a made-up stage code.
    expect(td.tt.classLabel).toBe('CSE B');
    expect(td.slots['s-daa']).toMatchObject({ code: 'DAA', subjectId: 's-daa' });
    expect(td.slots['room:Networks lab'].lab).toBe(true);
    expect(td.setByName).toBe('Arjun');
    expect(td.collegeShort).toBe('PCE');
    expect(td.editableBy).toBe('member');
  });
  it('a plain student can edit the class timetable too (no rep gate)', async () => {
    const { client } = fakeClient({ ...base, class_members: [{ ...member, role: 'student' }], timetable_entries: entries });
    const api = createSupabaseApi(client);
    expect((await api.timetable.get()).editableBy).toBe('member');
    await expect(api.timetable.setSlot(1, 0, null)).resolves.toBeUndefined();
  });
  it('an edit sends the whole week to replace_timetable, one transaction on the server', async () => {
    const { client, calls, rpcCalls } = fakeClient({ ...base, timetable_entries: entries });
    await createSupabaseApi(client).timetable.setSlot(1, 1, 's-daa');
    expect(rpcCalls.map((c) => c.fn)).toEqual(['replace_timetable']);
    const args = rpcCalls[0].args as { p_class: string; p_rows: { weekday: number; starts_at: string; subject_id: string | null }[]; p_if_empty: boolean };
    expect(args.p_class).toBe('class-1');
    expect(args.p_if_empty).toBe(false);
    expect(args.p_rows).toContainEqual({ weekday: 1, starts_at: '09:00', ends_at: '11:00', subject_id: 's-daa', room: null });
    // Nothing is written row by row when the function is there.
    expect(callsTo(calls, 'timetable_entries').map((c) => c.ops[0][0])).toEqual(['select']);
  });
  it('sets up an empty week: every period free, refused by the server if someone got there first', async () => {
    const { client, rpcCalls } = fakeClient({ ...base, timetable_entries: [] });
    const api = createSupabaseApi(client);
    await api.timetable.setUp({ days: [1, 2], periods: [{ start: '09:00', end: '09:50' }, { start: '10:00', end: '10:50' }] });
    const args = rpcCalls[0].args as { p_rows: unknown[]; p_if_empty: boolean };
    expect(args.p_if_empty).toBe(true);
    expect(args.p_rows).toHaveLength(4);
    expect(args.p_rows).toContainEqual({ weekday: 2, starts_at: '10:00', ends_at: '10:50', subject_id: null, room: null });

    const raced = fakeClient({ ...base, timetable_entries: [] }, { rpc: () => ({ data: null, error: { message: 'the class timetable is already set', code: 'PH0TT' } }) });
    await expect(createSupabaseApi(raced.client).timetable.setUp({ days: [1], periods: [{ start: '09:00', end: '10:00' }] })).rejects.toThrow(/just set the week/);
    const has = fakeClient({ ...base, timetable_entries: entries });
    await expect(createSupabaseApi(has.client).timetable.setUp({ days: [1], periods: [{ start: '09:00', end: '10:00' }] })).rejects.toThrow(/already has a week/);
    expect(has.rpcCalls).toEqual([]);
  });
  it('before the migration is applied, an edit inserts the new rows first and deletes the old ones after', async () => {
    const { client, calls } = fakeClient({ ...base, timetable_entries: entries }, { rpc: () => ({ data: null, error: { message: 'not found', code: 'PGRST202' } }) });
    await createSupabaseApi(client).timetable.setSlot(1, 1, 's-daa');
    const tt = callsTo(calls, 'timetable_entries');
    const kinds = tt.map((c) => c.ops[0][0]);
    expect(kinds).toEqual(['select', 'insert', 'delete']);
    const inserted = tt[1].ops[0][1] as { class_id: string; set_by: string; subject_id: string | null }[];
    expect(inserted.every((r) => r.class_id === 'class-1' && r.set_by === 'u1')).toBe(true);
    expect(ops(tt[2])).toContain('in("id",["e1","e2"])');
  });
});

describe('study blocks and sessions', () => {
  it('inserts a block with the subject and module note, and tells subscribers', async () => {
    const { client, calls } = fakeClient(base);
    const api = createSupabaseApi(client);
    let pings = 0;
    api.subscribe('blocks', () => pings++);
    await api.studyBlocks.add({ day: 2, start: '21:00', minutes: 30, nodeId: 'm-3' });
    expect(callsTo(calls, 'study_blocks')[0].ops[0]).toEqual(['insert', { user_id: 'u1', weekday: 2, starts_at: '21:00', ends_at: '21:30', subject_id: 's-daa', note: 'module:m-3' }]);
    expect(pings).toBe(1);
  });
  it('removes by id', async () => {
    const { client, calls } = fakeClient(base);
    await createSupabaseApi(client).studyBlocks.remove('b1');
    expect(ops(callsTo(calls, 'study_blocks')[0])).toEqual(['delete()', 'eq("id","b1")']);
  });
  it('reads only the last 35 days of sessions', async () => {
    const { client, calls } = fakeClient({ ...base, study_sessions: [{ kind: 'read', minutes: 20, subject_id: 's-daa', topic_id: null, created_at: '2026-12-10T10:20:00Z' }] });
    const list = await createSupabaseApi(client).sessions.list();
    expect(list[0]).toMatchObject({ minutes: 20, kind: 'read', start: '2026-12-10T10:00:00.000Z' });
    const gte = callsTo(calls, 'study_sessions')[0].ops.find(([n]) => n === 'gte')!;
    expect(Date.now() - new Date(gte[2] as string).getTime()).toBeGreaterThan(34.9 * 86400000);
  });
  it('records a session', async () => {
    const { client, calls } = fakeClient(base);
    await createSupabaseApi(client).sessions.record({ start: '2026-12-10T10:00:00Z', minutes: 25, nodeId: 'm-3', kind: 'practice' });
    expect(callsTo(calls, 'study_sessions')[0].ops[0]).toEqual(['insert', { user_id: 'u1', kind: 'practise', minutes: 25, subject_id: 's-daa' }]);
  });
});

describe('past questions, kept answers, messages, legal', () => {
  it('filters past questions by module and by topic name', async () => {
    const { client, calls } = fakeClient({ ...base, past_questions: [] });
    await createSupabaseApi(client).pastQuestions.list({ nodeId: 'm-3', topic: 'Dijkstra' });
    const q = ops(callsTo(calls, 'past_questions')[0]);
    expect(q).toContain('eq("module_id","m-3")');
    expect(q).toContain('eq("topic_id","t-dij")');
    expect(q).toContain('order("year",{"ascending":false})');
  });
  it('with no node asks only for this stage subjects, so counts never include other stages', async () => {
    const { client, calls } = fakeClient({ ...base, past_questions: [] });
    await createSupabaseApi(client).pastQuestions.list({});
    const q = ops(callsTo(calls, 'past_questions')[0]);
    expect(q).toContain('in("subject_id",["s-daa"])');
    expect(q.some((o) => o.startsWith('eq("module_id"'))).toBe(false);
  });
  it('returns nothing for a topic name it does not know instead of an unfiltered list', async () => {
    const { client, calls } = fakeClient({ ...base, past_questions: [{ id: 'x' }] });
    expect(await createSupabaseApi(client).pastQuestions.list({ nodeId: 'm-3', topic: 'Nope' })).toEqual([]);
    expect(callsTo(calls, 'past_questions')).toHaveLength(0);
  });
  it('keeps kept answers out of a real class: nothing is read, nothing is listed (audit #42)', async () => {
    const { client, calls } = fakeClient({ ...base, kept_answers: [{ id: 'k1', author_id: 'u2', title: 'x', body: 'y' }] });
    expect(await createSupabaseApi(client).keptAnswers.list({ nodeId: 'm-3' })).toEqual([]);
    expect(callsTo(calls, 'kept_answers')).toHaveLength(0);
  });
  it('flags go to the moderator queue: flag_file for a file, flag_item for a notice (audit #32)', async () => {
    const { client, rpcCalls } = fakeClient({ ...base }, { rpc: () => ({ data: null, error: null }) });
    const api = createSupabaseApi(client);
    await api.files.flag('f-1', '  wrong subject ');
    await api.notices.flag('i-1', '   ');
    expect(rpcCalls).toContainEqual({ fn: 'flag_file', args: { p_file: 'f-1', p_reason: 'wrong subject' } });
    expect(rpcCalls).toContainEqual({ fn: 'flag_item', args: { p_item: 'i-1', p_reason: null } });
  });
  it('drops kept-answer hits from server search, so no card opens an empty kept sheet', async () => {
    const hits = [
      { kind: 'kept', ref_id: 'k1', page_no: null, ring: 0, rank: 1, snippet: 'a' },
      { kind: 'pyq', ref_id: 'q1', page_no: null, ring: 0, rank: 0.5, snippet: 'b' },
    ];
    const { client } = fakeClient({ ...base }, { rpc: (fn) => (fn === 'search_all' ? { data: hits, error: null } : { data: null, error: null }) });
    const out = await createSupabaseApi(client).search.pages('graph');
    expect(out?.map((h) => h.kind)).toEqual(['pyq']);
  });
  it('lists class messages oldest first and posts as the signed-in author', async () => {
    const rows = [
      { id: 'b', class_id: 'class-1', author_id: 'u2', body: 'later', created_at: '2026-12-02T00:00:00Z' },
      { id: 'a', class_id: 'class-1', author_id: 'u2', body: 'first', created_at: '2026-12-01T00:00:00Z' },
    ];
    const { client, calls } = fakeClient({ ...base, class_messages: rows });
    const api = createSupabaseApi(client);
    expect((await api.classMessages.list()).map((m) => m.id)).toEqual(['a', 'b']);
    await api.classMessages.post('hello');
    expect(callsTo(calls, 'class_messages')[1].ops[0]).toEqual(['insert', { class_id: 'class-1', author_id: 'u1', body: 'hello' }]);
  });
  it('records consent as two rows and reads it back as null when none', async () => {
    const { client, calls } = fakeClient({ ...base, consents: [] });
    const api = createSupabaseApi(client);
    expect(await api.consent.current()).toBeNull();
    await api.consent.record('v1', 'adult');
    expect((callsTo(calls, 'consents')[1].ops[0][1] as unknown[]).length).toBe(2);
  });
  it('files a takedown for the signed-in requester and returns its id', async () => {
    const { client, calls } = fakeClient({ ...base, takedown_requests: [{ id: 'td-1' }] });
    const id = await createSupabaseApi(client).takedowns.file({ target: 'X', reason: 'other', details: 'd', contact: 'a@b.in' });
    expect(id).toBe('td-1');
    const ins = callsTo(calls, 'takedown_requests')[0].ops[0][1] as { requester_id: string; requester_name: string };
    expect(ins.requester_id).toBe('u1');
    expect(ins.requester_name).toBe('Student');
  });
  it('has no per-module progress yet', async () => {
    const { client } = fakeClient(base);
    expect(await createSupabaseApi(client).progress.list()).toEqual([]);
  });
});

describe('notice confirmers and group invites', () => {
  it('item_confirmers maps names and the not-counted flag, and passes only the item id', async () => {
    const { client, rpcCalls } = fakeClient(base, {
      rpc: () => ({ data: [{ display_name: 'Anu', kind: 'post', at: 'x', counts: true, new_member: false }, { display_name: 'Ravi', kind: 'confirm', at: 'y', counts: false, new_member: true }], error: null }),
    });
    const r = await createSupabaseApi(client).notices.confirmers('item-1');
    expect(rpcCalls).toEqual([{ fn: 'item_confirmers', args: { p_item: 'item-1' } }]);
    expect(r).toEqual([{ name: 'Anu', counts: true, newMember: false }, { name: 'Ravi', counts: false, newMember: true }]);
  });
  it('lists invites from my_group_invites', async () => {
    const { client, rpcCalls } = fakeClient(base, { rpc: () => ({ data: [{ conversation_id: 'g1', group_name: 'Exam week', invited_by_name: 'Ana', created_at: 't' }], error: null }) });
    expect(await createSupabaseApi(client).groups.invites()).toEqual([{ id: 'g1', groupName: 'Exam week', invitedBy: 'Ana', at: 't' }]);
    expect(rpcCalls[0].fn).toBe('my_group_invites');
  });
  it('accept and add call the server functions; decline deletes only my own invite', async () => {
    const { client, rpcCalls, calls } = fakeClient(base, { rpc: (fn) => ({ data: fn === 'add_to_group' ? 'invited' : null, error: null }) });
    const api = createSupabaseApi(client);
    await api.groups.accept('g1');
    expect(await api.groups.add('g1', 'u2')).toBe('invited');
    expect(rpcCalls).toEqual([{ fn: 'accept_group_invite', args: { p_conversation: 'g1' } }, { fn: 'add_to_group', args: { p_conversation: 'g1', p_user: 'u2' } }]);
    await api.groups.decline('g1');
    const del = callsTo(calls, 'conversation_invites')[0];
    expect(ops(del)).toEqual(['delete()', 'eq("conversation_id","g1")', 'eq("invitee_id","u1")']);
  });
  it('lists classmates without me', async () => {
    const { client } = fakeClient({ ...base, class_members: [member, { user_id: 'u1' }, { user_id: 'u2' }] });
    expect(await createSupabaseApi(client).groups.classmates()).toEqual([{ id: 'u2', name: 'Arjun' }]);
  });
  it('turns a server refusal into an error', async () => {
    const { client } = fakeClient(base, { rpc: () => ({ data: null, error: { message: 'only the creator of a group can add people', code: '42501' } }) });
    await expect(createSupabaseApi(client).groups.add('g1', 'u2')).rejects.toThrow(/creator/);
  });
});
