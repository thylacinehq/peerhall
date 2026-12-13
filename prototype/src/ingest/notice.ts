/**
 * A raw class notice in, a dated card out. Rules first: kind, subject, modules and date all come from
 * plain pattern matching, and confidence comes from those same rules (never from a model's own score).
 *
 * The AI step is declared (`ExtractWithModel`) and never called here, like placement's provider. When
 * it is wired in, the model only returns the raw date phrase and the kind; `applyExtraction` hands the
 * phrase to dates.ts, so a model can never invent a date, only point at words in the notice.
 */
import { browserDateCtx, findDates, formatWhen, resolvePhrase, toMs, type DateCtx, type ResolvedDate, type TimeInput } from './dates.ts';
import type { KNode } from '../data/types.ts';
import { kindRe, uniRe } from './lexicon.ts';

export type NoticeKind =
  | 'exam'
  | 'series-test'
  | 'assignment'
  | 'lab-record'
  | 'viva'
  | 'holiday'
  | 'timetable-change'
  | 'registration'
  | 'fee'
  | 'event'
  | 'other';

export const KIND_LABEL: Record<NoticeKind, string> = {
  exam: 'Exam',
  'series-test': 'Series test',
  assignment: 'Assignment',
  'lab-record': 'Lab record',
  viva: 'Viva',
  holiday: 'Holiday',
  'timetable-change': 'Timetable change',
  registration: 'Registration',
  fee: 'Fee',
  event: 'Event',
  other: 'Notice',
};

/** Kinds that belong to one subject. A holiday or a fee notice is for the whole class. */
export const SUBJECT_KINDS: ReadonlySet<NoticeKind> = new Set(['series-test', 'assignment', 'lab-record', 'viva']);

export interface NoticeModule {
  id: string;
  number: number;
}
export interface NoticeSubject {
  id: string;
  /** Short form the class uses: DAA, CN. */
  code: string;
  name: string;
  /** KTU course code, e.g. CST306 or PCCST502. Matched without spaces and by its tail. */
  courseCode?: string;
  /** Extra short forms and nicknames. */
  aliases?: string[];
  modules: NoticeModule[];
}

/** The AI step. Defined so the wiring is ready; nothing in this file calls it. */
export interface ModelExtraction {
  kind: NoticeKind;
  /** The date words exactly as written in the notice. Code resolves them; the model never does. */
  datePhrase: string | null;
}
export type ExtractWithModel = (text: string, receivedAt: string) => Promise<ModelExtraction>;

export interface NoticeCtx {
  subjects: NoticeSubject[];
  extractWithModel?: ExtractWithModel;
  /** The class's timezone and date order. Missing: the browser's. */
  dates?: DateCtx;
}

export type DoubtCode = 'no-date' | 'ambiguous' | 'weekday' | 'multi-date' | 'passed' | 'no-subject' | 'multi-subject';
export interface Doubt {
  code: DoubtCode;
  text: string;
}

export interface NoticeCard {
  /** Hash of the normalised text. */
  id: string;
  kind: NoticeKind;
  title: string;
  subjectId?: string;
  /** Every subject the notice names, first mention first. */
  subjectIds: string[];
  moduleIds?: string[];
  due?: ResolvedDate;
  /** Every date found in the text, in reading order. */
  dateCandidates: ResolvedDate[];
  confidence: 'sure' | 'not-sure';
  /** What the rules matched, in plain words. */
  reasons: string[];
  /** Why it is not sure. Empty when sure. */
  doubts: Doubt[];
  sourceText: string;
  receivedAt: string;
  /** How many people passed this on. 1 until dedupe merges copies. */
  seenVia: number;
  /** Distinct people (lower-cased names) behind seenVia, once chat authors are known. */
  seenBy?: string[];
  /** More than one date was found and none was marked as the deadline. */
  manyDates: boolean;
  /** The student looked at the date and confirmed it. */
  dueConfirmed?: boolean;
  /** Where it came from when it was not pasted: a message in a chat export. */
  from?: { kind: 'whatsapp'; author: string; group?: string; sentAt: string };
}

// ---------- text helpers ----------

