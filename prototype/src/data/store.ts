import { create } from 'zustand';
import { differenceInCalendarDays } from '../ui/datefmt';
import * as seed from './seed';
import * as student from './seed-student';
import * as week from './seed-week';
import * as notes from './seed-notes';
import { REAL } from './mode';
import { dedupeCards } from '../ingest/notice-dedupe';
import type { NoticeCard } from '../ingest/notice';
import { examNameOf } from './exam-name';
import { scheduleCard, type CardDue, type Result } from '../features/practice/practice-logic';
import type { ClassTimetable, Exam, GuideNote, ID, Institution, KnowledgeEntry, KNode, Person, Resource, ModuleState, Progress, StudyBlock, StudySession, Weekday } from './types';

/**
 * Demo store. Seed data is static; the student's own state lives here so the screens react.
 * No backend: a reload resets the demo.
 */

export type Layer = 'dated' | 'kept' | 'doubts';
export type Sheet =
  | { kind: 'margin'; nodeId: ID; layer: Layer }
  | { kind: 'ask'; nodeId: ID; draft?: string }
  | { kind: 'kept'; id: ID }
  /** `file`: a file the add box already has, so the sheet opens with it chosen. */
  | { kind: 'share'; file?: File }
  | null;

export type Tone = 'gentle' | 'blunt';

/** A notice the student ticked from a WhatsApp chat export. Lives on this device only. */
export interface ChatNotice {
  id: ID;
  /** ISO time the message was sent, with the class zone's offset. */
  at: string;
  /** Original author, already masked if it was a phone number. */
  author: string;
  text: string;
  attachments: string[];
  /** The group the export came from, e.g. "S5 CSE B". */
  group?: string;
}

interface LocalDoubt {
  id: ID;
  nodeId: ID;
  text: string;
  tried?: string;
  at: string;
}

interface AppState {
  done: Record<ID, true>;
  toggleDone: (deadlineId: ID) => void;

  progress: Record<ID, Progress>;
  recordAnswer: (nodeId: ID, right: boolean) => void;
  /** Answers given on this device since load. Only recordAnswer moves it, so a server pull never counts as practice. */
  answers: number;
  /**
   * When each practice card is next due, by card id (features/practice/practice-logic.ts, LADDER). Kept on this
   * device per user (device-memory.ts, bindPracticeDue); the server's module_progress has no column for it.
   */
  cardDue: Record<ID, CardDue>;
  /** Writes one answered card's next due day. `sure` is the How sure pick (0 Guessing, 1 Fairly, 2 Sure) or null. */
  scheduleAnswer: (cardId: ID, result: Result, sure: number | null) => void;

  notes: GuideNote[];
  /** Notes the student marked wrong: kept for one beat so the Fold can play, then removed. */
  forgetNote: (id: ID) => void;
  addNote: (text: string) => void;

  notToday: number;
  pressNotToday: () => void;

  tone: Tone;
  setTone: (t: Tone) => void;

  chatNotices: ChatNotice[];
  addChatNotices: (items: Omit<ChatNotice, 'id'>[]) => number;

  sheet: Sheet;
  openSheet: (s: Sheet) => void;

  doubts: LocalDoubt[];
  postDoubt: (nodeId: ID, text: string, tried?: string) => void;

  /** Searches the student ran, newest first. Demo memory only. */
  recent: string[];
  remember: (q: string) => void;
  /** Forget one recent search, or all of them when no query is given. */
  forgetRecent: (q?: string) => void;

  /** The last page read in each subject, so a subject page can offer "pick up where you left off". */
  lastRead: Record<ID, { fileId: ID; page: number; at: string }>;
  markRead: (subjectId: ID, fileId: ID, page: number) => void;

  /** The class week as the class last set it (any member can change it), plus any changes this student made for themselves. */
  timetable: ClassTimetable;
  /** True once the student has changed their copy; the rep's version stays as it was. */
  timetableEdited: boolean;
  setSlot: (day: Weekday, period: number, slot: ID | null) => void;
  copyDay: (from: Weekday, to: Weekday[]) => void;
  resetTimetable: () => void;

  studyBlocks: StudyBlock[];
  addBlock: (b: Omit<StudyBlock, 'id'>) => void;
  removeBlock: (id: ID) => void;

  /** Minutes actually spent, for the heatmap and the week's total. Private to the student. */
  sessions: StudySession[];

