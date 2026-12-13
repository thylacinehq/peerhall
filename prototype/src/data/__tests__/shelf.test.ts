import { describe, expect, it } from 'vitest';
import {
  NEED_MIN, POP_CAP, SHELF_MAX, daysPhrase, eligible, needOf, pagesPhrase, popularity, qualityOf, scoreOf, shelf, shelfTop, weekKey,
  type Candidate, type ShelfInput,
} from '../shelf';
import { dailySuggestion, freshRecord, type Content } from '../reveal';

const NOW = new Date('2026-12-14T10:00:00Z');
const cand = (id: string, over: Partial<Candidate> = {}): Candidate => ({
  fileId: id, title: id, from: 1, to: 8, moduleId: 'daa-m3', moduleLabel: 'DAA Module 3', role: 'notes', confidence: 'high', legibility: 1, scope: 'class', ...over,
});
const base = (over: Partial<ShelfInput> = {}): ShelfInput => ({
  now: NOW,
  candidates: [],
  exam: { name: 'Series 2', daysLeft: 6, portion: ['daa-m3', 'daa-m4', 'cn-m3'] },
  practice: {},
  openedAt: {},
  personalise: false,
  scheme: '2024',
  classSize: 58,
  ...over,
});

describe('need', () => {
  it('urgency falls as the exam gets further away, and is zero outside the portion', () => {
    const a = needOf('daa-m3', base({ exam: { name: 'S2', daysLeft: 0, portion: ['daa-m3'] } }));
    const b = needOf('daa-m3', base({ exam: { name: 'S2', daysLeft: 7, portion: ['daa-m3'] } }));
    const c = needOf('daa-m3', base({ exam: { name: 'S2', daysLeft: 28, portion: ['daa-m3'] } }));
    expect([a.urgency, b.urgency, c.urgency]).toEqual([1, 0.5, 0.2]);
    expect(needOf('ml-m1', base()).urgency).toBe(0);
  });
  it('without the personalise consent the student\'s own data is not read at all', () => {
    const own = { practice: { 'daa-m3': { right: 1, wrong: 9 } }, openedAt: { 'node:daa-m3': NOW.toISOString() } };
    expect(needOf('daa-m3', base({ ...own, personalise: false }))).toEqual(needOf('daa-m3', base({ practice: {}, openedAt: {}, personalise: false })));
    expect(needOf('daa-m3', base({ ...own, personalise: true })).accuracy).toBe(0.1);
  });
  it('weakness needs three answers before it counts; unopened needs 14 days and a place in the portion', () => {
    const few = needOf('daa-m3', base({ personalise: true, practice: { 'daa-m3': { right: 0, wrong: 2 } } }));
    expect(few.accuracy).toBeNull();
    expect(few.weakness).toBe(0.3);
    const weak = needOf('daa-m3', base({ personalise: true, practice: { 'daa-m3': { right: 4, wrong: 6 } } }));
    expect(weak.weakness).toBeCloseTo(1 - 5.2 / 12, 5);
    const fresh = needOf('daa-m3', base({ personalise: true, openedAt: { 'node:daa-m3': new Date(NOW.getTime() - 3 * 86400000).toISOString() } }));
    const stale = needOf('daa-m3', base({ personalise: true, openedAt: { 'node:daa-m3': new Date(NOW.getTime() - 20 * 86400000).toISOString() } }));
    expect([fresh.unopened, stale.unopened]).toEqual([0, 1]);
    expect(needOf('ml-m1', base({ personalise: true })).unopened).toBe(0);
  });
});

