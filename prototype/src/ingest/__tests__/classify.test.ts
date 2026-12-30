import { describe, expect, it } from 'vitest';
import { ASK_BELOW, classify, classifyForm, classifyLanguage, classifyRole, classifyScheme, coverage, legibility, scriptShares, type ClassifyPage } from '../classify';
import { describeTags, moduleWords } from '../../data/tags';

const LONG = 'Dijkstra finds shortest paths in a graph when no edge weight is negative. '.repeat(8);
const page = (text = LONG, extra: Partial<ClassifyPage> = {}): ClassifyPage => ({ text, needsVision: false, unreadable: false, aspect: 0.71, ...extra });
const scan = (): ClassifyPage => ({ text: '', needsVision: true, unreadable: false, aspect: 0.71 });
const many = (n: number, f: () => ClassifyPage) => Array.from({ length: n }, f);

describe('form', () => {
  it('wide pages are slides, surer when the producer says PowerPoint', () => {
    const wide = many(10, () => page(LONG, { aspect: 1.78 }));
    const bare = classifyForm({ pages: wide });
    const known = classifyForm({ pages: wide, meta: { producer: 'Microsoft PowerPoint 16' } });
    expect(bare.value).toBe('slides');
    expect(known.value).toBe('slides');
    expect(known.confidence).toBeGreaterThan(bare.confidence);
    expect(known.ask).toBe(false);
  });
  it('a portrait file made by Keynote is slides, but only a hint', () => {
    const t = classifyForm({ pages: many(8, () => page()), meta: { creator: 'Keynote' } });
    expect(t.value).toBe('slides');
    expect(t.confidence).toBeLessThanOrEqual(0.7);
  });
  it('full text pages made by Word are typed with high confidence', () => {
    const t = classifyForm({ pages: many(6, () => page()), meta: { producer: 'Microsoft: Word for Microsoft 365' } });
    expect(t).toMatchObject({ value: 'typed', ask: false });
    expect(t.confidence).toBeGreaterThanOrEqual(0.9);
  });
  it('dense text without a producer is still typed; thin text is typed but lower', () => {
    expect(classifyForm({ pages: many(5, () => page()) }).confidence).toBe(0.9);
    expect(classifyForm({ pages: many(5, () => page('short page of some words here and there')) }).confidence).toBe(0.7);
  });
  it('pages with no text are handwritten or a scan: a guess, so it asks, even when a scanner app made it', () => {
    for (const meta of [undefined, { producer: 'CamScanner' }]) {
      const t = classifyForm({ pages: many(12, scan), meta });
      expect(t.value).toBe('handwritten');
      expect(t.ask).toBe(true);
      expect(t.confidence).toBeLessThan(ASK_BELOW);
    }
  });
  it('half text and half photos is mixed, and asks', () => {
    const t = classifyForm({ pages: [...many(5, () => page()), ...many(5, scan)] });
    expect(t).toMatchObject({ value: 'mixed', ask: true });
  });
  it('an empty file or all-junk text has no form', () => {
    expect(classifyForm({ pages: [] })).toMatchObject({ value: null, ask: true });
    expect(classifyForm({ pages: many(3, () => ({ text: '', needsVision: false, unreadable: true })) }).value).toBeNull();
  });
});