  /** Notices the student pasted and confirmed. Seen-via counts merge when the same notice is added again. */
  noticeCards: NoticeCard[];
  addNoticeCard: (card: NoticeCard) => void;
  removeNoticeCard: (id: ID) => void;
}

let n = 0;
const DAY_MS = 24 * 60 * 60 * 1000;

export const useApp = create<AppState>((set) => ({
  done: {},
  toggleDone: (id) =>
    set((s) => {
      const done = { ...s.done };
      if (done[id]) delete done[id];
      else done[id] = true;
      return { done };
    }),

  progress: Object.fromEntries(student.progress.map((p) => [p.nodeId, p])),
  recordAnswer: (nodeId, right) =>
    set((s) => {
      const p = s.progress[nodeId] ?? { nodeId, state: 'untouched' as ModuleState, right: 0, wrong: 0 };
      const next: Progress = {
        ...p,
        right: p.right + (right ? 1 : 0),
        wrong: p.wrong + (right ? 0 : 1),
        lastPractised: new Date().toISOString(),
        // Within one session a module can only reach "shaky": "solid" needs a right answer on a later day.
        state: p.state === 'untouched' ? 'shaky' : p.state,
      };
      return { progress: { ...s.progress, [nodeId]: next }, answers: s.answers + 1 };
    }),
  answers: 0,
  cardDue: {},
  scheduleAnswer: (cardId, result, sure) =>
    set((s) => ({ cardDue: { ...s.cardDue, [cardId]: scheduleCard(s.cardDue[cardId], result, sure, new Date()) } })),

  notes: student.guideNotes,
  forgetNote: (id) => set((s) => ({ notes: s.notes.filter((x) => x.id !== id) })),
  addNote: (text) =>
    set((s) => ({ notes: [...s.notes, { id: `n${Date.now()}`, kind: 'style', text, because: 'You told the guide this yourself.', byStudent: true }] })),

  notToday: 0,
  pressNotToday: () => set((s) => ({ notToday: s.notToday + 1 })),

  tone: 'gentle',
  setTone: (tone) => set({ tone }),

  chatNotices: [],
  addChatNotices: (items) => {
    let added = 0;
    set((s) => {
      const have = new Set(s.chatNotices.map((c) => `${c.at}|${c.author}|${c.text}`));
      const fresh = items
        .filter((i) => !have.has(`${i.at}|${i.author}|${i.text}`))
        .map((i) => ({ ...i, id: `chat-${i.at}-${++n}` }));
      added = fresh.length;
      return { chatNotices: [...fresh, ...s.chatNotices] };
    });
    return added;
  },

  sheet: null,
  openSheet: (sheet) => set({ sheet }),

  doubts: [],
  postDoubt: (nodeId, text, tried) =>
    set((s) => ({ doubts: [...s.doubts, { id: `local-q${++n}`, nodeId, text, tried, at: new Date().toISOString() }] })),

  recent: REAL ? [] : ['dijkstra negative edge', 'subnetting'],
  remember: (q) =>
    set((s) => {
      const t = q.trim();
      if (t.length < 3) return s;
      return { recent: [t, ...s.recent.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 6) };
    }),
  forgetRecent: (q) => set((s) => ({ recent: q === undefined ? [] : s.recent.filter((x) => x !== q) })),

  // Seeded so the demo shows the resume row: Aditi was last on the Dijkstra counter-example.
  lastRead: REAL ? ({} as AppState['lastRead']) : {
    daa: { fileId: 'r-daa-greedy', page: 6, at: new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString() },
    cn: { fileId: 'r-cn-m3', page: 17, at: new Date(Date.now() - 2 * DAY_MS).toISOString() },
  },
  markRead: (subjectId, fileId, page) =>
    set((s) => ({ lastRead: { ...s.lastRead, [subjectId]: { fileId, page, at: new Date().toISOString() } } })),

  timetable: week.timetable,
  timetableEdited: false,
  setSlot: (day, period, slot) =>
    set((s) => {
      const row = [...(s.timetable.grid[day] ?? s.timetable.periods.map(() => null))];
      row[period] = slot;
      return { timetable: { ...s.timetable, grid: { ...s.timetable.grid, [day]: row } }, timetableEdited: true };
    }),
  copyDay: (from, to) =>
    set((s) => {
      const src = s.timetable.grid[from];
      if (!src) return s;
      const grid = { ...s.timetable.grid };
      to.forEach((d) => (grid[d] = [...src]));
      const days = [...new Set([...s.timetable.days, ...to])].sort() as Weekday[];
      return { timetable: { ...s.timetable, grid, days }, timetableEdited: true };
    }),
  resetTimetable: () => set({ timetable: week.timetable, timetableEdited: false }),

  studyBlocks: week.studyBlocks,
  addBlock: (b) => set((s) => ({ studyBlocks: [...s.studyBlocks, { ...b, id: `b${Date.now()}` }] })),
  removeBlock: (id) => set((s) => ({ studyBlocks: s.studyBlocks.filter((b) => b.id !== id) })),

  sessions: [...week.olderSessions(), ...week.makeSessions()],

  noticeCards: [],
  addNoticeCard: (card) => set((s) => ({ noticeCards: dedupeCards([card, ...s.noticeCards]) })),
  removeNoticeCard: (id) => set((s) => ({ noticeCards: s.noticeCards.filter((c) => c.id !== id) })),
}));