describe('eligibility and quality', () => {
  it('leaves out the wrong scheme, low confidence, taken-down files, notices and unreadable files', () => {
    const i = base();
    expect(eligible(cand('a'), i)).toBe(true);
    expect(eligible(cand('a', { scheme: '2019' }), i)).toBe(false);
    expect(eligible(cand('a', { scheme: '2024' }), i)).toBe(true);
    expect(eligible(cand('a', { scheme: '2019' }), base({ scheme: undefined }))).toBe(true);
    expect(eligible(cand('a', { confidence: 'low' }), i)).toBe(false);
    expect(eligible(cand('a', { takenDown: true }), i)).toBe(false);
    expect(eligible(cand('a', { role: 'notice' }), i)).toBe(false);
    expect(eligible(cand('a', { role: 'syllabus' }), i)).toBe(false);
    expect(eligible(cand('a', { legibility: 0.2 }), i)).toBe(false);
  });
  it('quality: checked beats high beats medium, and legibility and trust multiply', () => {
    expect(qualityOf(cand('a', { confidence: 'checked' }))).toBe(1);
    expect(qualityOf(cand('a', { confidence: 'high' }))).toBe(0.9);
    expect(qualityOf(cand('a', { confidence: 'medium' }))).toBe(0.6);
    expect(qualityOf(cand('a', { confidence: 'checked', legibility: 0.5, trust: 1.2 }))).toBeCloseTo(0.6, 5);
    expect(qualityOf(cand('a', { confidence: 'checked', trust: 9 }))).toBe(1.2);
  });
});

describe('ranking', () => {
  it('a module in the exam portion beats one outside it', () => {
    const p = shelf(base({ candidates: [cand('out', { moduleId: 'ml-m1', moduleLabel: 'ML Module 1' }), cand('in')] }));
    expect(p.map((x) => x.candidate.fileId)).toEqual(['in']); // the outside one has no need at all
  });
  it('within a week of the exam a question paper beats notes; earlier, notes beat the paper', () => {
    const c = [cand('n', { role: 'notes' }), cand('p', { role: 'paper' })];
    expect(shelf(base({ candidates: c })).map((x) => x.candidate.fileId)).toEqual(['p', 'n']);
    const early = base({ candidates: c, exam: { name: 'Series 2', daysLeft: 12, portion: ['daa-m3'] } });
    expect(shelf(early).map((x) => x.candidate.fileId)).toEqual(['n', 'p']);
  });
  it('class beats college beats the same syllabus elsewhere, all else equal', () => {
    const i = base();
    const [cls, col, syl] = (['class', 'college', 'syllabus'] as const).map((scope) => scoreOf(cand('x', { scope }), i).score);
    expect(cls).toBeGreaterThan(col);
    expect(col).toBeGreaterThan(syl);
    const p = shelf(base({ candidates: [cand('syl', { scope: 'syllabus', role: 'paper' }), cand('cls', { scope: 'class', role: 'paper', from: 20, to: 30 })] }));
    expect(p.map((x) => x.candidate.fileId)).toEqual(['cls', 'syl']);
  });
  it('a weak module outranks a strong one with the same exam date', () => {
    const c = [cand('strong', { moduleId: 'daa-m4', moduleLabel: 'DAA Module 4' }), cand('weak')];
    const i = base({ candidates: c, personalise: true, practice: { 'daa-m3': { right: 3, wrong: 7 }, 'daa-m4': { right: 9, wrong: 1 } } });
    expect(shelf(i).map((x) => x.candidate.fileId)).toEqual(['weak', 'strong']);
  });
  it('quality matters: a checked range beats an unchecked one', () => {
    const p = shelf(base({ candidates: [cand('med', { confidence: 'medium' }), cand('chk', { confidence: 'checked' })] }));
    expect(p[0].candidate.fileId).toBe('chk');
  });
  it('the same pages uploaded twice appear once, as the better copy', () => {
    const c = [cand('x1', { dupKey: 'sha-1', confidence: 'medium' }), cand('x2', { dupKey: 'sha-1', confidence: 'checked' })];
    const p = shelf(base({ candidates: c }));
    expect(p.map((x) => x.candidate.fileId)).toEqual(['x2']);
  });
  it('is stable: the same input gives the same shelf', () => {
    const c = Array.from({ length: 8 }, (_, i) => cand(`f${i}`, { moduleId: i % 2 ? 'daa-m4' : 'cn-m3', moduleLabel: 'M', role: i % 3 ? 'notes' : 'paper' }));
    const i = base({ candidates: c });
    expect(shelf(i)).toEqual(shelf({ ...i, candidates: [...c].reverse() }));
  });
});

