import { describe, expect, it } from 'vitest';
import {
  consentInserts, fromDbDay, placementsToTags, roomSlot, studyBlockInsert, studySessionInsert, takedownInsert, timetableToRows,
  toConsent, toKnowledge, toNodes, toPastQuestion, toResource, toStudyBlock, toStudySession, toTakedown, toTimetable, toDbDay,
  type TimetableRow,
} from '../mappers';

describe('weekday mapping', () => {
  it('maps Sunday between 0 and 7 and leaves Monday to Saturday alone', () => {
    expect([0, 1, 5, 6].map(toDbDay)).toEqual([7, 1, 5, 6]);
    expect([7, 1, 5, 6].map(fromDbDay)).toEqual([0, 1, 5, 6]);
  });
});

describe('toNodes', () => {
  it('builds subjects and ordered modules with topic names and M-codes', () => {
    const nodes = toNodes(
      [{ id: 's1', code: 'DAA', course_code: 'PCCST502', name: 'Design and Analysis of Algorithms', credits: '4', semester: 5 }],
      [{ id: 'm2', subject_id: 's1', position: 2, name: 'Divide' }, { id: 'm1', subject_id: 's1', position: 1, name: 'Basics' }],
      [{ id: 't1', module_id: 'm1', name: 'Big O' }, { id: 't2', module_id: 'm1', name: 'Recurrences' }],
    );
    expect(nodes.map((n) => [n.id, n.kind, n.code, n.parentId])).toEqual([
      ['s1', 'subject', 'DAA', null], ['m1', 'module', 'M1', 's1'], ['m2', 'module', 'M2', 's1'],
    ]);
    expect(nodes[1].topics).toEqual(['Big O', 'Recurrences']);
    expect(nodes[0].course).toMatchObject({ code: 'PCCST502', credits: '4' });
    expect(nodes[0].stage).toBe(5);
  });
  it('leaves the stage unset for an unstaged course', () => {
    expect(toNodes([{ id: 's1', code: 'X', course_code: 'X1', name: 'X', credits: null, semester: 0 }], [], [])[0].stage).toBeUndefined();
  });
});

describe('toResource', () => {
  const row = { id: 'f1', uploader_id: 'u1', class_id: 'c1', college_id: 'col1', subject_id: 's1', title: 'Greedy', kind: 'question_paper', share_level: 'ktu', page_count: 14, created_at: '2026-12-01T10:00:00Z' };
  it('maps kind, scope and ownership', () => {
    expect(toResource(row)).toMatchObject({ id: 'f1', kind: 'question-paper', scope: 'global', institutionId: 'col1', nodeId: 's1', pages: 14, uploaderId: 'u1' });
  });
  it('treats class-level sharing as private and an unknown kind as notes', () => {
    expect(toResource({ ...row, share_level: 'class', kind: 'other' })).toMatchObject({ scope: 'private', kind: 'notes' });
  });
  it('tolerates a deleted uploader and unknown page count', () => {
    expect(toResource({ ...row, uploader_id: null, page_count: null })).toMatchObject({ uploaderId: '', pages: undefined });
  });
});

describe('placementsToTags', () => {
  const topics = new Map([['tA', { name: 'Dijkstra', moduleId: 'm3' }], ['tB', { name: 'Prim', moduleId: 'm3' }]]);
  it('joins consecutive pages on one topic and keeps the least confident', () => {
    const tags = placementsToTags(
      [
        { file_id: 'f', page_no: 2, topic_id: 'tA', confidence: 0.9 },
        { file_id: 'f', page_no: 1, topic_id: 'tA', confidence: 0.6 },
        { file_id: 'f', page_no: 3, topic_id: 'tA', confidence: 0.95 },
        { file_id: 'f', page_no: 4, topic_id: 'tB', confidence: 0.8 },
      ],
      topics,
    );
    expect(tags).toEqual([
      { from: 1, to: 3, nodeId: 'm3', topic: 'Dijkstra', conf: 0.6 },
      { from: 4, to: 4, nodeId: 'm3', topic: 'Prim', conf: 0.8 },
    ]);
  });
  it('starts a new range after a gap and skips topics it does not know', () => {
    const tags = placementsToTags(
      [
        { file_id: 'f', page_no: 1, topic_id: 'tA', confidence: 0.9 },
        { file_id: 'f', page_no: 5, topic_id: 'tA', confidence: 0.9 },
        { file_id: 'f', page_no: 2, topic_id: 'gone', confidence: 0.9 },
      ],
      topics,
    );
    expect(tags.map((t) => [t.from, t.to])).toEqual([[1, 1], [5, 5]]);
  });
});

