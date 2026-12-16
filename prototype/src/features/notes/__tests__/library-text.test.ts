import { describe, expect, it } from 'vitest';
import { A_CLASSMATE, arrivalsSince, boardShort, circleLabel, circleWhere, cleanTitle, isNewSince, moduleChip, namedList, savedName, shownName, unplacedLine, uploaderName } from '../library-text';

describe('uploaderName: the one way a byline names someone', () => {
  const people = { u1: 'Arjun Nair', u2: 'Prof. Meera Das', u3: 'Dr Sam K', u4: '   ' };
  it('first name for a classmate, full name for Prof or Dr', () => {
    expect(uploaderName(people, 'u1')).toBe('Arjun');
    expect(uploaderName(people, 'u2')).toBe('Prof. Meera Das');
    expect(uploaderName(people, 'u3')).toBe('Dr Sam K');
  });
  it('a missing, unknown or blank uploader is "a classmate"', () => {
    expect(uploaderName(people, null)).toBe(A_CLASSMATE);
    expect(uploaderName(people, undefined)).toBe(A_CLASSMATE);
    expect(uploaderName(people, 'nobody')).toBe(A_CLASSMATE);
    expect(uploaderName(people, 'u4')).toBe(A_CLASSMATE);
    expect(uploaderName(undefined, 'u1')).toBe(A_CLASSMATE);
  });
  it('shownName applies the same rule to a name already in hand', () => {
    expect(shownName('Arjun Nair')).toBe('Arjun');
    expect(shownName(undefined)).toBe(A_CLASSMATE);
    expect(shownName('')).toBe(A_CLASSMATE);
  });
});

describe('cleanTitle and savedName', () => {
  it('turns a file name into a title', () => {
    expect(cleanTitle('r-cn-m2-notes.pdf')).toBe('R cn m2 notes');
    expect(cleanTitle('DAA__module_3.PDF')).toBe('DAA module 3');
    expect(cleanTitle('.pdf')).toBe('.pdf');
  });
  it('saves what was typed, else the cleaned name, always as .pdf and never with a slash', () => {
    expect(savedName('CN Module 2 slides', 'x.pdf')).toBe('CN Module 2 slides.pdf');
    expect(savedName('  ', 'r-cn-m2.pdf')).toBe('R cn m2.pdf');
    expect(savedName('a/b.pdf', 'x.pdf')).toBe('a-b.pdf');
  });
});

describe('universal labels', () => {
  it('the board name comes from the data, with a plain fallback', () => {
    expect(boardShort([{ kind: 'board', code: 'XYZ' }, { kind: 'subject', code: 'DAA' }])).toBe('XYZ');
    expect(boardShort([{ kind: 'subject', code: 'DAA' }])).toBeNull();
    expect(circleLabel('ktu', 'XYZ')).toBe('All XYZ');
    expect(circleLabel('ktu', null)).toBe('Everyone on your syllabus');
    expect(circleWhere('ktu', null)).toBe('anywhere on your syllabus');
    expect(circleLabel('class', 'XYZ')).toBe('Your class');
  });
});

describe('isNewSince', () => {
  it('only files after the last visit are new; a first visit marks nothing', () => {
    expect(isNewSince('2026-12-10T10:00:00Z', '2026-12-09T10:00:00Z')).toBe(true);
    expect(isNewSince('2026-12-08T10:00:00Z', '2026-12-09T10:00:00Z')).toBe(false);
    expect(isNewSince('2026-12-10T10:00:00Z', null)).toBe(false);
    expect(isNewSince('nonsense', '2026-12-09T10:00:00Z')).toBe(false);
  });
});

describe('namedList and moduleChip', () => {
  it('names two and counts the rest', () => {
    expect(namedList(['DAA M4'])).toBe('DAA M4');
    expect(namedList(['DAA M4', 'CN M4'])).toBe('DAA M4 and CN M4');
    expect(namedList(['DAA M4', 'CN M4', 'ML M3', 'AI M4'])).toBe('DAA M4, CN M4 and 2 more');
  });
  it('a module chip carries a truncated name, not a bare code', () => {
    expect(moduleChip('M1', 'Analysis')).toBe('M1 Analysis');
    expect(moduleChip('M2', 'Divide and conquer and greedy strategies')).toBe('M2 Divide and conque…');
    expect(moduleChip(undefined, 'Intro')).toBe('Intro');
  });
});

describe('unplacedLine: the reader on a file with no placed page', () => {
  it('names the subject it was filed under, and never says it covers the whole class', () => {
    expect(unplacedLine('CD')).toBe('No page is placed on a module yet. The file is filed under CD.');
    expect(unplacedLine(undefined)).toBe('No page is placed on the syllabus yet.');
  });
});

describe('arrivalsSince: what came in for a real class (audit #45)', () => {
  const files = [
    { id: 'a', at: '2026-12-10T10:00:00Z', title: 'Old', pages: 3, uploaderId: 'u2' },
    { id: 'b', at: '2026-12-12T10:00:00Z', title: 'Newer', pages: 5, uploaderId: 'u2' },
    { id: 'c', at: '2026-12-13T10:00:00Z', title: 'Mine', pages: 2, uploaderId: 'me' },
    { id: 'd', at: '2026-12-14T10:00:00Z', title: 'Newest', uploaderId: null },
  ];
  it('lists files after the last visit, newest first, without my own', () => {
    expect(arrivalsSince(files, '2026-12-11T00:00:00Z', 'me').map((a) => a.fileId)).toEqual(['d', 'b']);
  });
  it('is already read and named by the title', () => {
    const [d, b] = arrivalsSince(files, '2026-12-11T00:00:00Z', 'me');
    expect(d).toMatchObject({ copies: 1, arrivedAs: 'Newest', read: 1 });
    expect(b.read).toBe(5);
  });
  it('a first visit has no arrivals, and the list is capped', () => {
    expect(arrivalsSince(files, null, 'me')).toEqual([]);
    expect(arrivalsSince(files, '2026-01-01T00:00:00Z', undefined, 2)).toHaveLength(2);
  });
});
