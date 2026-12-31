/**
 * Demo adapter: today's seed data and the Zustand store behind the Api interface.
 * Every read comes back already settled, so a screen renders it on its first frame and the demo
 * looks exactly as it did before the seam existed.
 */
import { peekCreatedClass } from './demo-classes';
import * as seed from '../seed';
import * as student from '../seed-student';
import { arrivals, files as seedFiles, inCircle, pageTags, HOME_COLLEGE } from '../seed-notes';
import { pastQuestions } from '../seed-pyq';
import { institutionsById, isLab, peopleById, slotIds, slotInfo, useApp } from '../store';
import { useLegal } from '../legal';
import { demoUploaderShown } from '../uploader';
import type { Resource } from '../types';
import { REPEAT_INFRINGER_LIMIT, canUpload, copyrightStrikes, isBlockedHash } from '../legal-rules';
import { confirmersOf, createDemoGroups } from './demo-groups';
import { emitChat, onChatChange } from './chat-bus';
import { lazyChat } from './lazy-chat';
import { lazyMod } from './lazy-mod';
import { lazyQuestions } from './lazy-questions';
import { emptyWeek } from '../../features/classroom/week-setup';
import { createWideBoard, isWaiting } from './demo-wide';
import { settled, type Api, type ClassPreview, type NotesData, type Syllabus, type Topic } from './types';

/** Wider-layer posts in this tab: the second-person rule, in memory. Exported for tests. */
export const demoWide = createWideBoard();

/** Demo only: how many times "I am under 18" was answered in this browser. */
export const AGE_REFUSALS_KEY = 'peerhall-age-refusals';

const syllabus: Syllabus = {
  nodes: seed.nodes,
  subjectIds: [...student.SUBJECTS],
  examPortion: student.examPortion.syllabus,
  scheme: seed.SCHEME,
  schemes: [seed.SCHEME, seed.OLD_SCHEME],
};

/**
 * A seed file as the student may see it: the uploader's id (and so their name) only where public.files_shown would
 * give it (their own class, not a teacher's file or a past paper). Elsewhere the id is blank and the reader says
 * "a classmate".
 */
function asShown(file: Resource): Resource {
  return demoUploaderShown(file, peopleById.get(file.uploaderId), peopleById.get(seed.ME)) ? file : { ...file, uploaderId: '' };
}

/** A removal or a hide the demo recorded for this file (useLegal), still standing. */
function demoRemoved(id: string): boolean {
  const { removals, takedowns } = useLegal.getState();
  const path = `/notes/${id}`;
  return (
    removals.some((r) => r.fileId === id && !r.restoredAt) ||
    takedowns.some((t) => !!t.hiddenAt && !!t.link && (t.link === path || t.link.startsWith(`${path}?`)) && !removals.some((r) => r.fileId === id && r.restoredAt))
  );
}

function notesData(circle: Parameters<Api['notes']['list']>[0]): NotesData {
  const files = seedFiles.filter((f) => inCircle(f, circle) && !demoRemoved(f.id)).map((f) => ({ file: asShown(f), tags: pageTags[f.id] ?? [] }));
  const shown = new Set(files.map((f) => f.file.uploaderId).filter(Boolean));
  return {
    files,
    colleges: Object.fromEntries([...institutionsById].map(([id, i]) => [id, i.short])),
    people: Object.fromEntries(seed.people.filter((p) => shown.has(p.id)).map((p) => [p.id, p.name])),
    homeCollege: HOME_COLLEGE,
    arrivals,
  };
}

function timetableData() {
  const s = useApp.getState();
  const ids = [...slotIds()];
  return {
    tt: s.timetable,
    slots: Object.fromEntries(ids.map((id) => [id, { ...slotInfo(id)!, lab: isLab(id) }])),
    slotOrder: ids,
    edited: s.timetableEdited,
    collegeShort: 'PCE',
    setByName: peopleById.get(s.timetable.setBy)?.name,
    editableBy: 'self' as const,
  };
}