describe('past questions and kept answers', () => {
  it('maps a past question with its topic name and paper link', () => {
    const q = toPastQuestion(
      { id: 'q1', subject_id: 's1', module_id: 'm3', topic_id: 't1', year: 2024, exam: 'series', marks: 3, body: 'Why?', source_college_id: 'col1', file_id: 'f9', page_no: 2 },
      new Map([['t1', { name: 'Dijkstra' }]]),
    );
    expect(q).toEqual({ id: 'q1', text: 'Why?', nodeId: 'm3', topic: 'Dijkstra', year: 2024, exam: 'Series', marks: 3, institutionId: 'col1', paperId: 'f9', page: 2 });
  });
  it('falls back to the subject when there is no module, and to University', () => {
    const q = toPastQuestion({ id: 'q', subject_id: 's1', module_id: null, topic_id: null, year: 2023, exam: 'university', marks: null, body: 'x', source_college_id: null, file_id: null, page_no: null }, new Map());
    expect(q).toMatchObject({ nodeId: 's1', topic: '', exam: 'University', marks: 0, paperId: undefined });
  });
  it('maps a kept answer, keeping the author-less ones', () => {
    const k = toKnowledge({ id: 'k', author_id: null, college_id: 'c', subject_id: null, topic_id: null, title: 'T', body: 'B', share_level: 'public', licence: 'cc-by-sa-4.0', created_at: '2026-12-01T00:00:00Z' });
    expect(k).toMatchObject({ authorId: '', scope: 'global', licence: 'CC BY-SA 4.0' });
  });
});

const row = (weekday: number, s: string, e: string, extra: Partial<TimetableRow> = {}): TimetableRow => ({
  id: `${weekday}${s}`, weekday, starts_at: `${s}:00`, ends_at: `${e}:00`, subject_id: null, room: null, set_by: 'rep1', created_at: '2026-12-02T00:00:00Z', ...extra,
});

