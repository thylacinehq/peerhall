// The past-paper splitter on papers written for this test in the style of KTU papers. None is a real paper and no
// register number or name in them belongs to anyone.
import { describe, expect, it } from 'vitest';
import { paperExam, paperYear, parsePaper } from '../past-paper';
import { placeQuestions } from '../past-paper-place';
import type { Subjects } from '../../placement/syllabus';

const files = import.meta.glob('../../../../supabase/reference/ktu-cse-2024/s6.json', { eager: true, import: 'default' });
const s6 = files['../../../../supabase/reference/ktu-cse-2024/s6.json'] as { courses: { short: string; modules: { n: number; title: string; topics: string[] }[] }[] };
const subjects: Subjects = Object.fromEntries(s6.courses.map((c) => [c.short, {
  id: c.short, name: c.short, modules: c.modules.map((m) => ({ id: `${c.short}-M${m.n}`, code: `M${m.n}`, name: m.title, topics: m.topics })),
}]));

// A university paper as the upload sheet keeps it: one line per page, whitespace collapsed.
const CD_PAPER = [
  `0600PCCST601052601 Pages: 3 Reg No.:________________ Name:__________________________ APJ ABDUL KALAM TECHNOLOGICAL UNIVERSITY
   Sixth Semester B.Tech Degree Regular Examination May 2026 (2024 Scheme) Course Code: PCCST601 Course Name: COMPILER DESIGN
   Max. Marks: 60 Duration: 2 hours 30 minutes PART A (Answer all questions. Each question carries 3 marks) Marks
   1 Define a lexeme and a token with an example. (3)
   2 Write a regular expression for identifiers in C. (3)
   3 Eliminate left recursion from the grammar E -> E + T | T, T -> T * F | F. (3)
   4 What is left factoring? Why is it needed? (3)
   5 Differentiate between SLR and LALR parsers. (3)
   6 Write the quadruples and triples for a = b * -c + b * -c. (3)
   7 What is a basic block? Give 2 examples. (3)
   8 Explain loop unrolling with an example. (3)
   PART B (Answer any one full question from each module, each question carries 9 marks)
   Module -1
   9 a) Explain the phases of a compiler with a neat diagram. (5)
   b) Construct a DFA for (a|b)*abb using subset construction. (4) Page 1 of 3`,
  `OR 10 a) Explain input buffering with sentinels. (4)
   b) Write a Lex program to count the lines, words and characters in a text. (5)
   Module -2
   11 Compute FIRST and FOLLOW for the grammar S -> aBDh, B -> cC, C -> bC | e and construct the LL(1) parsing table. (9)
   OR
   12 a) Write a recursive descent parser for the grammar E -> TE', E' -> +TE' | e. (5)
   b) Is the grammar S -> iEtS | iEtSeS | a LL(1)? Justify. (4)
   Module -3
   13 a) Construct the canonical collection of LR(0) items for S -> CC, C -> cC | d. (6)
   b) What is a handle? Explain handle pruning. (3) Page 2 of 3`,
  `OR 14 Write the syntax directed translation for if-else and while statements using backpatching. (9)
   Module -4
   15 a) Explain activation records and the calling sequence. (5)
   b) Apply local value numbering to the given basic block. (4)
   OR
   16 a) What are live variables? Compute LiveOut for the given flow graph. (6)
   b) Explain tree height balancing. (3) **** Page 3 of 3`,
].map((text, i) => ({ page: i + 1, text: text.replace(/\s+/g, ' ') }));