/** The one join code the demo knows. It previews the seed class. */
export const DEMO_CODE = 'DEMO1234';
const DEMO_CLASS: ClassPreview = {
  institution: 'Periyar College of Engineering',
  programme: 'Computer Science and Engineering',
  termLabel: 'Semester 5',
  groupName: 'Division B',
  memberCount: 58,
};

const changed: Record<Topic, (a: ReturnType<typeof useApp.getState>, b: ReturnType<typeof useApp.getState>) => boolean> = {
  timetable: (a, b) => a.timetable !== b.timetable || a.timetableEdited !== b.timetableEdited,
  blocks: (a, b) => a.studyBlocks !== b.studyBlocks,
  sessions: (a, b) => a.sessions !== b.sessions,
  files: () => false, // device files are announced by the local-notes wrapper
  chat: () => false, // the demo chat announces itself through chat-bus
  syllabus: () => false, // the demo class never moves and has no basket left open
};

const classmates = seed.people.filter((p) => p.role === 'student' && p.id !== seed.ME).map((p) => ({ id: p.id, name: p.name }));
const classmateNames = classmates.map((c) => c.name);
const demoGroups = createDemoGroups(
  classmates,
  [{ id: 'demo-group-1', groupName: 'Exam week revision', invitedBy: 'Fathima Rasheed', at: new Date().toISOString() }],
  async (g) => {
    if (g) (await import('./demo-chat')).joinDemoGroup(g.id, g.groupName, g.invitedBy);
    emitChat();
  },
);

const chat = lazyChat(() => import('./demo-chat').then((m) => m.demoChat));