describe('role', () => {
  const paper = 'APJ ABDUL KALAM TECHNOLOGICAL UNIVERSITY\nSeries Test\nReg No: ____\nMax. Marks: 50  Time: 3 hours\nPART A\nAnswer all questions. Each carries 3 marks.\n1. Define a greedy algorithm.';
  it('a typed question paper: several cues, high confidence, no ask', () => {
    const t = classifyRole({ pages: [page(paper), page('Part B answer any two questions')] });
    expect(t).toMatchObject({ value: 'paper', ask: false });
    expect(t.confidence).toBeGreaterThanOrEqual(0.8);
  });
  it('one cue alone is not enough to call it a paper: it falls back to notes and asks', () => {
    const t = classifyRole({ pages: [page('Answer all questions at the end of the chapter.\n' + LONG)] });
    expect(t.value).toBe('notes');
    expect(t.ask).toBe(true);
  });
  it('a paper with a scheme of valuation is solutions, not paper', () => {
    const t = classifyRole({ pages: [page(paper + '\nScheme of valuation\nSolution: a greedy algorithm picks the best local choice. Answer key.')] });
    expect(t.value).toBe('solutions');
  });
  it('a lab record', () => {
    const t = classifyRole({ pages: [page('Experiment No: 4\nAim: To implement Dijkstra.\nProcedure\nResult: The program ran.\nViva questions'), page('Experiment No: 5\nAim: Prim')] });
    expect(t).toMatchObject({ value: 'lab', ask: false });
  });
  it('a syllabus', () => {
    const t = classifyRole({ pages: [page('Course Code CST 306\nL-T-P-C 3-1-0-4\nCourse Outcomes\nText Books\nModule 1')] });
    expect(t).toMatchObject({ value: 'syllabus', ask: false });
  });
  it('a one-page circular is a notice; a long file that says "notice" once is not', () => {
    const circ = 'CIRCULAR\nAll students are informed that the Principal has fixed the series test.\nHead of the Department';
    expect(classifyRole({ pages: [page(circ)] }).value).toBe('notice');
    const long = many(30, () => page(circ));
    expect(classifyRole({ pages: long }).value).not.toBe('notice');
  });
  it('an assignment and a textbook scan are recognised, and textbook pages ask', () => {
    expect(classifyRole({ pages: [page('Assignment 2: Graph algorithms\nSubmit by Friday. Due date: 12 Oct. Solve all the problems.')] }).value).toBe('assignment');
    const tb = classifyRole({ pages: [page('ISBN 978-3-16-148410-0\nAll rights reserved.\nChapter 4')] });
    expect(tb.value).toBe('textbook');
  });
  it('plain notes are notes, but only likely, so the uploader is asked', () => {
    const t = classifyRole({ pages: many(8, () => page()) });
    expect(t).toMatchObject({ value: 'notes', ask: true });
    expect(t.confidence).toBeLessThan(ASK_BELOW);
  });
  it('a claim role asks below a higher bar than notes do', () => {
    // two weak paper cues = a claim at about 0.71: above the notes bar, below the claim bar
    const t = classifyRole({ pages: [page('Max. Marks 50\nAnswer all questions\n' + LONG)] });
    expect(t.value).toBe('paper');
    expect(t.confidence).toBeGreaterThanOrEqual(ASK_BELOW);
    expect(t.ask).toBe(true);
  });
  it('a scan has no text to read, so there is no role to guess', () => {
    expect(classifyRole({ pages: many(5, scan) })).toMatchObject({ value: null, ask: true, confidence: 0 });
  });
});

describe('language and script', () => {
  const ml = 'ഡൈജ്സ്ട്ര അൽഗോരിതം ഒരു ഗ്രാഫിലെ ഏറ്റവും ചെറിയ പാത കണ്ടെത്തുന്നു. '.repeat(6);
  it('counts script letters', () => {
    const s = scriptShares([page(ml)]);
    expect(s.ml).toBeGreaterThan(0.8);
    expect(scriptShares([page(LONG)]).latin).toBeGreaterThan(0.99);
  });
  it('English, Malayalam, Hindi', () => {
    expect(classifyLanguage({ pages: [page()] })).toMatchObject({ value: 'en', ask: false });
    expect(classifyLanguage({ pages: [page(ml)] })).toMatchObject({ value: 'ml', ask: false });
    expect(classifyLanguage({ pages: [page('यह एक एल्गोरिदम है जो सबसे छोटा रास्ता खोजता है। '.repeat(6))] }).value).toBe('hi');
  });
  it('a mixture of Malayalam and English is mixed', () => {
    expect(classifyLanguage({ pages: [page(ml + LONG.slice(0, 200))] }).value).toBe('mixed');
  });
  it('a few words is not enough: the confidence is capped and it asks', () => {
    const t = classifyLanguage({ pages: [page('Module three notes')] });
    expect(t.value).toBe('en');
    expect(t.ask).toBe(true);
  });
  it('junk text from a legacy font is not counted as another language', () => {
    const junk: ClassifyPage = { text: 'ÃÂ¿Â½ÃÂ'.repeat(40), needsVision: false, unreadable: true };
    expect(scriptShares([junk, page()]).latin).toBeGreaterThan(0.99);
    expect(classifyLanguage({ pages: [junk] }).value).toBeNull();
  });
});