describe('caps', () => {
  const many = (n: number, over: (i: number) => Partial<Candidate>) => Array.from({ length: n }, (_, i) => cand(`f${i}`, over(i)));
  it('never more than three', () => {
    const p = shelf(base({ candidates: many(20, (i) => ({ moduleId: ['daa-m3', 'daa-m4', 'cn-m3'][i % 3], moduleLabel: 'm' + (i % 3), role: i % 2 ? 'notes' : 'paper' })) }));
    expect(p.length).toBe(SHELF_MAX);
    expect(shelf(base({ candidates: many(20, () => ({})), max: 10 })).length).toBeLessThanOrEqual(3);
  });
  it('one module takes at most two of three, one role at most two of three', () => {
    const p = shelf(base({ candidates: many(10, (i) => ({ from: i * 10 + 1, to: i * 10 + 8, moduleId: i < 8 ? 'daa-m3' : 'daa-m4', moduleLabel: i < 8 ? 'A' : 'B' })) }));
    const byMod = (m: string) => p.filter((x) => x.candidate.moduleId === m).length;
    expect(byMod('daa-m3')).toBeLessThanOrEqual(2);
    expect(p.filter((x) => x.candidate.role === 'notes').length).toBeLessThanOrEqual(2);
  });
  it('popularity adds at most 15%, and only from 5 classmates in a class of 8 or more', () => {
    expect(popularity(cand('a', { helpful: 4 }), 58)).toBe(0);
    expect(popularity(cand('a', { helpful: 40 }), 7)).toBe(0);
    expect(popularity(cand('a', { helpful: 5 }), 58)).toBeGreaterThan(0);
    expect(popularity(cand('a', { helpful: 100000 }), 58)).toBeCloseTo(POP_CAP, 10);
    const i = base();
    const plain = scoreOf(cand('a'), i).score;
    const famous = scoreOf(cand('a', { helpful: 100000, kept: 100000 }), i).score;
    expect(famous / plain).toBeLessThanOrEqual(1 + POP_CAP + 1e-9);
  });
  it('a hugely popular middling file does not beat a clearly better one', () => {
    const p = shelf(base({ candidates: [cand('pop', { confidence: 'medium', helpful: 500 }), cand('good', { confidence: 'checked' })] }));
    expect(p[0].candidate.fileId).toBe('good');
  });
});

describe('exploration slot', () => {
  const pool = (n: number) => Array.from({ length: n }, (_, i) => cand(`f${String(i).padStart(2, '0')}`, { moduleId: ['daa-m3', 'daa-m4', 'cn-m3'][i % 3], moduleLabel: 'M' + (i % 3), role: i % 2 ? 'notes' : 'paper', confidence: 'checked' }));
  it('the third pick is the exploration pick, held still for the week and not the same every week', () => {
    const i = base({ candidates: pool(12) });
    const a = shelf(i);
    expect(a[2].slot).toBe('explore');
    expect(a[0].slot).toBe('need');
    expect(shelf({ ...i, now: new Date(NOW.getTime() + 2 * 86400000) })[2].candidate.fileId).toBe(a[2].candidate.fileId); // same week
    const others = new Set([0, 1, 2, 3, 4, 5, 6, 7].map((w) => shelf({ ...i, now: new Date(NOW.getTime() + w * 7 * 86400000) })[2].candidate.fileId));
    expect(others.size).toBeGreaterThan(1);
  });
  it('an exploration pick is a good item (quality at least 0.9), never a medium one', () => {
    const c = [...pool(3), ...Array.from({ length: 6 }, (_, i) => cand(`m${i}`, { confidence: 'medium', moduleId: 'daa-m4', moduleLabel: 'B', role: 'lab' }))];
    const p = shelf(base({ candidates: c }));
    for (const x of p.filter((y) => y.slot === 'explore')) expect(qualityOf(x.candidate)).toBeGreaterThanOrEqual(0.9);
  });
  it('with the consent, files already opened are not "new"', () => {
    const c = pool(6);
    const i = base({ candidates: c, personalise: true });
    const first = shelf(i);
    const ex = first.find((x) => x.slot === 'explore');
    expect(ex).toBeTruthy();
    const next = shelf({ ...i, openedAt: { [ex?.candidate.fileId as string]: NOW.toISOString() } });
    expect(next.find((x) => x.slot === 'explore')?.candidate.fileId).not.toBe(ex?.candidate.fileId);
  });
  it('with too few items there is simply no exploration pick', () => {
    expect(shelf(base({ candidates: [cand('only')] })).map((x) => x.slot)).toEqual(['need']);
  });
});