export const demoApi: Api = {
  backend: 'demo',
  subscribe: (topic, cb) => topic === 'chat' ? onChatChange(cb) : useApp.subscribe((s, prev) => changed[topic](s, prev) && cb()),

  syllabus: () => settled(syllabus),
  // The demo class names itself in its own screens.
  classInfo: () => settled(null),
  // The demo class's PE-2 pick (Artificial Intelligence) is part of its seed; it has no basket left open.
  chooseElectives: async () => {},

  peekClass: async (code) => (code.trim().toUpperCase() === DEMO_CODE ? DEMO_CLASS : peekCreatedClass(code)),

  notes: {
    list: (circle) => settled(notesData(circle)),
    get: (id) => {
      const found = demoRemoved(id) ? undefined : seedFiles.find((f) => f.id === id);
      const file = found && asShown(found);
      return settled(file ? { data: { file, tags: pageTags[id] ?? [] }, uploader: peopleById.get(file.uploaderId)?.name } : undefined);
    },
    removed: (id) => settled(demoRemoved(id)),
  },
  pastQuestions: {
    list: ({ nodeId, topic }) =>
      settled(pastQuestions.filter((q) => (!nodeId || q.nodeId === nodeId) && (!topic || q.topic === topic))),
  },
  keptAnswers: {
    list: (q) => settled(seed.knowledge.filter((k) => !q?.nodeId || k.nodeId === q.nodeId)),
  },
  classMessages: {
    list: () => settled(seed.messages),
    // The demo chat is read-only; posting needs a backend.
    post: () => settled(undefined),
  },

  timetable: {
    get: () => settled(timetableData()),
    setSlot: (d, p, slot) => (useApp.getState().setSlot(d as never, p, slot), settled(undefined)),
    copyDay: (from, to) => (useApp.getState().copyDay(from as never, to as never[]), settled(undefined)),
    setUp: (week) => (useApp.setState((s) => ({ timetable: { ...s.timetable, ...emptyWeek(week.days, week.periods) }, timetableEdited: true })), settled(undefined)),
    reset: () => (useApp.getState().resetTimetable(), settled(undefined)),
  },
  studyBlocks: {
    list: () => settled(useApp.getState().studyBlocks),
    add: (b) => (useApp.getState().addBlock(b), settled(undefined)),
    remove: (id) => (useApp.getState().removeBlock(id), settled(undefined)),
  },
  sessions: {
    list: () => settled(useApp.getState().sessions),
    // The demo's sessions are generated; recording one is a no-op until there is a store for them.
    record: () => settled(undefined),
  },
  progress: { list: () => settled(Object.values(useApp.getState().progress)), save: () => settled(undefined) },

  notices: {
    confirmers: (id) => settled(confirmersOf(useApp.getState().noticeCards.find((c) => c.id === id), classmateNames)),
    // Cards live in the local store in the demo; there is no class to merge them with.
    list: () => settled(null),
    // A class card stays in the store. A card for the college or the whole syllabus goes on the in-memory board, which
    // says whether it still waits for a second person.
    post: (card) => {
      if (!card.layer || card.layer === 'class') return settled(null);
      const it = demoWide.post(seed.ME, card, card.layer);
      return settled({
        id: card.id,
        kind: card.kind,
        title: card.title,
        due: card.due ? { start: card.due.start, allDay: card.due.allDay } : undefined,
        dateState: card.dueConfirmed ? 'checked' : card.due ? 'inferred' : 'none',
        seenVia: it.confirmers.length,
        createdAt: card.receivedAt,
        seenByMe: true,
        postedByMe: it.createdBy === seed.ME,
        layer: it.layer,
        waiting: isWaiting(it),
      });
    },
    confirm: () => settled(null),
    retract: () => settled(undefined),
    // No moderators in the demo: the flag is thanked for and goes nowhere.
    flag: () => settled(undefined),
  },
  files: {
    publish: () => settled(null),
    url: () => settled(null),
    setPlacements: () => settled(undefined),
    remove: () => settled(undefined),
    // The demo keeps removals in this browser (useLegal), so the hash block and the strike count work offline too.
    check: (sha) => {
      const { removals } = useLegal.getState();
      const strikes = copyrightStrikes(removals);
      return settled({ canUpload: canUpload(strikes), strikes, limit: REPEAT_INFRINGER_LIMIT, blocked: isBlockedHash(sha, removals) });
    },
    reach: () => settled({ classMembers: classmates.length + 1, syllabusStudents: null, label: seed.nodes.find((n) => n.kind === 'board')?.code ?? '' }),
    countable: () => settled(classmates.length + 1),
    removals: () => settled(useLegal.getState().removals),
    object: (id, text) => settled(useLegal.getState().object(id, text)),
    flag: () => settled(undefined),
  },
  search: { pages: () => settled(null) },
  ...demoGroups,
  chat,
  mod: lazyMod(() => import('./demo-mod').then((m) => m.demoMod)),
  questions: lazyQuestions(() => import('./demo-questions').then((m) => m.demoQuestions)),

  consent: {
    current: () => settled(useLegal.getState().consent),
    record: (_v, age) => (useLegal.getState().accept(age), settled(undefined)),
    optional: () => settled(useLegal.getState().optional),
    setOptional: (kind, on) => (useLegal.getState().setOptional(kind, on), settled(undefined)),
    // The demo has no server: the count stays in this browser, a number and nothing else.
    noteAgeRefusal: () => {
      try {
        localStorage.setItem(AGE_REFUSALS_KEY, String((Number(localStorage.getItem(AGE_REFUSALS_KEY)) || 0) + 1));
      } catch { /* storage off: nothing to count into */ }
      return settled(undefined);
    },
  },
  storage: { usage: () => settled(null) },
  takedowns: {
    list: () => settled(useLegal.getState().takedowns),
    file: (t) => settled(useLegal.getState().fileTakedown(t)),
    // Signed out in the demo: the same browser log, marked so it never hides anything by itself.
    filePublic: (t) => settled(useLegal.getState().fileTakedown({ target: t.target, link: t.link, reason: t.reason, details: t.details, contact: t.email }, { signedIn: false })),
  },
};
