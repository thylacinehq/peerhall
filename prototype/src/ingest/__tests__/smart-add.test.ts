import { describe, expect, it } from 'vitest';
import { routeInput, rowToCard, suggestLayer, type AddInput } from '../smart-add';
import { extractDatedRows } from '../dates-extract';
import { WIDE_CONFIRMERS } from '../notice';
import type { ClassifyPage } from '../classify';

const OPTS = { dayFirst: true, refYear: 2026, board: 'KTU' };
const page = (text: string, extra: Partial<ClassifyPage> = {}): ClassifyPage => ({ text, needsVision: false, unreadable: false, aspect: 0.7, ...extra });
const scan = (): ClassifyPage => page('', { needsVision: true });

const CALENDAR = `Sample Institute of Technology (fictional)
Academic calendar 2026-27, for all departments
Commencement of classes 16.07.2026
Series test I 24.08.2026 to 28.08.2026
Holiday - Onam 25.08.2026
Last working day 20.11.2026
End semester exams 01.12.2026 to 18.12.2026`;

const NOTES = 'Dijkstra finds shortest paths in a graph when no edge weight is negative. A priority queue keeps the frontier. '.repeat(10);
const PAPER = 'Reg No: ____\nUniversity examination\nMax. Marks: 100  Time: 3 hours\nPART A\nAnswer all questions. Each carries 3 marks.\n1. Define a heap.';
const NOTICE = 'CIRCULAR\nAll students are informed that the series test for S5 will be held on 16.12.2026. Principal';

describe('routeInput: by what it is', () => {
  it('typed text is a notice', () => {
    const g = routeInput({ kind: 'text', text: 'Series test for DAA on 16/12, portions module 1 and 2' }, OPTS);
    expect(g.route).toBe('notice');
    expect(g.layer).toBeNull();
  });

  it('pasted text that is a whole calendar is a calendar', () => {
    const g = routeInput({ kind: 'text', text: CALENDAR }, OPTS);
    expect(g.route).toBe('calendar');
    expect(g.extracted?.rows).toHaveLength(5);
    expect(g.alternatives).toEqual(['notice']);
  });

  it('a PDF calendar with a text layer becomes a checklist, with the other routes one tap away', () => {
    const g = routeInput({ kind: 'pdf', name: 'cal.pdf', pages: [page(CALENDAR)] }, OPTS);
    expect(g.route).toBe('calendar');
    expect(g.looksLike).toBe('Academic calendar');
    expect(g.alternatives).toEqual(['notes', 'notice']);
  });

  it('a timetable is named a timetable', () => {
    const t = 'Examination time table\n16.12.2026 FN CST301 Data Structures\n18.12.2026 AN CST303 Networks\n21.12.2026 FN CST305 Systems';
    const g = routeInput({ kind: 'pdf', name: 'tt.pdf', pages: [page(t)] }, OPTS);
    expect(g.route).toBe('calendar');
    expect(g.looksLike).toBe('Timetable');
    expect(g.extracted?.rows.every((r) => r.kind === 'exam')).toBe(true);
  });

  it('notes and question papers go to the notes upload, named by the classifier', () => {
    expect(routeInput({ kind: 'pdf', name: 'n.pdf', pages: [page(NOTES), page(NOTES)] }, OPTS)).toMatchObject({ route: 'notes', looksLike: 'Notes' });
    expect(routeInput({ kind: 'pdf', name: 'p.pdf', pages: [page(PAPER)] }, OPTS)).toMatchObject({ route: 'notes', looksLike: 'Question paper' });
  });

  it('a short circular PDF is one notice', () => {
    const g = routeInput({ kind: 'pdf', name: 'c.pdf', pages: [page(NOTICE)] }, OPTS);
    expect(g.route).toBe('notice');
    expect(g.text).toContain('series test');
  });

  it('a photo, and a PDF with no text layer, are said to be pictures', () => {
    expect(routeInput({ kind: 'image', name: 'IMG_1.jpg' }, OPTS)).toMatchObject({ route: 'photo', looksLike: 'Photo' });
    const input: AddInput = { kind: 'pdf', name: 'scan.pdf', pages: [scan(), scan(), scan(), page('Scanned with an app, page 4 of 4')] };
    expect(routeInput(input, OPTS)).toMatchObject({ route: 'photo', looksLike: 'Scanned PDF' });
  });
});