// ---------- Lookups ----------
const byId = <T extends { id: ID }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));

export const peopleById = byId(seed.people);
export const institutionsById = byId(seed.institutions);
export const resourcesById = byId(seed.resources);
export const questionsById = byId(seed.questions);
export const nodesById = byId(seed.nodes);
export const knowledgeById = byId(seed.knowledge);

/**
 * The real build starts with all of the above empty and fills them from the server once (data/real-boot.ts), in place,
 * so every screen that reads these lookups sees the student's own class and nobody else's. The demo never calls this.
 */
export function fillLookups(d: { nodes: KNode[]; people: Person[]; institutions: Institution[]; resources: Resource[]; knowledge: KnowledgeEntry[] }) {
  const swap = <T extends { id: ID }>(list: T[], map: Map<ID, T>, next: T[]) => {
    list.splice(0, list.length, ...next);
    map.clear();
    next.forEach((x) => map.set(x.id, x));
  };
  fillNodes(d.nodes);
  swap(seed.people, peopleById, d.people);
  swap(seed.institutions, institutionsById, d.institutions);
  swap(seed.resources, resourcesById, d.resources);
  swap(seed.knowledge, knowledgeById, d.knowledge);
}
/** Only the syllabus part of fillLookups: a student who picks an elective gets its subject without a reload. */
export function fillNodes(next: KNode[]) {
  seed.nodes.splice(0, seed.nodes.length, ...next);
  nodesById.clear();
  next.forEach((n) => nodesById.set(n.id, n));
}
export const messagesById = byId(seed.messages);

/** Node path from the board down to `id`, e.g. KTU > CSE > S5 > CN > M3. */
export function nodePath(id: ID | undefined) {
  const path: KNode[] = [];
  let cur = id ? nodesById.get(id) : undefined;
  while (cur) {
    path.unshift(cur);
    cur = cur.parentId ? nodesById.get(cur.parentId) : undefined;
  }
  return path;
}

export const subjectOf = (nodeId: ID) => nodePath(nodeId).find((x) => x.kind === 'subject');
export const modulesOf = (subjectId: ID) => seed.nodes.filter((x) => x.kind === 'module' && x.parentId === subjectId);
export const subjects = () => student.SUBJECTS.map((id) => nodesById.get(id)).filter((n): n is KNode => !!n);

/** Everything at or below a node. */
export function within(nodeId: ID, target: ID) {
  return target === nodeId || nodePath(target).some((x) => x.id === nodeId);
}

/**
 * Pages of a file at or below a node: every page when the file itself sits there, else the distinct pages its tags
 * place there. Signed in, files are stored against their subject, so a module sees a file only through its tags.
 */
export function pagesOn(r: Resource, nodeId: ID): number {
  if (within(nodeId, r.nodeId)) return r.pages ?? 1;
  const pages = new Set<number>();
  for (const t of notes.pageTags[r.id] ?? []) if (within(nodeId, t.nodeId)) for (let p = t.from; p <= t.to; p++) pages.add(p);
  return pages.size;
}

/** What hangs off one module, for the Margin Notch and the margin sheet. */
export function marginOf(nodeId: ID) {
  const dated = seed.deadlines.filter((d) => within(nodeId, d.nodeId));
  const kept = seed.knowledge.filter((k) => within(nodeId, k.nodeId));
  const doubts = seed.questions.filter((q) => within(nodeId, q.nodeId) && q.status !== 'resolved');
  const files = seed.resources.filter((r) => pagesOn(r, nodeId) > 0);
  return { dated, kept, doubts, files };
}