export function normaliseText(t: string): string {
  // Letters, marks and digits of any script. Marks are kept because Malayalam vowel signs are marks; the old
  // a-z0-9 filter turned an all-Malayalam notice into "" and every such notice hashed the same and merged.
  return t.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

/** FNV-1a, 32 bit, hex. Enough to tell notices apart in one class. */
export function hashText(t: string): string {
  let h = 0x811c9dc5;
  for (const ch of normaliseText(t)) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const STOP = new Set(['of', 'and', 'the', 'to', 'in', 'for', 'a', 'an', 'with']);
const acronym = (name: string) => name.split(/[\s\-/]+/).filter((w) => w && !STOP.has(w.toLowerCase())).map((w) => w[0]).join('').toUpperCase();
const normCode = (s: string) => s.replace(/[\s\-]+/g, '').toUpperCase();

// ---------- kind ----------

/** Checked in this order, first match wins: these are about the class as a whole. Words come from lexicon.ts. */
const FIRST_RULES: [NoticeKind, RegExp][] = [
  ['holiday', kindRe('holiday')],
  ['timetable-change', kindRe('change', 'timetable')],
  ['fee', kindRe('fee')],
  ['registration', kindRe('registration')],
];
/** Academic work: whichever is named FIRST wins, so "assignment before the series test" is an assignment. */
const ACADEMIC_RULES: [NoticeKind, RegExp][] = [
  ['viva', kindRe('viva')],
  ['series-test', kindRe('series')],
  ['exam', kindRe('exam')],
  ['lab-record', uniRe(String.raw`\b(?:lab|laboratory)\s*(?:record|report|manual|observation|file)s?\b|\brecord\s*(?:book|submission|work|file)?s?\b|\bobservation\s+book\b|ലാബ്\s?റെക്കോർഡ്[\p{L}\p{M}]*`, 'i')],
  ['assignment', kindRe('assignment')],
];
/** Only when nothing above matched: a bare "submit" is most likely an assignment. */
const LAST_RULES: [NoticeKind, RegExp][] = [
  ['assignment', kindRe('submit')],
  ['event', kindRe('event')],
];

export function classifyKind(text: string): { kind: NoticeKind; matched?: string } {
  for (const [kind, re] of FIRST_RULES) {
    const m = re.exec(text);
    if (m) return { kind, matched: m[0].trim().toLowerCase() };
  }
  let best: { kind: NoticeKind; matched: string; at: number } | undefined;
  for (const [kind, re] of ACADEMIC_RULES) {
    const m = re.exec(text);
    if (m && (!best || m.index < best.at)) best = { kind, matched: m[0].trim().toLowerCase(), at: m.index };
  }
  if (best) return { kind: best.kind, matched: best.matched };
  for (const [kind, re] of LAST_RULES) {
    const m = re.exec(text);
    if (m) return { kind, matched: m[0].trim().toLowerCase() };
  }
  return { kind: 'other' };
}

// ---------- subjects and modules ----------

export interface SubjectHit {
  id: string;
  pos: number;
  via: string;
}

export function matchSubjects(text: string, subjects: NoticeSubject[]): SubjectHit[] {
  const first = new Map<string, SubjectHit>();
  const note = (id: string, pos: number, via: string) => {
    const cur = first.get(id);
    if (!cur || pos < cur.pos) first.set(id, { id, pos, via });
  };
  // "CST 306", "CST-306", "PCCST502": letters then three digits, compared without spaces.
  const codes = [...text.matchAll(/\b([A-Za-z]{2,5})[\s-]?(\d{3})\b/g)];
  for (const s of subjects) {
    if (s.courseCode) {
      const want = normCode(s.courseCode);
      for (const m of codes) {
        const got = normCode(m[1] + m[2]);
        if (got.length >= 5 && (want === got || want.endsWith(got) || got.endsWith(want))) note(s.id, m.index!, `course code ${m[0]}`);
      }
    }
    const words = new Set([s.code, acronym(s.name), ...(s.aliases ?? [])].filter((w) => w && w.length >= 2));
    for (const w of words) {
      const m = new RegExp(`(?<![A-Za-z0-9])${esc(w)}(?![A-Za-z0-9])`, 'i').exec(text);
      if (m) note(s.id, m.index, `"${m[0]}"`);
    }
    const nm = new RegExp(`\\b${esc(s.name).replace(/\s+/g, '\\s+')}\\b`, 'i').exec(text);
    if (nm) note(s.id, nm.index, `name "${nm[0]}"`);
  }
  return [...first.values()].sort((a, b) => a.pos - b.pos);
}

const NUM_WORD: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

/** Module numbers a notice names, such as "module 3", "mod 3 & 4", "modules 1 to 3", "M3, M4". `'all'` means the whole syllabus. */
export function moduleNumbers(text: string, moduleCount?: number): number[] | 'all' | undefined {
  if (/\b(?:all\s+modules|full\s+syllabus|entire\s+syllabus|whole\s+syllabus|complete\s+syllabus)\b/i.test(text)) return 'all';
  const out = new Set<number>();
  for (const m of text.matchAll(/\b(?:modules?|mods?|units?)\.?\s*(?:no\.?\s*)?(\d{1,2}(?:\s*(?:,|&|and|to|-|–|\+)\s*\d{1,2})*)/gi)) {
    const parts = m[1].split(/\s*(,|&|and|to|-|–|\+)\s*/i);
    for (let i = 0; i < parts.length; i += 2) {
      const n = +parts[i];
      out.add(n);
      const op = parts[i + 1]?.toLowerCase();
      const nxt = parts[i + 2] !== undefined ? +parts[i + 2] : undefined;
      if (nxt !== undefined && (op === 'to' || op === '-' || op === '–') && nxt > n && nxt - n < 8) for (let k = n + 1; k < nxt; k++) out.add(k);
    }
  }
  for (const m of text.matchAll(/\bM(\d)\b/g)) out.add(+m[1]);
  const first = /\bfirst\s+(\d|one|two|three|four|five|six)\s+(?:modules?|units?)\b/i.exec(text);
  if (first) {
    const n = NUM_WORD[first[1].toLowerCase()] ?? +first[1];
    for (let k = 1; k <= n; k++) out.add(k);
  }
  const last = /\blast\s+(\d|one|two|three|four|five|six)\s+(?:modules?|units?)\b/i.exec(text);
  if (last && moduleCount) {
    const n = NUM_WORD[last[1].toLowerCase()] ?? +last[1];
    for (let k = moduleCount - n + 1; k <= moduleCount; k++) if (k >= 1) out.add(k);
  }
  return out.size ? [...out].sort((a, b) => a - b) : undefined;
}

// ---------- title ----------

const GREETING = /^(?:dear\s+(?:students?|all|everyone|s\d[^,:]*|class)|hi\s+(?:all|everyone|guys|friends)|hello\s+(?:all|everyone)|good\s+(?:morning|evening|afternoon)(?:\s+(?:all|everyone))?|attention(?:\s+(?:all|students))?|notice(?:\s+board)?|important|urgent|reminder|fyi|note)\b[\s,:!.\-\u2013*_]*/i;

export function makeTitle(text: string, max = 72): string {
  let t = text.replace(/\s+/g, ' ').trim();
  t = t.replace(/^[^\p{L}\p{N}]+/u, '');
  for (let i = 0; i < 3; i++) {
    const n = t.replace(GREETING, '');
    if (n === t) break;
    t = n;
  }
  const sentences = t.split(/(?<=[.!?])\s+(?=[A-Z])/);
  let title = sentences[0] ?? t;
  if (title.length < 25 && sentences[1]) title = `${title} ${sentences[1]}`;
  title = title.replace(/[\s.,;:!\-–]+$/, '');
  if (title.length > max) {
    const cut = title.slice(0, max);
    const clause = Math.max(cut.lastIndexOf(','), cut.lastIndexOf(';'));
    title = (clause >= 30 ? cut.slice(0, clause) : cut.slice(0, cut.lastIndexOf(' ') > 30 ? cut.lastIndexOf(' ') : max)).replace(/[\s.,;:\-]+$/, '') + '...';
  }
  return title.charAt(0).toUpperCase() + title.slice(1);
}

// ---------- confidence ----------

const DEADLINE_LEAD = /(?:by|before|till|until|due(?:\s+(?:on|date))?(?:\s+is)?|last\s+date(?:\s+(?:is|for\s+\w+))?|deadline(?:\s+is)?|submit(?:ted)?\s+on|on\s+or\s+before)\s*[:\-]?\s*$/i;
const DEADLINE_KINDS: ReadonlySet<NoticeKind> = new Set(['assignment', 'lab-record', 'fee', 'registration']);

const day = (r: ResolvedDate) => r.start.slice(0, 10);

function pickDue(text: string, kind: NoticeKind, cands: ResolvedDate[]): { due?: ResolvedDate; many: boolean; why?: string } {
  if (!cands.length) return { many: false };
  const withKeyword = cands.find((c) => DEADLINE_LEAD.test(text.slice(Math.max(0, c.pos - 28), c.pos)));
  const distinct = new Set(cands.map(day)).size > 1;
  if (withKeyword && (DEADLINE_KINDS.has(kind) || distinct)) return { due: withKeyword, many: false, why: `date after "${text.slice(Math.max(0, withKeyword.pos - 12), withKeyword.pos).trim()}"` };
  return { due: cands[0], many: distinct };
}

/** The doubts for a card as it stands. Pure, so the UI can recompute after the student changes something. */
export function assess(c: Pick<NoticeCard, 'kind' | 'due' | 'subjectId' | 'subjectIds' | 'dueConfirmed' | 'receivedAt' | 'dateCandidates' | 'manyDates'>, names?: Map<string, string>): Doubt[] {
  const doubts: Doubt[] = [];
  const d = c.due;
  if (!d) {
    doubts.push({ code: 'no-date', text: 'No date found in this notice.' });
  } else if (!c.dueConfirmed) {
    if (d.ambiguous) doubts.push({ code: 'ambiguous', text: d.ambiguous });
    else if (d.basis === 'weekday') doubts.push({ code: 'weekday', text: `"${d.phrase.trim()}" names a day, not a date. Read as ${formatWhen(d)}.` });
    if (c.manyDates) doubts.push({ code: 'multi-date', text: `More than one date in this notice (${[...new Set(c.dateCandidates.map((x) => formatWhen(x)))].slice(0, 3).join(', ')}). Picked the first.` });
    if (toMs(d.start) < toMs(c.receivedAt) - 24 * 3600_000) doubts.push({ code: 'passed', text: `${formatWhen(d)} is before this notice arrived.` });
  }
  if (SUBJECT_KINDS.has(c.kind)) {
    if (!c.subjectIds.length) doubts.push({ code: 'no-subject', text: 'Could not tell which subject this is for.' });
    else if (c.subjectIds.length > 1 && c.subjectIds[0] === c.subjectId)
      doubts.push({ code: 'multi-subject', text: `Names more than one subject (${c.subjectIds.map((i) => names?.get(i) ?? i).join(', ')}). Picked the first.` });
  }
  return doubts;
}

// ---------- the card ----------

export function noticeToCard(text: string, receivedAt: TimeInput, ctx: NoticeCtx): NoticeCard {
  const received = new Date(toMs(receivedAt)).toISOString();
  const reasons: string[] = [];
  const names = new Map(ctx.subjects.map((s) => [s.id, s.code]));

  const { kind, matched } = classifyKind(text);
  reasons.push(matched ? `Kind: ${KIND_LABEL[kind].toLowerCase()} (matched "${matched}").` : 'Kind: no keyword matched, so it is a plain notice.');

  const subs = matchSubjects(text, ctx.subjects);
  const subject = subs[0] ? ctx.subjects.find((s) => s.id === subs[0].id) : undefined;
  if (subject) reasons.push(`Subject: ${subject.code} (matched ${subs[0].via}).`);

  let moduleIds: string[] | undefined;
  const nums = moduleNumbers(text, subject?.modules.length);
  if (nums && subject) {
    const mods = nums === 'all' ? subject.modules : subject.modules.filter((m) => nums.includes(m.number));
    if (mods.length) {
      moduleIds = mods.map((m) => m.id);
      reasons.push(`Modules: ${nums === 'all' ? 'all' : mods.map((m) => m.number).join(', ')} of ${subject.code}.`);
    }
  } else if (nums && !subject) {
    reasons.push('Modules are named but no subject, so they are not placed.');
  }

  const dateCandidates = findDates(text, received, ctx.dates ?? browserDateCtx());
  const picked = pickDue(text, kind, dateCandidates);
  if (picked.due) reasons.push(`Date: "${picked.due.phrase.trim()}" read as ${formatWhen(picked.due)}${picked.why ? `, ${picked.why}` : ''}.`);

  const card: NoticeCard = {
    id: hashText(text),
    kind,
    title: makeTitle(text),
    // A class-wide notice that names several subjects (an exam timetable) belongs to none of them.
    subjectId: subject && (subs.length === 1 || SUBJECT_KINDS.has(kind)) ? subject.id : undefined,
    subjectIds: subs.map((s) => s.id),
    moduleIds,
    due: picked.due,
    dateCandidates,
    confidence: 'sure',
    reasons,
    doubts: [],
    sourceText: text,
    receivedAt: received,
    seenVia: 1,
    manyDates: picked.many,
  };
  card.doubts = assess(card, names);
  card.confidence = card.doubts.length ? 'not-sure' : 'sure';
  if (picked.many) reasons.push('More than one date was found.');
  return card;
}

// ---------- the student's corrections ----------

/** The readings of a card's date the student can choose between: the default, then the alternatives. */
export function readingsOf(card: NoticeCard): ResolvedDate[] {
  if (!card.due) return [];
  const { alternatives, ...first } = card.due;
  return [{ ...first, ambiguous: null }, ...(alternatives ?? []).map((a) => ({ ...a, ambiguous: null }))];
}

/** The student chose a date. It is confirmed: they looked at it. */
export function withDue(card: NoticeCard, due: ResolvedDate | undefined, ctx?: NoticeCtx): NoticeCard {
  const names = new Map((ctx?.subjects ?? []).map((s) => [s.id, s.code]));
  const next: NoticeCard = { ...card, due: due && { ...due, ambiguous: null, alternatives: undefined }, dueConfirmed: !!due };
  next.doubts = assess(next, names);
  next.confidence = next.doubts.length ? 'not-sure' : 'sure';
  return next;
}

/** The student chose the subject. Modules named in the text are placed on it. */
export function withSubject(card: NoticeCard, subjectId: string, ctx: NoticeCtx): NoticeCard {
  const subject = ctx.subjects.find((s) => s.id === subjectId);
  if (!subject) return card;
  const nums = moduleNumbers(card.sourceText, subject.modules.length);
  const mods = nums === 'all' ? subject.modules : nums ? subject.modules.filter((m) => nums.includes(m.number)) : [];
  const next: NoticeCard = { ...card, subjectId, subjectIds: [subjectId], moduleIds: mods.length ? mods.map((m) => m.id) : undefined };
  next.doubts = assess(next, new Map(ctx.subjects.map((s) => [s.id, s.code])));
  next.confidence = next.doubts.length ? 'not-sure' : 'sure';
  return next;
}

/**
 * Fold the AI step's answer into a card. The model gives a kind and the date words; code resolves the
 * words against the received time. Not called anywhere yet.
 */
export function applyExtraction(card: NoticeCard, ex: ModelExtraction, ctx: NoticeCtx): NoticeCard {
  const due = ex.datePhrase ? resolvePhrase(ex.datePhrase, card.receivedAt, ctx.dates ?? browserDateCtx()) : undefined;
  const next: NoticeCard = { ...card, kind: ex.kind, due: due ?? card.due, reasons: [...card.reasons, 'A model read the kind and the date words; code resolved the date.'] };
  next.doubts = assess(next, new Map(ctx.subjects.map((s) => [s.id, s.code])));
  next.confidence = next.doubts.length ? 'not-sure' : 'sure';
  return next;
}

// ---------- dedupe ----------

/** Same normalised text, or same kind + subject + due day, is the same notice seen by more people. */
export function dedupeCards(cards: NoticeCard[]): NoticeCard[] {
  const parent = cards.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const seen = new Map<string, number>();
  const link = (key: string, i: number) => {
    const j = seen.get(key);
    if (j === undefined) seen.set(key, i);
    else parent[find(i)] = find(j);
  };
  cards.forEach((c, i) => {
    link(`h:${c.id}`, i);
    if (c.due && c.kind !== 'other') link(`k:${c.kind}|${c.subjectId ?? ''}|${day(c.due)}`, i);
  });
  const groups = new Map<number, NoticeCard[]>();
  cards.forEach((c, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), c]);
  });
  const rank = (c: NoticeCard) => (c.dueConfirmed ? 4 : 0) + (c.confidence === 'sure' ? 2 : 0) + (c.due ? 1 : 0);
  return [...groups.values()].map((g) => {
    const best = g.reduce((a, b) => (rank(b) > rank(a) ? b : a), g[0]);
    // Count people, not messages: the same person posting twice is one. Cards with no known author
    // (pasted notices) cannot be matched, so each counts by its own seenVia.
    const people = new Set<string>();
    let anonymous = 0;
    for (const c of g) {
      const who = c.seenBy ?? (c.from?.author ? [c.from.author.trim().toLowerCase()] : []);
      if (who.length) who.forEach((w) => people.add(w));
      else anonymous += c.seenVia ?? 1;
    }
    return { ...best, seenVia: people.size + anonymous, seenBy: people.size ? [...people] : undefined };
  });
}

// ---------- ctx from the app's syllabus nodes ----------

/** Build the matching context from the node tree: subjects with their modules. */
export function subjectsFromNodes(subjects: KNode[], modulesOf: (subjectId: string) => KNode[]): NoticeSubject[] {
  return subjects.map((s) => ({
    id: s.id,
    code: s.code ?? s.name,
    name: s.name,
    courseCode: s.course?.code,
    modules: modulesOf(s.id)
      .map((m) => ({ id: m.id, number: Number(m.code?.replace(/\D/g, '')) }))
      .filter((m) => m.number > 0),
  }));
}