describe('toTimetable', () => {
  const rows = [
    row(1, '09:00', '10:00', { subject_id: 'daa' }),
    row(1, '10:00', '11:00', { subject_id: 'cn' }),
    row(1, '14:00', '16:00', { room: 'Networks lab' }),
    row(2, '09:00', '10:00', { subject_id: 'cn' }),
    row(2, '14:00', '15:00', { subject_id: 'ml' }),
    row(2, '15:00', '16:00', { subject_id: 'mc' }),
    row(7, '09:00', '10:00', { subject_id: 'daa' }),
  ];
  const { tt, slots } = toTimetable(rows, { classLabel: 'S5 CSE B' });
  it('derives periods from the shortest distinct times, not the two-hour lab', () => {
    expect(tt.periods.map((p) => `${p.start}-${p.end}`)).toEqual(['09:00-10:00', '10:00-11:00', '14:00-15:00', '15:00-16:00']);
  });
  it('fills every period a long entry covers and leaves the rest free', () => {
    expect(tt.grid[1]).toEqual(['daa', 'cn', roomSlot('Networks lab'), roomSlot('Networks lab')]);
    expect(tt.grid[2]).toEqual(['cn', null, 'ml', 'mc']);
  });
  it('puts Sunday as day 0 and lists days in order', () => {
    expect(tt.days).toEqual([0, 1, 2]);
    expect(tt.grid[0]?.[0]).toBe('daa');
  });
  it('describes room-only entries and marks labs', () => {
    expect(slots[roomSlot('Networks lab')]).toMatchObject({ code: 'Networks lab', lab: true });
  });
  it('records who set it and when', () => {
    expect(tt).toMatchObject({ classLabel: 'S5 CSE B', setBy: 'rep1', updated: '2026-12-02T00:00:00Z' });
  });
  it('survives an empty timetable', () => {
    const e = toTimetable([], { classLabel: 'X' });
    expect(e.tt.periods).toEqual([]);
    expect(e.tt.days).toEqual([]);
  });
  it('round-trips through timetableToRows, merging the lab back into one entry', () => {
    const back = timetableToRows(tt);
    expect(back).toContainEqual({ weekday: 1, starts_at: '14:00', ends_at: '16:00', subject_id: null, room: 'Networks lab' });
    expect(back).toContainEqual({ weekday: 7, starts_at: '09:00', ends_at: '10:00', subject_id: 'daa', room: null });
    // 7 taken entries, and each free period as its own empty row so the bell times survive.
    expect(back.filter((r) => r.subject_id || r.room)).toHaveLength(7);
    expect(back).toContainEqual({ weekday: 2, starts_at: '10:00', ends_at: '11:00', subject_id: null, room: null });
    expect(back).toHaveLength(11);
  });
  it('an empty week round-trips: its days and bell times come back with every period free', () => {
    const week = { ...tt, days: [1, 3] as never[], periods: [{ start: '09:00', end: '09:50' }, { start: '10:00', end: '10:50' }], grid: { 1: [null, null], 3: [null, null] } };
    const again = toTimetable(timetableToRows(week).map((r, i) => row(r.weekday, r.starts_at, r.ends_at, { id: `e${i}` })), { classLabel: 'X' }).tt;
    expect(again.days).toEqual([1, 3]);
    expect(again.periods).toEqual(week.periods);
    expect(again.grid).toEqual({ 1: [null, null], 3: [null, null] });
  });
});

describe('study blocks', () => {
  const subjectOf = (id: string) => (id === 'm3' ? 's1' : id);
  it('keeps the module in the note and the subject in its column', () => {
    const ins = studyBlockInsert({ day: 0, start: '21:00', minutes: 45, nodeId: 'm3' }, 'u1', subjectOf);
    expect(ins).toEqual({ user_id: 'u1', weekday: 7, starts_at: '21:00', ends_at: '21:45', subject_id: 's1', note: 'module:m3' });
    expect(toStudyBlock({ id: 'b', weekday: 7, starts_at: '21:00:00', ends_at: '21:45:00', subject_id: 's1', topic_id: null, note: 'module:m3' })).toEqual({ id: 'b', day: 0, start: '21:00', minutes: 45, nodeId: 'm3' });
  });
  it('falls back to the subject when there is no module note, and to nothing', () => {
    expect(toStudyBlock({ id: 'b', weekday: 2, starts_at: '09:00:00', ends_at: '09:30:00', subject_id: 's1', topic_id: null, note: null }).nodeId).toBe('s1');
    expect(toStudyBlock({ id: 'b', weekday: 2, starts_at: '09:00:00', ends_at: '09:30:00', subject_id: null, topic_id: null, note: null }).nodeId).toBeUndefined();
  });
  it('clamps a block that would cross midnight', () => {
    expect(studyBlockInsert({ day: 1, start: '23:50', minutes: 60 }, 'u', subjectOf).ends_at).toBe('23:59');
  });
});