describe('reasons', () => {
  it('the exam sentence leads, with the days, and a practice line only with consent and 3+ answers', () => {
    const own = { practice: { 'daa-m3': { right: 4, wrong: 6 } } };
    const off = shelf(base({ candidates: [cand('a')], ...own }))[0];
    expect(off.reasons[0]).toBe('Series 2 covers DAA Module 3 in 6 days.');
    expect(off.reasons.join(' ')).not.toMatch(/practice/);
    const on = shelf(base({ candidates: [cand('a')], personalise: true, ...own }))[0];
    expect(on.reasons).toEqual(['Series 2 covers DAA Module 3 in 6 days.', 'Your last practice there was 40%.']);
  });
  it('a second pick in the same module does not repeat the first one\'s exam sentence', () => {
    const p = shelf(base({ candidates: [cand('a', { role: 'paper' }), cand('b', { from: 20, to: 30 })] }));
    expect(p[0].reasons[0]).toContain('Series 2 covers');
    expect(p[1].reasons[0]).toBe('More for DAA Module 3.');
    expect(p[1].reasons.join(' ')).not.toContain('Series 2 covers');
  });
  it('never more than two reasons', () => {
    const p = shelf(base({ candidates: [cand('a', { role: 'paper', scope: 'college', scheme: '2024', confidence: 'checked', kept: 12 })], personalise: true, practice: { 'daa-m3': { right: 1, wrong: 9 } } }));
    expect(p[0].reasons.length).toBeLessThanOrEqual(2);
  });
  it('a weak module outside the exam portion is explained by the practice', () => {
    const i = base({ candidates: [cand('a', { moduleId: 'ml-m1', moduleLabel: 'ML Module 1' })], personalise: true, practice: { 'ml-m1': { right: 1, wrong: 9 } }, exam: { name: 'Series 2', daysLeft: 6, portion: ['daa-m3'] } });
    const p = shelf(i);
    expect(p[0].reasons[0]).toBe('Your practice on ML Module 1 is at 10%.');
  });
  it('an unopened module in the portion says so', () => {
    const i = base({ candidates: [cand('a')], personalise: true, exam: { name: 'Series 2', daysLeft: 20, portion: ['daa-m3'] }, openedAt: {} });
    expect(shelf(i)[0].reasons[0]).toMatch(/not opened it this fortnight/);
  });
  it('a class count is quoted only at 5 or more in a class of 8 or more', () => {
    const text = (kept: number, classSize: number) => shelf(base({ candidates: [cand('a', { kept })], classSize }))[0].reasons.join(' ');
    expect(text(9, 58)).toContain('Kept by 9 in your class.');
    expect(text(4, 58)).not.toContain('Kept by');
    expect(text(9, 6)).not.toContain('Kept by');
  });
  it('other colleges are labelled, with the scheme', () => {
    const r = shelf(base({ candidates: [cand('a', { scope: 'college', scheme: '2024' })] }))[0].reasons.join(' ');
    expect(r).toContain('From another college, same 2024 scheme.');
  });
  it('words for days and pages', () => {
    expect([daysPhrase(0), daysPhrase(1), daysPhrase(6)]).toEqual(['today', 'tomorrow', 'in 6 days']);
    expect([pagesPhrase(cand('a', { from: 3, to: 3 })), pagesPhrase(cand('a', { from: 12, to: 19 }))]).toEqual(['page 3', 'pages 12-19']);
  });
  it('no reason mentions another student, marks or attendance', () => {
    const p = shelf(base({ candidates: [cand('a', { kept: 30, scope: 'college', role: 'paper' })], personalise: true, practice: { 'daa-m3': { right: 2, wrong: 8 } } }));
    expect(p.flatMap((x) => x.reasons).join(' ')).not.toMatch(/marks|attendance|scored|classmates who|topper/i);
  });
});