describe('parsePaper on a university paper', () => {
  const p = parsePaper(CD_PAPER);
  const by = (n: string) => p.questions.find((q) => q.number === n);

  it('reads the exam year, not the scheme year, and the kind of exam', () => {
    expect(p.year).toBe(2026);
    expect(p.exam).toBe('university');
  });

  it('finds every question and sub-part in order', () => {
    expect(p.questions.map((q) => q.number)).toEqual([
      '1', '2', '3', '4', '5', '6', '7', '8',
      '9(a)', '9(b)', '10(a)', '10(b)', '11', '12(a)', '12(b)', '13(a)', '13(b)', '14', '15(a)', '15(b)', '16(a)', '16(b)',
    ]);
  });

  it('keeps each question whole and leaves out headers, instructions, marks and footers', () => {
    expect(by('1')?.body).toBe('Define a lexeme and a token with an example.');
    expect(by('3')?.body).toBe('Eliminate left recursion from the grammar E -> E + T | T, T -> T * F | F.');
    expect(by('7')?.body).toBe('What is a basic block? Give 2 examples.');
    expect(by('8')?.body).toBe('Explain loop unrolling with an example.');
    expect(by('9(b)')?.body).toBe('Construct a DFA for (a|b)*abb using subset construction.');
    expect(by('13(b)')?.body).toBe('What is a handle? Explain handle pruning.');
    expect(by('16(b)')?.body).toBe('Explain tree height balancing.');
    for (const q of p.questions) expect(q.body).not.toMatch(/PART|Module|Page \d|\(\d\)$|\bOR$|Answer any/);
  });

  it('takes the marks in brackets, and the section marks for a question without its own', () => {
    expect(p.questions.slice(0, 8).every((q) => q.marks === 3)).toBe(true);
    expect([by('9(a)')?.marks, by('9(b)')?.marks, by('11')?.marks, by('14')?.marks]).toEqual([5, 4, 9, 9]);
  });

  it('knows the part, the module the paper names, and the page each question starts on', () => {
    expect(by('4')).toMatchObject({ part: 'A', module: null, page: 1 });
    expect(by('9(a)')).toMatchObject({ part: 'B', module: 1, page: 1 });
    expect(by('10(b)')).toMatchObject({ module: 1, page: 2 });
    expect(by('14')).toMatchObject({ module: 3, page: 3 });
    expect(by('16(a)')).toMatchObject({ module: 4, page: 3 });
  });

  it('places each question on a module and topic of the subject', () => {
    const placed = placeQuestions(p.questions, subjects, 'CD');
    const at = (n: string) => placed[p.questions.findIndex((q) => q.number === n)];
    // Part A names no module: BM25 decides.
    expect(at('1').module).toBe(1);
    expect(at('3')).toEqual({ module: 2, topic: 'Transforming A Grammar: Eliminating Left Recursion' });
    expect(at('6').module).toBe(3);
    expect(at('8').module).toBe(4);
    // Part B: the paper's own module wins, BM25 picks the topic inside it.
    expect(at('9(b)').module).toBe(1);
    expect(at('11')).toEqual({ module: 2, topic: 'Table-Driven LL(1) Parsers' });
    expect(at('14')).toEqual({ module: 3, topic: 'Translating Control-Flow Statements' });
    expect(at('15(b)')).toEqual({ module: 4, topic: 'Local Optimization: Local Value Numbering, Tree-Height Balancing' });
  });
});

describe('parsePaper on other layouts', () => {
  it('a series test with Q numbers, lettered parts and [marks], with line breaks kept', () => {
    const text = `ABC COLLEGE OF ENGINEERING (fictional)
SECOND SERIES TEST, MARCH 2025
Advanced Computing Systems   Max Marks: 50   Time: 1.5 hours
Q1. What is live VM migration? [3]
Q2. Define a single system image. [3]
Q3 (a) Explain the precopy approach to live migration. [5]
Q3 (b) List the cluster families. [4]
Q.4 Compare containers and virtual machines. [6 marks]`;
    const p = parsePaper([{ page: 1, text }]);
    expect(p.year).toBe(2025);
    expect(p.exam).toBe('series');
    expect(p.questions.map((q) => [q.number, q.marks])).toEqual([['1', 3], ['2', 3], ['3(a)', 5], ['3(b)', 4], ['4', 6]]);
    expect(p.questions[2].body).toBe('Explain the precopy approach to live migration.');
  });

  it('a "2(a)" layout with a stem, and a bare marks column', () => {
    const text = 'PART A 1 Define phishing. 3 2 What is a botnet? 3 PART B Module II 3 Consider a web form that builds SQL from user input. (a) Show an SQL injection on it. 5 (b) How does a prepared statement stop it? 4';
    const p = parsePaper([{ page: 1, text }]);
    expect(p.questions.map((q) => [q.number, q.marks, q.module])).toEqual([['1', 3, null], ['2', 3, null], ['3(a)', 5, 2], ['3(b)', 4, 2]]);
    expect(p.questions[2].body).toBe('Consider a web form that builds SQL from user input. Show an SQL injection on it.');
  });

  it('a number inside a question does not start the next one', () => {
    const p = parsePaper([{ page: 1, text: 'PART A 1 Convert the regular expression to 2 NFAs and merge them. (3) 2 Define a token. (3)' }]);
    expect(p.questions.map((q) => q.body)).toEqual(['Convert the regular expression to 2 NFAs and merge them.', 'Define a token.']);
  });

  it('a duration in the header is not question 1', () => {
    const p = parsePaper([{ page: 1, text: 'Exam December 2024 Duration: 1 hour PART A 1 Define a compiler. (3)' }]);
    expect(p.questions.map((q) => q.body)).toEqual(['Define a compiler.']);
  });

  it('notes with no numbered questions give nothing, never a guess', () => {
    expect(parsePaper([{ page: 1, text: 'Dijkstra algorithm notes. The greedy choice is safe because weights are non-negative.' }]).questions).toEqual([]);
    expect(parsePaper([]).questions).toEqual([]);
  });

  it('the year: month names, the scheme year left out, none at all', () => {
    expect(paperYear('B.Tech Examination (2019 Scheme) Dec. 2023')).toBe(2023);
    expect(paperYear('Supplementary Examination 2022 (2019 Scheme)')).toBe(2022);
    expect(paperYear('Course Code CST301 Max marks 100')).toBeNull();
    expect(paperExam('First Internal Examination')).toBe('series');
  });
});