/** Code and name for a timetable slot: one of the subjects, a lab, or a MOOC. */
export function slotInfo(id: ID | null): { code: string; name: string; lab: boolean; subjectId?: ID } | undefined {
  if (!id) return undefined;
  const other = week.otherSlots[id];
  if (other) return { code: other.code, name: other.name, lab: !!other.lab };
  const n = nodesById.get(id);
  return n ? { code: n.code ?? n.name, name: n.name, lab: false, subjectId: n.id } : undefined;
}
export const isLab = (id: ID) => !!week.otherSlots[id]?.lab;
export const slotIds = () => [...student.SUBJECTS, ...Object.keys(week.otherSlots)];

// ---------- Time ----------
export const DAY = 24 * 60 * 60 * 1000;
// Calendar days, not elapsed time: two things due on the same date always read the same.
export const daysUntil = (iso: string) => differenceInCalendarDays(new Date(iso), new Date());

/** Notice kinds that are an exam the countdown should follow. */
const EXAM_KINDS: ReadonlySet<NoticeCard['kind']> = new Set(['exam', 'series-test']);

/**
 * Signed in, there is no exam list: the class's own notices are it. Every exam or series-test notice with a date it is
 * sure of (or that someone confirmed) becomes an exam. Its portion is the modules the notice names, else the syllabus
 * portion for the subjects it names, else the whole syllabus portion. Its name is what the notice calls it ("Internal
 * 1"), with the subject code in front for a one-subject notice; a whole-class notice that names no test stays unnamed
 * and is shown as "your next exam" (examPhrase).
 */
export function examsFromNotices(cards: NoticeCard[], portion: ID[] = student.examPortion.syllabus): Exam[] {
  return cards
    .filter((c) => EXAM_KINDS.has(c.kind) && c.due && (!c.due.ambiguous || c.dueConfirmed))
    .map((c) => {
      const subj = new Set(c.subjectIds.length ? c.subjectIds : c.subjectId ? [c.subjectId] : []);
      const inPortion = subj.size ? portion.filter((m) => subj.has(nodesById.get(m)?.parentId ?? '')) : portion;
      // No portion in the syllabus for these subjects: every module of the subjects the notice names.
      const named = c.moduleIds?.length ? c.moduleIds : inPortion.length ? inPortion : [...subj].flatMap((id) => modulesOf(id).map((m) => m.id));
      const code = subj.size === 1 ? nodesById.get([...subj][0])?.code : undefined;
      const own = examNameOf(c.title) ?? examNameOf(c.sourceText);
      const name = [code, own ?? (code ? 'exam' : '')].filter(Boolean).join(' ');
      return { id: `notice-${c.id}`, name, starts: c.due!.start, subjectIds: [...subj], moduleIds: named };
    });
}

export const nextExam = (): Exam | undefined =>
  (REAL ? examsFromNotices(useApp.getState().noticeCards) : [...student.exams])
    .filter((e) => daysUntil(e.starts) >= 0)
    .sort((a, b) => a.starts.localeCompare(b.starts))[0];

/** The modules an exam covers: what its notice named (the demo seeds its exam the same way). */
export const portionOf = (exam: Exam | undefined): ID[] => exam?.moduleIds ?? [];

/**
 * The portion every screen works toward: the next exam's own modules, known ones only. Home, the shelf, the subject
 * pages and the reveal all read this, so they agree. No exam coming, no portion.
 */
export const nextPortion = (): ID[] => portionOf(nextExam()).filter((m) => nodesById.has(m));

/** An exam as a sentence names it: its own name, else "your next exam". `start` capitalises it to open a sentence. */
export function examPhrase(exam: Exam | undefined, start = false): string {
  const n = exam?.name || 'your next exam';
  return start ? n.charAt(0).toUpperCase() + n.slice(1) : n;
}

/** "Internal 1 in 3 days", "Your next exam tomorrow": the countdown in the exam's own name. */
export function examCountdown(exam: Exam): string {
  const d = daysUntil(exam.starts);
  const n = examPhrase(exam, true);
  return d <= 0 ? `${n} today` : d === 1 ? `${n} tomorrow` : `${n} in ${d} days`;
}