describe('suggestLayer', () => {
  it('stays with the class unless the words say wider', () => {
    expect(suggestLayer('Submit the CN assignment by Friday', 'KTU')).toBeNull();
    expect(suggestLayer('Principal component analysis assignment', 'KTU')).toBeNull();
    // Mentioning a university exam is still a class notice.
    expect(suggestLayer('University exam for DAA on 16/12', 'KTU')).toBeNull();
  });
  it('the college, for "all departments", an academic calendar or the principal', () => {
    expect(suggestLayer('Holiday for all departments on Monday', 'KTU')).toEqual({ layer: 'college', why: 'It says "all departments"' });
    expect(suggestLayer('Academic calendar, odd semester', 'KTU')?.layer).toBe('college');
    expect(suggestLayer('By order, Principal', 'KTU')?.layer).toBe('college');
  });
  it('everyone on the syllabus, for a calendar naming the board or the university, or all affiliated colleges', () => {
    expect(suggestLayer('KTU academic calendar 2026-27', 'KTU')).toEqual({ layer: 'ktu', why: 'It names KTU' });
    expect(suggestLayer('Academic calendar of the University', null)).toEqual({ layer: 'ktu', why: 'It names the university' });
    expect(suggestLayer('Applies to all affiliated colleges', null)?.layer).toBe('ktu');
  });
  it('the board name comes from data, never a literal', () => {
    expect(suggestLayer('XYZU academic calendar', 'XYZU')?.why).toBe('It names XYZU');
    expect(suggestLayer('KTU academic calendar', 'XYZU')?.layer).toBe('college');
  });
});

describe('rowToCard', () => {
  const row = extractDatedRows('Series test I 24.08.2026 to 28.08.2026', { dayFirst: true, refYear: 2026 }).rows[0];
  it('is a dated, checked card in the class zone', () => {
    const c = rowToCard(row, { timeZone: 'Asia/Kolkata', dayFirst: true }, '2026-07-01T00:00:00Z', 'class');
    expect(c.due).toMatchObject({ start: '2026-08-24T00:00:00+05:30', end: '2026-08-28T00:00:00+05:30', allDay: true });
    expect(c.dueConfirmed).toBe(true);
    expect(c.kind).toBe('series-test');
    expect(c.layer).toBeUndefined();
    expect(c.waiting).toBeUndefined();
  });
  it('a range says its last day in the title, because only the first day is stored', () => {
    const c = rowToCard(row, { timeZone: 'Asia/Kolkata', dayFirst: true }, '2026-07-01T00:00:00Z', 'class');
    expect(c.title).toBe('Series test I, to Fri 28 Aug');
  });
  it('the same row for the class and for the college are two cards', () => {
    const ctx = { timeZone: 'Asia/Kolkata', dayFirst: true };
    expect(rowToCard(row, ctx, 'x', 'class').id).not.toBe(rowToCard(row, ctx, 'x', 'college').id);
  });
  it('never hard-codes a zone', () => {
    const c = rowToCard(row, { timeZone: 'America/New_York', dayFirst: false }, '2026-07-01T00:00:00Z', 'class');
    expect(c.due?.start).toBe('2026-08-24T00:00:00-04:00');
  });
  it('a wider row waits for a second person', () => {
    const c = rowToCard(row, { timeZone: 'Asia/Kolkata', dayFirst: true }, '2026-07-01T00:00:00Z', 'college');
    expect(c).toMatchObject({ layer: 'college', waiting: true });
    expect(WIDE_CONFIRMERS).toBe(2);
  });
});
