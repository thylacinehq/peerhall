// A past question paper's text, split into its questions. Fixed rules, no AI, so the same paper always gives the same
// rows. Works on the text the upload sheet keeps (whitespace already collapsed to single spaces) and on text with line
// breaks. What it understands:
//   question numbers   "1 Define ...", "12. Explain ...", "Q7 ...", "Q.7 (b) ...", "Question 3 ...", "2(a) ..."
//   sub-parts          "a) ...", "(b) ...", lettered a to h in order
//   sections           "PART A", "Part - B", "Module 2", "MODULE - II", and "OR" between choices
//   marks              "(3)", "[5]", "(5 marks)", "5 marks", or a bare marks column number after the question
//   paper              the exam year ("May 2026", not the "(2024 Scheme)") and whether it is a series test
// Numbers must run in order (1, 2, 3 ...), which is what keeps a number inside a question from starting a new one.

export interface PaperPageIn { page: number; text: string }

export interface ParsedQuestion {
  /** "7", "11(a)": the paper's own numbering. */
  number: string;
  part: string | null;
  /** The module the paper itself puts the question under ("Module 2"), when it says. */
  module: number | null;
  marks: number | null;
  body: string;
  /** The page the question starts on. */
  page: number;
}

export interface ParsedPaper {
  year: number | null;
  exam: 'university' | 'series';
  questions: ParsedQuestion[];
}

const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };
const LETTERS = 'abcdefgh';
const MIN_BODY = 8;
/** The header is where the year and the exam name sit. */
const HEADER_CHARS = 700;