describe('cold start', () => {
  it('a brand-new class with no uploads: other colleges\' material for the exam portion, labelled', () => {
    const c = [
      cand('pyq1', { scope: 'syllabus', role: 'paper', scheme: '2024', confidence: 'checked', moduleId: 'daa-m3' }),
      cand('notes1', { scope: 'college', scheme: '2024', moduleId: 'daa-m4', moduleLabel: 'DAA Module 4' }),
      cand('oldscheme', { scope: 'syllabus', scheme: '2019' }),
    ];
    const p = shelf(base({ candidates: c, classSize: 1 }));
    expect(p.map((x) => x.candidate.fileId).sort()).toEqual(['notes1', 'pyq1']);
    for (const x of p) expect(x.reasons.join(' ')).toContain('From another college');
  });
  it('a new student, no consent, no history: still gets the exam portion and nothing else', () => {
    const p = shelf(base({ candidates: [cand('a')], practice: {}, openedAt: {}, personalise: false }));
    expect(p).toHaveLength(1);
    expect(p[0].reasons[0]).toBe('Series 2 covers DAA Module 3 in 6 days.');
  });
  it('no exam date and no consent means an empty shelf, which is correct', () => {
    expect(shelf(base({ exam: undefined, candidates: [cand('a')] }))).toEqual([]);
    expect(shelf(base({ candidates: [] }))).toEqual([]);
  });
  it('an exam far away has too little need to show on its own', () => {
    const i = base({ exam: { name: 'Series 2', daysLeft: 90, portion: ['daa-m3'] }, candidates: [cand('a')] });
    expect(needOf('daa-m3', i).need).toBeLessThan(NEED_MIN);
    expect(shelf(i)).toEqual([]);
  });
});

describe('weeks', () => {
  it('weekKey holds for a week and moves on', () => {
    expect(weekKey(new Date('2026-12-14T00:00:00Z'))).toBe(weekKey(new Date('2026-12-18T23:00:00Z')));
    expect(weekKey(new Date('2026-12-14T00:00:00Z'))).not.toBe(weekKey(new Date('2026-12-21T00:00:00Z')));
    expect(weekKey(new Date('2026-12-31T00:00:00Z'))).toMatch(/^2026-W53$|^2027-W1$/);
  });
});

describe('the daily suggestion reuses the shelf', () => {
  const content = (over: Partial<Content> = {}): Content => ({ files: 3, notices: 0, deadlines: 0, exam: false, timetable: false, askedYou: 0, circleLive: 0, noteModule: { id: 'daa-m3', label: 'DAA Module 3' }, ...over });
  const rec = freshRecord(new Date('2026-12-14T08:00:00Z'));
  it('without a shelf pick it is exactly as before', () => {
    const r = dailySuggestion(rec, content(), NOW);
    expect(r.suggestion).toMatchObject({ id: 'openNotes', title: 'Open DAA Module 3 notes', to: '/notes?node=daa-m3' });
  });
  it('with a shelf pick it names the pages, the reason and opens at that page', () => {
    const picks = shelf(base({ candidates: [cand('f9', { from: 12, to: 19 })] }));
    const r = dailySuggestion(rec, content({ shelfTop: shelfTop(picks) }), NOW);
    expect(r.suggestion).toMatchObject({ id: 'openNotes', title: 'Read DAA Module 3, pages 12-19', body: 'Series 2 covers DAA Module 3 in 6 days.', to: '/notes/f9?page=12' });
  });
  it('shelfTop of an empty shelf is nothing', () => {
    expect(shelfTop([])).toBeUndefined();
  });
});