/** Share of a subject's exam portion that is solid, 0..1. */
export function readiness(subjectId: ID, progress: Record<ID, Progress>, examPortion: ID[] = nextPortion()) {
  const portion = examPortion.filter((m) => nodesById.get(m)?.parentId === subjectId);
  if (!portion.length) return { ready: 0, portion, weakest: undefined as ID | undefined };
  const solid = portion.filter((m) => progress[m]?.state === 'solid').length;
  const weakest = portion
    .filter((m) => progress[m]?.state !== 'solid')
    .sort((a, b) => order(progress[a]?.state) - order(progress[b]?.state))[0];
  return { ready: solid / portion.length, portion, weakest };
}
const order = (s?: ModuleState) => ({ untouched: 0, shaky: 1, due: 2, solid: 3 })[s ?? 'untouched'];

export const markFor = (subjectId: ID) => student.marks.find((m) => m.subjectId === subjectId);

// ---------- The Pencil Note: the guide's one line a day (rules, not AI) ----------
export interface PencilNote {
  state: 'nudge' | 'tick' | 'concern' | 'folded';
  /** Sentence parts; `mark` is the phrase that gets the pencil underline. */
  before: string;
  mark: string;
  after: string;
  nodeId?: ID;
  minutes?: number;
  why: string;
}

export function pencilNote(s: Pick<AppState, 'progress' | 'notes' | 'notToday' | 'tone'>): PencilNote {
  if (s.notToday >= 2) {
    return {
      state: 'folded',
      before: 'Taking a break is fine.',
      mark: ' Back when you are.',
      after: '',
      why: 'You pressed "Something else" twice, so the guide stays quiet until you open a module yourself.',
    };
  }
  const exam = nextExam();
  const days = exam ? daysUntil(exam.starts) : 99;
  const has = (id: ID) => s.notes.some((x) => x.id === id);
  const examples = has('g2');
  const proofs = has('g3');

  // Score every module in the exam portion that is not solid yet.
  const portion = portionOf(exam).filter((m) => nodesById.has(m));
  const scored = portion
    .map((m) => {
      const p = s.progress[m];
      const subj = nodesById.get(m)?.parentId ?? '';
      const mark = markFor(subj);
      let score = p?.state === 'solid' ? -99 : 0;
      score += p?.state === 'shaky' ? 4 : p?.state === 'due' ? 2 : p?.state === 'untouched' ? 3 : 0;
      score += (p?.wrong ?? 0) * 0.5;
      if (mark) score += (1 - mark.got / mark.max) * 4; // where Series 1 cost marks
      if (proofs && subj === 'daa') score += 3; // the guide's note on DAA proofs
      return { m, score, subj };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (!scored.length) {
    return {
      state: 'tick',
      before: 'Everything in the portion is',
      mark: ' solid',
      after: '. A short review on Thursday keeps it that way.',
      why: 'Every module in the exam portion was right on a delayed retry.',
    };
  }

  // "Something else" once: a lighter task, the next module down, and a shorter session. It must visibly change.
  const lighter = s.notToday === 1;
  const top = lighter && scored.length > 1 ? scored[1] : scored[0];
  const node = nodesById.get(top.m)!;
  const subj = nodesById.get(top.subj)!;
  const minutes = lighter ? 10 : 15;
  const how = examples ? 'with worked examples' : 'of practice';
  const where = `${subj.code} Module ${node.code?.replace('M', '')}`;
  const st = s.progress[top.m]?.state;
  const now = st === 'untouched' ? " hasn't been opened yet" : st === 'due' ? ' is due for review' : ' is still shaky';
  const lost = proofs && top.subj === 'daa' ? `${now}, and DAA proofs cost you the most in Series 1` : now;
  const name = examPhrase(exam, true);
  const daysText = days <= 0 ? `${name} starts today.` : days === 1 ? `${name} starts tomorrow.` : `${name} in ${days} days.`;

  return {
    state: days <= 3 ? 'concern' : 'nudge',
    before: `${daysText} `,
    mark: where,
    after: s.tone === 'blunt' ? `${lost}. ${minutes} minutes ${how}, now.` : `${lost}. ${minutes} minutes ${how}?`,
    nodeId: top.m,
    minutes,
    why: [
      `${where} is ${s.progress[top.m]?.state ?? 'untouched'} and in the ${name} portion.`,
      proofs && top.subj === 'daa' ? 'Your notebook says proofs in DAA are a weak spot.' : '',
      examples ? 'Your notebook says worked examples work best for you.' : '',
    ]
      .filter(Boolean)
      .join(' '),
  };
}