/** Running headers and footers that sit between questions when a question crosses a page. */
const clean = (s: string) =>
  s
    .replace(/\bPage\s*:?\s*\d+\s*(?:of|\/)\s*\d+\b/gi, ' ')
    .replace(/\bPages?\s*:\s*\d+\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function paperYear(header: string): number | null {
  const m = new RegExp(`\\b(?:${MONTHS})\\b\\.?[\\s,'-]*((?:19|20)\\d{2})\\b`, 'i').exec(header);
  if (m) return Number(m[1]);
  // A year on its own, but not the scheme's year ("2019 Scheme", "(2024 Scheme)") and not inside a code.
  const re = /(?<![\w/-])((?:19|20)\d{2})(?![\w/-])(?!\s*\)?\s*scheme)/gi;
  for (let x = re.exec(header); x; x = re.exec(header)) {
    if (/scheme\s*[:(-]?\s*$/i.test(header.slice(Math.max(0, x.index - 12), x.index))) continue;
    return Number(x[1]);
  }
  return null;
}

export const paperExam = (header: string): 'university' | 'series' =>
  /\b(series|internal|sessional|class\s+test|mid[\s-]?term)\b/i.test(header) ? 'series' : 'university';

type Ev =
  | { i: number; end: number; t: 'part'; v: string }
  | { i: number; end: number; t: 'module'; v: number }
  | { i: number; end: number; t: 'or' }
  | { i: number; end: number; t: 'stop' }
  | { i: number; end: number; t: 'q'; v: number; sub: string | null; explicit: boolean }
  | { i: number; end: number; t: 'sub'; v: string };

function events(s: string): Ev[] {
  const out: Ev[] = [];
  const each = (re: RegExp, f: (m: RegExpExecArray) => Ev | null) => {
    for (let m = re.exec(s); m; m = re.exec(s)) {
      const e = f(m);
      if (e) out.push(e);
    }
  };
  each(/\bPART\s*[-:]?\s*([A-C])\b/g, (m) => ({ i: m.index, end: m.index + m[0].length, t: 'part', v: m[1] }));
  each(/\bPart\s*[-:]?\s*([A-C])\b/g, (m) => ({ i: m.index, end: m.index + m[0].length, t: 'part', v: m[1] }));
  each(/\bmodule\s*[-–:]?\s*(\d{1,2}|[IVX]{1,4})\b/gi, (m) => {
    const v = /^\d/.test(m[1]) ? Number(m[1]) : ROMAN[m[1].toUpperCase()];
    return v ? { i: m.index, end: m.index + m[0].length, t: 'module', v } : null;
  });
  each(/(?<=^|[\s)\]])OR(?=\s+(?:Q|Question)?\.?\s*\d)/g, (m) => ({ i: m.index, end: m.index + 2, t: 'or' }));
  each(/\*{3,}|\bEND OF (?:THE )?(?:QUESTION )?PAPER\b/gi, (m) => ({ i: m.index, end: m.index + m[0].length, t: 'stop' }));
  // "Q7", "Q.7", "Qn 7", "Question 7", optionally with "(b)" or "b)".
  each(/\b(?:Qn?|Question)\s*\.?\s*(\d{1,2})\s*(?:\(\s*([a-h])\s*\)|([a-h])\))?[.:)]?/gi, (m) => ({
    i: m.index, end: m.index + m[0].length, t: 'q', v: Number(m[1]), sub: m[2] ?? m[3] ?? null, explicit: true,
  }));
  // A bare number: "7 Explain", "7. Explain", "7) Explain", "7(a) Explain", "7 a) Explain". Not one right before a
  // heading: that is the marks column of the question before ("... botnet? 3 PART B").
  each(/(?<![\w.(\[/*+=<>^-])(\d{1,2})(?:\s*\(\s*([a-h])\s*\)|\s+([a-h])\)|[.)])?(?!\s*(?:PART|Part|module|Module|MODULE|OR)\b)(?=\s*[A-Za-z(])/g, (m) => ({
    i: m.index, end: m.index + m[0].length, t: 'q', v: Number(m[1]), sub: m[2] ?? m[3] ?? null, explicit: false,
  }));
  each(/(?<![\w(|])\(?([a-h])\)(?=\s*\S)/g, (m) => ({ i: m.index, end: m.index + m[0].length, t: 'sub', v: m[1] }));
  // Earliest first; at one position the more specific reading wins (an explicit "Q7" over the bare "7").
  const rank = { stop: 0, part: 1, module: 2, or: 3, q: 4, sub: 5 } as const;
  return out.sort((a, b) => a.i - b.i || rank[a.t] - rank[b.t] || Number(b.t === 'q' && b.explicit) - Number(a.t === 'q' && a.explicit));
}

/** Characters that can end a question, so a bare number after one can start the next. */
const BOUNDARY = /(?:^|[.?!:;)\]]|\b(?:marks?|OR)|\s\d{1,2})\s*$/i;

/** Marks at the end of a stretch of text, and the text without them. */
function takeMarks(s: string): { body: string; marks: number | null } {
  const m =
    /\s*[([]\s*(\d{1,2})\s*(?:marks?)?\s*[)\]]\s*$/i.exec(s) ??
    /\s+(\d{1,2})\s*marks?\s*$/i.exec(s) ??
    /(?<=[.?!)\]])\s+(\d{1,2})\s*$/.exec(s);
  if (!m) return { body: s.trim(), marks: null };
  const n = Number(m[1]);
  return { body: s.slice(0, m.index).trim(), marks: n > 0 && n <= 100 ? n : null };
}

const sectionMarks = (s: string) => {
  const m = /carr(?:y|ies)\s+(\d{1,2})\s*marks?/i.exec(s);
  return m ? Number(m[1]) : null;
};

/**
 * Splits a paper into questions. Pages come in order; the text of each is the page's whole text. A paper with no
 * numbered questions gives an empty list, never a guess.
 */
export function parsePaper(pages: PaperPageIn[]): ParsedPaper {
  const starts: { at: number; page: number }[] = [];
  let s = '';
  for (const p of pages) {
    const t = clean(p.text);
    if (!t) continue;
    if (s) s += ' ';
    starts.push({ at: s.length, page: p.page });
    s += t;
  }
  const header = s.slice(0, HEADER_CHARS);
  const year = paperYear(header);
  const exam = paperExam(header);
  const pageAt = (i: number) => {
    let pg = starts[0]?.page ?? 1;
    for (const x of starts) if (x.at <= i) pg = x.page;
    return pg;
  };

  // Walk the events in order and keep the ones that fit: numbers in sequence, letters in sequence.
  type Cut = { i: number; end: number; kind: 'q' | 'sub' | 'cut'; num?: number; sub?: string | null };
  const cuts: Cut[] = [];
  let last = 0; // last question number taken
  let nextSub = 0; // index into LETTERS of the sub-part expected next
  let lastEnd = 0; // where the last kept event ended
  let stopped = false;
  const partAt: { i: number; part: string; marks: number | null }[] = [];
  const moduleAt: { i: number; module: number | null }[] = [];
  const evs = events(s);
  // Before the first PART heading sits the paper's header ("Duration: 1 hour"); a bare number there is not question 1.
  const firstPart = evs.find((e) => e.t === 'part')?.i ?? 0;
  for (const e of evs) {
    if (stopped || e.i < lastEnd) continue;
    const before = s.slice(Math.max(0, e.i - 24), e.i);
    if (e.t === 'stop') {
      cuts.push({ i: e.i, end: e.end, kind: 'cut' });
      stopped = true;
      continue;
    }
    if (e.t === 'part') {
      const next = s.slice(e.end, e.end + 200);
      partAt.push({ i: e.i, part: e.v, marks: sectionMarks(next) });
      moduleAt.push({ i: e.i, module: null });
      cuts.push({ i: e.i, end: e.end, kind: 'cut' });
      lastEnd = e.end;
      continue;
    }
    if (e.t === 'module') {
      moduleAt.push({ i: e.i, module: e.v });
      cuts.push({ i: e.i, end: e.end, kind: 'cut' });
      lastEnd = e.end;
      continue;
    }
    if (e.t === 'or') {
      cuts.push({ i: e.i, end: e.end, kind: 'cut' });
      lastEnd = e.end;
      continue;
    }
    if (e.t === 'q') {
      const subIdx = e.sub ? LETTERS.indexOf(e.sub) : -1;
      const fresh = e.v === last + 1 && (subIdx <= 0);
      // "Q3 (b)" after "Q3 (a)": the same number again with the next letter.
      const again = e.v === last && last > 0 && subIdx === nextSub && subIdx > 0;
      const bounded = e.explicit || BOUNDARY.test(before) || cuts.length === 0 || lastEnd >= e.i - 1;
      if (!(fresh || again) || !bounded || (!e.explicit && e.i < firstPart)) continue;
      if (fresh) {
        last = e.v;
        nextSub = 0;
      }
      if (subIdx >= 0) {
        nextSub = subIdx + 1;
        cuts.push({ i: e.i, end: e.end, kind: 'sub', num: last, sub: e.sub });
      } else cuts.push({ i: e.i, end: e.end, kind: 'q', num: last, sub: null });
      lastEnd = e.end;
      continue;
    }
    // A lettered sub-part inside the current question.
    if (last > 0 && LETTERS.indexOf(e.v) === nextSub && (BOUNDARY.test(before) || lastEnd >= e.i - 1)) {
      const prev = cuts[cuts.length - 1];
      if (!prev || prev.kind === 'cut') continue;
      nextSub++;
      cuts.push({ i: e.i, end: e.end, kind: 'sub', num: last, sub: e.v });
      lastEnd = e.end;
    }
  }

  const sectionOf = <T extends { i: number }>(list: T[], i: number): T | undefined => {
    let hit: T | undefined;
    for (const x of list) if (x.i <= i) hit = x;
    return hit;
  };

  const questions: ParsedQuestion[] = [];
  for (let k = 0; k < cuts.length; k++) {
    const c = cuts[k];
    if (c.kind === 'cut') continue;
    const stop = cuts[k + 1]?.i ?? s.length;
    const text = s.slice(c.end, stop).trim();
    // A number with sub-parts: its own text (the stem) goes in front of each sub-part, and it is not a row itself.
    const hasSubs = c.kind === 'q' && cuts[k + 1]?.kind === 'sub' && cuts[k + 1]?.num === c.num;
    if (hasSubs) continue;
    let body = text;
    if (c.kind === 'sub') {
      // The stem: text after the question's number and before its first sub-part, when there is any.
      let j = k - 1;
      while (j >= 0 && cuts[j].kind === 'sub' && cuts[j].num === c.num) j--;
      const head = cuts[j];
      if (head && head.kind === 'q' && head.num === c.num) {
        const stem = takeMarks(s.slice(head.end, cuts[j + 1].i)).body;
        if (stem.length >= MIN_BODY) body = `${stem} ${text}`;
      }
    }
    const taken = takeMarks(body);
    const sec = sectionOf(partAt, c.i);
    const mod = sectionOf(moduleAt, c.i);
    const clean = taken.body.replace(/\s+OR$/, '').trim();
    if (clean.length < MIN_BODY || (clean.match(/[A-Za-z]/g)?.length ?? 0) < 3) continue;
    questions.push({
      number: c.kind === 'sub' ? `${c.num}(${c.sub})` : String(c.num),
      part: sec?.part ?? null,
      module: mod?.module ?? null,
      marks: taken.marks ?? (c.kind === 'q' ? sec?.marks ?? null : null),
      body: clean,
      page: pageAt(c.i),
    });
  }
  return { year, exam, questions };
}