describe('scheme (#12)', () => {
  it('the syllabus the file is placed on decides it, whatever the text says', () => {
    expect(classifyScheme({ pages: [page('B.Tech 2024 Scheme Semester 5')], scheme: '2024' })).toMatchObject({ value: '2024', ask: false, by: 'rule' });
    // The page names another one: the class's stays, and the uploader is asked with both to pick from.
    expect(classifyScheme({ pages: [page('B.Tech 2019 Scheme Semester 5')], scheme: '2024' })).toMatchObject({ value: '2024', said: '2019', ask: true });
    expect(classifyScheme({ pages: [scan()], scheme: '2024' })).toMatchObject({ value: '2024', ask: false });
    expect(classify({ pages: [page()], scheme: 'Revised' }).scheme.value).toBe('Revised');
  });
  it('with no syllabus, a scheme written on the page is only a hint, and asks', () => {
    expect(classifyScheme({ pages: [page('B.Tech 2019 Scheme Semester 5')] })).toMatchObject({ value: '2019', ask: true });
    expect(classifyScheme({ pages: [page('Regulations 2031 apply. 2031 regulations')] })).toMatchObject({ value: '2031', ask: true });
  });
  it('course codes no longer guess a scheme: which codes mean which version is not known here', () => {
    expect(classifyScheme({ pages: [page('Course Code: PCCST502 Design and Analysis of Algorithms')] }).value).toBeNull();
    expect(classifyScheme({ pages: [page('Course Code: CST 303 Design and Analysis')] }).value).toBeNull();
    expect(classifyScheme({ pages: [page(LONG)] }).value).toBeNull();
    expect(classifyScheme({ pages: [scan()] }).value).toBeNull();
  });
  it('only the first two pages are read for a hint', () => {
    expect(classifyScheme({ pages: [page(LONG), page(LONG), page('2019 scheme')] }).value).toBeNull();
  });
});

describe('quality and coverage', () => {
  it('legibility: junk text counts zero, photos 0.7, text 1', () => {
    expect(legibility([page(), page()])).toBe(1);
    expect(legibility([page(), { ...scan() }])).toBe(0.85);
    expect(legibility([page(), { text: '', needsVision: false, unreadable: true }])).toBe(0.5);
    expect(legibility([])).toBe(0);
  });
  it('coverage lists modules with a confident or checked page, in order, once', () => {
    const p = (m: string | null, c: 'high' | 'medium' | 'low', checked = false): ClassifyPage => page(LONG, { module: m, confidence: c, checked });
    expect(coverage([p('M4', 'high'), p('M3', 'high'), p('M3', 'high'), p('M2', 'medium'), p('M1', 'low', true), p(null, 'high')])).toEqual(['M1', 'M3', 'M4']);
  });
  it('words for the chips', () => {
    expect(moduleWords([])).toBe('');
    expect(moduleWords(['M3'])).toBe('Module 3');
    expect(moduleWords(['M3', 'M4'])).toBe('Modules 3 and 4');
    expect(moduleWords(['M1', 'M2', 'M3'])).toBe('Modules 1 to 3');
  });
});

describe('classify', () => {
  it('puts it together: typed notes on Module 3', () => {
    const pages = many(6, () => page(LONG, { module: 'M3', confidence: 'high' }));
    const t = classify({ pages, meta: { producer: 'Microsoft Word' } });
    expect(describeTags(t)).toBe('Typed notes, Module 3');
    expect(t.language.value).toBe('en');
    expect(t.legibility).toBe(1);
    expect(t.form.by).toBe('rule');
  });
  it('describeTags leaves out what it does not know', () => {
    const t = classify({ pages: many(4, scan) });
    expect(describeTags(t)).toBe('Handwritten file');
  });
});