describe('study sessions', () => {
  it('works the start back from when it was logged, and renames practise', () => {
    expect(toStudySession({ kind: 'practise', minutes: 30, subject_id: 's1', topic_id: null, created_at: '2026-12-10T10:30:00.000Z' })).toEqual({
      start: '2026-12-10T10:00:00.000Z', minutes: 30, nodeId: 's1', kind: 'practice',
    });
  });
  it('writes practice as practise and keeps minutes inside the 1 to 720 check', () => {
    const s = { start: '2026-12-10T10:00:00Z', minutes: 900, nodeId: 'm3', kind: 'practice' as const };
    expect(studySessionInsert(s, 'u1', () => 's1')).toEqual({ user_id: 'u1', kind: 'practise', minutes: 720, subject_id: 's1' });
    expect(studySessionInsert({ ...s, minutes: 0.2, kind: 'read' }, 'u1', () => undefined)).toMatchObject({ kind: 'read', minutes: 1, subject_id: null });
  });
});

describe('takedowns and consent', () => {
  it('packs the reason id and details into the one reason column and reads them back', () => {
    const ins = takedownInsert({ target: 'DAA notes p5', reason: 'copyright', details: 'My scan.', contact: 'a@b.in', link: '/notes/0b7d9b6e-1c2a-4f3e-9a41-0123456789ab?page=5' }, 'u1', 'Aditi');
    expect(ins).toMatchObject({ requester_id: 'u1', requester_name: 'Aditi', file_id: '0b7d9b6e-1c2a-4f3e-9a41-0123456789ab', reason: 'copyright\nMy scan.' });
    const back = toTakedown({ id: 't', reason: ins.reason, target_description: 'DAA notes p5', file_id: ins.file_id, requester_email: 'a@b.in', created_at: '2026-12-01T00:00:00Z', acknowledged_at: '2026-12-01T01:00:00Z', resolved_at: null, resolution_note: null });
    expect(back).toMatchObject({ reason: 'copyright', details: 'My scan.', contact: 'a@b.in', acknowledgedAt: '2026-12-01T01:00:00Z', link: '/notes/0b7d9b6e-1c2a-4f3e-9a41-0123456789ab' });
    expect(back.resolvedAt).toBeUndefined();
  });
  it('does not put a demo (non-uuid) file id into the uuid column', () => {
    expect(takedownInsert({ target: 't', reason: 'other', details: '', contact: 'a@b.in', link: '/notes/r-daa-greedy?page=5' }, 'u', '').file_id).toBeNull();
  });
  it('reads an unpacked reason as other with the text as details', () => {
    expect(toTakedown({ id: 't', reason: 'free text', target_description: null, file_id: null, requester_email: null, created_at: '2026-12-01T00:00:00Z', acknowledged_at: null, resolved_at: null, resolution_note: null })).toMatchObject({ reason: 'other', details: 'free text', target: '' });
  });
  it('turns the latest terms and age rows into a consent, and a withdrawal into none', () => {
    const rows = [
      { kind: 'terms', terms_version: 'v1', granted: true, created_at: '2026-11-01T00:00:00Z' },
      { kind: 'terms', terms_version: 'v2', granted: true, created_at: '2026-12-01T00:00:00Z' },
      { kind: 'age_18', terms_version: null, granted: true, created_at: '2026-12-01T00:00:00Z' },
    ];
    expect(toConsent(rows)).toEqual({ version: 'v2', acceptedAt: '2026-12-01T00:00:00Z', age: 'adult' });
    expect(toConsent([...rows, { kind: 'terms', terms_version: 'v2', granted: false, created_at: '2026-12-05T00:00:00Z' }])).toBeNull();
    expect(toConsent([rows[0]])).toBeNull();
  });
  it('writes the two consent rows', () => {
    expect(consentInserts('v2', 'adult', 'u1')).toEqual([
      { user_id: 'u1', kind: 'terms', terms_version: 'v2', granted: true },
      { user_id: 'u1', kind: 'age_18', granted: true },
    ]);
  });
});
